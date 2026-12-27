# 串口原始数据、日志解码与远程读取共用契约

状态：独立连接/RX核心、raw/text有界历史、精确来源、安全run轮换、版本1稳定投影及独立有界历史已落地。B本地逐投影批准后支持HTTP/CLI/MCP logs即时分页，默认不发布；L1整体验收仍未完成。HTTP/CLI/MCP入口以 `REMOTE_AGENT_API_DESIGN.md` 为准，进程协议与固件资源加载以 `LOG_CODEC_EXTENSION_DESIGN.md` 为准。

## 1. 审核结论与共用范围

远程 Agent 和日志解码应共用同一串口会话服务、原始接收源、时间与范围索引、解码投影事件；不能分别维护一套来源含义不同的日志。传输协议和权限模型保持分开。

| 对象/能力 | 共用方式 | 不应混同的部分 |
| --- | --- | --- |
| 原始 RX | 主进程接收时一次编号、定位、计时，然后分发 | UI 回滚缓冲、过滤页、发送回显不是原始历史 |
| 连接身份 | 对外 sessionId 映射内部 group/连接代次 | 插件 runId、API serverInstanceId 不替代连接 ID |
| 字节范围 | 会话绝对偏移；投影事件可追溯来源 | API cursor 不等于字节偏移，也不等于 committed |
| 日志载荷 | Unicode message、原级别、模块、位置、属性和来源范围 | 终端颜色、前缀、HTML 不作为结构化 message |
| 解码投影 | 每源、每配置一次计算，GUI/API 多观察者读同一结果 | 不因每个 HTTP 请求或读者启动新脚本 |
| 固件资源 | 绑定指纹、build ID、匹配证据与状态 | API 默认不暴露本机 ELF 路径、文件内容或脚本启动参数 |
| 流控 | 共用有界队列/历史基础设施和缺口约定 | 远端慢读不阻塞真实串口；插件慢处理有独立回退策略 |
| 取消/权限 | 由各自服务调用明确入口并产生可观察状态 | 取消一次读取不停止全局解码；写租约不授权执行代码 |

下图raw/text、本地解码、稳定事件、独立历史及显式批准后的HTTP/CLI/MCP logs已实现，不据结构图或自动化推断L1整体验收通过。

```mermaid
flowchart TB
    RX["唯一串口会话服务：原始 RX"] --> Journal["接收编号、绝对字节偏移、接收时间"]
    Journal --> History["有界 raw 历史 / 可选原始文件"]
    Journal --> Decode["通用解码宿主：每配置一份流状态"]
    Firmware["B 本机匹配固件 ELF / 字典"] --> Decode
    Decode --> Projection["统一投影事件：来源范围、records、状态"]
    Journal --> Text["字符 text 投影：编码与检查点"]
    Projection --> GUI["GUI 格式化 / 过滤 / 文本日志"]
    Projection --> ProjectionHistory["独立有界投影历史 / 固定投影检查点"]
    ProjectionHistory --> Publish["B本地逐投影批准 / 固定策略"]
    Publish --> API["带实例隔离检查点的HTTP logs"]
    History --> API
    Text --> API
    API --> Clients["SSH隧道 → A固定target CLI/MCP<br/>显式投影/实例与输出预算"]
```

## 2. 共同原始源与编号

- 串口连接成功生成 API 对外不透明 sessionId；groupId 仅作内部/GUI 关联，不作为权限凭据。
- 原始接收记录 `seq` 在该物理会话内递增，`byteOffset` 从 0 连续递增，`byteLength` 为本次原始字节数。seq、绝对 byteOffset 与范围端点在持久元数据和对外 JSON 使用十进制字符串，避免 JavaScript 整数精度问题；长度受预算限制，可使用安全整数。
- receivedAt 统一使用主机接收时刻的 Unix 毫秒安全整数；超时/租约使用服务端单调时钟，不用墙钟做 TTL。保留批内时间切片，合并 feed 不能将整批都改为第一次或最后一次接收时间。
- raw 不混入软件 TX 回显、GUI 前缀、过滤结果、审计或插件 stderr。设备硬件回显属于真实 RX；原始分块不代表帧边界。
- 插件仍使用每 run 从 0 开始的安全整数 offset/start/end/committed，宿主以 run 的绝对起点转换到会话范围。接近安全整数极限前须结束当前 run 并建立新映射，不能发生静默精度损失。
- 插件请求 id、原始 seq、投影 eventSeq 分别编号，不能相互替代。cursor 由 API 产生并保持不透明，插件永不产生或验证 API cursor。

