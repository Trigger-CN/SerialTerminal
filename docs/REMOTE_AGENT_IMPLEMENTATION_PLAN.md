# 远程 Agent 接入开发计划：SSH + API + CLI/MCP

本次增量：Remote Agent 窗口已实现桌面管理的 SSH 动态反向隧道，密码/私钥、首连独立指纹确认、精确 Host 授权/撤销、显示分配端口和无令牌 setup/check 命令。关闭窗口保活，停用 API/退出断开，无自动重连/服务器 daemon。此界面需要v0.5.1或以后版本的桌面应用，v0.5.0桌面包不含。下列旧阶段结果保留为历史证据，不代表本次验收。

- [x] 合成测试：当前SSH相关65/65通过（Windows/Node22.24.0），含真实loopback SSH密码/签名私钥、两独立API动态端口、CLI setup等价调用及误连身份拒绝；不连接外部服务器。
- [x] 最终源码回归1179/1179，0失败/取消/跳过；客户端打包专项4/4（解包运行、文档链接、排除桌面SSH模块/依赖）；11个改动JS语法与diff检查通过。均在Windows/Node22.24.0，不代表新桌面安装包或Linux实机验收。
- [x] 隔离Electron加载实际页面/Remote Panel，mock API/SSH IPC；7语言×3视口共21例通过，无横向溢出、凭据清空、关窗保活、断开清命令。已查看中文桌面/德文窄屏截图；不等于原生指纹对话框和真实SSH服务验收。
- [ ] 新版桌面安装包及真实双机OpenSSH：核对指纹、动态端口、复制命令、断线/重连、双B/多账号和错误密钥/转发拒绝，见[服务器验收指南](REMOTE_AGENT_SERVER_AI_TEST.md#31-自动-ssh-新增验收清单)。

状态核对基线：`0769fd3` 的管理/采样及服务器AI测试包。已实现API/MCP固定获批端口的打开/关闭/参数重配与GUI同步，以及MCP serial_capture紧凑有界采样；原有CLI、审计、逐投影logs保持。用户已通过反向SSH raw/text持续观测，并报告服务器CLI读日志、API关闭/重开COM8通过；不能据此勾选实际MCP、写入应答、重配或故障恢复。第16节按用户澄清修正为通用透明串口工具路线，不要求设备启动规则或特定AI运行环境。

### 当前进度与证据

下文 `[x]` 表示该项实现或指定交付已完成，不表示整个阶段或里程碑通过。自动化、模拟设备、子进程、GUI 冒烟和真实硬件证据分别记录。

| 阶段 | 已实现或交付 | 已有证据 | 尚缺实现或验收 |
| --- | --- | --- | --- |
| S1 契约 | raw/text、身份、配置、限额、租约、operation 与恢复规则 | 契约及错误路径自动化 | 实际 MCP 客户端选择与互通验收 |
| S2 共享核心 | SerialSessionService、唯一端口/发送队列、RX 来源回执、BigInt、run 轮换及故障进程退出等待 | 核心/解码回归，含本地 Python JSONL 子进程 | 完整 GUI、真实高吞吐及慢处理验证；稳定网络投影归 S7B |
| S3 历史 | 有界 raw/text、字符检查点、长轮询、缺口和旧会话收尾 | 分块、分页、淘汰、多读者及实例隔离测试 | 硬件长时间/慢读资源验收 |
| S4 只读接入 | 回环 API、safeStorage 凭据、本地开关、多目标 CLI、显式身份检查 | 自动化与隔离 Electron 冒烟；用户单目标真实读取及持续观测通过 | 两个真实服务同时路由、隧道故障后的补读验收 |
| S5 控制 | 统一发送、独立控制/写授权、租约、接管、自动任务暂停 | 仲裁/权限自动化与模拟设备冒烟 | 真实设备竞争、人工接管、到期及全部发送入口验收 |
| S6 操作/审计 | write/wait-for/exchange、requestId 查询、取消、写入证据，以及独立有界审计和 API/CLI/MCP 查询 | 快响应、结果丢失、超时、去重、晚到写入结算、审计预算/缺口/字段排除自动化 | 实机写入、接管及故障验收待做；审计不持久化 |
| S7A MCP | 固定 target 的本地 stdio、工具 schema、预算、取消与租约清理 | 官方协议约束检查、模拟 API 和真实子进程测试 | 实际 Agent 客户端互通及完整受控流程 |
| S7B logs（可选） | 稳定流/独立历史、逐投影本地批准、HTTP完整页、实例策略检查点、CLI/MCP显式投影读取及预算 | HTTP/真实Python生产流程、隔离Electron面板，以及客户端/解包CLI/MCP子进程 | L1硬件/实际Agent/吞吐验收；无logs长轮询、follow或日志匹配 |
| S9 管理/采样 | 独立manage批准、固定组端口发现/开关/重配、可恢复管理operation、GUI代次同步、MCP紧凑采样 | 模拟/stdio/隔离Electron/解包测试；用户报告COM8的API关闭/重开及CLI日志读取通过 | 重配/故障/复位副作用、实际MCP与吞吐仍待验；不承担设备业务状态判断，无任意端口/解码管理 |
| S8 交付 | 独立 Node CLI/MCP 便携包、校验清单、快速开始/故障说明 | 解包隔离执行及包内容/离线链接测试；两个 CLI 包已交付 | Node >=22.12、目标平台、桌面安装包和真实 Agent 综合验收 |

- 管理/采样实现增量的全量回归为 **1050项通过，0失败/取消/跳过**；新增管理/采样/GUI路由23项，相关110项通过，覆盖真实stdio全流程、固定端口、状态/租约围栏、回执恢复、取消/迟到打开、drain等待、采样多页与整事件/输出预算。修正旧HTTP测试随机分配到fetch禁止端口造成的误报，改走Node HTTP后该套件连续20轮通过。解包后MCP采样通过；隔离Electron真实safeStorage/生产面板/CSS/管理中收回/默认撤销烟测与截图，不等于完整主窗口、硬件或实际Agent，也不是本次文档纠偏重新执行的结果。
- 本地回归环境为 Windows/Node20.16.0，不代表已验证要求的 Node >=22.12 或 Linux。大数测试不代表自然累积至偏移上限的硬件运行。
- 用户实机证据：Linux 服务器 A 经反向 SSH 认证并核对身份，读取 B 的 COM8（921600）实际日志，随后确认持续观测通过。未记录 Node 版本、时长或吞吐量；不扩展为写控、故障或性能验收。
- 追加实机反馈（用户报告，非本地独立观测）：服务器侧CLI读日志、API关闭/重开COM8通过；AI端凭据配置不便。记录为传输/管理证据与凭据易用性需求，不要求解释设备输出。COM8仅是该次测试端口，可能接入任何设备；不以启动规则、业务日志或AI客户端/启动方式资料作为继续开发前提。
- 当前共享令牌的所有持有者属于同一授权主体，`controller` 只是显示标签。独立审计仅记录允许列表元数据，默认每 API 实例 4,096 项/2 MiB/10 分钟；只读查询不写事件，缺口明确报告 AUDIT_GAP。无磁盘持久化、跨重启归档或通用访问/安全日志；多主体 ACL 仍后置。
- 早前只读包及MCP包仍为开发版0.1.2，按BUILD.json/SHA256区分并保持不变。服务器AI测试包另命名为 `serialterminal-cli-0.1.2-ai-test.tar.gz`，包含后续审计、logs客户端、管理/采样和专用测试指南；最终交付哈希见下载说明。内部开发版号不变，不表示旧包自动获得新能力。

## 1. 目标、范围和文档职责

首版让 A 机 Agent 经 SSH 访问 B 机 SerialTerminal：读取已有串口会话、获取写控制权、发送并等待响应、断线后查询结果。A 的 CLI 支持配置多个目标，MCP 首版每个进程固定一个目标。

边界：工具面向任意串口设备，只负责授权范围内的连接、参数管理、字节收发、历史与结果交付，不新增串口内容预处理、协议解析、关键词筛选、自动摘要或设备就绪判断。业务内容由调用方AI自行理解，不要求用户提供设备启动日志/规则。既有可选解码投影和显式wait-for能力保持，不把它们变为默认采集链路或新增设备规则的理由。

- [远程 API 设计](REMOTE_AGENT_API_DESIGN.md)：架构、部署与接口语义。
- [共用数据契约](SERIAL_DATA_CONTRACT.md)：原始 RX、字符视图、日志投影与权限边界。
- [解码功能使用说明](LOG_CODEC_USAGE.md)：已实现的解码能力及已验证范围。
- 本文：工作拆分、依赖、实施顺序、交付物与验收门槛。契约变更同时更新对应设计文档，不在多份文档维护不同接口定义。

当前约束：B 的 GUI 运行，API 仅回环监听；可在 B 窗口显式建立到 A 的动态 SSH 反向隧道，也可复用外部手动隧道。默认附着 GUI 已打开的授权会话。CLI 与桌面应用是独立程序，共享客户端契约；A 不要求安装 Electron、serialport、node-pty、ssh2、Python 或 ELF 资源。

不做网络扫描、自动选设备、自动安装/修改SSH或防火墙、公网中继、服务器注册daemon、远程脚本/ELF管理。应用户需求，远程串口管理从后置转为S9，限B本地批准的组与固定端口，管理不含解码配置或任意路径。HTTPS/WSS、远程HTTP MCP、后台服务和日志字段等待仍另立任务。

## 2. 里程碑和依赖

| 里程碑 | 范围 | 可演示结果 |
| --- | --- | --- |
| M1 远程观察 | S1–S4 | A 显式选择 lab-a/lab-b，经各自 SSH 隧道读取 B 的 raw/text，分页和缺口明确 |
| M2 受控交互 | M1 + S5–S6 | CLI 获取租约、exchange、查询结果、释放控制，人工可接管，断线不盲目重发 |
| M3 Agent 交付 | M2 + S7A + S8 | 实际 Agent 客户端通过本地 stdio MCP 操作指定服务，安装和恢复流程可复现 |
| L1 可选解码日志 | S2–S4 + S7B + 对应 S8 验证 | Agent 读取 B 已启用且获准发布的日志投影，不重复启动解码器 |

L1 不阻塞 M1–M3。原设计阶段的映射：S1–S2 属于 P0，S3–S4 属于 P1，S5–S6 属于 P2，S7A/S8 属于 P3；S7B 是可选日志扩展，其他扩展归 P4。

```mermaid
flowchart TD
    S1["S1 范围与契约"] --> S2["S2 共享会话服务和接收 journal"]
    S2 --> S3["S3 历史、字符视图与游标"]
    S3 --> S4["S4 只读 API、多目标 CLI、SSH"]
    S4 --> M1["M1 远程观察"]
    M1 --> S5["S5 控制权与全部发送入口仲裁"]
    S5 --> S6["S6 operation、exchange 与恢复"]
    S6 --> M2["M2 受控交互"]
    M2 --> S7A["S7A stdio MCP"]
    S7A --> S8["S8 双机联调与打包"]
    S8 --> M3["M3 Agent 交付"]
    S4 --> S7B["S7B 可选日志投影发布"]
    S7B --> L1["L1 单独验收"]
```

每个实现增量记录代码版本、命令、测试结果及未验证项；允许并行推进后续代码，但不能据此跳过前序里程碑的真实验收门槛。

## 3. 多目标与身份模型

### 3.1 目标分层

```mermaid
flowchart LR
    Client["A：CLI / 固定目标 MCP"] --> T1["target lab-a<br/>127.0.0.1:分配端口P1"]
    Client --> T2["target lab-b<br/>127.0.0.1:分配端口P2"]
    T1 -->|"SSH 隧道一"| A["B1：serviceId terminal-a"]
    T2 -->|"SSH 隧道二"| B["B2：serviceId terminal-b"]
    A --> AS["sessionId → COM3"]
    B --> BS["sessionId → COM3"]
```

| 标识 | 定义 | 变更行为 |
| --- | --- | --- |
| target | A 本地配置别名，指向 endpoint、凭据引用和预期 serviceId | 只是客户端路由名，重命名不改变服务身份 |
| SSH 主机密钥 | 自动反向方式由 B 核对 A 的 SSH 身份；手动正向方式由 A 核对 B | 独立指纹核对，异常需调查，不能自动忽略 |
| serviceId | B 本地服务配置首次创建时生成并持久保存的随机标识 | 普通重启不变；重置配置/克隆环境需显式处理身份 |
| serverInstanceId | API 本次启动身份 | 每次 API 启动变化；旧游标和网络去重/操作入口失效，仍连接的串口及其 raw 历史不因此重建 |
| sessionId | 某次物理连接身份 | 重连生成新值，即使端口仍叫 COM3 |
| leaseId / operationId / cursor | 会话控制、执行和读取状态 | 客户端缓存绑定 target、serviceId、实例及适用会话，不跨目标复用 |

serviceId 是错误路由检查，不能代替加密身份认证。复制 B 的配置可能复制 serviceId；克隆部署应重新生成身份。多个本地别名可以指向同一服务，不能据别名不同推断为两台设备。

### 3.2 配置与选择规则

当前支持targets.json每目标二选一tokenEnv/tokenFile；日常用setup自动配置，不再手写JSON，详见[使用说明第3节](REMOTE_AGENT_USAGE.md#3-a配置多个目标)。B的safeStorage不变；A文件是受限明文。独立--settoken现走在线初始化/迁移；显式credentials set才是离线新建。参数仍有历史/进程风险，推荐隐藏输入。下面环境变量示例保留为高级兼容参考。

```json
{
  "targets": {
    "lab-a": {
      "endpoint": "http://127.0.0.1:17322/api/v1",
      "expectedServiceId": "terminal-a",
      "tokenEnv": "LAB_A_TOKEN"
    },
    "lab-b": {
      "endpoint": "http://127.0.0.1:17323/api/v1",
      "expectedServiceId": "terminal-b",
      "tokenEnv": "LAB_B_TOKEN"
    }
  }
}
```

- CLI 使用 `--target`，无参数时只允许用户显式设置的 defaultTarget；没有默认值就报 TARGET_REQUIRED，不根据目标数量或最近一次使用推断。
- 日常使用 setup（包括 B 窗口复制命令）登记/更新目标并验证身份；--endpoint/--service-id仅初始化入口可用，普通操作不能临时切换路由。无自动发现。
- 首次登记由人核对 SSH 主机与 capabilities 返回的服务身份。非交互 Agent 不能自动信任陌生 serviceId。
- 后续每次客户端建立连接/恢复时检查 serviceId 和 serverInstanceId；服务身份不符停止操作，尤其不能自动重新申请控制权。
- API 每个响应 meta 包含 serviceId、serverInstanceId；客户端核对来源，CLI/MCP 再附加本地 target。target 不是服务端认证参数。
- 进程启动读取 endpoint/expectedServiceId/凭据绑定；修改后重启客户端，不把旧操作/游标迁移到新配置。
- 凭据按目标读取，HTTP 客户端不跟随携带认证的跨地址重定向；无论只读还是变更均不把请求转交另一服务。
- MCP 首版启动时固定 `--target lab-a`，工具调用中不接受任意 URL。多个目标可配置多个 MCP 服务项。

当前命令（包内也可用 `node cli/st.js` 代替 `st`）：

```sh
st --config targets.json targets list --json
st --config targets.json --target lab-a targets inspect --json
st --config targets.json --target lab-a sessions list --json
st --config targets.json --target lab-b output read --session sess-b --start earliest --view text --encoding utf8 --json
st --config targets.json --target lab-a mcp serve --stdio
```

`targets list` 读取本地配置，`targets inspect` 认证并核对网络与服务身份，均不授予新信任或修改配置。target 增删/defaultTarget 由人编辑 A 的配置文件，与 B 的串口控制分开；MCP 即使配置了默认值也必须显式 `--target`。

## 4. S1：收敛范围与契约（P0）

依赖：无。交付：已落地的输入/结果契约、状态机、限额和测试用例。

- [x] 固定raw/text基础、logs可选和默认GUI附着；后续S9单独引入有限manage，不放宽read/write/投影发布。
- [x] 固定 serviceId 持久范围、API 实例/物理连接身份、旧会话只读保留与失效规则。
- [x] 固定 targets.json/tokenEnv、显式选择、人工身份登记、错误码和 JSON 来源封装。
- [x] 固定已实现 API 的输入/结果结构、限额、operation 状态、租约规则、去重与结果保留保证。
- [x] 以只读 requestId 查询恢复原操作；记录过期或实例变化不能证明未执行，客户端不重发不确定变更。
- [x] 选定 Node >=22.12、无运行时便携包和 MCP 协议 2025-06-18；适配器使用 Node 内置依赖。
- [ ] 选定实际 MCP Agent 客户端并完成兼容性验收，不能用协议版本或子进程测试代替。
- [x] 在共用数据契约中区分已有 raw/records 来源字段和未来网络投影，不直接冻结当前 IPC 为 API。

契约验收：正常读取/交互、跨目标误连、实例重启、串口重连、超时、接管、部分写入已有明确语义；“写入成功”不等于设备业务成功。实机执行证据仍分别按 M1–M3 收集。

## 5. S2：共享会话服务与接收 journal（P0）

依赖：S1。交付：GUI IPC 使用的串口核心、统一接收记录与对外身份映射。

- [x] 小步提取连接、清理、写入仲裁与RX事件分发，核心不依赖mainWindow。SerialSessionService持有连接和原SerialControl，并统一历史/decoder分发；main保留IPC载荷适配、日志文件和GUI批处理。
- [x] 继续复用SerialPortClaimTable和发送codec；SerialSessionService持有唯一物理端口与原SerialControl，无第二个端口持有者。
- [x] 在解码、显示和丢弃策略之前统一记录seq、绝对偏移、receivedAt，并将来源回执传入解码，保留跨包首字节时间和sourceSeqRange。
- [x] 内部精确计数与对外十进制字符串映射；插件run内number偏移独立。默认在Number.MAX_SAFE_INTEGER-maxFeedBytes预算后、继续feed前同配置换run，旧run先finish完整提交，新run从0开始；失败明确回退，不发送不精确offset。
- [x] 核心先记录原始历史和来源回执，再分发给现有DecoderSource及本地raw显示/图表适配；OperationService等待器观察同一历史。显示清空/延迟/窗口缺失不删除历史或触发重解码。
- [x] 分开物理 RX ended 与解码 drain：close 立即撤销租约/结束原始历史，同组重连等待旧 decoderDrain；故障回退/预加载/close 路径等待进程退出，停止失败拒绝收尾并报告。
- [x] 稳定网络投影可按原session/projection读取draining/failed/completed和保留事件；停止失败不伪造完成，原始会话元数据过期即不再对外可见。实机生命周期验收仍归S7B。
- [ ] 完成既有 GUI 解码、日志保存、HEX、过滤、图表及自动触发的整体验收。相关自动化已通过，完整主窗口/真实串口尚未验证。

验收门槛（未全部通过）：相关回归、多组隔离与解码故障后的 raw 连续性已有自动化；真实高吞吐、GUI/插件慢处理和完整窗口尚需验证。当前本地回调仍同步执行，任意慢回调可能阻塞事件循环。

复用边界：DecoderSource.retained 用于未提交输入与故障回退，release 会释放已提交数据，不能充当 API journal；electron-service 的 renderer ack 也不是远程确认或持久化。

## 6. S3：有界历史与字符读取（P1）

依赖：S2。交付：不依赖 HTTP 的可测试读取服务。

- [x] 实现每会话/全局字节、记录数及元数据预算，raw 历史淘汰可观察。
- [x] 实现 now/earliest/cursor、分页、有界长轮询、取消与空页。
- [x] 实现 UTF-8/ASCII/GBK 增量字符视图、跨请求残留/检查点及无换行提示符。
- [x] 实现 HISTORY_GAP、decoderReset、错误实例/会话/视图游标拒绝；分页不拆坏字符。
- [x] 保留已结束会话的有限历史，原授权仍有效时只读收尾；淘汰后返回明确错误。
- [x] 多读者各持游标，不消费彼此数据，不无限 pin 住缓冲；检查点也受独立限额。

验收门槛：分块和分页边界下原始字节一致、字符正确、不漏不重；GUI 清屏/codec 切换不影响 raw 游标；会话重连与旧历史访问分开。

## 7. S4：只读 API、多目标 CLI 与 SSH（P1 / M1）

依赖：S3。交付：A 可操作的只读客户端与 B 的可控 API 开关。

- [x] 回环 HTTP 服务、capabilities、授权组的 sessions/get/output；bearer 凭据、组权限、Host/Origin 和资源限额。
- [x] API 响应附带 serviceId/实例；启动或配置故障不会回落为全接口监听。
- [x] CLI/MCP 共用客户端：请求边界校验、响应封装身份核对、超时/取消和错误映射；不转发任意 IPC/路径。未对全部响应执行完整 JSON Schema 校验。
- [x] CLI 提供 targets list/inspect、显式 defaultTarget、会话列举、JSON 读取和 NDJSON follow，结果带来源。登记/修改目标通过手工配置文件完成。
- [x] endpoint/凭据按 target 读取；拒绝重定向。进程固定已读取的配置，修改后重新启动客户端，不迁移旧状态。
- [x] GUI 显示监听/授权状态并提供启停；禁用远程服务不关闭本地串口或解码。
- [x] 文档提供两个目标的不同 A 端口、正向/反向 SSH 和 Host 允许列表说明；建立隧道后认证探测 API。

验收门槛：至少两个服务同时在线、都具有同名端口；显式 target 路由正确。交换隧道目标、错误 serviceId、未设 target、凭据错用均明确失败；服务重启仅改变实例，不自动接受服务身份变化。

M1 演示：不安装 A 侧 Electron/串口模块，读取两台 B 的 raw/text；SSH 重连后同实例/会话补读，旧会话可收尾，缺口明确。

## 8. S5：租约与统一发送仲裁（P2）

依赖：M1。交付：所有写路径共享的权限与控制状态机，先不放开任意远程写。

- [x] local/remote、授权主体绑定、单调时钟 TTL、续租、释放、fencing 和失联回收；首版为共享令牌主体。
- [x] 终端逐键/粘贴、输入框、快捷、周期和自动触发进入同一写仲裁。
- [x] API 校验目标服务上下文，发送入队及实际提交均校验连接/控制代次和租约，拒绝迟到请求。
- [x] 远程控制期间拒绝本地写并暂停自动发送；租约结束后自动任务保持暂停。
- [x] GUI 显示控制者标签与剩余租约，允许人工收回；状态变化和拒绝原因可观察。独立审计记录另见 S6。
- [x] 断连立即使租约失效，不因旧解码器 drain 延长租约。

验收门槛：两个 Agent 竞争仅一个获得控制；人工接管、到期、旧租约、新会话后都不能继续提交；所有入口均覆盖，不存在绕过路径。

## 9. S6：operation、发送等待与恢复（P2 / M2）

依赖：S5。交付：API/CLI 受控交互，不把网络请求寿命当设备操作寿命。

- [x] accepted/running/终态、writeStage、查询、取消与有界结果保存。
- [x] write、wait-for、exchange；exchange 先注册观察起点/匹配再提交 TX，首版字面量 text/bytesHex。
- [x] 单会话活跃操作串行、BUSY、跨包/快响应、超时、输出预算和客户端等待期间续租。
- [x] 主体/实例/requestId 去重，同键同载荷返回原操作，异载荷冲突；满载拒绝新操作，不提前淘汰保证期结果。
- [x] 独立记录写回调、drain 与设备响应；部分写入和连接中断如实报告 executionUnknown/indeterminate。
- [x] 客户端网络失败不重发；人工恢复先核对身份/实例/会话，再以 operationId 或原 requestId 只读查询并补读。
- [x] 保留期内允许查询旧连接操作/历史；旧连接不新建写入、租约或等待器，晚到 drain/RX 不复活终态。
- [x] Ctrl+C 不发送串口 0x03。CLI 尽力取消已知操作，不释放调用者提供的租约；MCP 有序退出尽力释放本适配器取得回执的租约。
- [x] 操作快照保留来源/请求标识、TX 长度/摘要及写入/响应证据，令牌不入日志。
- [x] 独立 AuditJournal 记录允许列表的控制/请求/操作/物理写入事件；事件数/字节/单调保留期与检查点分别有界，API/CLI/MCP 只读分页、实例隔离、AUDIT_GAP 和字段排除已有测试。终态冻结，晚到物理结算另记证据；不复制令牌、leaseId、正文或任意驱动消息，不提供磁盘归档。

验收门槛：POST 返回丢失、查询返回丢失、去重到期、服务崩溃、部分写入、写后断连都有覆盖；不承诺 exactly-once，不以超时自动补发。M2 演示完成获取控制→exchange→查询→释放及人工接管。

## 10. S7A：MCP 接入（P3）

依赖：M2。交付：本地 stdio MCP 适配器。

- [x] 启动参数固定target，capabilities/身份检查后仅暴露实际支持且授权的工具；工具操作仍逐组受B校验。
- [x] 复用API客户端与操作模型，不另做串口、SSH、去重或解码逻辑。
- [x] 固定schema、结构化结果、业务错误、取消、消息/并发/输出预算、operation查询及等待期间续租。
- [x] stdout仅协议，错误写stderr；工具结果带目标及服务身份，设备输出标注为外部数据。
- [x] 多目标采用多个MCP配置项，分别锁定target；工具不接收任意endpoint。

验收门槛（未通过）：实际 Agent 客户端尚未选定并完成互通。当前按官方 2025-06-18 schema 实现 Node 内置依赖适配器，协议/子进程测试不代替实际 Agent 读取、控制、exchange、取消、重启恢复与错误目标拒绝。

## 11. S7B：可选 logs 发布（L1）

依赖：S2–S4 及已有本地解码；可与 S5–S7A 分开推进。交付：复用 GUI 投影的只读日志能力。

- [x] 内部 raw/records/diagnostic/boundary 与宿主状态转为版本1稳定事件，包含公共来源、origin/sourceLocation、projection/run与精确eventSeq。字段投影与单事件预算已有实现；不直接转发wire/IPC。
- [x] 每来源每配置一份解码供网络观察者复用；HTTP GET只读取保留事件，不启动worker或变更解码。真实Python生产测试核对worker相同，多读者各持检查点。
- [x] 实现独立本地ProjectionHistory：每投影/全局字节及事件数、单调保留期和摘要分别有界；本history实例/session/projection/固定policyVersion=1检查点；maxEvents与完整{ok,data,meta}的UTF-8 maxResultBytes双限制；缺口和超大标记明确失败，不分拆事件或自动越过。
- [x] 本地历史保留切换后继、draining/failed/completed、旧session drain；读取/迟到事件不续终态保留，淘汰/过期后不复活不完整投影。raw/text独立。
- [x] HTTP logs即时分页/错误映射、API实例与固定发布集合/策略绑定及停用失效；网络检查点独立有界，不清本地读者。当前无logs长轮询。
- [x] B面板逐投影明确批准准确sessionId/projectionId/policyVersion=1，不持久化；默认不发布，变更须停用重启。重连/切换/重试不继承，未批准后继从网络事件/摘要隐藏；字段白名单/路径排除继续复用。
- [x] 稳定流不把资源valid或脚本matched声明升级为已验证设备固件；当前无设备身份验证机制，firmwareMatch保持unknown，显式mismatched可保守报告。
- [x] CLI logs read与MCP serial_read_logs显式session/projection/instance并校验policy=1，只读分页、错误/取消不自动恢复；CLI JSON行1MiB，MCP HTTP页256KiB/实际双包装含RPC余量1MiB。不改变raw/text或waitFor.text；日志字段等待后置。

验收门槛：GUI/API 同源字段一致；一帧多记录分页稳定；晚到解码、原始/投影分别淘汰、无权发布和路径泄漏检查通过。L1 不能借用既有 Pigweed 样例结果代替 API 验证。

## 12. S8：联调、分发与交付（P3 / M3）

依赖：S7A；若交付 L1，还需其独立证据。

- [x] 契约、状态机、历史/审计/管理/采样、HTTP与CLI/MCP日志、权限与错误注入自动化；全量1050项通过，0失败/取消/跳过，测试入口 `node scripts/run-tests.js`。
- [x] 测试使用工作区隔离配置/临时目录，不覆盖真实用户连接和设置。
- [ ] 两台真实主机加实际串口设备：SSH 中断、拔插、人工接管、休眠/唤醒、实例重启及高吞吐慢读。单目标反向 SSH 读取/持续观测已由用户通过。
- [ ] 至少两个不同真实服务同时路由验收。已有模拟双目标用例不能替代；同名端口、错隧道/凭据/身份必须明确区分。
- [x] 已交付独立 Node CLI 只读包及后续 MCP 包，含启动器、模板、来源和校验，安装不需 Electron/串口原生依赖。
- [x] 提供包含审计/logs/管理/采样的新版服务器AI测试包构建及随包指南，覆盖通用stdio配置、只读优先和显式管理测试任务；实际AI/硬件结果另行验收，见[服务器AI测试指南](REMOTE_AGENT_SERVER_AI_TEST.md)。
- [ ] 验证 Node >=22.12 及 Windows/Linux 目标平台；免运行时原生 CLI 后置。当前本地 Node20 测试与用户 Linux 读取不代表完整平台覆盖。
- [ ] 分发并验证 B 桌面安装包的 API 生命周期、Python/解码资源和完整 GUI 收尾；只读/受控路径分别验收。
- [x] 快速开始覆盖 B 启用 API/串口、A SSH/target/身份、CLI 观察、MCP 配置及控制/接管说明。
- [x] 故障说明覆盖 SSH/API 不可达、Host、身份、历史缺口、租约冲突及结果未知；实际故障演练仍未通过。

M3 门槛：实际 Agent 可按文档完成完整流程；权限与失败路径可复现；文档明确 GUI 必须运行、有限历史/去重和未测范围。

## 13. 交付检查矩阵

| 维度 | 必须覆盖 | 主要阶段 |
| --- | --- | --- |
| 来源正确 | 错 target、同名 COM、错误 serviceId、实例重启、旧 session | S1/S4/S6 |
| 数据完整 | 分块字符、无换行、分页、预算淘汰、多个读者 | S2/S3 |
| 控制一致 | 全部发送入口、竞争、到期、接管、旧 fencing | S5 |
| 执行可追踪 | 快响应、部分写入、掉线、去重、取消、结果未知 | S6 |
| Agent 互通 | JSON/NDJSON、stdio 洁净、工具 schema、取消与预算 | S4/S7A |
| 解码复用 | 同投影、独立历史、drain、脱敏、读取不执行脚本 | S7B |
| 部署可用 | 隧道和 API 独立检查、账号权限、打包与文档 | S4/S8 |

每个实施提交应能回滚并说明对既有 GUI/解码行为的影响。API 默认关闭，控制和写入必须分别本地授权。S5/S6 实机验收时只对已确认用途的设备/指令临时授权；不能以文档补齐或单机模拟通过勾选真实交付。

## 14. 下一步起点

代码基础已具备：SerialSessionService 统一连接/RX，SerialControl 统一发送，OperationService 提供有界操作/requestId 索引，AuditJournal 记录独立有界事件，API/CLI/MCP 复用同一客户端与权限边界。无需重复实现已勾选条目。

接续按三类推进：

1. **优先验收**：两个真实服务的路由/错连、SSH 故障补读；安全设备指令上的租约/写入/exchange/人工接管与结果未知；选定实际 Agent 做 stdio 互通。验收步骤见[使用说明](REMOTE_AGENT_USAGE.md#10-待执行验收清单)。
2. **核心与交付验证**：完整 GUI、真实高吞吐/慢读、拔插/休眠、Node >=22.12 和桌面安装包。保留已有单目标读取/持续观测结果，补齐其余门槛。
3. **代码与扩展**：AI端终端输入/本地文件凭据已在源码实现，接下来完善内容无关的采样范围、续读、输出预算、管理状态和故障恢复证据，见第16节。撤回此前设备就绪、启动规则和内容检索/摘要建议；不依赖特定AI环境资料。磁盘审计、多主体ACL、设备身份扩展及远程解码管理不自动纳入。

同实例内存去重不保证exactly-once或跨崩溃恢复；未知执行不能重放，审计缺失不证明未执行。插件状态不跨run迁移。raw/text既有实机结果、logs基础、管理/采样代码及自动化均不等于M2/M3/L1和管理实机整体验收。


## 15. S9：受限串口管理与Agent便捷采样

应当前需求新增，不取代S1–S8或借用原raw/text实机证据。首增量范围如下：

- [x] manageGroups独立本地勾选、默认关闭、control/read前置；API启用时复制组的固定端口映射与默认参数，不能由网络改变映射。
- [x] GET groups/ports只发现批准范围；MCP提供对应发现及open/close/configure。参数限波特率/数据位/停止位/校验；无任意路径、DTR/RTS、解码/ELF管理。
- [x] 新鲜stateToken、当前session与close/configure租约围栏；与本地连接、TX、旧decoderDrain共用互斥。重配产生新session、租约失效，自动任务保持暂停，人工可取消管理。
- [x] 管理operation/requestId去重与get/find/cancel，区分terminal/physicalSettled/executionUnknown；取消/超时不释放未结算物理槽，迟到open不报成功，不自动回滚/重发。
- [x] 主进程→GUI连接生命周期同步，维护分组代次/参数/图表/解码路由，保留本地发送/解码设置；管理接口不持久化偏好。
- [x] serial_capture在A适配器内部限时/限字节/限事件/限页聚合，text默认紧凑输出，raw单base64，logs固定获批投影；返回统计/结束原因/续读位置，错误不隐藏缺口或返回未交付数据后的恢复游标。
- [x] 纯Node capture helper进入客户端包allowlist；B管理与串口/解码模块不进入A包，不新加依赖，不覆盖旧交付归档。
- [ ] 实际Agent执行发现→打开→原始/文本采样→重配→重新采样→关闭，比较调用次数/上下文与误操作；测试时记录可获得的版本/包来源用于复现，不把索取AI客户端环境信息设为继续开发前提，不要求设备业务输出。
- [ ] 安全实机验证打开复位、波特率/校验失败、占用/拔插、延迟open/close、API停止/重启、GUI接管及自动任务未误恢复；确认旧raw/logs保持分离、新投影不继承发布。
- [ ] 完整主窗口/桌面安装包、Windows/Linux Node>=22.12、长时间慢读/吞吐及内存上限验收。

后续效率层限定为内容无关的采集与交付：字节范围、时间/容量预算、准确续读、截断/丢失和来源元数据；大抓取文件或读取句柄需另定资源契约。撤回字段筛选、关键词检索和固定规则摘要建议，不增加内容预处理/解析；远程解码器启动仍是独立权限，不自动纳入。


## 16. 按用户澄清修正的下一轮计划：通用串口接入与凭据易用性（拟议）

本节替代上一版设备就绪/启动标志路线。串口可能接入任何设备，COM8不代表固定固件或协议；要求用户提供启动规则、让工具判断ready或把服务器AI环境资料作为前提，均超出通用工具职责。P0-A已落到本次源码，其余未勾选条目仍待实现/验证；旧交付包不变。

### 16.1 职责和既有能力

| 范围 | 当前已有 | 后续边界 |
| --- | --- | --- |
| 原样采集与续读 | raw字节、显式编码text、serial_capture有界聚合、nextCursor、缺口与来源检查 | 不解释内容，不新增筛选/摘要/解析；完善范围和续读元数据，不能静默丢弃数据 |
| 串口管理 | 固定获批端口的open/close/configure、租约与可查询operation | 只报告端口/参数/操作状态，不推断设备启动或业务状态，不按内容自动重试 |
| A端凭据 | tokenEnv/tokenFile二选一，credentials set终端/管道保存，普通CLI --token-stdin临时使用 | 已实现并完成本地回归；不绑定AI产品，不把模拟/Windows结果当Linux/Node>=22.12验收 |
| 既有可选功能 | 独立批准的logs投影、显式wait-for/exchange | 保持既有契约，不默认调用、不要求设备规则、不新增业务语义或远程解码权限 |

### 16.2 建议实施顺序

1. **P0-A：终端输入和本地凭据文件（源码已实现）。** 初版credentials set要求显式target/tokenFile，独立--settoken为离线别名；用户实际反馈首次体验失败后已由16.5的自动setup替代。显式credentials set仍兼容离线新建；普通CLI --token-stdin临时使用不落盘。
   - MCP启动读取tokenFile或tokenEnv，禁止--token-stdin/运行中提示；stdout仅协议。管道输入读至EOF、最多4096字节单行令牌；交互输入回车提交、可退格/Ctrl+C，恢复原终端模式。
   - tokenFile相对targets.json目录，JSON version/target/serviceId/token绑定，最多16KiB，无回退/搜索。set不联网、不覆盖；空文件先限制权限再写入，失败保留用于人工检查，不自动删除/改宽权限。POSIX当前uid且无group/other访问，Windows使用自带PowerShell当前用户受保护ACL；链接/多硬链接拒绝。
   - 初次凭据增量新增8项测试，相关29/29、全量1058/1058通过；本次settoken另增2项，含缺参/冲突/重复/错误不泄密及解包参数设置→文件MCP，全量1060/1060通过，均零失败/取消/跳过。Windows真实ACL与真实PTY隐藏输入/取消(130)已验；只用合成令牌，无真实凭据入代码/输出/包。本地仍Windows/Node20.16.0，POSIX分支、Node>=22.12和实际AI互通不宣称已验。
2. **P0-B：内容无关的采集完整性和管理状态。** 复用现有capture/历史/operation，清楚返回来源、会话、字节范围、接收时刻、结束原因、截断/缺口、nextCursor，以及管理后的连接/参数/自动发送暂停状态。
   - 开串口回执前的数据仍按普通历史处理；需要早期数据时从明确的保留范围读取，并如实报告范围和缺口。earliest只表示仍保留的最早位置，不能声称从设备启动起完整。无需新增启动标志或就绪检查点契约。
   - 原始字节保持原样；text只按调用方指定编码呈现，不因行、关键词、协议字段或推测的重要性丢弃、重写、归类数据。预算截断必须可见且能续读；raw/text/logs游标仍分离。
3. **P0-C：通用可靠性回归与新包验收。** 用不依赖设备协议的模拟字节流验证分页、续读、二进制/无换行、输出预算和故障；实机只验证获准的串口管理与数据交付，不要求特定内容或启动结果。支持的Node版本与平台仍属软件兼容性验证，不是向用户索取AI运行环境或阻塞开发的理由。

设备登记、命令白名单、多主体scope等不作为本轮新增前提；今后有明确需求再单独定义。不用隐藏客户端工具代替B端鉴权，当前read/control/write/manage权限和未知结果不重放规则保持。

### 16.3 通用验收与交付

```text
AI端终端配置凭据（本次使用或显式保存文件）
  → 显式选择target并核对服务/实例
  → 查询状态，按授权管理串口或直接采集
  → 原样返回有界数据、范围、nextCursor和操作状态
  → 调用方AI自行理解内容并决定下一步
```

- [x] 终端临时输入和本地文件持久化实现；凭据错误/缺失、文件边界、目标/服务隔离与输出不泄密本地回归通过；POSIX与目标运行时单独验收。
- [x] CLI/MCP共用凭据加载；MCP不交互读凭据、不污染协议通道，文件启动的真实stdio子进程及解包测试通过，不等于实际AI客户端验收。
- [ ] 任意字节、二进制、无换行、编码边界、零输出和持续输出均可采集；不要求启动规则，不自动解析/筛选或判断设备状态。
- [ ] 覆盖分页/预算/保留淘汰/旧会话/实例变化，数据不重复或静默跳过，返回的续读位置与已交付范围一致。
- [ ] 断隧道、管理回执丢失和取消按原请求查询结果；不自动重放、重连、回滚或恢复自动发送。
- [ ] 新增独立st平台包交付与服务器实际运行验收分开；已有三个源码归档及SHA文件保持不变，不覆盖旧包。

### 16.4 独立可执行文件（本次新增）

- 用户要求目标机不安装Node。新增 `scripts/package-st.js` / `dist:st`，固定官方Node v22.24.0与postject1.0.0-alpha.6，将10个纯客户端模块打入SEA，生成Linux/Windows x64单文件。禁止动态/外部依赖，关闭snapshot/codeCache和运行参数环境扩展；不包含B、串口原生模块、解码器、真实配置/凭据/日志。
- 两平台归档附许可证、配置模板、独立用法、BUILD精确来源和FILES/外部SHA256；Linux归档显式0755，不沿用Windows权限。构建只写全新工作区目录，输入固定官方hash。
- CLI/MCP、`credentials set` 与 `--settoken TOKEN` 参数不改变，帮助按源码/SEA显示启动方式。独立版运行不需要Node，SSH/B应用/OS运行库仍需自行准备；Windows凭据仍用系统PowerShell。
- 验证包含bundle离源启动、tar权限和通过ST_EXECUTABLE显式指定真实产物的无Node PATH/凭据/CLI/MCP模拟API检查；不把构建或源码回归视为Linux运行/真实AI验收。详情见[st独立版说明](REMOTE_AGENT_STANDALONE.md)。
- 本地证据：官方Node22.24.0全量1062/1062通过（零失败/取消/跳过）；Windows候选exe在仅复制二进制的独立目录、PATH无Node/外部模块条件下真实CLI/凭据/MCP模拟API测试3/3通过。Linux只验证ELF64 x86_64、动态加载器、完整SEA note、0755及文件/归档校验，未执行；postject节名/签名警告保留，不宣称代码签名、Linux/实机AI验收。旧三归档及SHA文件核对不变。

### 16.5 首次配置体验修正

- 用户在Linux执行旧st命令已到达JS参数/配置校验阶段，但旧流程要求手建targets.json、切换tokenEnv/tokenFile及预防文件冲突，属于工具缺陷；不继续让用户手改文件补救。该反馈证明旧Linux二进制能启动，不等于全部Linux/凭据/MCP验收。
- 新增setup，TTY直接st进入引导；独立--settoken也在线初始化/迁移/轮换。自动默认当前targets.json、首lab和回环17322，隐藏输入并验证API，首次身份显示核对或非交互--service-id；旧钉住身份不静默改变。
- 自动生成私密随机凭据文件、备份旧配置并原子激活，只改变选定target；旧tokenEnv/误填引用/模板及旧空凭据不再要求手工修复。旧凭据不覆盖/删除，多目标不猜测或切默认，MCP仍显式target且协议输入不交互。
- 保留显式credentials set的离线新建兼容路径；文档将setup前置为主流程。新增7项setup测试覆盖无配置一条settoken→check、旧模板/混填/空文件迁移、重复设置/备份、多目标默认、身份/认证/取消/并发变更/链接/不安全地址和错误不泄密。Node22源码全量1069/1069通过；真实PTY隐藏输入→核对身份y→保存通过，Ctrl+C退出130恢复终端。打包名增加setup.1区分旧包且不覆盖。
- setup.1候选Windows独立exe启用后的全量1070/1070通过（零失败/取消/跳过）：从空目录一条settoken自动配置、默认check、重复设置、MCP会话/审计/logs/capture；仅复制exe，PATH/NODE_PATH不含Node/源码/外部模块，并验证NODE_OPTIONS不注入模块。两平台归档七文件allowlist、源码/内部/外部SHA256、Linux0755、ELF64完整SEA note/加载器和PE x64静态检查通过；历史三个源码包及两个独立包/校验不变。Linux尚未执行，不构成真实设备/实际AI客户端验收。最终归档提取后的验证与校验值随新版另附VALIDATION交付。

### 16.6 CLI有界紧凑采集与来源范围

- 基于用户旧Linux独立st实测反馈：读取/持续观测成功，但逐页NDJSON包装与外部timeout迫使AI手写拼页。保留该旧包运行证据，不扩张为新包/MCP/故障恢复验收。
- 新增CLI capture，显式session/instance、支持duration-ms、start/cursor、raw/text或获批logs预算，复用MCP共用capture-client；不改B API、不增加依赖或配置。单JSON合并正文，到期正常退出0；容量/页/输出预算提前结束须看stopReason/hasMore/nextCursor。
- 共用data.sourceRange为本次新消费raw/text字节的十进制左闭右开范围，页内/跨页验证连续；空采样/logs为null，不伪造设备时间或行数。text可能包含原cursor缓存字符，不与字符数等同。预算拒绝页不推进范围/游标；错误不伪装成功部分结果。
- 保留NDJSON、raw字节及logs授权，不增加关键词/行解析/筛选/摘要/ready判断。已有targets与凭据直接复用，无需再次setup。独立包版本0.1.2-capture.1，保留setup能力；所有历史包/校验不覆盖。
- 新增CLI真实子进程测试覆盖正常采样/续读/空输出到期/会话结束/raw/logs/错误参数/身份/游标/缺口/网络，合成测试覆盖取消、跨页UTF8、控制字符、大整数范围与预算回退。相关27/27、官方Node22源码全量1075/1075通过；启用候选Windows独立exe全量1076/1076通过，均零失败/取消/跳过。无Node PATH/源码/外部模块下capture范围/续读/正常到期及原setup/MCP通过；两平台来源/归档/SEA/架构/0755/许可静态核验及六文档/语法检查通过，历史7归档及校验不变。最终包提取后的验证另附VALIDATION；新Linux仅静态，未新增实机/实际AI验收。

### 16.7 CLI持续原文本输出

- 按用户要求新增output follow --format text，隐含text/utf8，保留明确session、原start/cursor及编码，默认新输出。不改B端点或MCP；直接连续写服务解码text，无JSON/时间戳/前缀/额外换行，不解析/筛选/去重。跨页UTF8/GBK由原游标解码，保留CR/LF/ANSI/NUL/无换行提示符；不是二进制透传或屏幕/全双工终端。
- text仅follow可用，与json/raw冲突，start/cursor互斥；输出有控制序列风险，文档要求可信来源或明确重定向。只读、不转发键盘、不申请控制/隐式开关串口；Ctrl+C本地取消130，不发串口0x03。错误在stderr，先前正文不撤回；机器元数据/游标仍用NDJSON/capture。
- follow两种格式共用逐页Writable回调背压，等待最终页写完；输出关闭/错误中断在途HTTP，取消可中断待写入，清理监听并保护异步写错误。不无限缓冲、不重连/跳缺口，慢消费者仍受B有限历史约束。原NDJSON响应封装与raw默认保持。
- 新增10项follow回归，覆盖实时到达/默认now/历史/游标/单字节跨页UTF8与GBK、控制字符、不读stdin、NDJSON、空闲/结束、冲突参数、慢输出/取消/真实关闭管道EPIPE、网络/缺口/实例变更；源码包隔离解包及真实独立exe均补原文本精确输出检查。相关43/43通过；官方Node22.24.0规范脚本源码全量1085/1085、启用Windows候选独立exe全量1086/1086通过，零失败/取消/跳过。
- Windows真实PTY以候选exe观察合成数据，中文/CRLF/无换行提示符持续直出，Ctrl+C stderr CANCELLED、退出130，随后check显示原会话connected=true。两平台七文件/架构/SEA/来源/许可/0755静态核对及六文档/JS检查通过，历史9归档/校验不变。新版0.1.2-text.1另目录交付，复用旧配置和凭据；最终归档提取后测试与hash另附VALIDATION。Linux产物未执行，不扩张为真实设备/实际AI/吞吐验收。
