# 多日志编解码器架构与 Pigweed 接入调研

## 结论与范围

Pigweed 应作为通用日志编解码层的首个可选适配器，支持后续多种格式接入与按数据源切换。串口继续由现有 Node serialport 管理；解码服务从主进程接收链路处理原始字节，不自行打开串口。保留原始日志，离线文件查看选择解码器和对应配置。自定义外部解码器协议、切换与故障语义见 `LOG_CODEC_EXTENSION_DESIGN.md`。

本次只做代码调查和本地样例验证，没有实现产品功能，没有修改外部工具目录。验证脚本位于 Agent 临时目录，执行时使用 `python -B` 并禁止生成 pycache。

## 现有工具与实际协议

`pw_log_decode.py` 已提供：

- `Decoder(database)`：接受版本目录、CSV 或匹配 ELF。目录模式固定使用 `ap.pw_tokenizer.csv`。
- `decode_data(bytes)`：替换完整日志帧，普通字节原样保留。
- `StreamDecoder.feed(data, final=False)`：处理串口任意分包及帧拼接。
- `--input/--output` 离线解码，或 `--device/--baud` 独立串口采集。
- 解码计数：frames、bad_frames、unknown_tokens、argument_errors、truncated_args。

现有脚本没有 stdin 持续输入协议，不能直接作为 Electron 的常驻管道使用；也不应运行其 `--device` 模式与终端争用同一个 COM 口。

实际串口帧：

```text
普通 UART 文本与以下记录混合
$<Base64>\n
$<Base64>\r\n

Base64 解码结果：
[4 字节小端 metadata][4 字节小端 token][Pigweed 编码参数...]
```

这是本地固件采用的封装。不能直接将整个 Base64 载荷交给普通 Pigweed detokenizer，否则它会将 metadata 当成 token。此方案第一阶段只支持已验证的封装，不自动推断 HDLC、RPC 或 protobuf 等其他传输格式。

当前 metadata 位布局来自版本目录的 `manifest.json`：

| 位 | 字段 | 当前解释 |
| --- | --- | --- |
| 0–2 | log_level | 1 DEBUG、2 INFO、3 WARN、4 ERROR、5 CRITICAL |
| 3–13 | line | 源码行号 |
| 14–15 | flags | 本地解码器对 flags == 1 显示 USER |
| 16–31 | module_token | 模块 token，作为模块名称缺失时的回退 |

格式字符串还可包含 `■module♦`、`■file♦`、`■msg♦` 字段，由 `FormatStringWithMetadata` 拆解。模块和文件名主要来自数据库里的格式字符串，不是依靠 ELF 调试符号反查。

例如 `$4lxTYeNRtIA=\n` 可解出 USER、LVGL、gui_manager.c:924 和 `GUI Thread Starting`。默认终端可显示文件名与行号，完整构建路径保存在日志详情/完整输出中，避免每行过长。

## 固件 ELF、数据库与版本选择

解码通常依赖与日志来源固件匹配的 ELF 或由同次构建导出的字典；应把选择固件资源作为适配器启用的必要配置，而不是只选择脚本。本地 Pigweed 是支持两种资源输入的实例：可直接从 ELF 的 token 数据段加载，也可加载匹配 CSV。其他解码器可能必须依靠 ELF 中的字符串、符号或调试信息，不能套用 CSV 替代。

现有两个版本目录各有约 385 KB CSV、628 B manifest，以及约 82 MB ELF、136 MB map 和 6.9 MB bin。