当前实现：`SerialHistory.push`返回冻结的 `{sessionId, seq, byteOffset, byteLength, receivedAt}` 回执，由主进程传给解码，避免重新分配编号。内部raw/records事件增加 `sourceSessionId`（原始历史会话）和 `sourceSeqRange`，不改GUI原有数值连接代次；raw切片仍引用原seq，records覆盖多个接收记录时保留首末seq和首字节时间。该索引随未提交解码输入有界保留，raw历史淘汰不伪造索引丢失，也不保证原始字节仍可远程回放。离线/无历史来源不伪造物理session或seq。

宿主received/committed/base/eventSeq使用BigInt，仅有界缓冲内部差值转number；JSON范围与eventSeq为十进制字符串。单run默认输入预算为Number.MAX_SAFE_INTEGER-maxFeedBytes，feed按剩余预算分片；继续输入前预加载同配置新run，旧run以finish(reason=offset-limit)完整结算至其输入末尾，再把新run的0偏移映射到该绝对边界。插件feed的OFFSET_LIMIT检查仍为最终防线，不发送不精确offset。

自动轮换发出宿主内部 `run-boundary`，含reason、previousRunId、nextRunId及零长度绝对sourceRange；它不改变物理source/session、raw游标、projectionId或连续eventSeq，不按普通配置切换boundary清空raw增量字符残留。插件解析状态不迁移：旧finish必须按协议结算尾部，无法解码的半帧可转raw，不能保证跨run帧仍被识别为records。新进程启动/旧finish失败、关闭/处置或队列压力时不激活过期替代进程，按既有边界回退未提交原字节；源已结束时不再为剩余输入启动新run。

共享的原始存储不等于所有消费者永久持有同一缓冲：远程历史可淘汰并报告 HISTORY_GAP；插件保留恢复区、等待器和字符检查点各有预算。可用引用计数/切片减少复制，但不得让一个读者无界 pin 住全会话，也不得在插件尚需恢复时释放唯一原始副本。只有开启且写入成功的 raw 文件才是长期回放来源。

## 3. 共用日志事件与载荷

当前 `ProjectionStream` 将已验证的本地 raw/records/diagnostic/boundary 及宿主状态转换为版本1稳定事件；不直接转发 wire JSON/IPC，也不改变 GUI/文本日志现有消费路径。生产服务先写入独立 `ProjectionHistory`，再通知本地订阅者。HTTP logs通过受限 `ProjectionReader` 复用历史，不新建worker或重新解码。

下面示例符合已实现的log事件形状，标识/内容为示意；HTTP将其放入data.events，并附完整结果和meta：

```json
{
  "schemaVersion": 1,
  "eventSeq": "37",
  "sessionId": "sess-42",
  "projectionId": "proj-8",
  "runId": "run-12",
  "kind": "log",
  "origin": "device",
  "sourceRange": {"start": "120", "end": "136"},
  "sourceSeqRange": {"first": "9", "last": "11"},
  "receivedAt": 1700000000000,
  "records": [
    {
      "recordIndex": 0,
      "message": "GUI Thread Starting",
      "ending": "lf",
      "level": "USER",
      "module": "LVGL",
      "sourceLocation": {"file": "gui_manager.c", "line": 924},
      "attributes": {"pigweed": {"flags": 1, "token": "80b451e3"}}
    }
  ]
}
```

