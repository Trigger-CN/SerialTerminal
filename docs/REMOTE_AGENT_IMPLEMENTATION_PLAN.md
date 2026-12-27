# 远程 Agent 接入开发计划：SSH + API + CLI/MCP

状态核对基线：`4c33cf9` 后的管理/便捷采样增量。已实现API/MCP固定获批端口的打开/关闭/参数重配与GUI同步，以及MCP serial_capture紧凑有界采样；原有CLI、审计、逐投影logs保持。用户真实反向SSH raw/text持续观测通过；管理、写控、实际Agent、L1与目标平台仍须单独验收，操作见[使用说明第13节](REMOTE_AGENT_USAGE.md#13-mcp-串口管理与低门槛日志抓取)。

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
| S9 管理/采样 | 独立manage批准、固定组端口发现/开关/重配、可恢复管理operation、GUI代次同步、MCP紧凑采样 | 模拟端口、真实stdio流程、隔离Electron本地授权/接管与截图、解包后采样 | 管理实机/复位/驱动、完整窗口、实际Agent与吞吐验收；无任意端口/解码管理 |
| S8 交付 | 独立 Node CLI/MCP 便携包、校验清单、快速开始/故障说明 | 解包隔离执行及包内容/离线链接测试；两个 CLI 包已交付 | Node >=22.12、目标平台、桌面安装包和真实 Agent 综合验收 |

- 本轮全量 **1050项通过，0失败/取消/跳过**；新增管理/采样/GUI路由23项，相关110项通过，覆盖真实stdio全流程、固定端口、状态/租约围栏、回执恢复、取消/迟到打开、drain等待、采样多页与整事件/输出预算。修正旧HTTP测试随机分配到fetch禁止端口造成的误报，改走Node HTTP后该套件连续20轮通过。解包后MCP采样通过；隔离Electron真实safeStorage/生产面板/CSS/管理中收回/默认撤销烟测与截图，不等于完整主窗口、硬件或实际Agent。
- 本地回归环境为 Windows/Node20.16.0，不代表已验证要求的 Node >=22.12 或 Linux。大数测试不代表自然累积至偏移上限的硬件运行。
- 用户实机证据：Linux 服务器 A 经反向 SSH 认证并核对身份，读取 B 的 COM8（921600）实际日志，随后确认持续观测通过。未记录 Node 版本、时长或吞吐量；不扩展为写控、故障或性能验收。
- 当前共享令牌的所有持有者属于同一授权主体，`controller` 只是显示标签。独立审计仅记录允许列表元数据，默认每 API 实例 4,096 项/2 MiB/10 分钟；只读查询不写事件，缺口明确报告 AUDIT_GAP。无磁盘持久化、跨重启归档或通用访问/安全日志；多主体 ACL 仍后置。
- 早前只读包及MCP包仍为开发版0.1.2，按BUILD.json/SHA256区分并保持不变。服务器AI测试包另命名为 `serialterminal-cli-0.1.2-ai-test.tar.gz`，包含后续审计、logs客户端、管理/采样和专用测试指南；最终交付哈希见下载说明。内部开发版号不变，不表示旧包自动获得新能力。

## 1. 目标、范围和文档职责

首版让 A 机 Agent 经 SSH 访问 B 机 SerialTerminal：读取已有串口会话、获取写控制权、发送并等待响应、断线后查询结果。A 的 CLI 支持配置多个目标，MCP 首版每个进程固定一个目标。

- [远程 API 设计](REMOTE_AGENT_API_DESIGN.md)：架构、部署与接口语义。
- [共用数据契约](SERIAL_DATA_CONTRACT.md)：原始 RX、字符视图、日志投影与权限边界。
- [解码功能使用说明](LOG_CODEC_USAGE.md)：已实现的解码能力及已验证范围。
- 本文：工作拆分、依赖、实施顺序、交付物与验收门槛。契约变更同时更新对应设计文档，不在多份文档维护不同接口定义。

首版约束：B 的 GUI 运行，API 仅回环监听，SSH 隧道由用户或既有进程管理器维护；默认附着 GUI 已打开的授权会话。CLI 与桌面应用是独立程序，共享客户端契约；A 不要求安装 Electron、serialport、node-pty、Python 或 ELF 资源。

不做网络扫描、自动选设备、自动SSH/防火墙、公网中继、远程脚本/ELF管理。应用户需求，远程串口管理从后置转为S9，限B本地批准的组与固定端口，管理不含解码配置或任意路径。HTTPS/WSS、远程HTTP MCP、后台服务和日志字段等待仍另立任务。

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
| serverInstanceId | API 本次启动身份 | 每次 API 启动变化；旧游标和网络去重/操作入口失效，仍连接的串口及其 raw 历史不因此重建 |
| sessionId | 某次物理连接身份 | 重连生成新值，即使端口仍叫 COM3 |
| leaseId / operationId / cursor | 会话控制、执行和读取状态 | 客户端缓存绑定 target、serviceId、实例及适用会话，不跨目标复用 |

serviceId 是错误路由检查，不能代替加密身份认证。复制 B 的配置可能复制 serviceId；克隆部署应重新生成身份。多个本地别名可以指向同一服务，不能据别名不同推断为两台设备。

### 3.2 配置与选择规则

当前配置由人手工编辑 `targets.json`，凭据只引用 A 的环境变量名；B 使用 safeStorage 保存令牌。普通 JSON 不保存真实令牌：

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
- 当前仅支持配置文件目标；临时 `--endpoint`、target 增删/登记命令与自动发现尚未实现。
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
3. **代码与扩展**：S9有限管理/采样已接入，应先验证实际Agent抓取效率、硬件开关/重配副作用与故障收尾；S7B继续补L1。tail/字段筛选/文件抓取、磁盘审计、多主体ACL、原生CLI、USB稳定映射及远程解码管理仍需独立契约，不默认扩展。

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
- [ ] 实际Agent执行发现→打开→启动日志采样→重配→重新采样→关闭，比较调用次数/上下文与误操作；记录目标Node、MCP客户端版本与包哈希。
- [ ] 安全实机验证打开复位、波特率/校验失败、占用/拔插、延迟open/close、API停止/重启、GUI接管及自动任务未误恢复；确认旧raw/logs保持分离、新投影不继承发布。
- [ ] 完整主窗口/桌面安装包、Windows/Linux Node>=22.12、长时间慢读/吞吐及内存上限验收。

后续效率层按实际Agent反馈确定：tail/检索/字段筛选、固定规则摘要、长抓取文件或读取句柄。必须明确覆盖范围、截断/丢失与来源，不把筛选结果或摘要冒充完整日志；远程解码器启动仍是另一项可执行代码权限。