- 推荐选择固件对应的版本归档，再明确使用其中的 ELF 或 CSV；单文件模式也须保存版本/资源指纹。不能凭目录名称、修改时间或文件名判断构建匹配。
- 当前 Pigweed 工具的目录模式固定加载 `ap.pw_tokenizer.csv`；显式传 ELF 路径时，底层 `load_token_database` 支持读取 ELF。ELF 必须保留所需 token 数据段，任意同名或已剥离必要段的 ELF 并不保证可用。
- 当前样例已验证 CSV 可独立完成 token 解码；需要符号化或其他解码器依赖时仍应提供相应 ELF。bin/map 不参与现有 Pigweed 脚本的载荷解码。
- manifest 中 ELF SHA256 只校验本地 ELF 与清单是否一致，不能证明设备正在运行这个版本。ELF 不存在时，现有脚本不执行该校验；也没有证明 CSV 与 ELF 同源的完整校验，正式资源清单建议同时记录 CSV 摘要和构建关联。
- 与日志来源的自动匹配需要设备启动信息或日志元数据提供 build ID，并与资源构建标识比较；没有证据则标记 unknown，让用户明确选择尝试。已知不匹配时拒绝激活目标配置。
- unknown token 为零不能单独证明版本正确；错误字典或 token 冲突仍可能产生看似成功的文本。更换 ELF/CSV、同路径文件内容改变、重新刷机都需要创建新 run 并重新验证。

```mermaid
flowchart LR
    Build["同一次固件构建"] --> Image["烧录镜像"]
    Build --> Elf["保留 token 段的 ELF"]
    Elf -->|"导出"| Csv["token CSV"]
    Build --> Manifest["资源清单：构建标识和摘要"]
    Image --> Device["设备运行固件"]
    Device --> Logs["编码日志与可用的构建身份"]
    Elf --> Choice["明确选择 ELF 或匹配 CSV"]
    Csv --> Choice
    Choice -.->|"资源配置"| Adapter
    Manifest --> Verify["资源一致性与来源匹配检查"]
    Choice --> Verify
    Logs --> Verify
    Verify -->|"有效；未知匹配需明确选择"| Adapter
    Logs --> Adapter
    Adapter --> Text["消息、级别、模块、文件与行号"]
```

## 项目接入点

| 文件位置 | 当前职责 | 建议改动 |
| --- | --- | --- |
| `main.js:3388` / `main.js:3204` | 收串口字节、记录时间并发送带 group/session 的原始批次 | 主进程接收处分流给解码源管理器，保留原始 IPC、RX 和落盘 |
| `main.js:3241` | 连接清理并同步结束日志 | 拆分停止接收、解码 drain 与日志终结，按连接/运行隔离 |
| `renderer.js:1026` | 原始触发器及 HEX/text 显示 | 不在 renderer 启动进程；按有序解码事件显示，显式传递来源时间 |
| `renderer.js:1069` | 终端文本、过滤页及日志 | 格式化 raw/record 事件并复用现有显示、搜索和日志路径 |
| `src/serial/serial-data-parser.js` | 解析显示文本行 | 消费完成字符解码与 record 格式化后的文本，保持不依赖 codec |
| `src/serial/serial-groups-config.js` | 分组配置保存 | 保存 codecId、普通 options 与独立 resourceBindings（ELF/字典） |
| `src/serial/serial-groups-model.js` | 分组模型 | 补齐字段默认值、克隆与归一化 |
| `index.html` / `renderer.js` / `src/common/i18n.js` | 交互与文案 | 分组解码设置、状态和文件打开入口 |
| `package.json` | Electron Builder 打包 | 新增实际文件形式的解码资源/运行时打包规则 |

通用注册与外部用户适配器协议见 `LOG_CODEC_EXTENSION_DESIGN.md`。Pigweed 实现应通过同一外部适配器协议接入；Python 桥接器、分帧和 detokenize 适配属于 Pigweed 实现，不成为通用层依赖。

## 通用编解码契约

外部适配器的唯一规范见 `LOG_CODEC_EXTENSION_DESIGN.md`，包含可导入描述文件、能力声明、JSON Lines 进程协议、原子提交游标、raw/records/diagnostic 输出、配置、故障、切换、权限与验收。本文不再另行定义一套 JavaScript 会话 API，避免内置 Pigweed 和用户脚本出现两种不兼容接口。