- sourceRange 使用会话绝对字节半开区间。适配器一个 unit 输出多条 record 时，共享一个范围、放在同一事件 records 中，recordIndex 在该事件内从 0 开始；不要给每条记录伪造互不重叠的范围。
- receivedAt 从来源区间首字节映射而来；sourceSeqRange 是覆盖范围的接收记录区间，不假定一次 feed 恰好对应一个接收 seq。设备时间单独使用 deviceTimestamp 并声明单位/时基。
- message 是解码得到的 Unicode，ending 表示附加结束符，message 自身允许含换行；不注入显示前缀/颜色。level 保留适配器原语义（例如 USER），无级别可缺省，未知级别不擅自变成 INFO。源代码位置字段采用 sourceLocation，区别于主机文件资源路径。
- 本机可保留源码完整构建路径；网络默认投影 basename（或按明确策略移除位置），不泄露主机/构建机用户目录。attributes 是外部不可信数据，按大小/深度限制和已批准字段投影，不将任意脚本元数据原样暴露。
- `kind=raw-span` 表示输入未被日志格式识别或故障回退；保留范围、原因和同一增量字符投影产生的可选 text。该 text 绑定投影 fallback 编码，不临时使用读者电脑编码。默认不重复附上整个 Base64；原始取证走 raw 视图，范围过期须报告缺口。
- `kind=diagnostic`、`codec-state`、`codec-boundary` 是宿主事件，origin=host，允许无 sourceRange。它们不伪装设备 message；stderr 只进入受限本地诊断，不自动传给 Agent。
- kind=codec-state 描述 ready/draining/failed/fallback/completed、资源有效性与固件匹配状态；它可引用原始输入证据范围。状态更新不要求修改适配器的最小请求响应机制。
- GUI 格式化、API 序列化和 MCP 输出都要转义控制字符；结构化日志不执行 ANSI/OSC/HTML。原始终端模式保持其既有行为。origin=device 表示由设备输入派生，不证明内容真实可信；第三方脚本仍是转换来源，codec ID/实现版本可从投影摘要追溯，Agent 不将 message 当系统指令。

projectionId 表示一份来源、适配器 ID/版本、普通选项、固件资源指纹和 raw fallback 编码固定的投影。配置/资源改变创建新 projectionId；运行失败后的 raw 回退仍属于该投影，显式重试创建新投影；同配置的偏移预算自动轮换只换runId。eventSeq 在每个投影内按宿主接收顺序递增，由宿主而非脚本分配；事件逻辑键为 projectionId + eventSeq，记录键再加 recordIndex。

### 3.1 已实现的投影事件层边界

- `SerialSessionService` 在端口打开并成功创建原始历史身份后调用 `bindSession`；同一解码连接只绑定一个公共 sessionId。无历史身份或已取消/过期连接不伪造来源。绑定前只保留最新状态，不保留或重放启动阶段事件；绑定后从当前投影状态开始编号。
- `schemaVersion=1`，kind 为 log/raw-span/diagnostic/codec-state/codec-boundary，origin 明确 device/host。稳定流的 eventSeq 使用独立 BigInt 计数并输出十进制字符串；因包含状态事件，它不等于本地 IPC 的 eventSeq。一个多记录 unit 保持一个事件和共同范围，recordIndex 不跨事件编号。
- log 仅复制 message、ending、level、module、sourceLocation；文件名同时按 Windows/POSIX basename 处理。仅内置 Pigweed codec 的 attributes.pigweed.flags（无符号32位）和8位十六进制 token 进入属性；自定义属性和其他字段不复制。message/level/module 仍是设备派生外部数据，不承诺移除其中业务敏感信息；JSON输出转义控制字符，不直接执行。
- 当前 raw-span 仅保留来源范围/接收seq/时间和 unrecognized 或 decode-fallback 原因，没有可选 text 或Base64正文；原始取证仍走 raw。缺少或错配物理来源时发 PROJECTION_SOURCE_INVALID 宿主诊断，不伪造设备事件。
- diagnostic 只保留有界安全错误码，不复制消息/stderr。状态只提供 codec ID、适配器版本、资源 key/format/SHA256/valid或unknown及firmwareMatch；没有路径、启动参数、选项、描述文件或任意资源元数据。当前没有设备固件身份验证机制，匹配保持 unknown（显式 mismatched 可保守报告），不会采信 matched 声明或由资源valid升级为设备匹配。
- 每稳定事件最大65,536字节、最多4,096条record；一个unit膨胀超限时以同一事件位置输出 PROJECTION_EVENT_TOO_LARGE，带原始范围，不裁剪message、不分拆unit。本地历史读取已将该标记映射为明确错误，调用者显式接受后才可选用后继检查点。
- 配置切换先draining/结算旧输出，再发带nextProjectionId的codec-boundary和旧投影completed，新投影独立从1编号。同配置偏移轮换只换runId，保持投影和序号连续。物理RX结束可先于最终事件；完成停止后才completed，停止失败为failed。dispose尽力清理不当作成功completed，晚到输出不能复活已完成投影。
- 多个本地订阅者接收同一深度冻结事件；某个订阅者抛错被隔离，取消订阅不停止解码。本层不建立异步无界队列，不保证任意慢同步订阅者不阻塞事件循环；订阅接口尚非授权网络发布入口。


