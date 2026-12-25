# 远程 Agent 接入开发计划：SSH + API + CLI/MCP

状态：API/CLI读写、租约、基础可恢复交互、Node便携分发及S7A本地stdio MCP基础实现已具备。用户报告真实反向SSH只读及持续观测通过；S2连接/RX核心边界已提取，生命周期与GUI实机整体验收、MCP实际Agent互通、写入/故障实机验收、原生CLI仍待完成。实际命令见[使用说明](REMOTE_AGENT_USAGE.md)。

### 当前进度

- 已实现：SerialHistory、有界raw/text、鉴权回环API、本地启停/分组授权/凭据加密撤销、多目标CLI及身份核对，SerialControl统一发送与OperationService恢复。
- 本次S2增量：DecoderSource统一跟踪正在停止的解码进程；故障回退后保留退出等待，finish及同组重连不会越过旧进程收尾。优雅close失败后强制停止；停止失败明确拒绝finish/切换，由核心原错误通道报告，不误报completed。物理断开仍立即结束原始历史和租约，其他组独立运行。
- 自动化：全量960项通过，0失败/取消/跳过。新增14项停止生命周期测试，相关63项通过；覆盖回退/预加载失败/close失败、并发dispose、停止拒绝、切换中已就绪候选的退出等待、同组重连及其他组/旧历史隔离，含真实本地Python JSONL进程close事件。既有RX分发、来源、run轮换、时间/HEX/过滤/日志、MCP及包测试继续通过。本机Windows/Node20.16.0，Node>=22.12与实际Agent客户端尚未在本机验收。
- 用户实机证据：Linux服务器A经反向SSH认证/核身份并读取B的COM8（921600）实际日志，随后持续观测验证通过。未提供Node版本、时长/吞吐测量；控制/写入及隧道故障未实测。
- 阶段差异：共享令牌非多主体ACL；S2核心RX分发已独立于显示批处理，GUI/日志适配仍在main。稳定投影事件/网络logs、原生免运行时CLI与整体验收仍待办。不把基础MCP和用户只读观测等同M2/M3整体验收。
- 下一步：实际Agent客户端stdio互通、受控写入/接管与SSH故障验收；继续S2边界和平台/桌面安装包验证。
- CLI分发：已交付含MCP的tar.gz、启动器/模板/快速开始/来源及SHA256；纯Node>=22.12，无npm install和Electron，未捆绑Node。本轮仅改B侧解码收尾，无需更新A侧CLI包。

## 1. 目标、范围和文档职责

首版让 A 机 Agent 经 SSH 访问 B 机 SerialTerminal：读取已有串口会话、获取写控制权、发送并等待响应、断线后查询结果。A 的 CLI 支持配置多个目标，MCP 首版每个进程固定一个目标。

- [远程 API 设计](REMOTE_AGENT_API_DESIGN.md)：架构、部署与接口语义。
- [共用数据契约](SERIAL_DATA_CONTRACT.md)：原始 RX、字符视图、日志投影与权限边界。
- [解码功能使用说明](LOG_CODEC_USAGE.md)：已实现的解码能力及已验证范围。
- 本文：工作拆分、依赖、实施顺序、交付物与验收门槛。契约变更同时更新对应设计文档，不在多份文档维护不同接口定义。

首版约束：B 的 GUI 运行，API 仅回环监听，SSH 隧道由用户或既有进程管理器维护；默认附着 GUI 已打开的授权会话。CLI 与桌面应用是独立程序，共享客户端契约；A 不要求安装 Electron、serialport、node-pty、Python 或 ELF 资源。

首版不做网络扫描、自动选设备、自动配置 SSH/防火墙、公网中继、远程脚本或 ELF 管理。远程建连/关闭管理接口默认后置；HTTPS/WSS 直连、远程 HTTP MCP、后台服务和日志字段等待按需另立任务。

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

各阶段完成后记录代码版本、命令、测试结果及未验证项，再推进下一依赖阶段。不预估工期，不在本计划预先勾选完成状态。

## 3. 多目标与身份模型

### 3.1 目标分层

