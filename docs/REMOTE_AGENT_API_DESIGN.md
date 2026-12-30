# SerialTerminal API + CLI/MCP 远程 Agent 接入设计

状态核对基线：`4c33cf9` 后的串口管理/便捷采样增量。现有回环API、CLI读写/日志/审计及stdio MCP之外，已加入独立本地批准的固定组端口管理与MCP serial_capture（详见[使用说明第13节](REMOTE_AGENT_USAGE.md#13-mcp-串口管理与低门槛日志抓取)）。管理不扩大TX或逐投影发布权限，客户端仍固定target/实例。用户已通过Linux反向SSH raw/text持续观测；管理、完整M1–M3/L1、实际Agent及目标平台验收仍待完成。

## 1. 目标与结论

让电脑 A 上的 AI Agent 使用电脑 B 已连接的串口设备，并让 B 上的人通过 SerialTerminal 同时观察输出、明确控制权、随时接管。

采用四层结构：

1. 串口会话服务：唯一持有物理串口，管理连接、原始字节、历史、写入队列和操作。
2. HTTP API：提供与界面无关、可版本化的串口能力。
3. CLI：供能运行命令的 Agent、脚本和人使用，输出稳定 JSON。
4. MCP stdio 适配器：复用 API 客户端，将同一能力包装为 Agent 工具。

首版部署选择 **B 的 Electron 主进程内 API + A 的 CLI/MCP + SSH 本地端口转发**。API 默认关闭，开启后只监听 B 的回环地址；GUI 必须运行。VPN 直连、远程 Streamable HTTP MCP 和独立后台服务属于后续阶段。

MCP 不替代 API，SSH 不替代应用权限。暂不做虚拟 COM 驱动、远程桌面自动化、任意 Electron IPC 转发、宿主机 Shell 执行、固件烧录和通用协议解析。

与日志解码的共用原始接收记录、结构化日志载荷、投影身份及权限边界见 `SERIAL_DATA_CONTRACT.md`；外部解码器协议与 ELF 资源加载见 `LOG_CODEC_EXTENSION_DESIGN.md`。raw/text 观察能力可先独立交付，logs 是 capabilities 声明的可选扩展；远程 API 不因此获得脚本执行或任意文件访问能力。

开发步骤、里程碑、多目标客户端与逐项验收见 [远程 Agent 接入开发计划](REMOTE_AGENT_IMPLEMENTATION_PLAN.md)。CLI 与桌面应用独立运行，共享 API 客户端契约；多目标由 A 的本地配置显式选择，详见第 4.1 节。

## 2. 当前项目证据与改造位置

以下按当前符号/模块核对，不依赖会随提交漂移的行号。

| 位置 | 当前职责 | 边界 |
| --- | --- | --- |
| `package.json` | Electron 28、serialport 13、xterm.js 6、iconv-lite、node-pty | A 的 CLI/MCP 只用 Node 内置模块，不带桌面/串口原生依赖 |
| `src/serial/serial-session-service.js` / `SerialSessionService` | 持有分组会话、连接/取消/清理、端口 claim 和 SerialControl | 核心不依赖 Electron/mainWindow/IPC；唯一物理端口持有者 |
| 同上 / RX 回调 | 校验连接代次，统一 receivedAt、history.push、decoder.push 和本地 onData | 解码与显示前建立原始来源；空/过期 RX 不分配记录 |
| `src/serial/serial-history.js` / `SerialHistory` | BigInt 序号/偏移、有界 raw/text、来源回执与游标 | 与显示桶、日志文件及插件恢复缓冲分别限额 |
| `src/serial/serial-control.js` / `SerialControl` | 唯一发送队列、控制代次、TTL 租约与接管 | 全部本地/远程发送共用；端口 claim 与控制租约分开 |
| `src/remote/operation-service.js` / `OperationService` | 有界操作、字面量等待、请求去重、结果查询/取消 | 操作快照不是独立审计 journal，不保证跨实例恢复 |
| `src/remote/audit-journal.js` / `AuditJournal` | 独立有界事件、单调保留期、分页及实例内检查点 | 只保存允许列表元数据；无磁盘持久化或跨实例恢复 |
| `main.js` / `serialService`、`queueSerialOutput` | 注入端口工厂，适配原始文件日志、吞吐历史、显示批处理及 IPC | 消费核心提供的时间/来源；不在显示队列重复编号或解码 |
| `src/serial/serial-port-claims.js`、`serial-codec.js` | 分组端口互斥及 Text/Hex/编码/换行校验 | 继续复用现有逻辑，不另开端口或第二套发送编码 |
| `src/log-codecs/decoder-source.js` / `projection-stream.js` / `projection-history.js` | 精确来源、run轮换/退出等待、版本1稳定事件及独立有界历史 | 生产流先入历史再通知本地订阅；ProjectionReader隔离本地与获准网络检查点 |
| `src/remote/api-server.js`、`electron-service.js`、`panel.js` | 回环HTTP、认证/组授权、投影批准及独立管理授权、safeStorage和GUI接管 | 默认关闭；manage只限本地固定端口，logs不继承重连；无脚本/Shell或任意IPC |
| `src/remote/management-service.js` / `capture-client.js` | B管理操作围栏/恢复；A有界聚合采样 | 管理复用唯一端口核心，capture只读且不隐式选来源/改变设备 |
| `src/remote/api-client.js`、`target-config.js`、`mcp-*.js`、`cli/st.js` | A 的目标配置、身份核对、CLI 和本地 stdio | 不管理 SSH，不自动选会话或重放未知变更 |
| `renderer.js` / `sendSerialRequest`、`serial-output-bytes` | 统一发送入口及既有显示/图表管线 | 远程历史不依赖焦点/活动页；高权限 renderer 不向网络开放 |

当前 renderer 仍使用 nodeIntegration=true、contextIsolation=false。网络只暴露允许列表 API；分组配置、过滤标签和 Shell 标签不直接开放。

## 3. 部署与运行边界

### 3.1 首版决策：SSH 安全通道 + HTTP API

当前推荐 B 的 Remote Agent 窗口建立到 A 的 SSH 反向隧道：使用 `ssh2` 请求 `forwardIn('127.0.0.1', 0)`，A 分配空闲端口后，B 显示实际端口、身份及无令牌的 st setup/check 命令。CLI/MCP 仍只连接 A 回环 API；不增加服务器守护进程、注册目录或自动发现。外部管理的正向/反向隧道保留为高级方式，见[使用说明](REMOTE_AGENT_USAGE.md#2-a建立-ssh-隧道)。raw/text读取支持有界长轮询，audit/logs当前为即时分页，操作采用POST接受与operation查询。

选择依据：

- SSH 复用成熟的加密、账号认证和主机身份校验，首版不用在应用内配置远程 TLS 服务。
- B 的应用入口保持回环监听，便于把工作集中在历史、控制权与操作可靠性。
- 隧道承载普通 TCP，不绑定某种应用协议；未来增加 SSE 或 WebSocket 时可继续使用。

SSH 与 WebSocket 不是同层替代关系：SSH 负责连接的安全传输，HTTP/WebSocket 负责应用消息。WebSocket 的双向推送不能代替鉴权、历史游标、租约或请求去重。

| 职责 | 首版选择 | 后续条件 |
| --- | --- | --- |
| 远程安全通道 | B 桌面管理的动态 SSH 反向转发；兼容外部手动隧道 | 有产品化直连需求时再评估 HTTPS/WSS、证书及网络入口 |
| 应用控制与结果恢复 | HTTP JSON API | 保留，供 CLI/MCP 共用 |
| 输出读取 | HTTP 长轮询 + cursor | 有持续推送需求时增加 SSE/WebSocket，仍需游标补读 |
| Agent 工具接入 | A 上本地 stdio MCP | 客户端有需求时增加远程 Streamable HTTP MCP |

自动方式要求 B 可访问 A 的 SSH 服务，账号已获准动态回环远程转发，B GUI/API 保持运行；手动本地转发则要求 A 可访问 B 的 SSH 服务。SSH 不可达、主机休眠和 NAT 路径不会自动解决；应用不内置公网中继，不创建账号或更改 SSH/防火墙策略。

### 3.2 逻辑结构

下图表示模块职责；SSH 只包裹跨电脑的 API 通信，MCP stdio 消息只在 A 本机流动。

```mermaid
flowchart LR
    subgraph A[电脑 A]
        Agent[AI Agent]
        CLI[st CLI]
        MCP[MCP stdio 适配器]
        Client[共享 API 客户端]
        Agent --> CLI
        Agent --> MCP
        CLI --> Client
        MCP --> Client
    end
    subgraph B[电脑 B]
        HTTP[回环 HTTP API]
        Service[串口会话服务]
        GUI[Electron GUI / IPC]
        Device[串口设备]
        HTTP --> Service
        GUI --> Service
        Service <--> Device
    end
    Client <-->|SSH 隧道| HTTP
```

### 3.3 实际连接与端口拓扑

```mermaid
flowchart LR
    subgraph HostA["服务器 A：Agent 所在主机"]
        Adapter["CLI / 固定目标 MCP"]
        RemotePort["回环动态端口 P<br/>127.0.0.1:P"]
        SSHD["已有 SSH 服务 / 用户账号"]
        Adapter -->|"HTTP JSON / 长轮询"| RemotePort
        RemotePort --> SSHD
    end
    subgraph HostB["电脑 B：串口所在主机"]
        Tunnel["Remote Agent SSH 管理器<br/>主机指纹 pin / 密码或私钥"]
        APIPort["回环 API<br/>127.0.0.1:17321"]
        Core["串口会话服务 / 唯一串口所有者"]
        Board["任意 COM / tty 设备"]
        Tunnel -->|"仅代理到当前 API"| APIPort
        APIPort -->|"令牌 / serviceId / 实例 / 本地授权"| Core
        Core <--> Board
    end
    Tunnel -->|"主动 SSH 登录 / 请求端口0"| SSHD
    SSHD -->|"返回动态分配的 P / 反向 TCP 通道"| Tunnel
```

每台 B 保持自己的本地 API 端口；同一 A 上的 SSH 服务自动分配不同端口，serviceId 确认目标服务，serverInstanceId 确认当前 API 运行。两种标识不能在隧道建立前分配 TCP 端口，target 只是 A 的可选别名。普通服务器用户共享 TCP 端口命名空间，回环端口不是每个用户私有；API bearer 认证和身份检查不能省略。

B 窗口生成：

```sh
./st setup --target 'lab' --endpoint 'http://127.0.0.1:实际分配端口/api/v1' --service-id '实际服务ID' && ./st --target 'lab' check --json
```

实际值由窗口填入；A 需已有 st，在预期账号及配置目录执行，按隐藏提示输入 API 令牌。命令不包含任何密码/令牌，setup 在线验证且拒绝静默替换已钉住的 serviceId。无远程 Shell、exec 或任意命令通道。

实现边界：

- 首连必须经本地主进程原生对话框明确批准，默认取消，并要求用户独立核对 A 的 SHA256 主机指纹。应用在 `userData/remote-ssh-hosts.json` 单独保存 pin，不修改 OpenSSH known_hosts；变化即阻断。损坏/超限指纹文件拒绝读取，不自动清空或重新信任。
- SSH 密码/私钥口令仅内存；输入在提交、认证切换和隐藏窗口后清除，不写普通配置、状态、命令或日志。只支持密码/私钥，不承诺 SSH agent、键盘交互/MFA 或跳板链。
- 只请求 `127.0.0.1:0` 的反向监听，只接受该分配端口、回环来源的通道，并代理到启用时的固定本地 API；最多16条活动/待连接通道，socket空闲65秒关闭。SSH keepalive每15秒、最多3次未答复，连接/确认总超时90秒，无自动重连。服务端应允许该账号的动态回环远程转发；应用不提升或修改账号权限。
- `api.allowForwardedPort(P)` 只在 API 运行时增加 `127.0.0.1:P` / `localhost:P` 的精确 Host 允许项；断线/失败/停止撤销该隧道新加项，保留 API 自身及外部手动端口。不放宽 Origin/bearer/身份/权限检查，不使用通配 Host。
- 关闭窗口只清除凭据输入/停止轮询，隧道保活；显式断开、停用 API 或退出应用会停隧道、关闭代理连接并清空可复制的旧端点/命令。关闭期间拒绝新启用/连接。
- 重连可能分配新端口；重新复制 setup/check 更新同一 target，重启已有 MCP，先核对实例和会话，再按权限申请新租约。网络恢复不触发串口重开、自动发送或未知请求重放。
- 外部手动隧道仍可使用 `-L` 或 `-R`，其固定端口须匹配 B 的“手动 SSH 转发端口（高级）”，且多台 B 的固定端口须人工避让；自动方式无需填写该字段。

### 3.4 启动、校验与附着流程

```mermaid
flowchart TD
    Begin["B 启动 SerialTerminal"] --> Enable["启用回环 API<br/>授权设备与主体权限"]
    Enable --> DeviceReady["在 GUI 打开目标串口<br/>生成 sessionId"]
    DeviceReady --> Tunnel["B 窗口填写 A 账号 / 核对主机指纹<br/>请求动态反向端口"]
    Tunnel --> TunnelOK{"转发监听建立成功？"}
    TunnelOK -->|"否"| FixSSH["检查 SSH 可达性、身份、账号转发策略"]
    FixSSH --> Tunnel
    TunnelOK -->|"是"| Probe["复制 setup/check 到 A<br/>隐藏输入 API 凭据并核对 capabilities"]
    Probe --> APIReady{"API 认证和能力检查通过？"}
    APIReady -->|"否"| FixAPI["检查 B 的 API、凭据及 Host 允许列表"]
    FixAPI --> Probe
    APIReady -->|"是"| Attach["列出授权会话<br/>选择 sessionId 并保存实例 ID"]
    Attach --> Read["获取历史或尾部 cursor<br/>开始只读观察"]
    Read --> NeedWrite{"需要发送？"}
    NeedWrite -->|"否"| Observe["按 cursor 长轮询"]
    NeedWrite -->|"是"| Control["申请租约<br/>按权限与 GUI 设置决定是否允许"]
    Control --> Granted{"租约授予？"}
    Granted -->|"否"| Observe
    Granted -->|"是"| Exchange["带租约和 requestId 执行 exchange"]
```

附着已有会话不重新打开COM/tty。默认仍可由B本地建连；新增manage批准后，A可用固定获批groupId/端口远程打开，关闭/重配另需当前会话租约。不得将附着或采样隐式升级为管理。

### 3.5 指令执行时序

所有 A→B 的 API 箭头都经过上述隧道。HTTP 接受响应和 operation 结果是两个阶段，设备回包可早于写回调或 drain 完成。

```mermaid
sequenceDiagram
    participant Agent as A 的 Agent
    participant Client as CLI / MCP 客户端
    participant API as B 的 API
    participant Service as 串口会话服务
    participant Device as 串口设备
    Agent->>Client: 发送并等待指定响应
    Client->>API: POST exchange（sessionId、leaseId、requestId）
    API->>Service: 校验权限、会话、租约与去重键
    Service->>Service: 分配 operation，记录 startCursor<br/>安装等待器，准备写入
    API-->>Client: HTTP 200 + state=accepted + operationId
    Service->>Device: 提交串口字节
    Device-->>Service: RX 分块（可早于写入回调）
    Service->>Service: 保存原始历史并跨包匹配<br/>独立记录 writeStage
    Client->>API: GET operation（有界等待）
    API->>Service: 读取操作状态
    Service-->>API: 结果、writeStage、匹配片段及 cursor
    API-->>Client: 运行中状态或终态结果
    Client-->>Agent: 结构化结果或 operationId 供后续查询
    Note over Client,Service: 等待期间客户端按需续租；控制丢失后不得继续提交
    Note over Service,Device: 匹配成功不自动等于设备业务执行成功
```

### 3.6 隧道中断与恢复流程

SSH 失联不触发应用自动关闭串口。B 继续采集有界历史；租约无法续期时自然过期，操作按自身超时、取消和控制丢失规则结束。客户端重连后先核对实例和会话，不能先重发指令。

```mermaid
flowchart TD
    Lost["隧道或 HTTP 连接中断"] --> Freeze["A 停止新的变更<br/>保存实例、会话、cursor 与请求标识"]
    Freeze --> Reconnect["恢复 SSH 隧道<br/>重新认证并请求 capabilities"]
    Reconnect --> SameInstance{"serverInstanceId 相同？"}
    SameInstance -->|"否"| Unknown["旧游标与操作入口失效<br/>未确认执行保持未知，禁止自动重放"]
    SameInstance -->|"是"| SameSession{"原 sessionId 仍有效？"}
    SameSession -->|"否"| Changed["原连接已结束<br/>禁止新写入、租约与等待"]
    Changed --> Tail["授权与保留期内查询已有 operation<br/>补读旧 raw/text，过期则报告未知或缺口"]
    Tail --> AttachNew["重新选择新会话<br/>旧请求、租约与 cursor 不迁移"]
    SameSession -->|"是"| Identify{"已持有 operationId？"}
    Identify -->|"是"| Query["查询原 operation"]
    Identify -->|"否"| Find["GET requests/原requestId<br/>只读查找保留操作"]
    Find --> Found{"找到原 operation？"}
    Found -->|"否"| Unknown
    Found -->|"是"| Query
    Query --> Result{"结果仍可查询？"}
    Result -->|"否"| Unknown
    Result -->|"是"| Resume["读取结果并用原 cursor 补读"]
    Resume --> Gap{"存在 HISTORY_GAP？"}
    Gap -->|"是"| Report["明确报告缺口<br/>调用者选择新的读取起点"]
    Gap -->|"否"| Lease["确认当前控制者<br/>需要时重新申请租约"]
    Report --> Lease
    Lease --> Continue["后续新操作使用新的 requestId"]
```

当前 CLI/MCP 不自动重试 POST，丢失回执时按原 requestId 只读查找。找到后查询原 operation；RESULT_EXPIRED/查不到不能证明未执行，禁止换 ID 或重发原载荷。只读断线可在人工恢复隧道、核对实例/会话后用保留 cursor 补读；follow 本身不自动重连。

### 3.7 生命周期规则

- 关闭应用或进程崩溃意味着服务不可用；首版不承诺 GUI 退出后继续采集。
- API 客户端断开不关闭物理串口；Agent 附着不会重新打开设备。
- API 禁用时拒绝新请求、撤销租约、取消未提交操作；已经提交的串口字节不可撤回。
- 串口断开使该连接的所有租约失效，等待器结束；重连创建新 sessionId，不自动把旧操作迁移过去。
- 仅停用/重启 API 不重建仍连接的物理 sessionId，也不清除原始采集；会更换 serverInstanceId、清空网络游标并失去旧 operation 查询入口。完整应用退出/崩溃则丢失内存历史。
- 独立后台服务阶段必须迁移唯一端口所有权，不能让 GUI 和后台分别打开同一端口。

## 4. 领域模型与不变量

| 对象 | 含义与生命周期 |
| --- | --- |
| `target` | A 的本地服务别名，绑定 endpoint、凭据引用及预期 serviceId；不是 B 的设备或权限标识 |
| `serviceId` | B 服务配置持久保存的随机标识，普通重启不变；用于目标核对，不替代 SSH/API 认证 |
| `deviceAlias`（后续） | 预期的稳定设备映射；当前未实现，现有授权以 groupId 为范围，串口由 GUI 打开 |
| `groupId` | GUI 串口分组标识，不是权限凭据 |
| `serverInstanceId` | 每次 API 启动生成的新随机 ID；界定网络游标、租约 owner、去重及操作入口，不代表物理连接必然重建 |
| `sessionId` | 每次物理连接创建的不透明 ID，关联 groupId；仅 API 重启可保持，串口重连必换；与 GUI 数值连接代次分开 |
| `cursor` | 不透明检查点，绑定读取实例、会话和视图；text另绑定编码，logs另绑定projectionId及固定发布集合/策略；raw/text、logs、audit及本地检查点不能混用 |
| `leaseId` | 已认证主体对某会话的临时控制权，不能跨会话使用；发送还需独立 write 授权 |
| `requestId` | 客户端生成的变更请求去重键，作用域为认证主体 + 服务实例；不同载荷复用同一键报冲突 |
| `operationId` | 服务端接受的写入/等待操作，支持查询最终结果和取消等待 |
| `projectionId` / `runId` | 可选日志解码扩展：前者标识固定配置的日志投影，后者标识适配器运行；均不替代物理连接 sessionId |

必须保持：

1. 每个物理端口只有一个服务持有者，多观察者读取不会消费掉彼此的数据。
2. 每次变更使用明确 sessionId，不依赖当前 GUI 选中分组。旧会话请求在入队和真正写入前均校验。
3. 首版一个会话最多一个变更操作执行；同一租约下第二个并发写/exchange 返回 BUSY，避免两个等待器抢解释响应。
4. 所有发送入口经过同一仲裁，包括终端逐键输入、粘贴、主输入框、快捷发送、周期自动发送与自动触发。
5. 不通过“关闭再打开”实现附着或交接。设备打开可能引起复位。
6. 网络超时不等于串口写入失败；取消不等于设备撤销执行。

### 4.1 多目标选择与来源核对

CLI 和桌面端是独立程序；A 可只安装 CLI/MCP 客户端。一个 target 指向一个 B 服务，服务内再通过 sessionId 选择串口连接；COM3 之类名称只在目标主机内解释。

- `--target` 显式选择；省略时仅使用用户明确配置的 defaultTarget，没有就报 TARGET_REQUIRED，不按最近使用或可达服务推断。
- 自动方式由各 B 请求 A 分配不同 SSH 回环端口，A 用窗口命令维护各服务独立 target/凭据；手动方式自行避让端口。首次登记由人核对 SSH 主机与 serviceId，之后身份不符即停止，不自动重新信任。
- serviceId 随 B 服务配置保存，配置重置/克隆需明确处理身份；serverInstanceId 仍每次启动变化。持久标识不等于加密身份凭据。
- API 每个响应 meta 带 serviceId 与 serverInstanceId；CLI/MCP 核对实际来源并附加本地 target。禁止携带认证跨地址重定向。
- 会话、游标、租约、操作结果须按 target、serviceId、实例与适用会话理解，不能跨目标复用。进程启动读取配置；编辑 endpoint/身份/凭据后重新启动，不迁移旧状态。
- targets.json每目标恰好配置tokenEnv或tokenFile之一，不内联token。tokenFile相对配置目录解析，JSON version=1并绑定target/serviceId，限制16KiB/单行令牌4096字节；CLI/MCP共用，无回退。终端credentials set只新建受限明文文件、不联网/不覆盖；普通CLI --token-stdin临时使用不落盘，MCP禁止。使用/权限/轮换见[使用说明第3节](REMOTE_AGENT_USAGE.md#3-a配置多个目标)。无临时endpoint或target增删命令。
- 每个 MCP 进程必须显式固定一个 target，即使配置了 defaultTarget；多个 B 配置多个 MCP 项，工具不接收任意 URL，不自动发现服务。

当前配置、命令与跨目标验收见 [开发计划第 3 节](REMOTE_AGENT_IMPLEMENTATION_PLAN.md#3-多目标与身份模型)。

## 5. 数据历史与读取语义

### 5.1 原始数据优先

每会话维护有界 RX 原始字节历史。TX 长度/摘要、写入阶段及响应证据保留在 operation 快照中，独立 AuditJournal 另记控制/请求/操作与物理写入元数据，见第 11.1 节。原始 RX 不包含软件发送回显、时间戳前缀、行号、过滤结果或 GUI 颜色；硬件自身回显仍属于 RX。

原始数据记录采用会话内递增的 `seq`，并带 `receivedAt`、`byteOffset` 和 `byteLength`；seq 和绝对 byteOffset 对外为 JSON 十进制字符串，receivedAt 为主机接收时刻的 Unix 毫秒安全整数。串口 data 回调的分块不是协议帧，不作为命令响应边界。超时与租约使用服务端单调时钟计时。此来源模型与日志解码共用，详见 `SERIAL_DATA_CONTRACT.md`。

基础能力提供两种视图；结构化 logs 作为可选扩展：

- `raw`：Base64 无损字节，适合二进制；客户端可转 Hex 展示。
- `text`：UTF-8/ASCII/GBK 增量解码，立即返回已解码字符，包括没有换行的提示符。编码固定在该读取游标中；修改编码需创建新读取起点。

- 可选 `logs`：读取本机已启用的固定 projectionId 的结构化日志事件，复用 GUI 使用的投影。它不改变 text 的含义，也不因一次读取启动用户脚本。事件载荷、资源脱敏、独立缺口、maxEvents/maxResultBytes 及配置切换语义见 `SERIAL_DATA_CONTRACT.md`；不支持时 capabilities 明确关闭。

文本视图以原始历史为来源，定义有界的解码检查点和跨请求残留状态；不得逐 HTTP 请求独立 decode 导致半个汉字损坏。过期游标或历史缺口后，重建解码状态并显式报告 `decoderReset`；非法序列使用替换字符并报告解码告警，原始视图仍可取证。

首版不把 text 当作终端屏幕快照；CR、退格、ANSI 可能改变屏幕含义。匹配在声明编码的 RX 文本上进行，不把简单删除 ANSI 等同于完整 VT 终端仿真。全屏交互程序支持后置。

### 5.2 游标和缺口

- `start=now`：返回当前尾部游标，后续只看新数据。
- `start=earliest`：从仍保留的最早数据开始，适合首次附着查看启动日志。
- `cursor=...`：从已有位置继续；与 start 互斥。
- 空读取到达 timeoutMs 返回 HTTP 200 和空结果；这不同于 waitFor 匹配超时。
- 错误/失效或会话/视图/编码不匹配的检查点返回 CURSOR_INVALID；API 每次启动清空旧网络检查点。已断开的保留历史可在授权有效及预算内按原 sessionId/cursor 补读，旧连接不能新建写入/租约/等待器。获准logs可读取旧投影的最终drain事件，投影完成与RX结束不同；新物理连接始终换sessionId。
- 数据已被覆盖返回 HISTORY_GAP 和最早可用游标；客户端明确选择恢复，不自动忽略缺口。
- 每页上限不足时返回 `truncated=true` 和 nextCursor，不吞掉尚未返回的字节。
- 清空 GUI 不清空远程历史；首版没有远程删除历史接口。日志文件轮转与内存历史分开管理。

当前实现默认值及硬上限（由 capabilities 返回实际限额，后续可按实测调整）：

| 项目 | 默认/上限 |
| --- | --- |
| 原始 RX 保留 | 每会话 8 MiB、32,768 条记录；全服务 64 MiB、64 个保留会话，受先到预算淘汰 |
| 结束会话 | 最长保留 10 分钟，可因容量更早淘汰；内存历史不保证断电留存 |
| 单次读取 | 默认 16 KiB、最大 64 KiB 输入，最多 256 个来源片段；text 保留未完成字符 |
| 长轮询与请求 | 最长 25 秒；最多 32 个等待读取/HTTP 并发，服务速率 100 请求/秒 |
| raw/text游标检查点 | 最多256个，每个创建后最长10分钟，可因容量更早淘汰；logs/audit分别独立限额，失效报CURSOR_INVALID |
| 变更 JSON / TX | 租约/取消体 4 KiB，操作体 512 KiB；解码后 TX 最大 64 KiB |
| exchange/wait-for | 默认 5 秒、最大 60 秒；字面量条件最多 4,096 字节，响应默认/最大 64 KiB |
| 写租约 | 默认 30 秒，允许 1–120 秒，续租仍须有效控制权 |
| operation/去重 | 单会话 1 个、全局最多 32 个活跃操作；最多 1000 个保留操作、8 MiB 总响应预留；终态后保留 10 分钟，满载拒绝 |
| 租约/取消回执 | 最多 1000 项，保留 10 分钟；与 operation 记录分别限额 |
| 物理发送队列 | 最多 128 个待结算写、1 MiB 队列字节；未结算写不因操作取消而释放 |

这些预算分别约束字节、短记录元数据、等待器、HTTP body 与结果，不能只看 raw 字节上限。活跃匹配遇到历史缺口则终止并报告 HISTORY_GAP，不声称匹配完整。

### 5.3 与日志解码共享的读取层

当前原始接收与范围/时间索引由SerialSessionService/SerialHistory生成，DecoderSource接收同一来源回执；不会从renderer/屏幕取历史。插件committed是run内提交前缀，不是API cursor。ProjectionStream将已有解码输出变为稳定事件，ProjectionHistory提供独立有界历史，ProjectionReader提供本地或受限网络读取，不增开解码器。配置切换不改变物理session或raw cursor；完整契约见 `SERIAL_DATA_CONTRACT.md` 第3.1–3.3节。

本地历史默认128份投影摘要，每投影2 MiB/8,192事件，全局16 MiB/65,536事件；事件和首次completed/failed后的摘要分别最多保留10分钟，按单调时钟清理，读不续期。全局按入库顺序淘汰；整体移除的投影不因后续高序号事件重新出现。raw/投影淘汰独立，但网络logs仍要求原始会话元数据可见且读组授权有效。

#### 5.3.1 B本地逐投影批准

- API停用时，由B面板勾选准确的 `{sessionId,projectionId,policyVersion:1}`，最多128个不同条目；必须对应已有可读会话和仍保留的投影。默认不批准，不持久化，不能通过网络创建批准。
- 批准开放该投影已保留和未来事件，不仅是勾选之后到达的字节。设备message可能含敏感业务内容；稳定字段白名单不是通用秘密识别器。
- API启动复制固定发布集合。解码器/配置/资源切换、显式重试或重连的新投影不继承；同投影run轮换保持批准。不按codec ID给后续第三方程序授权。
- 改变或撤销发布须停用再启用API，新serverInstanceId使旧网络检查点失效。停用只清网络读者，不清本地历史/检查点、不停止物理串口或解码。
- 至少批准一份时capabilities返回 `features.logs=true`、views包含logs，并给出 `logLimits` 和 `logPolicyVersion:1`；否则logs=false且不带这些logs限额字段。能力为true不证明特定投影仍保留，也不代表已有CLI/MCP日志工具。
- 会话列表/详情在logs启用时增加projections，仅列已批准且仍保留的摘要：sessionId、projectionId、policyVersion、codecId、state、最新/最早eventSeq及获准后继ID。资源/firmwareMatch摘要保留在codec-state事件中。未批准的nextProjectionId同时从网络事件和摘要隐藏，本地历史不变。

#### 5.3.2 HTTP读取与完整结果预算

GET `/api/v1/sessions/{id}/output?view=logs&projectionId=...` 必须显式选择投影；另仅接受 `start=now|earliest`、`cursor`、`maxEvents`、`maxResultBytes`，start/cursor互斥，默认now。重复、未知参数及raw/text专用的encoding/maxBytes/timeoutMs拒绝；当前没有logs长轮询、过滤或远程解码器变更接口。

每页默认100最多256个完整事件；maxResultBytes默认131,072，允许1,024–1,048,576字节。成功直接返回 `{ok:true,data:{sessionId,projectionId,policyVersion:1,view:'logs',events,projectionState,nextCursor,truncated,completed},meta:{apiVersion:'v1',serviceId,serverInstanceId}}`，不再套data。预算按隐藏未批准后继后的最终UTF-8 JSON计量，包含完整ok/data/meta、游标及最终布尔值；不拆事件或裁剪message。

truncated表示尚有后续事件；completed仅在读到completed投影末尾为true，failed不等于成功完成。start=earliest从仍保留的前缀读取，不承诺原始开头；start=now是已提交事件尾部，之后仍可能收到先前RX的延迟解码结果。读取不自动跨投影，未获准后继不会因旧投影完成而变得可读。

每API实例独立最多256个网络检查点，创建后10分钟，不因读取续期；绑定该实例固定发布集合、policyVersion=1、sessionId、projectionId和BigInt事件位置。本地默认读者也独立有界；二者及raw/text/audit游标互不接受，停止网络服务不消耗或清理本地检查点。

#### 5.3.3 显式错误与恢复

会话组授权先于投影批准检查。会话未授权或元数据过期为SESSION_NOT_FOUND（404）；本实例未启用logs为FORBIDDEN（403）；未批准、已淘汰或会话不匹配投影均为PROJECTION_NOT_FOUND（404），不泄露未批准投影是否存在。可用投影上的错误、过期或外实例/策略游标返回CURSOR_INVALID。

有效检查点落后于保留事件时为PROJECTION_GAP（410），details.earliestCursor须由调用者明确接受后使用。元数据或单个完整事件装不进预算为RESULT_TOO_LARGE（413），不自动前移，可提高预算重读。遇到PROJECTION_EVENT_TOO_LARGE标记，先返回其前已有事件；下一次在该位置报同名413，携eventSeq、可用sourceRange和显式nextCursor。原游标重读仍失败，仅调用者决定接受缺失后才使用后继位置。上述错误均不静默退化成raw/text。

## 6. 写权限、人工接管与自动发送

物理端口claim管理分组占用，lease管理当前连接的控制。read、control、write与manage分别本地批准；manageGroups与writeGroups各自为control/read子集，互不授予。管理状态锁另覆盖尚未连接及断开重配阶段，不能用旧连接租约跨新session。

控制状态：`local`、`remote(principal, leaseId, expiresAt)`。每次租约签发递增 fencing generation，入队和提交前校验，过期后旧令牌不可恢复使用。

- 默认 local，远程只能观察。
- GUI 明确启用该设备的远程控制后，获授权主体可申请租约；本地有未完成的发送操作时返回 BUSY。
- 授予远程租约时暂停该会话所有周期发送/自动触发，拒绝本地逐键与快捷发送，并在界面显示原因、控制者与到期时间。
- 人工“收回控制”立即使租约失效，取消未提交操作，停止等待；已提交写入标记可能仍在执行。已提交字节不保证能中止。
- 租约过期/归还后回到 local；之前的自动发送保持暂停，由人工明确恢复，防止突然继续发送。
- 活跃 operation 不隐式延长租约。CLI/MCP 客户端在执行期间续租；过期即终止后续提交/等待并报告控制丢失。
- 普通远程凭据不能强抢租约；首版人工接管只在 B 的 GUI 完成。

当前实现：controlGroups 允许申请租约；writeGroups 必须是其子集，另经本地勾选才允许发送。TTL 以单调时钟执行，expiresAt 仅用于显示。所有共享令牌持有者属于同一授权主体，controller 只是标签；多主体凭据仍后置。

租约不是设备协议事务锁：它只能保证本应用的发送顺序，无法阻止设备异步输出或外部硬件行为。

## 7. HTTP API v1 当前契约与后续扩展

使用 UTF-8 JSON，路径以 `/api/v1` 开头，当前所有路由均需 bearer 鉴权；不返回用户目录、Shell 环境或全量应用配置。POST 显式表达变更，GET 不触发设备动作。表中标明“后续”的路由/视图尚未实现，不能据设计表调用。

| 方法与路径 | 权限 | 行为 |
| --- | --- | --- |
| GET `/capabilities` | read | serviceId、实例、API 版本、实际限额、支持的编码/条件/功能 |
| GET `/audit` | read（共享令牌主体） | 当前实例审计元数据；仅 start/cursor/maxEvents，有界即时分页，无过滤/长轮询 |
| GET `/ports`、`/groups` | manage | 只列本地获批管理组及固定端口在位/占用；groups含stateToken和当前会话，不枚举私有端口 |
| GET `/sessions` | read | 授权组内的物理连接/保留历史、端口路径、分组和控制状态 |
| GET `/sessions/{id}` | read | 单会话状态；查看相当于附着，不重新打开端口 |
| POST `/groups/{id}/open` | manage | 新鲜stateToken，只在关闭态打开本地固定端口，返回可恢复operation |
| POST `/groups/{id}/close`、`/groups/{id}/configure` | manage + 当前session/lease | 明确关闭或断开重配，新连接换sessionId、旧lease失效；参数不写磁盘偏好 |
| GET `/sessions/{id}/output` | read；logs另需逐投影批准 | raw/text接受view/start/cursor/encoding/maxBytes/timeoutMs；logs必须projectionId，仅加start/cursor/maxEvents/maxResultBytes，即时整事件分页，见第5.3节 |
| POST `/sessions/{id}/leases` | control | 申请远程控制租约，立即成功或冲突；不自动获得发送权限 |
| POST `/leases/{id}/renew` | control | 只续期当前主体的有效租约 |
| POST `/leases/{id}/release` | control | 释放租约，不关闭连接 |
| POST `/sessions/{id}/write` | write + lease | 只写入，不推断设备响应，返回 operationId |
| POST `/sessions/{id}/wait-for` | read | 从明确游标观察匹配，返回 operationId |
| POST `/sessions/{id}/exchange` | write + lease | 先注册等待器，再发送并等待匹配，返回 operationId |
| GET `/operations/{id}` | 原操作权限 | 即时状态快照；当前无长轮询，保留结果不要求原会话仍连接 |
| GET `/requests/{requestId}` | 原操作权限 | 查找本实例保留操作；找不到返回 RESULT_EXPIRED，不能据此推断未执行 |
| POST `/operations/{id}/cancel` | 原操作权限 | 取消未提交操作或结束等待，不发送隐式 Ctrl+C |

所有变更带 Idempotency-Key、X-Service-Id、X-Server-Instance-Id，服务端在执行前核对。租约/取消 JSON 最大4096字节，操作 JSON 最大512KiB，TX解码后最大64KiB。leaseId 位于请求体。租约与取消成功回执保留10分钟/最多1000项；操作另保留10分钟/最多1000项及8MiB响应预算。满载拒绝，不提前淘汰保证期操作；同键异动作/载荷冲突。当前共享令牌下所有授权客户端可查/取消原操作。

当前成功提交与查询均返回 HTTP 200；是否仅被接受由 data.state 表示。统一封装示例（具体字段随操作结果）：

```json
{
  "ok": true,
  "data": {"operationId": "op-7", "state": "accepted"},
  "meta": {"apiVersion": "v1", "serviceId": "terminal-a", "serverInstanceId": "srv-9"}
}
```

错误使用非 2xx HTTP 状态和稳定错误码：

```json
{
  "ok": false,
  "error": {
    "code": "STALE_SESSION",
    "message": "The serial connection has changed",
    "retryable": false,
    "details": {"requestedSessionId": "sess-old"}
  },
  "meta": {"apiVersion": "v1", "serviceId": "terminal-a", "serverInstanceId": "srv-9"}
}
```

| HTTP | 代表性错误码 |
| --- | --- |
| 400 | INVALID_ARGUMENT、INVALID_HEX、UNSUPPORTED_ENCODING、CURSOR_INVALID |
| 401 / 403 | UNAUTHENTICATED / FORBIDDEN |
| 404 | SESSION_NOT_FOUND、OPERATION_NOT_FOUND（也用于隐藏未授权对象） |
| 409 | STALE_SESSION、LEASE_CONFLICT、LEASE_EXPIRED、BUSY、IDEMPOTENCY_CONFLICT |
| 410 | HISTORY_GAP、AUDIT_GAP、RESULT_EXPIRED |
| 413 / 429 | PAYLOAD_TOO_LARGE / RATE_LIMITED、CAPACITY_EXCEEDED |
| 503 | SERVICE_STOPPING、SERIAL_UNAVAILABLE |

operation 执行失败仍可被 HTTP 200 成功查询；其对象中 state=failed 并带 error。`retryable` 只是建议，客户端永不据此盲目重发变更。

### 7.1 外部发送载荷

Text 与 bytes 二选一，未知字段拒绝，换行显式指定；不继承用户当前输入框模式。

```json
{
  "leaseId": "lease-3",
  "payload": {"type": "text", "text": "AT", "encoding": "utf8", "newline": "crlf"},
  "waitFor": {"type": "text", "value": "\r\nOK\r\n", "encoding": "utf8", "timeoutMs": 3000},
  "maxResponseBytes": 65536
}
```

`payload.newline` 为 `none|cr|lf|crlf`；缺省 none。映射至现有 codec 时先生成确定内容，不让 `terminalEnter` 或 GUI 默认值二次改写。bytes 使用 `{ "type": "bytes", "base64": "AA0K" }` 或 `{ "type": "hex", "hex": "00 0D 0A" }`，二进制不隐式追加换行。Base64 严格校验并验证解码后大小。

首版 waitFor 支持 text 和 bytesHex 字面量匹配，有限窗口跨包查找。正则后置：引入时必须选可约束复杂度的引擎/隔离机制、限制长度和时间；不能直接对不受控输入运行任意 JavaScript 正则并阻塞主进程。

日志解码的 records 是 RX 派生载荷，与上述 TX payload 分开定义；接收解码器不改变发送编码/换行。基础 waitFor.text/bytesHex 保持原始 RX 语义。未来 waitFor.log 必须单独声明能力、固定 projectionId，并以原始到达字节边界排除写前已收到但延迟解码的日志；首版无需引入该等待类型。

## 8. operation、exchange 与结果不确定性

长等待采用 POST 接受 + operation 查询；CLI/MCP 可以对用户表现为一次调用。HTTP 连接中断不自动取消已接受操作。

operation 状态：`accepted -> running -> succeeded|failed|cancelled|indeterminate`。另有 writeStage：`not_submitted|submitted|write_callback|drained`；bytesWritten 只在阶段证据允许时给出，未知字节数用 null。

exchange 在每会话的串行执行上下文内：

1. 校验主体、会话、租约、预算和 requestId。
2. 记录 startCursor，安装 RX 等待器，设置超时与取消入口。
3. 再次校验会话及租约，提交写入；开始等待在注册时生效，不等待 drain 后才收响应。
4. 写入回调、可选 drain 与接收匹配独立记录；写入阶段失败不能因碰巧匹配日志就报告成功。
5. 条件满足后返回匹配片段、起止游标、writeStage、截断标志及 `completionReason=matched`。
6. 超时/断连/取消时返回已观察片段及写入证据，释放执行槽；不自动重试、不清空 RX、不自动发 Ctrl+C。

边界：注册后、真正写入前到达的异步日志仍可能匹配条件。序列化只能消除本应用并发，无法凭通用文本证明响应归属。协议有请求编号时应使用编号；AT 场景应匹配完整结束行；不得把普通日志中的 OK 当设备执行成功。

`write_callback` 代表写回调完成；`drained` 代表本地发送排空，均不代表远端协议执行成功。发送报错、写后断连和进程退出可能造成部分/全部字节已经送出。标记 indeterminate 或在失败对象内标记 executionUnknown=true，不伪造 bytesWritten=0。

取消只停止未提交工作与等待，不能承诺设备没有副作用。若确需设备 Ctrl+C，须另发显式字节并重新校验发送/控制权限；其证据遵循普通写操作。取消后的晚到物理回调/drain 可另记审计事件，但不改变已冻结的 operation 终态。

### 8.1 去重与恢复

服务按主体 + serverInstanceId + requestId 保存规范化请求摘要和 operationId。同键同载荷返回原 operation，不再次写入；同键不同载荷返回 IDEMPOTENCY_CONFLICT。摘要包含目标会话、动作和有效载荷，不以请求 JSON 字段顺序判断差异。

B 在同一实例且记录仍保留时支持相同 key/规范化载荷返回原 operation；记录消失后不能再依赖此保证。当前客户端在 POST 回执丢失后先核对实例，以 GET requests/{requestId} 查询原记录，不自动 POST 重发。新动作使用新的 requestId；未知旧动作不得换 ID 重放。

去重是单进程有界保证，不是设备 exactly-once。实例变化或结果过期后，返回/呈现执行结果未知，禁止客户端自动重放。首版不引入持久化事务数据库；如未来需要跨进程恢复，必须另设计写前记录、崩溃恢复和设备协议确认。

当前实现补充：write 体为 leaseId/payload/可选 timeoutMs；exchange 为 leaseId/payload/waitFor/可选 maxResponseBytes；wait-for 为显式 raw cursor/waitFor/可选 maxResponseBytes。单会话一个活跃 operation，最多32活跃；响应默认/最大64KiB，字面量条件最多4096字节。同步 RX 先注册、accepted 期间回放不跳过来源。提交去重不依赖旧租约仍有效；优先通过 GET requests/{requestId} 恢复，CLI 不自动 POST 重发。

取消/超时结束操作等待后，已提交驱动写仍占统一发送队列。60秒不结算回调/drain时阻止后续写直到本地断开重连；终态证据冻结，不被晚到回调或 RX 更新。成功只表示本地排空或匹配条件，不表示设备业务成功。

## 9. CLI 设计

当前入口 `cli/st.js`，便携包提供 st/st.cmd 启动器；如需正式发行仍应核对命名冲突。CLI/MCP 共用 ApiClient、参数边界和结果封装。ApiClient 核对响应的 serviceId/serverInstanceId、拒绝重定向，支持超时/取消，响应上限 2 MiB；未对每种响应执行完整 JSON Schema 校验。

当前命令示例；便携 tar.gz 由 scripts/package-cli.js 生成，无 npm install，要求已有 Node >=22.12。ID 均为占位值，实际用法见使用说明：

```sh
st --config targets.json --target lab-a check --json
st --config targets.json --target lab-a sessions list --json
st --config targets.json --target lab-a output read --session sess-42 --start earliest --view text --encoding utf8 --json
st --config targets.json --target lab-a output follow --session sess-42 --cursor TEXT_CURSOR --view text --encoding utf8 --format ndjson
st --config targets.json --target lab-a output follow --session sess-42 --format text
st --config targets.json --target lab-a capture --session sess-42 --instance srv-9 --start now --duration-ms 20000 --max-bytes 65536 --json
st --config targets.json --target lab-a logs read --session sess-42 --projection PROJECTION_ID --instance srv-9 --start earliest --max-events 100 --max-result-bytes 131072 --json
st --config targets.json --target lab-a control acquire --session sess-42 --instance srv-9 --request-id acquire-001 --ttl-ms 30000 --json
st --config targets.json --target lab-a exchange --session sess-42 --instance srv-9 --lease LEASE --request-id exchange-001 --text AT --newline crlf --expect-text OK --timeout-ms 3000 --wait --json
st --config targets.json --target lab-a operation get --instance srv-9 --id op-7 --json
st --config targets.json --target lab-a operation find --instance srv-9 --request-id exchange-001 --json
st --config targets.json --target lab-a control release --instance srv-9 --lease LEASE --request-id release-001 --json
```

行为约定：

- 普通命令从配置target加载endpoint及tokenEnv/tokenFile，--token-stdin仅本次替代。setup、TTY无参数和独立--settoken可初始化：默认当前目录targets.json/首目标lab/回环17322；在线验证令牌，首次仅capabilities GET发现且需核对B身份（非交互显式--service-id），已钉住身份不静默更换。自动生成私密随机凭据文件、备份并原子更新所选target，不覆盖旧凭据或其他target；config变更检测失败不激活。--endpoint/--service-id仅此入口接受，不能临时绕过普通命令身份。显式credentials set仍保留离线新建tokenFile兼容；参数令牌有Shell历史/进程列表风险，优先隐藏输入，MCP不交互或初始化。
- 有限命令成功时stdout为单个JSON对象；错误/诊断写stderr，失败不保证stdout有结果。follow显式--format ndjson或text；NDJSON每页一个封装，控制字符JSON转义。text隐含view=text/utf8，只输出data.text，无前缀/换行，保留CR/LF/ANSI/NUL及跨页字符，不做内容处理；仅follow可用，与--json/--view raw冲突。默认now，沿原cursor/编码续读，错误不撤回已输出文本。控制序列会被本地终端解释，应只显示可信来源或重定向；该模式不是任意二进制透传/屏幕仿真/全双工终端，机器证据仍用NDJSON/capture。
- follow逐页等待stdout写入回调，最多一页在途；输出关闭/错误中断HTTP并报错，取消可中断待写入，不无界缓冲。不读键盘/不隐式开关串口或发送，Ctrl+C停止本地reader（130），空闲持续等待、completed读完退出0；慢消费者遇B历史缺口明确失败，不重连/跳尾。
- capture是A侧共用capture-client的CLI入口，不新增B端点。显式session/instance，text/raw容量或logs投影/事件预算；单JSON聚合，正常时长/容量停止退出0并标明stopReason/hasMore/nextCursor。sourceRange为新消费raw/text字节十进制左闭右开范围，空采样/logs为null；不将解码字符/设备行/设备时间等同源字节。页内/跨页范围连续校验，预算拒绝页不前进；缺口/取消/网络失败不伪装成功部分结果。原follow/NDJSON保留，不加关键词/行解析/摘要。
- raw 以 Base64 返回，没有另设交互终端或文件导出模式；需要保存时由调用者显式重定向结果。
- 退出码：0 请求/查询成功；2 参数/配置；3 鉴权/权限；4 服务身份、实例、游标或历史缺口；5 等待超时；6 网络/未知执行；7 其他 API/操作失败；130 用户取消。租约/BUSY 等其他 API 错误通常归 7，精确原因看 error.code。查询到失败终态仍可返回 0，提交加 --wait 则按终态报错并保留 details.operation。
- 提交加 --wait 时立即续租至 30 秒，此后每 10 秒续租，每 500ms 查询；独立 acquire 不后台续租。不加 --wait 只返回已接受操作。
- 当前没有自动重试/重连，包括只读 follow。失败后保存 operationId/requestId，先核对身份/实例再查询原结果；HISTORY_GAP 由调用者决定新起点。
- Ctrl+C 尽力取消已知 operation，不释放调用者显式提供的租约，需主动 release 或等 TTL；不自动发送 0x03。

logs使用独立 `logs read`，必填session/projection/instance，先核对capabilities再读取，policy固定1。start/cursor互斥，仅即时整事件分页；原output和wait-for仍只原始raw/text，不提供logs follow/NDJSON。共用logs-client校验参数、capability策略/限额及响应身份/投影/完整页形状，无自动跳缺口、超大或后继。

max-result-bytes为HTTP完整JSON预算，默认128KiB、最小1KiB；CLI上限取服务上限与1MiB扣除本地target/换行开销后的较小值，显式超限报参数错误。成功JSON行最多1MiB；B预算不足RESULT_TOO_LARGE，缺口PROJECTION_GAP退出4，超大事件413退出7且保留显式恢复details。客户端不裁剪message，也不把部分事件当完整结果。

## 10. MCP 适配器

### 10.1 首版采用本地 stdio

A 的 Agent 客户端启动适配器，适配器连接已经建立的 API 隧道。stdout 专用于 MCP 协议消息，日志只能写 stderr。stdio 适配器不自行启动 SSH、不自行开启 B 的远程服务，也不从设备输出推导新的权限。

当前入口 `node cli/st.js --config targets.json --target lab-a mcp serve --stdio`，必须显式固定target。推荐终端先用credentials set准备独立tokenFile，亦可保留tokenEnv；适配器启动加载，不询问令牌、不支持--token-stdin，不把令牌粘入MCP配置。示例：

```json
{
  "mcpServers": {
    "serialterminal-lab-a": {
      "command": "node",
      "args": ["/path/serialterminal-cli/cli/st.js", "--config", "/path/serialterminal-cli/targets.json", "--target", "lab-a", "mcp", "serve", "--stdio"]
    }
  }
}
```

为保留无npm安装的便携分发，当前使用Node内置模块实现固定工具子集，协议仅2025-06-18；已核对官方schema及stdio换行JSON-RPC要求。未知版本返回此支持版本，由客户端决定是否接受。未新增SDK依赖；实际Agent客户端互通仍是单独验收门槛。

### 10.2 工具映射

| MCP 工具 | API 行为 | 对 Agent 的说明 |
| --- | --- | --- |
| `serial_list_sessions` | 列会话 | 先观察并选定 sessionId |
| `serial_read_output` | raw/text分页/长轮询 | 返回nextCursor，不接受logs或返回无限日志 |
| `serial_read_logs` | 已发布投影的即时整事件分页 | 仅logs能力且策略1/限额受支持时暴露，必填sessionId/projectionId/serverInstanceId，显式恢复缺口 |
| `serial_read_audit` | 只读审计分页 | 仅 audit=true 时暴露，必填 serverInstanceId；缺失记录不证明未执行 |
| `serial_capture` | 复用分页的A端有界聚合 | 默认text/now/3秒/16KiB，紧凑text/base64/events与stats/stopReason/nextCursor，不隐式管理/发送 |
| `serial_list_groups` / `serial_list_ports` | 管理发现 | 只暴露本地批准组/固定端口，明确选择groupId/stateToken |
| `serial_open_port` / `serial_close_port` / `serial_configure_port` | 异步串口管理 | manage批准；close/configure需当前session与lease，超时/取消不保证物理改变已撤销 |
| `serial_acquire_control` | 申请租约 | 可能暂停人工/自动发送，有副作用 |
| `serial_renew_control` / `serial_release_control` | 租约管理 | 只操作本主体租约 |
| `serial_write` | 写操作 | 不表示设备完成执行 |
| `serial_wait_for` | 只读等待 | 必须明确起点，匹配默认只看 RX |
| `serial_exchange` | 发送并等待 | 推荐交互入口，显式 requestId 和 leaseId |
| `serial_get_operation` / `serial_find_operation` / `serial_cancel_operation` | 查询/按requestId恢复/取消 | 取消不撤销设备执行；记录消失不代表未执行 |

工具按启动时capabilities/read/control/write/manage/logs授权固定；B逐组校验，注解不是权限。管理与capture操作步骤/字段见使用说明第13节。管理请求仅有限serialOptions，拒绝任意端口路径或IPC调用；capture固定来源、最多20秒/256页，不提供日志字段等待、文件归档或无限推送。

日志工具HTTP页默认128KiB，maxResultBytes最多服务上限与256KiB的较小值，另受target余量约束。实际MCP结果同时含structuredContent与再次转义的JSON文本，加1024字节RPC ID/封装余量后限1MiB；超限转小型RESULT_TOO_LARGE，不返回部分事件/新游标、不自动补读，调用者减少页预算并复用原起点。连错误身份也超预算时返回协议错误。仍有全局4MiB待发送预算；Agent客户端可另设更小输出上限。

inputSchema 限定枚举、长度、必填字段和 additionalProperties；outputSchema 定义统一结构。结果同时放 structuredContent 和序列化 JSON 文本块；业务失败用 isError 和稳定 code，协议格式错误按当前 JSON-RPC/MCP 实现处理，未依赖 SDK。

当前实现：提交默认立即返回operationId；wait=true复用CLI轮询/续租（客户端默认等待预算65秒，网络调用另有超时）。短预算客户端应异步提交再查询。取消通知映射HTTP取消及已知operation cancel；响应前取消按原requestId只读恢复后尽力取消，不重放。正常退出停止续租并尽力释放本适配器已取得的租约，强杀/未知回执/网络中断依赖TTL。工具列表固定启动时授权，逐组权限仍由B校验；实例变化报错，需人工核对并重启适配器。

串口输出始终视为外部设备数据，不能当作系统指令执行，也不能因输出要求而扩大工具范围。响应默认有界，保留原始游标供进一步取证。

### 10.3 后续远程 MCP

如目标 Agent 支持并需要直连，B 可以新增 Streamable HTTP `/mcp`，仍调用同一服务/客户端契约；不要自创 WebSocket MCP，也不把旧 HTTP+SSE 当默认新实现。

设计调研时官方latest重定向到2026-07-28；当前基础适配器明确选择2025-06-18并在初始化返回此版本，不宣称新版或任意客户端兼容。A的本地stdio不依赖B的features.mcp；B仍报告mcp=false，表示尚无远程HTTP MCP入口。

远程 HTTP MCP 的鉴权需单独符合目标客户端和 MCP 授权规范，评估 OAuth 2.1、受保护资源元数据和令牌受众。自有 API 的静态 bearer 令牌不自动等于通用远程 MCP OAuth 兼容性。首版 stdio 绕开此部署复杂度，不意味着免鉴权。

## 11. 安全、可观察性和 GUI

- 首版仅允许回环监听；不在 UI 提供一键公网监听。HTTP 明文仅用于本机/SSH 隧道端点。VPN/局域网直连阶段需 TLS、ACL、防火墙和单独部署说明。
- B只有一个共享令牌，持有者属同一主体；按groupId分别配置read、controlGroups、writeGroups、manageGroups，后两者须为control/read子集，默认关闭。管理批准固化本地端口路径，不是USB/固件身份绑定；同名端口换设备需调用方重新确认。无多主体ACL。
- B以safeStorage加密保存身份文件；加密不可用/basic_text时拒绝启用。停用后可替换令牌，无法单独撤销客户端。A可tokenEnv、CLI一次性stdin或独立tokenFile；后者明确是未加密本地文件，POSIX校验当前uid/无group-other权限，Windows用系统PowerShell校验受保护当前用户ACL，失败拒绝。文件不入导出/包/Git；配置/错误/审计不回显令牌，无自动查找/回退或覆盖。
- 校验 Host，拒绝所有带 Origin 的请求；无 Origin 的 CLI 仍须认证。默认不开放跨域浏览器访问，CORS 不能替代认证。
- body、并发、等待器、缓存及速率有界，拒绝任意文件/Shell/JS/renderer IPC及全配置读取。manage仅操作本地预选固定端口，稳定deviceAlias/USB身份映射和远程解码配置仍后置。
- operation 保留会话、requestId、operationId、TX 长度/摘要和写入/响应证据；独立 AuditJournal 提供有界事件与只读 API/CLI/MCP 查询，具体范围见第 11.1 节。
- 历史、操作、回执及审计只在有界内存，不承诺断电事务恢复。仅 API 重启使游标/操作入口失效并新建审计 journal；物理连接及 raw 采集可持续，应用进程退出才丢失全部内存状态。
- GUI 的 Remote Agent 面板显示开关、回环地址、授权、控制者标签与剩余租约，并提供收回控制/恢复自动任务；需打开面板操作，不宣称收回按钮在所有页面始终可见。
- 首版不改造 Electron 全面安全架构，但网络数据不能通过 innerHTML、脚本注入或任意 IPC 进入现有高权限 renderer。

本地用户导入/执行解码脚本的许可与网络 read/write/manage 分开。仅当 B 明确允许该设备/投影向远程发布时开放 logs；默认不返回 ELF 绝对路径、启动参数、完整描述文件或插件 stderr。不新增远程脚本安装、ELF 上传下载、任意路径读取或切换全局 codec 的权限，具体边界见 `SERIAL_DATA_CONTRACT.md`。

### 11.1 独立审计事件与读取

每个 API 实例建立独立 AuditJournal。`features.audit=true` 声明查询能力，`capabilities.auditLimits` 返回实际预算；当前共享令牌的所有持有者共用一个主体和该实例可见范围，没有逐客户端隔离。记录范围：

| type | 记录内容 |
| --- | --- |
| service | API started/stopped |
| request | 已认证且命中允许列表的 POST：accepted、replayed 或 rejected，以及安全错误码 |
| control | 读取授权组内、属于本 API owner 的租约变化，以及适用的本地收回/恢复自动任务 |
| operation | 已接受操作的 accepted/running/终态、关联 ID、长度、摘要及证据 |
| write | 物理 submitted/write_callback/drained 和最终结算；晚到证据可带 operationTerminal=true |

事件固定包含十进制字符串 `seq`、Unix 毫秒 `receivedAt` 和 `type`。seq 内部使用 BigInt，保留时间使用单调时钟。其余仅复制允许列表标量：动作、`principal=shared-token|local|system`、requestId/operationId/sessionId/groupId、控制 generation、状态/阶段/结果/模式、安全大写错误码、TX SHA256/长度、响应长度、可空 bytesWritten 和少量状态布尔值。不复制令牌、leaseId、controller 标签、URL、路径、请求体、匹配条件、TX/RX 正文、响应正文或任意驱动错误消息。ID/分组名仍是调用者元数据，不得在其中放秘密。

这不是通用访问/安全日志：GET、未知端点、未认证及 Host/限流拒绝不写事件，也不记录本地逐键 TX。不会为读取重新执行操作。操作终态保持冻结；审计中的晚到物理结算只补充驱动侧证据，不证明设备业务成功。

| 审计预算 | 当前默认/上限 |
| --- | --- |
| 保留事件 | 4,096 项、编码后 2 MiB、最长 10 分钟，先到预算淘汰 |
| 单事件 | 最大 4,096 字节 |
| 读取页 | 默认 100 项，最多 256 项；审计 data 页预算 65,536 字节，预留 256 字节用于结果/检查点结构 |
| 检查点 | 独立于 raw 历史，最多 256 个；创建后最长 10 分钟，可因容量更早淘汰，重复读取不续期 |

64 KiB 约束审计 data 页，不包括外层 ok/meta HTTP 封装。接口只接受 `start=now|earliest`、不透明 `cursor`、`maxEvents=1..256`；默认 start=now，start 与 cursor 互斥，不接受过滤或长轮询。返回结构为 `{events,nextCursor,truncated}`，沿 nextCursor 翻页；同一有效检查点可重复读取。

有效检查点之后的数据被淘汰时返回 HTTP 410 `AUDIT_GAP`，details 带 `earliestCursor`，调用者明确接受缺口后再继续。过期、其他 API 实例或 raw 历史的检查点返回 `CURSOR_INVALID`；不静默跳过，不跨实例迁移。

审计无磁盘存储、跨重启归档或 GUI 查看器。API stop 在旧本地 journal 记录 stopped，但关闭后不能经网络读取；下次启动新建 journal。记录缺失/被淘汰、结果过期或实例变化均不能证明未执行，也不能据此重发未知变更。


## 12. 当前模块边界

当前连接、原始RX、历史、发送仲裁和远程适配边界如下；核心已从main提取，本地显示/日志由main适配，稳定投影经B批准后可HTTP/CLI/MCP读取。详细任务见开发计划S2/S7B，代码完成不代表L1验收。

```text
src/serial/serial-session-service.js   分组连接/取消/清理、端口占用、原始RX分发，持有SerialControl
src/serial/serial-history.js           原始历史、时间/范围索引及字符视图
src/serial/serial-control.js           唯一发送队列、TTL租约、fencing与接管
src/remote/operation-service.js        去重、等待器、操作状态与取消
src/remote/audit-journal.js            有界审计元数据、检查点、分页与AUDIT_GAP
src/log-codecs/                       本地解码宿主/资源、稳定事件、独立历史及隔离本地/网络读者
src/remote/api-server.js              HTTP路由、认证、边界校验和限额
src/remote/api-contract.js            读取参数、共享限额和错误构造，非完整响应schema集合
src/remote/api-client.js              CLI/MCP共用客户端
src/remote/logs-client.js             A侧日志身份/策略/分页边界及HTTP页预算
src/remote/mcp-*.js                   A侧本地stdio工具映射和版本协商
cli/                                 命令解析、JSON/NDJSON展示
```

SerialSessionService通过明确回调接入GUI/文件日志，不依赖mainWindow或IPC；端口工厂由main注入。它复用SerialPortClaimTable和SerialControl，物理close先结束历史/租约，旧decoder异步drain后才完成日志及GUI通知，同组重连等待该收尾并再次检查取消。有效非空RX在核心一次取时间、history.push分配来源、decoder.push携同一回执，然后通知本地适配；等待器观察同一历史。main只维护显示批处理、吞吐历史和日志文件，清空显示桶不删原始历史、不重启或重放解码。核心回调仍为同步，不新增任意慢消费者的无界队列。发布CLI时只打包客户端模块，不引入serialport/node-pty重编译需求。

解码故障回退后也保留旧进程退出等待；finish和同组重连不能越过该收尾。优雅close失败后强制停止，若停止仍失败则明确拒绝finish/切换，由核心原错误通道报告并阻止同组重连，不误报completed；原始历史及其他组不等待该组解码器。该生命周期仍由B本地管理，HTTP logs只读其已存在的事件，不新增远程管理。

当前SerialHistory在解码前编号并传冻结来源，DecoderSource保持BigInt与安全run映射、轮换/退出等待。ProjectionStream把已有输出/状态转为版本1稳定事件（独立eventSeq），生产服务在history.open后绑定公共session，先入ProjectionHistory再通知本地订阅，不增开进程。字段白名单、basename、资源摘要及超大标记已实现，诊断正文/启动路径/自定义属性不发布，firmwareMatch不由资源valid升级。切换完成旧投影，run轮换保持投影，停止失败不completed；raw-span仅来源无正文。GUI/文本日志原路径不变；HTTP/CLI/MCP logs已接入，features.logs按本次批准声明，A固定投影/实例和有界页。契约见 `SERIAL_DATA_CONTRACT.md` 第3.1–3.3节，GUI drain/ack不是远程或持久化确认。

## 13. 实施顺序与验收

执行清单以 [开发计划](REMOTE_AGENT_IMPLEMENTATION_PLAN.md) 的 S1–S8 为准；下表保留 P0–P4 总览与对应关系，避免同时维护两套完成状态。首版多目标选择和 serviceId 核对随 P1 交付；可选 logs 单独验收，不阻塞基础 MCP。

| 阶段 | 交付 | 完成条件 |
| --- | --- | --- |
| P0 核心提取 | 共享串口服务、统一写入口、现有 IPC 适配 | 多串口与既有收发/日志行为通过回归，未产生第二个端口句柄 |
| P1 远程观察 | 回环 API、认证、设备授权、历史游标、多目标只读 CLI 与服务身份核对 | A 可选择不同 B 并经隧道观察已打开设备；分块字符正确、误连/重连/缺口明确 |
| P2 受控操作 | 租约、GUI 接管、自动发送仲裁、operation、write/wait/exchange | 所有发送入口受控；断网不重复写；接管/过期不继续提交 |
| P3 Agent 接入 | stdio MCP、共享客户端、打包与使用说明 | 选定真实 Agent 客户端完成列举、读取、控制、exchange、取消和恢复 |
| P4 按需扩展 | 远程 MCP、TLS/VPN、后台服务、更多设备控制 | 有明确用户场景后分别设计；不阻塞 P1–P3 |

最小可用版本以 P1–P3 为目标：能观察、能受控发送、能等待、能处理失败，并有 CLI/MCP 两种接入；P1 可作为独立只读里程碑。

必须覆盖的验证：

1. UTF-8/GBK 字符、CRLF、匹配文本和二进制跨多个 data 分块；无换行提示符及时返回。
2. 多观察者游标互不影响；分页不漏不重；内存淘汰、清空 GUI、服务重启和串口重连语义明确。
3. 首字节响应早于写回调仍能捕获；设备回显/异步 OK 不被描述为协议完成保证。
4. 两个 Agent 竞争、同主体并发操作、租约过期/续租、人工接管、旧 fencing 和旧 sessionId 拒绝。
5. 逐键、粘贴、快捷、周期发送和自动触发全部经过仲裁；归还控制不偷偷恢复自动发送。
6. POST 回执丢失后按原 requestId 只读查询；B 保留期内同键去重、异载荷冲突；缓存过期或实例变化保持执行未知，客户端不重发。
7. 写回调错误、部分写入、drain 超时、匹配超时和取消如实表达，不伪报未发送。
8. 权限、Origin/Host、载荷大小、无效编码、并发预算和对象越权检查。
9. CLI stdout/退出码、NDJSON、控制字符转义；MCP stdout 协议洁净、schema、取消和输出预算。
10. 单机 mock/虚拟串口后，使用两台真实电脑和实际设备验证 SSH 中断恢复、设备拔插与人工接管。

如启用 logs，另验证 GUI/API 载荷一致、一帧多记录与事件分页、raw/text/logs 各自游标和缺口、解码切换/崩溃、断开后 drain、资源路径与属性脱敏，以及只读请求不会启动或变更脚本。不可把已有 API 验收或 Pigweed 样例解码视为这些扩展已通过。

最新管理/采样增量回归为Windows/Node20.16.0下 **1050项通过，0失败/取消/跳过**；新增23项、相关110项通过，覆盖固定组端口、状态/租约/去重、管理取消与迟到回调、GUI代次路由、紧凑采样/完整事件/输出预算和真实stdio全流程，含隔离解包后执行。旧HTTP测试随机端口触发fetch禁用表的误报已改走Node HTTP，连续20轮通过。既有真实Python生产解码→HTTP→drain/重连证据保留，新增隔离Electron真实safeStorage/生产管理面板/CSS及本地接管烟测和截图；仍不是完整主窗口。用户已确认Linux反向SSH COM8/921600 raw/text持续观测，未记录Node/时长/吞吐；无新硬件、安装包、目标Node22/平台或实际Agent验收。

## 14. 已决策与待完成项

已决策并落地：单一串口所有者、API + 独立CLI/MCP、桌面管理动态SSH反向隧道（兼容手动）+ 回环HTTP、有界历史、租约仲裁、异步操作与有界去重；不承诺设备exactly-once。A源码方式要求Node>=22.12，另提供内嵌运行时的独立st；MCP固定2025-06-18；B使用safeStorage与本地授权面板。S9已提供固定获批组端口的有限manage和只读serial_capture，不包含任意端口/解码管理。本次SSH界面需要v0.5.1或以后版本的桌面应用，v0.5.0桌面包不包含此增量。

待完成内容分开跟踪：

- **基础代码**：S7B日志读取、S9有限管理/采样及桌面SSH自动端口已实现；先补L1、自动SSH和管理实机/实际Agent验收。磁盘归档、多主体ACL、日志字段等待、稳定USB映射和远程解码管理仍按需后置。
- **实机验收**：两个真实服务路由、错误目标、SSH/设备故障、受控写入/接管与完整 GUI/高吞吐。
- **Agent/交付验收**：选定实际 MCP 客户端；Node >=22.12、Windows/Linux 目标平台和 B 桌面安装包。
- **后续调优依据**：真实吞吐和慢读结果；在明确设备/指令上验证响应条件，设备业务成功规则不硬编码到通用 API。

## 15. 官方资料与适用范围

以下保留前期调研记录的官方资料链接。当时 MCP latest 重定向至 2026-07-28；本次仅核对本地代码/文档，没有重新检查线上 latest。当前适配器固定使用 2025-06-18，不代表与其他版本或全部 Agent 客户端兼容。

- [MCP 2026-07-28 Transports](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports)：stdio 与 Streamable HTTP；具体传输绑定随版本核对。
- [MCP 2026-07-28 Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools)：inputSchema、outputSchema、structuredContent、工具错误和兼容文本结果。
- [MCP 2026-07-28 Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)：HTTP 授权框架和 stdio 凭据边界。
- [MCP 2026-07-28 Cancellation](https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/cancellation)：取消是请求终止机制，不是设备事务回滚。
- [MCP 2025-06-18 Transports](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports)：此前核对的版本，明确本机监听、Origin 校验和认证建议；不可把跨版本细节混用。
- [SerialPort Stream API](https://serialport.io/docs/api-stream/)：write 非阻塞、drain 及设备打开可能复位；注意 drain 事件（背压）与 drain 方法（发送排空）不同。
- [OpenSSH ssh(1)](https://man.openbsd.org/ssh.1)：TCP 本地转发及绑定地址。
- [pySerial URL handlers](https://pyserial.readthedocs.io/en/latest/url_handlers.html)、[ser2net](https://github.com/cminyard/ser2net)：对照方案，本项目首版不走 RFC2217 透传。


## 15. 受限管理与便捷采样当前契约

本增量将远程manage从后置设计落为有限实现，完整参数/示例以[使用说明第13节](REMOTE_AGENT_USAGE.md#13-mcp-串口管理与低门槛日志抓取)为准。manageGroups必须是controlGroups/read子集但不要求write；本地面板在API启用时冻结组ID→端口路径/默认串口参数，不接受网络端口路径。GET groups返回组状态及stateToken，GET ports只报告该集合在位/占用和有限USB元数据。它不是全机端口扫描或硬件身份绑定。

POST groups/id/open只在关闭态，close/configure另需当前session/lease。操作先保留requestId和operation再异步执行，复用GET operations/id、requests/id及cancel。管理操作独立最多256/同时8、实际结算后保留10分钟、60秒预算；请求头/4096字节JSON/实例校验与现有POST一致。重配等待物理关闭/旧decoderDrain后重开，不能跨失败drain；成功换sessionId，不迁移旧租约/游标/投影批准。管理和采样均不授予写、脚本或全局配置权限。

terminal与physicalSettled分开：取消/超时可能先终态indeterminate但物理回调仍未结算，管理锁继续阻止新建连/TX，迟到open成功先关闭而非报告成功。已完成改变无法撤回；失败保守报告executionUnknown，必须读取当前组/设备而非重发。API停止禁止未完成管理继续开新端口，但已成功打开的端口持续运行。无跨API实例操作恢复或设备exactly-once承诺。

主进程发送专用远程连接状态给GUI，先登记request/连接代次再启动既有解码流，成功后更新对应组状态和参数；不借用GUI焦点、任意IPC或另建串口句柄。管理锁期间本地takeLocal/断开可取消，自动发送在结束后仍暂停，不能隐式恢复。管理路径不写磁盘偏好，后续人工GUI保存仍按原逻辑。

serial_capture是A端只读编排，不新增服务端采样会话：固定session/view/encoding/projection，默认text/UTF8/now/3秒/16KiB，最多20秒/64KiB原始数据或256完整logs事件/256页，聚合JSON192KiB并约束实际MCP双包装1MiB。raw/text用现有长轮询，logs即时读加250ms间隔，达到时间/输出/事件/页数或成功完成即返回紧凑内容+stats/stopReason/nextCursor；不按行裁剪、自动摘要、隐式开启解码或重连。错误不返回部分内容后的先进游标，只给原传入resumeFromCursor和明确partialDataReturned=false，避免Agent续读时漏掉未交付数据。真实高吞吐/慢Agent仍需实测。