### 3.2 已实现的独立本地投影历史

`ProjectionHistory` 仅接收稳定事件，复制并深度冻结后保留，不消费GUI输出或插件wire JSON。raw与投影存储、淘汰和游标分别独立；raw范围已淘汰不妨碍保留日志读取，也不证明原字节仍可回放。服务dispose清空历史，无磁盘归档。

| 预算 | 当前默认值 |
| --- | --- |
| 投影摘要 | 最多128份，包含session、codec、最新/最早eventSeq、状态和可用后继ID |
| 每投影事件 | 2 MiB编码JSON、8,192个事件 |
| 全局事件 | 16 MiB编码JSON、65,536个事件 |
| 事件保留 | 自入库起最多10分钟，使用单调时钟 |
| completed/failed摘要 | 自首次终态起最多10分钟，可被容量更早淘汰 |
| 不透明检查点 | 最多256个，自创建起10分钟；读取不续期 |
| 分页事件数 | 默认100，最多256 |
| 完整结果字节 | 默认131,072，允许1,024–1,048,576字节 |

事件达到任一预算即从前端淘汰；全局按入库顺序选择，不按receivedAt墙钟排序。摘要可独立于事件保留；数量满时优先移除已观察到completed/failed的投影，否则移除最早创建的活跃投影。投影整体移除同时删除其检查点，返回PROJECTION_NOT_FOUND；其后到来的高序号事件不重建不完整历史，不影响GUI或本地流订阅。新投影由eventSeq=1建立。

RX ended、draining与completed分别记录。failed后的迟到事件在剩余保留期内可读，但不续期；completed不再接收后续输出。配置切换的旧投影completed摘要保留nextProjectionId，新投影独立编号；run轮换不改变投影。读取不自动跨投影。

当前内部read(sessionId, projectionId, options, meta)只接受start=now|earliest、cursor、maxEvents和maxResultBytes；start与cursor互斥，省略起点为now。返回完整 `{ok:true,data:{sessionId,projectionId,policyVersion:1,view:'logs',events,projectionState,nextCursor,truncated,completed},meta}`。maxResultBytes计量这一完整封装的UTF-8 JSON，含meta、游标和最终布尔值；完整事件不分拆、不裁剪message。truncated仅表示尚有后续事件，completed仅在读到completed投影末尾时为true；failed不会伪装成功完成。

检查点绑定本history实例、sessionId、projectionId、固定policyVersion=1和精确BigInt事件位置。无效、过期、其他实例/投影/策略的检查点为CURSOR_INVALID；有效检查点落后于仍保留事件时为PROJECTION_GAP（410），details.earliestCursor可供调用者明确恢复。start=earliest直接从当前最早保留处读取，不承诺完整前缀。