```mermaid
flowchart LR
    Client["A：CLI / 固定目标 MCP"] --> T1["target lab-a<br/>127.0.0.1:17322"]
    Client --> T2["target lab-b<br/>127.0.0.1:17323"]
    T1 -->|"SSH 隧道一"| A["B1：serviceId terminal-a"]
    T2 -->|"SSH 隧道二"| B["B2：serviceId terminal-b"]
    A --> AS["sessionId → COM3"]
    B --> BS["sessionId → COM3"]
```

| 标识 | 定义 | 变更行为 |
| --- | --- | --- |
| target | A 本地配置别名，指向 endpoint、凭据引用和预期 serviceId | 只是客户端路由名，重命名不改变服务身份 |
| SSH 主机密钥 | SSH 层核对 B 主机身份 | 异常需调查，不能自动忽略 |
| serviceId | B 本地服务配置首次创建时生成并持久保存的随机标识 | 普通重启不变；重置配置/克隆环境需显式处理身份 |
| serverInstanceId | 服务本次运行身份 | 每次启动变化，原内存历史与去重保证不能沿用 |
| sessionId | 某次物理连接身份 | 重连生成新值，即使端口仍叫 COM3 |
| leaseId / operationId / cursor | 会话控制、执行和读取状态 | 客户端缓存绑定 target、serviceId、实例及适用会话，不跨目标复用 |

serviceId 是错误路由检查，不能代替加密身份认证。复制 B 的配置可能复制 serviceId；克隆部署应重新生成身份。多个本地别名可以指向同一服务，不能据别名不同推断为两台设备。

### 3.2 配置与选择规则

以下为拟议配置；凭据引用的实际存储格式在 S1 选择，不在普通 JSON 保存真实令牌：

```json
{
  "targets": {
    "lab-a": {
      "endpoint": "http://127.0.0.1:17322/api/v1",
      "expectedServiceId": "terminal-a",
      "credentialRef": "serialterminal/lab-a"
    },
    "lab-b": {
      "endpoint": "http://127.0.0.1:17323/api/v1",
      "expectedServiceId": "terminal-b",
      "credentialRef": "serialterminal/lab-b"
    }
  }
}
```

- CLI 使用 `--target`，无参数时只允许用户显式设置的 defaultTarget；没有默认值就报 TARGET_REQUIRED，不根据目标数量或最近一次使用推断。
- 显式 endpoint 模式与 target 模式互斥；临时 endpoint 也必须具备独立凭据和预期服务身份，不能继承另一个目标的令牌。
- 首次登记由人核对 SSH 主机与 capabilities 返回的服务身份。非交互 Agent 不能自动信任陌生 serviceId。
- 后续每次客户端建立连接/恢复时检查 serviceId 和 serverInstanceId；服务身份不符停止操作，尤其不能自动重新申请控制权。
- API 每个响应 meta 包含 serviceId、serverInstanceId；客户端核对来源，CLI/MCP 再附加本地 target。target 不是服务端认证参数。
- 编辑 endpoint/expectedServiceId/凭据绑定时，废弃该目标的运行缓存；不把已执行操作迁移到新目标。
- 凭据按目标读取，HTTP 客户端不跟随携带认证的跨地址重定向；无论只读还是变更均不把请求转交另一服务。
- MCP 首版启动时固定 `--target lab-a`，工具调用中不接受任意 URL。多个目标可配置多个 MCP 服务项。

拟议命令：

```sh
st targets list --json
st targets inspect --target lab-a --json
st --target lab-a sessions list --json
st --target lab-b output read --session sess-b --start earliest --view text --encoding utf8 --json
st --target lab-a mcp serve --stdio
```

`targets inspect` 核对网络与身份，不授予新信任、不自动修改配置。target 增删/默认值设置是 A 本地配置操作，与 B 串口控制分开。详细命令名在 S1 固定。

## 4. S1：收敛范围与契约（P0）

依赖：无。交付：可实施 schema、状态机与测试用例表；不先引入网络服务。

