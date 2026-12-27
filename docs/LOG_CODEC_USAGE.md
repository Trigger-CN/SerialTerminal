# 日志解码器使用与接入（初版）

本页说明已集成的日志接收解码功能。通用 JSONL 接口的完整约定见 [LOG_CODEC_EXTENSION_DESIGN.md](LOG_CODEC_EXTENSION_DESIGN.md)；Pigweed 帧和固件资源格式见 [PIGWEED_LOG_INTEGRATION_RESEARCH.md](PIGWEED_LOG_INTEGRATION_RESEARCH.md)。

## 已实现功能

- 每个串口组独立选择普通文本、Pigweed 或用户自定义 `decoder.json`；切换先加载目标解码器，再在输入边界处结算旧解码器。
- Pigweed 支持同一构建导出的 token CSV，或保留所需 token 段的 ELF，并可选绑定固件 `manifest.json`。资源需由用户选择；应用不会判断设备当前运行的固件。
- 离线文件查看和解码导出使用同一个适配协议。预览最多显示 1 MiB；导出流式写入完整结果。
- 解码器在主进程以独立本地子进程运行，不打开第二个串口。自定义程序启动前会显示程序、参数和工作目录并要求确认。
- 原始串口字节仍供 HEX 显示、原始记录、图表和自动发送触发使用。解码结果单独供文本终端、过滤和文本日志使用；选择 HEX 时后台解码继续工作，切回文本时不重放已经接收的数据。
- 解码记录为安全文本，外部 ANSI/OSC 控制字符会被转义。普通串口 raw 文本沿用应用既有终端行为。
- 本地解码事件关联原始RX会话/接收编号（sourceSessionId/sourceSeqRange）和首字节时间，宿主绝对范围精确计数；插件run到安全偏移预算后按同配置轮换，保持来源/投影/raw字符连续。旧run先finish，半帧状态不迁移，失败诊断后回退未提交原字节。
- 稳定事件和独立有界历史复用同一解码结果，白名单投影basename/资源摘要，排除诊断正文/启动路径。B的Remote Agent面板可逐个批准投影供HTTP/CLI/MCP logs读取，默认关闭；切换/重试/重连不继承。批准开放已保留及未来设备文本，可能含敏感信息。GUI/文本日志原路径不变；CLI logs read和MCP serial_read_logs固定投影/实例并分页，见 `SERIAL_DATA_CONTRACT.md` 第3.1–3.4节及 `REMOTE_AGENT_USAGE.md` 第12节。

## 使用 Pigweed 解码

1. 连接前或连接后，在接收设置中点击“日志解码器”。设置保存在当前串口组，不影响其他组。
2. 选择 **Pigweed**。
3. 在“Firmware ELF / token CSV”选择器中选择来自设备固件构建的 `nuttx_ap.elf` 或对应 token CSV，并选择正确格式。ELF 必须保留 Pigweed tokenizer 所需段；只有 ELF 文件名或魔数不能证明它含有所需 token 数据。
4. 可选地选择同一固件构建的 manifest。资源哈希、清单摘要和 token 数据库在加载时校验。
5. 选择可用 Python 可执行文件；Pigweed Python 库已随应用附带，无需另装 Pigweed 包。
6. 点击“应用到此串口组”。串口已连接时，目标先完成加载，随后按字节顺序切换；目标加载失败会维持当前选择。

设备固件匹配状态可能显示“unknown”。本地资源验证成功不代表设备正在运行该固件；请结合固件版本、烧录记录或日志元数据自行确认。换用另一构建的 ELF/CSV 时需显式重新选择。

## 接入自己的解码器

应用目录中提供可复制的 Python JSONL 示例：[decoder.json](../tools/log-codecs/example/decoder.json) 和 [adapter.py](../tools/log-codecs/example/adapter.py)。复制整个示例目录到可长期访问的位置，修改 ID、程序和解码逻辑，然后：

1. 在“日志解码器”面板点击“导入 decoder.json”，选择你的描述文件。
2. 描述文件定义协议版本、启动参数、资源输入、简单设置字段及 live/file 能力。固件 ELF、token 表等应声明为 `resourceInputs`，而不是硬编码路径。
3. 程序从 stdin 逐行读取 UTF-8 JSON，向 stdout 逐行写协议响应；stderr 可写诊断。二进制输入用 Base64，启动为 executable 加参数数组，`shell:false`。
4. 对每个 feed 返回一个 result。`committed` 必须表示连续完成输出的输入前缀；`units` 精确覆盖前次 committed 到新 committed，无空洞无重叠。无法转换的字节用 `raw`，解码记录用 `records`。finish 必须结算剩余输入（通常将不完整尾部 raw 输出）。
5. 先选择适配器资源和设置，再点击应用。首次本地执行会展示启动目标并请求确认；仅批准你信任的脚本。应用不会因导入描述文件而运行它。

最小记录示例：

```json
{"type":"result","runId":"r-1","id":1,"committed":6,"units":[{"start":0,"end":6,"kind":"records","records":[{"message":"Hello","ending":"lf","level":"INFO"}]}],"diagnostics":[]}
```

更多错误恢复、资源校验、超时和缓冲上限见通用扩展设计文档。接收解码器不改变 TX 编码、换行、HEX 发送或快捷发送。

## 离线查看和导出

在面板里选择解码器及资源后，点击“查看日志文件”选择原始日志；结果显示在对话框中，预览最多 1 MiB。点击“解码并导出文件”可选择输出路径，导出的文件包含完整结果。运行中可取消。应用拒绝让输出覆盖所选输入或已绑定固件资源。

离线文件没有串口到达时间；依赖实时 idle 触发分帧的适配器应按文件源能力设计。导出在完成且没有回退时才表示该次离线任务成功；资源/协议错误会显示诊断。

## 实现边界与验收状态

- HTTP逐投影发布及CLI/MCP logs只读分页已实现，不含日志匹配/follow或远程解码管理。解码后的发送方向转换及设备固件身份自动识别未实现。ProjectionHistory默认每投影2 MiB/8,192事件、全局16 MiB/65,536事件、128份摘要和10分钟保留，不是GUI历史查看器。
- 已用同版本 Pigweed CSV 与 ELF 对本机提供的 2,864,111 字节样例验证：每种资源都解出 1,192 条记录且无解码诊断，两种输出相同。格式化策略会取源码路径 basename 并安全转义控制字符，因此和旧 `decoded.txt` 的文本格式不保证逐字节相同。
- 已用隔离配置目录的 Electron 冒烟流程验证 Pigweed 设置、两个模拟串口组隔离、自定义脚本导入/在线切换、离线预览/导出、断开排空及正常退出。真实串口硬件和打包安装后的 Python 路径尚未验证。
- 本次CLI/MCP logs新增13项客户端测试，相关71项、全量1027项通过，均0失败/取消/跳过；覆盖身份/策略/投影、UTF-8/控制字符、完整页与MCP双包装预算、错误恢复/取消和真实CLI/MCP子进程，含隔离解包后调用。既有真实Python生产HTTP/drain/重连和隔离Electron真实safeStorage/生产面板/CSS截图证据保留，本轮不新增GUI、实机、安装包或实际Agent验收。环境Windows/Node20.16.0。
- 完整自动化测试命令：`node scripts/run-tests.js`。测试用临时目录应放入工作区临时路径。