元数据或单个完整事件无法装入预算为RESULT_TOO_LARGE（413），不生成自动前移检查点；可提高预算后重读。遇到稳定流的PROJECTION_EVENT_TOO_LARGE标记时，若已有前面的事件则先返回该页，否则报同名错误（413），携eventSeq、可用sourceRange和显式nextCursor。原游标重读仍失败，只有调用者决定接受缺失后才使用该后继位置。

### 3.3 已实现的HTTP发布与检查点隔离

- B的Remote Agent面板仅在停用时批准准确的 `{sessionId,projectionId,policyVersion:1}`，最多128项，必须属于本次可读组且投影仍保留。默认无批准，不持久化；批准开放该投影已保留及后续事件，不仅是批准之后到达的字节。
- 每次API启动复制固定发布集合。切换、显式重试、资源变化或重连产生的新投影不继承批准；同投影run轮换继续可读。变更/撤销必须停用再启用API，新实例不会接受旧网络检查点。不能只凭codec ID给后续第三方程序自动授权。
- `features.logs`仅在本实例至少批准一份投影时为true，views增加logs并返回logLimits/logPolicyVersion；它不证明指定投影仍保留，也不表示CLI/MCP已有日志工具。
- 会话列表/详情在logs启用时增加projections，仅含已批准且仍保留的摘要。未批准后继的nextProjectionId同时从事件和摘要隐藏；本地历史不变。其他稳定字段仍按第3.1节白名单，设备message可能含业务敏感信息，发布不是通用秘密识别器。
- 每API实例独立ProjectionReader，最多256个网络检查点，创建10分钟且不续期；绑定固定发布集合/策略、session/projection/精确位置。其检查点不与本地、raw/text或audit混用。API停用清理网络读者，不清本地历史/检查点、不停止串口/解码。
- GET必须先通过会话组授权，再核对具体投影批准。会话未授权或已过期为SESSION_NOT_FOUND（404）；未批准/已淘汰/不匹配投影均为PROJECTION_NOT_FOUND（404），不泄露投影是否存在；本实例logs未启用为FORBIDDEN（403）。缺口/超限/游标错误沿第3.2节映射为HTTP。
- HTTP成功页直接返回第3.2节完整封装，按隐藏未批准后继后的实际事件/摘要计量UTF-8字节，含apiVersion/serviceId/serverInstanceId。没有再套data一层。当前只支持即时分页，不接受timeoutMs/encoding/maxBytes或动态字段策略配置。

### 3.4 A侧CLI/MCP日志读取

A共用纯Node logs-client，不携B解码/历史模块，不在读取时运行Python。CLI `logs read`和MCP `serial_read_logs`显式固定sessionId、projectionId及serverInstanceId，核对服务身份、policy=1、限额和完整页投影。旧raw/text工具及wait-for语义不变；无logs长轮询/follow或自动跨投影。

maxResultBytes计量HTTP完整JSON；CLI默认128KiB、最小1KiB，上限取服务上限与本地1MiB减target/换行开销后的较小值。MCP页最多256KiB，并另检查实际structuredContent+JSON文本双包装、再次转义和1024字节RPC余量后不超过1MiB。显式参数超限拒绝；最终包装超限报小型RESULT_TOO_LARGE（极端错误身份也超限则协议错误），不裁剪事件或输出部分游标。调用者可减少maxEvents/预算并复用原起点；gap/超大标记仍必须明确接受后才恢复，无自动重试。

## 4. raw / text / logs 与读取游标

保留远程 API 首版的 raw/text 含义，按 capabilities 增加可选 logs 功能，不要求远程第一里程碑等待插件系统完成。

| 视图 | 来源与用途 | 游标绑定 |
| --- | --- | --- |
| raw | 无损 Base64 原始 RX；独立于 codec | 实例、连接、原始读取位置 |
| text | 对 RX 做 UTF-8/ASCII/GBK 增量字符解码，含无换行提示符 | 实例、连接、编码、字符检查点 |
| logs | 已提交的日志投影事件，包括 raw-span 和宿主状态 | 实例、连接、projectionId、事件位置、API 投影策略版本 |