- [ ] 明确 raw/text 首版必需，logs 可选；GUI 打开串口，远程 manage 后置。
- [ ] 固定 serviceId 持久范围、实例/连接代次、旧会话只读保留与失效规则。
- [ ] 定义 target 配置、选择优先级、身份登记与变更行为、凭据引用存储、错误码和 JSON 来源封装。
- [ ] 固定 API schema、限额、operation 状态、租约规则、去重与结果保留保证。
- [ ] 决定旧去重记录消失时的保守处理；未能确认记录仍保留时不重新 POST 变更。必要时增加只读 requestId 查询入口，先更新设计契约，不能擅自假设已有该端点。
- [ ] 决定 Node runtime、CLI 发布方式、真实 MCP 客户端和兼容 SDK/协议版本；不以文档中的协议版本代替互通验证。
- [ ] 列出已有内部解码事件与未来共享投影字段映射，不直接冻结当前 IPC 为 API。

验收门槛：正常读取/交互、跨目标误连、服务重启、串口重连、超时、接管、部分写入均有明确结果；没有把“写入成功”定义为设备业务成功。

## 5. S2：共享会话服务与接收 journal（P0）

依赖：S1。交付：GUI IPC 使用的串口核心、统一接收记录与对外身份映射。

- [x] 小步提取连接、清理、写入仲裁与RX事件分发，核心不依赖mainWindow。SerialSessionService持有连接和原SerialControl，并统一历史/decoder分发；main保留IPC载荷适配、日志文件和GUI批处理。
- [x] 继续复用SerialPortClaimTable和发送codec；SerialSessionService持有唯一物理端口与原SerialControl，无第二个端口持有者。
- [x] 在解码、显示和丢弃策略之前统一记录seq、绝对偏移、receivedAt，并将来源回执传入解码，保留跨包首字节时间和sourceSeqRange。
- [x] 内部精确计数与对外十进制字符串映射；插件run内number偏移独立。默认在Number.MAX_SAFE_INTEGER-maxFeedBytes预算后、继续feed前同配置换run，旧run先finish完整提交，新run从0开始；失败明确回退，不发送不精确offset。
- [x] 核心先记录原始历史和来源回执，再分发给现有DecoderSource及本地raw显示/图表适配；OperationService等待器观察同一历史。显示清空/延迟/窗口缺失不删除历史或触发重解码。
- [ ] 将RX ended、解码drain、projection completed与旧连接历史生命周期分开。物理close立即撤销租约/结束原始历史，同组重连等待旧decoderDrain；现已补故障回退/预加载/close路径的进程退出等待，停止失败拒绝收尾并报告。稳定投影完成/保留状态仍待S7B。
- [ ] 保留现有 GUI 解码、日志保存、HEX、过滤、自动触发的行为；界面清屏不删除源历史。

验收门槛：相关回归通过；多组不串流；解码失败不使原始历史断流；插件及 GUI 慢处理不阻塞真实 RX。

复用边界：DecoderSource.retained 用于未提交输入与故障回退，release 会释放已提交数据，不能充当 API journal；electron-service 的 renderer ack 也不是远程确认或持久化。

## 6. S3：有界历史与字符读取（P1）

依赖：S2。交付：不依赖 HTTP 的可测试读取服务。

- [ ] 实现每会话/全局字节、记录数及元数据预算，raw 历史淘汰可观察。
- [ ] 实现 now/earliest/cursor、分页、有界长轮询、取消与空页。
- [ ] 实现 UTF-8/ASCII/GBK 增量字符视图、跨请求残留/检查点及无换行提示符。
- [ ] 实现 HISTORY_GAP、decoderReset、错误实例/会话/视图游标拒绝；分页不拆坏字符。
- [ ] 保留已结束会话的有限历史，原授权仍有效时只读收尾；淘汰后返回明确错误。
- [ ] 多读者各持游标，不消费彼此数据，不无限 pin 住缓冲。

验收门槛：分块和分页边界下原始字节一致、字符正确、不漏不重；GUI 清屏/codec 切换不影响 raw 游标；会话重连与旧历史访问分开。

## 7. S4：只读 API、多目标 CLI 与 SSH（P1 / M1）

依赖：S3。交付：A 可操作的只读客户端与 B 的可控 API 开关。