该设计要求 plain 与 Pigweed 使用相同事件语义；除轻量 plain 外，Pigweed 也应通过外部协议接入。适配器从主进程接收链路处理原始字节，不随 renderer 的文本/HEX 显示切换启停；实时串口与离线文件使用独立来源和运行会话。

### 切换规则

采用通用扩展设计规定的“预加载 → 明确字节边界 → finish 旧会话 → 激活新会话”。初始化失败维持旧选择；旧会话结束后不承诺恢复内部状态，故障时对未提交输入 raw 回退。实时仅影响后续输入，离线切换从原始文件重新解码；HEX 显示期间仍维持解码状态。

## 推荐数据链路

```mermaid
flowchart TB
    Serial["串口接收 / 离线文件"] --> Host["主进程来源管理器"]
    Host --> Raw["原始日志 / HEX / 实时触发器"]
    Host --> Codec["通用解码宿主"]
    Resource["本来源绑定的 ELF / CSV + 清单"] -->|"初始化只读加载"| Pigweed["Pigweed 外部适配器"]
    Codec <-->|"feed / result / committed"| Pigweed
    Pigweed --> Records["raw unit / records unit / 诊断"]
    Records --> Display["字符解码与格式化：终端、过滤、文本日志"]
```

桥接服务由主进程管理，解码输入来自串口接收事件，不由 renderer 反向提交。renderer 使用原始 IPC 处理触发器和 HEX，使用独立解码事件显示文本，避免自动发送触发被重复执行。背压、提交游标和进程错误遵循 `LOG_CODEC_EXTENSION_DESIGN.md`。

Pigweed 的 JSON Lines 进程协议是通用外部适配器协议的一种宿主实现。原始字节使用 Base64，stdout 只输出协议，stderr 输出诊断；包括 runId、请求响应、字节偏移、committed 游标、raw/records unit 和 finish。通用规则详见 `LOG_CODEC_EXTENSION_DESIGN.md`。

Pigweed 适配器按通用协议把普通字节输出为 raw unit，把解码消息输出为 records unit；Pigweed 的 level/flags/module/file/line/token 作为结构化字段。原始字节段仍使用终端接收字符编码，records 是 Unicode，避免将 UTF-8 消息误按 GBK 转码。


## 用户操作与日志查看

第一阶段建议提供：

1. 每个串口分组提供“日志解码器”选择，默认普通文本；首批内置适配器为普通文本和 Pigweed，后续可导入用户实现的外部适配器。
2. 按适配器配置并绑定对应固件 ELF/字典与可选清单。Pigweed 明确选择 ELF 或同构建 CSV；界面显示资源构建标识、指纹、加载状态和来源匹配状态。资源缺失或已知冲突时不启用目标配置。
3. 选择 Pigweed 后复用现有文本终端、搜索、高亮和过滤。
4. 可选保留原始 binary 日志；文本日志伴随元数据记录 codec、ELF/字典内容指纹、构建身份与匹配证据、切换标记，不把 ELF 本体写进日志。
5. 添加通用“打开日志文件”入口，按适配器声明的 file 能力处理；支持能力与实时流能力分别展示。

现有 renderer/main 搜索未找到日志文件导入查看链路，只找到打开日志文件夹，因此离线文件查看需要新增入口，不能把打开文件夹当成已支持文件阅读。文件查看器不能把导入内容送进真实串口的自动发送触发链路。新页需遵循现有 workspace/tab 模型的注册和恢复规则。

结构化级别/模块过滤可后续扩展，直接消费通用 record；第一版可先使用现有文本过滤。记录格式和 raw/records/diagnostic 输出规则以通用扩展设计为准。

## 实测结果

使用 `huangbanglang-V0.0.0_2612091700` 数据库和 `log_2026-12-09_18-18-09.txt`：