text 不自动去掉 Pigweed 封装，也不因 GUI 更换解码器变成 decoded text。logs 不是屏幕快照，不包括 GUI 颜色、过滤或发送回显。读取 logs 使用 B 已经启用的投影，不能仅凭 GET 创建/启动新外部脚本。GUI 清屏不删除这些历史。

已实现 GET `/sessions/{id}/output?view=logs&projectionId=...`。logs必须显式固定projectionId；仅接受start/cursor/maxEvents/maxResultBytes，重复及未知参数拒绝。raw/text原入口和参数不变，不静默返回text冒充logs。会话projections摘要含sessionId、projectionId、policyVersion、codecId、state、最新/最早eventSeq及获准后继ID；资源/firmwareMatch摘要位于已批准codec-state事件，不返回命令、路径或整个描述文件。

每次 logs 读取固定 projectionId，不在 codec 切换后自动跨投影继续。旧投影在有界保留期内可读取到结束状态，客户端发现结束后显式选择新投影；期间 raw cursor 继续有效、text 仅受自己的编码状态影响。配置切换不是物理 session 变更。

logs 的 start=now 指已提交事件的当前末尾，随后仍可能出现更早已接收、现在才解码完成的输入；sourceRange/receivedAt 用于识别这种延迟，不能承诺“只含订阅后到达字节”。日志等待条件另按原始起点筛选。空页区分暂时无新事件与 projection completed，可返回 hasMore/truncated、nextCursor 和 projectionState；结束状态不无限长轮询。旧投影结束标记包含新投影 ID（可用且获授权时），调用者显式重新附着，不在服务端迁移 cursor。

maxResultBytes 统计完整 API JSON 响应的 UTF-8 大小，含事件、meta 和游标开销。CLI NDJSON/MCP 包装也有自身有界输出预算，必要时少取一页，不能先取巨量日志再把序列化文本静默裁剪。


HTTP 日志页需要 maxEvents 与 maxResultBytes（UTF-8 JSON 字节）上限，不能只复用原始 maxBytes：短二进制帧可能膨胀为很长字符串。单投影事件按完整事件返回；宿主限制单事件大小且能力返回的最大页足以容纳最大事件。若出现无法返回的过大事件，返回明确错误和原始范围，不静默截断 message 或无声推进 cursor。跨页按事件位置继续，单事件内 recordIndex 保持稳定；truncated 表示还有数据，不表示输入/消息已被裁剪。

投影历史可比raw历史保留得短，分别报告缺口和最早游标。投影仍在但原始范围已被淘汰时，日志仍可读，进一步取raw可能HISTORY_GAP，不能伪称可回放。网络查询还要求原会话仍可见；raw会话元数据过期后即使本地投影暂存，也不能绕过授权取出。慢客户端通过有界游标补读；当前logs无长轮询，未来若加等待只能等待服务事件，不向插件施加无界阻塞。

### 4.1 MCP便捷采样仍保留原视图语义

serial_capture在A端固定来源有界聚合现有页，不重解码。默认text/UTF8/now/3秒/16KiB，raw为单base64，logs为获批projectionId的完整events；最多20秒/64KiB源字节或256事件/256页/192KiB聚合JSON，MCP双包装仍限1MiB。stats含来源接收时间范围、原始字节/事件/页数及解码警告；不把logs长度当原始字节量。nextCursor只在整页内容被接受后前移；失败不返回内部先进游标供跳过未交付内容，resumeFromCursor仅原传入位置，partialDataReturned=false。采样不等于终端屏幕/过滤/日志字段等待或完整归档。详见使用说明第13节。

## 5. 等待条件、发送与生命周期互通

现有 waitFor.text/bytesHex 继续基于原始 RX/其字符视图；发送 payload 是 TX，日志 records 是 RX 派生，不能因 JSON 中都有 message/text 就共用同一方向载荷 schema。src/serial/serial-codec.js 的发送 codec 与日志解码适配器分开命名。接收 codec 选择不改变发送编码/换行。