- [ ] 回环 HTTP 服务、capabilities、授权范围内的 sessions/get/output；凭据、设备 ACL、Host/Origin 和资源限额。
- [ ] API 响应附带 serviceId/实例；启动或配置故障不能静默回落为网络全接口监听。
- [ ] 建立 CLI/MCP 共用客户端：schema 校验、超时/取消、身份核对、错误映射；不传递任意 IPC 或本地文件路径。
- [ ] CLI 提供 target 登记/列举/检查、显式默认值、会话列举、JSON 读取和 NDJSON follow；每个结果有目标及实际来源。
- [ ] endpoint/凭据不得跨 target 泄漏；跨地址重定向拒绝；目标修改后旧缓存失效。
- [ ] GUI 显示监听与授权状态；提供启停，禁用远程服务不关闭本地串口或解码。
- [ ] 文档提供 lab-a/lab-b 两条不同本地端口的 SSH 示例和 Host 允许列表配置；隧道建立后认证探测 API。

验收门槛：至少两个服务同时在线、都具有同名端口；显式 target 路由正确。交换隧道目标、错误 serviceId、未设 target、凭据错用均明确失败；服务重启仅改变实例，不自动接受服务身份变化。

M1 演示：不安装 A 侧 Electron/串口模块，读取两台 B 的 raw/text；SSH 重连后同实例/会话补读，旧会话可收尾，缺口明确。

## 8. S5：租约与统一发送仲裁（P2）

依赖：M1。交付：所有写路径共享的权限与控制状态机，先不放开任意远程写。

- [ ] local/remote 控制、主体绑定、TTL、续租、释放、fencing 和失联回收。
- [ ] 终端逐键/粘贴、输入框、快捷、周期和自动触发全部进入相同写仲裁。
- [ ] 在入队及实际提交前同时校验目标服务上下文、sessionId 和 lease；连接更替拒绝迟到请求。
- [ ] 远程控制期间拒绝本地写并暂停自动发送；租约结束后自动任务保持暂停。
- [ ] GUI 显示控制者与剩余租约，人工收回；记录控制变化与拒绝原因。
- [ ] 断连立即失效，不因旧解码器 drain 延长租约。

验收门槛：两个 Agent 竞争仅一个获得控制；人工接管、到期、旧租约、新会话后都不能继续提交；所有入口均覆盖，不存在绕过路径。

## 9. S6：operation、发送等待与恢复（P2 / M2）

依赖：S5。交付：API/CLI 受控交互，不把网络请求寿命当设备操作寿命。

- [ ] 实现 accepted/running/终态、writeStage、查询、取消与有界结果保存。
- [ ] 实现 write、wait-for、exchange，先注册匹配与起始位置，再提交写入；首版字面量 text/bytesHex。
- [ ] 单会话变更串行，BUSY 明确；跨包响应、快响应、超时、输出预算和租约续期。
- [ ] 主体/实例/requestId 去重，同键同载荷返回原操作，同键异载荷冲突；限额满时不提前淘汰保证期内记录后再允许重发。
- [ ] 写回调、drain 与设备响应独立；部分写入和连接中断如实报告 executionUnknown/indeterminate。
- [ ] 隧道断开不自动重发；恢复先核对 target/serviceId、实例、会话，查询原操作后补读。
- [ ] 旧连接结束后仍允许查询已存在操作结果及保留历史；不在旧连接新建写入、租约或等待器。已终结 operation 不被 drain 复活。
- [ ] Ctrl+C 只尽力取消客户端操作/释放租约，不隐式向串口发送 0x03。
- [ ] 审计来源、控制、请求和写入证据，令牌不入日志，载荷默认只留长度/摘要。

验收门槛：POST 返回丢失、查询返回丢失、去重到期、服务崩溃、部分写入、写后断连都有覆盖；不承诺 exactly-once，不以超时自动补发。M2 演示完成获取控制→exchange→查询→释放及人工接管。

## 10. S7A：MCP 接入（P3）

依赖：M2。交付：本地 stdio MCP 适配器。

- [x] 启动参数固定target，capabilities/身份检查后仅暴露实际支持且授权的工具；工具操作仍逐组受B校验。
- [x] 复用API客户端与操作模型，不另做串口、SSH、去重或解码逻辑。
- [x] 固定schema、结构化结果、业务错误、取消、消息/并发/输出预算、operation查询及等待期间续租。
- [x] stdout仅协议，错误写stderr；工具结果带目标及服务身份，设备输出标注为外部数据。
- [x] 多目标采用多个MCP配置项，分别锁定target；工具不接收任意endpoint。