| 检查 | 结果 |
| --- | --- |
| 输入大小 | 2,864,111 字节 |
| 输出大小 | 3,047,517 字节 |
| 编码帧 | 1,192 |
| bad / unknown / argument_errors / truncated_args | 全部 0 |
| 与现有 `decoded.txt` 比较 | 逐字节相同 |
| 1 / 7 / 4096 字节分包输入 | 均与文件一次性解码结果一致 |
| `nsh> ` 普通提示符 | 解码器立即透传 |
| 无换行 `$NAME` | 保留在 pending，final flush 后透传 |
| URL-safe Base64 构造样例 | 当前报 PW_BAD_FRAME |

本机单次观察中数据库初始化（含现有 ELF 哈希检查）约 157 ms，文件解码约 41 ms。此结果仅验证解码库和样例；不代表 Electron IPC、界面渲染、多串口吞吐或长时间运行表现。没有连接硬件验证。

## 集成前需要修正的边界

- `StreamDecoder.pending` 没有长度上限：未结束的 `$` + Base64 字符序列会持续缓存。需要结合实际固件最大帧长设置上限，并为不完整帧提供明确透传/超时策略，避免普通 `$NAME` 长时间不可见。
- 正则允许 `-`、`_`，但 `base64.b64decode(validate=True)` 未配置对应 alphabet，会拒绝 URL-safe 输入。选择支持两种编码或收窄匹配规则，须与固件约定一致。
- 字典错误、未知 token、参数异常应保留原帧和诊断；单条错误不能关闭串口。当前工具部分失败会替换原帧，桥接接口应补充 raw 字段。
- 开关、数据库切换、断开重连时处理旧 pending 与异步返回。decoderGeneration 防止同一连接切库后的旧响应写进新视图；sessionId 防止跨连接串流。
- 断开时先 drain 已接收数据并 flush 尾部，再关闭文本日志；异常进程退出要提示并恢复原始文本可见，不能静默丢数据。
- 保留现有每组原始接收时间，避免跨包与批量返回导致时间戳变成解码完成时间。
- 批量提交并限制待解码队列大小；子进程慢或退出时给出明确状态，队列丢弃必须可见，原始落盘链路继续正常工作。
- Python 流式输出 stdout 必须及时 flush，协议禁止夹杂诊断文本。
- 本地流解码器不缓存普通提示符，但现有行解析器还会等待行尾；若要求 NSH 提示符即时可见，需要检查现有提示符刷新策略，不能仅凭 Python 透传测试承诺界面即时显示。

## 方案选择与发布

| 方案 | 优点 | 成本/限制 | 建议 |
| --- | --- | --- | --- |
| 现有 Python 库 + 常驻桥接 | 与现有样例一致，复用 printf 参数、token 冲突等处理 | 需要 Python 运行时和进程生命周期管理 | 首选 |
| JavaScript 重新实现 | 无 Python 运行时，易于 Node 内集成 | 需完整验证 printf、整数宽度、浮点、截断、数据库格式和 token 冲突；简单 Base64 解码远远不够 | 暂不选 |
| 独立运行现有 CLI 导出 txt | 可立即离线验证 | 不能完成终端内实时查看和交互 | 诊断手段 |

Pigweed 用户适配器可用 Python 运行环境，正式发布不应硬编码 `D:\Tools\pw_log` 或依赖该目录存在。随包内置适配器/运行时与第三方本地适配器分开管理；Windows/Linux 的进程启动、资源路径与依赖需分别验证。应用随包附带其依赖工具的许可证；固件数据库由用户选择，不捆绑大型固件产物。

建议实施顺序以 `LOG_CODEC_EXTENSION_DESIGN.md` 的协议状态机和验收为准：先实现通用宿主及参考适配器，再实现 Pigweed、用户适配器登记与切换，最后离线查看和跨平台发布验证。Pigweed 样例指标仍只证明既有载荷解码库可用，不证明协议/宿主已实现。