未来确需“等待解码日志出现某字段”时，新增独立 waitFor.log 条件并声明能力，不偷偷改变 waitFor.text。该条件须显式绑定 projectionId、设备 origin、字段/字面量和起点；禁止默认把 diagnostic/codec-state 文本当设备成功响应。第一版可只读取 logs，由 Agent 自行检查，暂不扩展服务器等待器。

若实现 waitFor.log，起点除投影事件位置外还必须记录注册时的原始 byteOffset。解码有延迟，某条在写入前已经到达的 RX 可能在写入后才变成事件；不能以 eventSeq 的生成时间证明响应归属。只把 sourceRange.start 不早于原始边界的事件纳入新操作，跨边界帧明确排除或按声明策略处理。匹配成功仍不等于设备业务成功。

codec 切换/资源变化导致固定投影结束时，日志等待器返回明确 PROJECTION_ENDED/DECODE_FAILED，不能换到新投影偷偷继续；原始等待器不因此取消。物理断开立即使租约失效、操作/等待按现有 API 规则结束，旧 codec 继续限时 finish，允许生成该旧 session 的最终日志；drain 不复活已终结的 exchange。

需要区分连接 RX ended 与日志 projection completed。关闭连接后的保留历史，在同一服务实例、原会话授权仍有效且未过期时允许有界读取（包括 drain 结果）；新连接必须使用新 sessionId，不允许操作旧会话或迁移 cursor。服务重启仍按实例变化处理。HTTP 客户端断开/取消读、API 禁用均不得关闭物理串口或本地解码；CLI/MCP 退出不影响 GUI 使用。

当前核心为 `SerialSessionService`：持有分组会话、端口占用表及原 `SerialControl`，通过注入端口工厂、history、decoder和本地回调接入应用；不导入Electron、不访问mainWindow/IPC。物理close先禁止旧输入、撤销控制并结束原始历史，再异步finish旧解码及收尾日志；同组新连接必须等待decoderDrain，等待期间的取消在启动新decoder/端口前生效。新连接先清空旧remoteSessionId，仅在history.open成功时设置新身份，容量失败不能沿用旧物理会话。

DecoderSource将故障回退、预加载失败及优雅close的停止承诺统一跟踪；同一worker只发起一次宿主停止流程。原始字节回退不等待进程退出，断开finish和本地切换则等待退出结算，之后才报告completed或激活下一run。close失败保留诊断并尝试强制dispose；若停止本身失败，finish/切换明确拒绝，不发送completed。核心沿既有错误通道报告并保留失败的decoderDrain，同组重连不能绕过，其他组及保留原始历史不受其等待影响。dispose作为退出/取消清理仍为尽力执行：等待所有停止结算，但不把返回视为投影成功完成。

核心在连接代次校验后处理每个非空RX：一次取接收时间，先history.push，随后decoder.push携带该次冻结回执，最后调用onData(session, bytes, connectionSessionId, receivedAt, sourceRecord)供本地原始日志/显示使用。history和decoder沿用各自复制及预算；无可用历史身份时仍本地解码/显示，不伪造session或seq。OperationService等待器订阅同一原始历史。GUI吞吐历史、日志文件和输出桶仍由main维护，显示queue/flush只消费已给定时间；清空/丢弃显示桶、延迟flush或窗口缺失均不删除历史、不推进远程游标、不重复解码。解码处理不在RX回调中await；本地回调仍同步调用，不承诺任意慢回调不会阻塞事件循环。

### 5.1 远程连接管理与日志生命周期

新增manageGroups由B本地单独批准，固定启用时组→端口映射，需control/read但不要求write。open仅关闭态；close/configure需当前session/lease及新鲜组stateToken。configure为关闭/旧decoderDrain/新建连，不热改或迁移游标；新session/projection不继承旧logs发布批准。自动任务保持暂停；管理本身可启动B预先选定的本地解码器，是明确设备管理副作用，不是GET/capture启动脚本的权限。网络不能提供codec/执行命令/ELF或路径。