验收门槛（未通过）：实际Agent客户端尚未选定并完成互通。本次按官方2025-06-18 schema实现Node内置依赖适配器，协议/子进程测试不代替实际Agent读取、控制、exchange、取消、重启恢复与错误目标拒绝。

## 11. S7B：可选 logs 发布（L1）

依赖：S2–S4 及已有本地解码；可与 S5–S7A 分开推进。交付：复用 GUI 投影的只读日志能力。

- [ ] 内部 raw/records/diagnostic/boundary 转为约定事件，补齐来源索引、origin/sourceLocation、projection/run 与状态；不直接转发 wire/IPC。
- [ ] 每来源每配置一份解码，多个 GUI/API 观察者复用；GET 不启动、安装或改选脚本。
- [ ] 独立投影历史和事件预算；logs 游标绑定 projection 与脱敏策略，maxEvents/maxResultBytes 双限制，超大事件明确失败。
- [ ] 投影切换、故障回退、旧 session drain 与 completed 可观察；raw/text 保持自身语义。
- [ ] B 本地明确授权发布；白名单字段、源码路径处理和资源摘要，禁发启动命令、ELF 路径及 stderr。
- [ ] firmwareMatch unknown 不能因 ELF 可加载而升级为匹配已验证。
- [ ] CLI/MCP 只扩展读取，不把 waitFor.text 偷换为解码日志匹配；日志字段等待后置。

验收门槛：GUI/API 同源字段一致；一帧多记录分页稳定；晚到解码、原始/投影分别淘汰、无权发布和路径泄漏检查通过。L1 不能借用既有 Pigweed 样例结果代替 API 验证。

## 12. S8：联调、分发与交付（P3 / M3）

依赖：S7A；若交付 L1，还需其独立证据。

- [ ] 自动化：契约、状态机、历史分页、权限、双目标与错误注入；相关改动执行 `npm test`，记录实际结果。
- [ ] 测试的临时文件/日志/配置放入工作区隔离目录，避免污染真实用户配置；不借冒烟启动覆盖原串口连接。
- [ ] 两台真实主机加实际串口设备：SSH 中断、拔插、人工接管、休眠/唤醒、实例重启及高吞吐慢读。
- [ ] 多目标测试至少两个不同服务；双机环境可另用隔离模拟服务补足路由用例，但模拟不冒充真实多主机验收。
- [ ] 分发桌面端与独立 CLI；CLI 安装无需 Electron/串口原生依赖。验证支持的 Node runtime 与 Windows/Linux 目标平台，未测平台明确标注。
- [ ] 安装包验证 B 的 API 生命周期、现有 Python/解码资源和 GUI 收尾；只读及受控路径分别回归。
- [ ] 提供快速开始：B 启用 API→打开串口→A 建 SSH→登记 target/身份→CLI 观察→MCP 配置→控制与接管。
- [ ] 提供故障指南：SSH/本地监听/API 不可达的区分、Host 拒绝、身份不符、HISTORY_GAP、租约冲突、结果未知。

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

每个实施提交应能回滚并说明对既有 GUI/解码行为的影响。API 默认关闭，只读先交付；S5/S6 验证完成前不对外启用写权限。不以“文档已补齐”或“单机 mock 通过”勾选真实双机交付。

## 14. 下一步起点

代码起点：SerialControl 统一发送，OperationService 维护有界操作与requestId索引，API/CLI支持write/wait-for/exchange/get/find/cancel；B必须另勾writeGroups才可发送。

接续：本地stdio MCP基础代码已完成，实际Agent互通仍待验收。S2已补共享RX来源、BigInt绝对范围、自动run轮换、独立连接核心及核心RX分发；后续核验生命周期/GUI整合与资源预算，稳定投影/有界logs历史及脱敏另按S7B实施。插件解析状态不跨run迁移。S6需真实硬件写入/接管/隧道故障验收。用户已完成服务器反向SSH只读与持续观测，原生免运行时CLI及完整平台/安装包验收未完成。同实例内存去重不保证exactly-once或崩溃恢复，不等同M2/M3完成。