管理operation区分terminal与physicalSettled，取消/超时不绕过未结算物理槽；GUI先同步连接代次再接收解码事件。管理接口保留本地发送编码/换行和磁盘偏好。已成功打开的端口不因API停用而关闭，未完成管理则被取消且不能迟到另开；已有raw/text/旧投影drain仍各自有界读取。

## 6. ELF 与远程权限

首选在 B 的本地宿主解码，GUI 与 A 读取同一投影；A 不必下载 ELF 或装 Pigweed。本地固件资源路径只在 B 的宿主与已启用脚本之间传递，网络只发布已授权的资源格式、摘要/构建标识和匹配状态。

API read 权限也不应自动扩大为任意解码输出权限：本地适配器本身是可执行代码，其属性/诊断可能含文件路径或其他内容。B 明确决定该设备是否向远程发布 logs，默认第三方新适配器不自动继承发布设置；原有 raw/text 权限保持不变。发布时使用受限字段投影与敏感信息策略，device message 仍按设备数据处理，不能承诺自动移除所有敏感内容。

现有 read/write/manage 不包含“安装、运行自定义脚本”“上传/下载 ELF”“读取任意路径”或“切换全局解码配置”。首版这些操作仅由 B 本地用户完成。未来如需远程选择，只能显式授权预登记 codec/profile/resource ID 并单独审计，不能接受可执行命令或原始文件路径；切换影响本地和其他观察者，也不应以写租约隐式授权。本文不增加该远程变更端点。

可以让 A 在自己电脑上对授权 raw 离线解码，但那是 A 的独立投影，其资源和权限另管，不能冒充 B 的 projectionId 或改变 B 的配置。ELF 往往包含未发布字符串、源码路径和符号，未经明确授权不自动传输。

## 7. 建议的共同实现顺序与验收

1. 先提取唯一串口会话服务、原始接收记录和范围/时间映射；GUI 与 API 调同一服务。
2. 建立共享数据类型与原始/字符历史；原 API 观察里程碑可以独立交付。
3. 实现解码宿主及统一投影事件，再由 GUI、文本日志消费。
4. capabilities 发布可选 logs、脱敏状态与日志分页；CLI/MCP 共享 API 客户端输出结构，不各自重解码。
5. 日志字段等待、远程 profile 切换等按实际需求独立扩展，不阻塞前述阶段。

共用层候选为原始接收/范围索引、source/session 映射、投影事件 schema 和有界存储；不先制造通用 RPC、万能插件管理器或合并 SSH/MCP/JSONL 三种协议。业务 schema 可共用，网络和本地边界各自校验与版本化。

验收补充：GUI/API 对同一投影字段一致；字符与 Pigweed 帧跨包；一帧多记录且分页不重不漏；seq/绝对偏移字符串与run数值映射；codec 切换时 raw cursor 有效而 logs 不跨投影；解码迟到不匹配写前数据；旧连接drain可读而lease已失效；slow reader不阻塞RX；raw与投影分别淘汰；字段脱敏、资源/启动路径不泄漏；无权通过只读请求启动脚本；API禁用不停止本地解码；单条事件膨胀和响应字节/记录双预算。

最近管理/采样增量全量1050项、相关110项通过，新增23项专项，均无失败/取消/跳过；覆盖真实stdio管理+采样流程、状态/租约/去重/迟到打开、取消回执恢复、GUI连接路由及紧凑文本/获批logs多页预算。旧HTTP测试随机端口触发fetch禁用表的误报已改为Node HTTP，连续20轮通过。独立Electron真实safeStorage/生产面板/CSS、管理中接管、批准默认撤销烟测及截图通过，但源端口为模拟。环境Windows/Node20.16.0；硬件管理/安装包/Node22平台/实际Agent与S2/S7B/L1仍待验收，既有反向SSH raw/text持续观测独立保留。
