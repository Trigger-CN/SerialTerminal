# 远程 Agent 接入：当前实现使用说明

当前提供回环HTTP API、多目标CLI、raw/text历史、租约/接管、write/wait-for/exchange恢复及独立有界内存审计，并已实现固定target的本地stdio MCP基础适配器。CLI/MCP共享不含运行时的独立tar.gz便携包，需Node>=22.12，无须npm install；先按[快速开始](../cli/README.md)配置。用户已报告真实反向SSH只读及持续观测通过；MCP实际Agent互通、控制/写入实机验收、logs及原生免运行时CLI仍待完成。

完整路线见 [开发计划](REMOTE_AGENT_IMPLEMENTATION_PLAN.md)，长期接口见 [API 设计](REMOTE_AGENT_API_DESIGN.md)。本页描述当前代码，不将设计中的全部命令当作现有能力。

## 1. B：启用串口终端 API

1. 启动 SerialTerminal，在左侧栏 **设置** 标签页顶部点击 **Remote Agent / 远程访问**。
2. 设置 B API 端口（默认 17321）、A 转发端口（默认 17322）。
3. 勾选允许读取的串口组；按需另勾控制租约及远程发送。发送组必须同时有读取/控制授权，原有控制勾选不会自动升级为写权限。所有共享令牌持有者权限相同，当前不是多主体 ACL。
4. 点击启用，确认状态中的 READ、CONTROL LEASES/NO CONTROL、WRITE/NO WRITE，以及回环 endpoint、serviceId 和实例 ID。
5. 显示访问令牌，将其通过已授权的安全方式提供给 A。不要提交到仓库、普通 target 配置或对话日志。关闭面板会清除令牌文本显示。
6. 正常连接目标串口。也可先连接再启用 API，已保留的接收数据可读。

API 每次启动应用默认关闭，分组授权和端口选择本次运行有效，不自动从磁盘启用。停用 API 不关闭串口或本地解码；重启 API 更换 serverInstanceId、清空游标并失去旧 operation 查询入口，但仍连接的物理 sessionId 和已保留 raw 数据可保持。重新核对会话并选择读取起点，不能沿用旧游标。

serviceId 和加密令牌保存在用户数据目录独立文件 `remote-api-identity.json`，不放入普通应用配置。使用 Electron safeStorage；无可用系统加密或后端为 basic_text 时拒绝启用，不回落明文。文件损坏/不可解密时报错，不自动替换身份。复制用户配置可能复制服务身份，应由部署者明确处理。

撤销凭据：先停用 API，点击“撤销旧令牌 / Replace token”，再向合法客户端分发新令牌并重新启用。serviceId 保持不变，旧令牌不再有效。当前无法单独撤销某一个客户端。

## 2. A：建立 SSH 隧道

前提：B 有已配置、可访问的 SSH 服务与账号；核对主机密钥指纹，按既有 SSH 流程认证。示例：

```sh
ssh -N -T -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -L 127.0.0.1:17322:127.0.0.1:17321 user@computer-b
```

SSH 保持运行，API 地址为 `http://127.0.0.1:17322/api/v1`。隧道监听成功不代表 B API 已可达，下一步用 targets inspect 检查。面板的 A 转发端口用于 HTTP Host 允许列表，必须与隧道本地端口一致。

若A不能主动访问B，而B可SSH连接A，可在B运行反向转发（先核对A主机密钥，替换账号/主机）：

```sh
ssh -N -T -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -R 127.0.0.1:17322:127.0.0.1:17321 user@server-a
```

此时A仍访问自己的 `http://127.0.0.1:17322/api/v1`；A的SSH服务需允许该回环远程转发。不改API监听地址，不开放公网转发。用户已在此拓扑完成COM8/921600实际设备日志读取及持续观测。

多个 B 使用不同 A 本地端口，如 lab-b 使用 17323；在各 B 面板中填写对应端口。每个 B 保持自己的 17321 也可以。

应用不安装 SSH、不修改防火墙、不管理 SSH 密码或隧道。仅允许通过配置的回环 Host，拒绝浏览器 Origin，所有 API 请求都需要 bearer 令牌。

## 3. A：配置多个目标

推荐运行 `node scripts/package-cli.js` 或 `npm run dist:cli`，将 `dist/cli/serialterminal-cli-版本.tar.gz` 上传并解压，无须复制整个仓库或执行npm install。包内含启动器、配置模板、CLI/MCP客户端、文档及校验。服务器需Node>=22.12；未捆绑运行时。源码入口为 `cli/st.js`，仅依赖纯Node客户端模块，A不需Electron/串口原生依赖/Python。包内快速开始介绍两条check命令；check仅GET，session必须显式选择。

在 A 的显式路径建立 targets.json，serviceId 从对应 B 的本地面板核对：

```json
{
  "targets": {
    "lab-a": {
      "endpoint": "http://127.0.0.1:17322/api/v1",
      "expectedServiceId": "填入电脑B1面板中的serviceId",
      "tokenEnv": "LAB_A_TOKEN"
    },
    "lab-b": {
      "endpoint": "http://127.0.0.1:17323/api/v1",
      "expectedServiceId": "填入电脑B2面板中的serviceId",
      "tokenEnv": "LAB_B_TOKEN"
    }
  }
}
```

`tokenEnv` 是凭据环境变量名，只会读取该目标对应变量；不要在 endpoint URL 放用户名、密码或令牌。通过你所用 Agent/终端的安全环境注入设置 LAB_A_TOKEN 等变量，本页不提供记录真实令牌的命令样例。

每次显式 `--target`，或由人添加 `"defaultTarget": "lab-a"`。未选择且无默认值返回 TARGET_REQUIRED。不会自动选唯一目标、最近目标或其他可达服务。

首次配置和后续修改目前手动编辑文件；targets list/inspect 只读，不自动信任或登记服务。当前只支持配置文件目标，不支持临时 --endpoint、自动发现或 target 增删命令。

## 4. CLI 命令

以下在项目根目录执行；可用 SERIALTERMINAL_CONFIG 环境变量代替每次 --config。

```sh
node cli/st.js --config targets.json --target lab-a check --json
node cli/st.js --config targets.json --target lab-a check --session SESSION_ID --json
node cli/st.js --help
node cli/st.js --config targets.json targets list --json
node cli/st.js --config targets.json --target lab-a targets inspect --json
node cli/st.js --config targets.json --target lab-a capabilities --json
node cli/st.js --config targets.json --target lab-a sessions list --json
```

检查返回 meta 中的 target、serviceId 和 serverInstanceId。serviceId 不符即拒绝；同一个 follow 进程检测到实例变化也停止，不自动用旧游标继续。SSH 主机校验与 serviceId 分别检查主机和应用，不互相替代。

从 sessions list 结果复制 sessionId 后读取，示例 sess-42 为占位值：

```sh
node cli/st.js --config targets.json --target lab-a output read --session sess-42 --start earliest --view text --encoding utf8 --json
node cli/st.js --config targets.json --target lab-a output read --session sess-42 --view raw --start earliest --max-bytes 16384 --json
node cli/st.js --config targets.json --target lab-a output follow --session sess-42 --view text --encoding utf8 --start now --format ndjson
```

- 有限命令成功时 stdout 是单个 JSON 对象，--json 可显式声明；失败/诊断写 stderr，失败时 stdout 不保证有结果。设备控制字符保留为 JSON 转义，不直接执行到 A 的终端。
- follow 必须指定 NDJSON，Ctrl+C 退出；不向串口发送 Ctrl+C 字节，不自动重连或重试。
- 分页继续时传 `--cursor 返回的nextCursor`，沿用相同 view/encoding，不再传 --start。
- raw 返回记录 Base64；text 是原始 RX 的字符解码，不是 Pigweed logs、终端屏幕或过滤结果。
- text 会立即给出完整字符，包括无换行提示符；不完整字符保存在游标检查点里，可能出现已消费输入字节但本页 text 为空。不要用 records 的字节分块自行切分 text。
- 同一游标可重复读取；输出预算会让结果 truncated=true，使用 nextCursor 继续。服务不将游标当字节偏移对外解析。
- 连接结束后，在保留期内读旧 session 得到 completed=true；新连接使用新 sessionId，不能把旧 cursor 移过去。

退出码：0 请求成功，2 参数/配置，3 鉴权，4 身份/游标/历史冲突，5 等待超时，6 网络或执行未知，7 其他 API/操作失败，130 用户取消；error.code 更精确。operation get/find 成功查询失败终态仍返回 0；提交加 --wait 时失败终态返回错误，并在 details.operation 保留结果。

## 5. 控制租约和人工接管

先在 B 面板勾选组的控制租约权限；A 从 capabilities 取得当前 serverInstanceId，从 sessions list 取得 sessionId。租约默认 30 秒，允许 1–120 秒。每次新动作使用新的 request-id；网络失败保留原标识并查询状态，不自动重发申请/续租等未知变更。下列 srv-current、sess-42、lease-returned 均须替换：

```sh
node cli/st.js --config targets.json --target lab-a control acquire --session sess-42 --instance srv-current --request-id acquire-001 --controller agent-a --ttl-ms 30000 --json
node cli/st.js --config targets.json --target lab-a control renew --lease lease-returned --instance srv-current --request-id renew-001 --ttl-ms 30000 --json
node cli/st.js --config targets.json --target lab-a control release --lease lease-returned --instance srv-current --request-id release-001 --json
```

- 同一连接同时只能有一个租约；本地发送尚在队列或写回调未结束时申请返回 BUSY。
- 租约生效后拒绝本地逐键、粘贴、输入、快捷发送；周期与接收触发保持暂停。
- B 的面板显示控制者标签和剩余秒数，可“收回控制”。到期、释放、串口断连或 API 停止都会失效。
- 释放或收回后可手动发送；自动任务必须在 B 面板点击“恢复自动任务”。恢复只允许原本启用的任务继续，不改变任务配置。
- controller 是显示标签，不能用来证明独立客户端身份。当前共享令牌下的持有者属于同一授权主体；知道 leaseId 的授权持有者能续租/释放。
- 重复成功请求在同一 API 实例内返回原回执，不延长原租约。回执保留 10 分钟，最多 1000 项，满时拒绝新变更。回执描述原动作；当前状态查看 sessions。超过保留期不要用旧 request-id 重发。
- 独立 acquire 不后台续租。操作提交加 --wait 时立即续租到 30 秒，之后每 10 秒续租；网络失败不重试。Ctrl+C 尽力取消已知 operation，不释放调用者显式提供的租约，也不向串口发 0x03；仍可主动 release 或等待 TTL。
- capabilities.control/write 分别按控制/发送授权报告，只有 write=true 的组可以创建 write/exchange。


## 6. 可恢复操作

先申请租约，再执行。下列 ID 均为占位值；每个新动作使用新的 request-id：

```sh
node cli/st.js --config targets.json --target lab-a exchange --session sess-42 --instance srv-current --lease lease-returned --request-id exchange-001 --text AT --newline crlf --expect-text OK --timeout-ms 3000 --wait --json
node cli/st.js --config targets.json --target lab-a write --session sess-42 --instance srv-current --lease lease-returned --request-id write-001 --hex "00 0D 0A" --json
node cli/st.js --config targets.json --target lab-a operation get --instance srv-current --id op-returned --json
node cli/st.js --config targets.json --target lab-a operation find --instance srv-current --request-id exchange-001 --json
node cli/st.js --config targets.json --target lab-a operation cancel --instance srv-current --id op-returned --request-id cancel-001 --json
node cli/st.js --config targets.json --target lab-a wait-for --session sess-42 --instance srv-current --request-id wait-001 --cursor raw-cursor --expect-text READY --timeout-ms 3000 --wait --json
```

- 不加 --wait：返回 accepted operation；加 --wait：每 500ms 查询，写操作同时续租。查询或续租网络失败立即结束客户端等待，并附带 operationId/requestId 供恢复。
- POST 返回丢失时，用原实例和 request-id 执行 operation find。若找到，继续 operation get；若结果已过期/实例变化，不能假设未执行，更不能自动换 ID 重发。
- 同实例、保留期内，同 request-id/规范化载荷返回原操作，不再次发送；不同动作/会话/租约/载荷返回 IDEMPOTENCY_CONFLICT。请求摘要包含 payload，不保存原发送内容到终态记录。
- write 等待本地写回调及 drain；exchange 先安装 RX 匹配，再提交 TX，同时要求 drain 与匹配完成。它们都不证明设备业务执行成功。
- wait-for 只需读取权限，必须提供同会话当前保留的 raw 游标，明确从何处观察；text 游标不可代用。可先 output read --view raw --start now 获取。
- payload 支持 --text/--hex/--base64 三选一；text 的 --encoding 为 utf8/ascii/gbk，--newline 为 none/cr/lf/crlf，默认不加换行；二进制不追加换行。
- 匹配只支持 --expect-text 或 --expect-hex 字面量，可用 --match-encoding 指定字符编码。跨包匹配原始 RX，不处理终端屏幕/ANSI，也不匹配解码 logs。匹配到普通异步日志不证明其属于本条命令。
- 结果区分 not_submitted/submitted/write_callback/drained；bytesWritten 在回调完成前为 null。超时、取消、断连及接管可终止等待，已提交字节可能仍执行，executionUnknown=true。终态不会被晚到 RX/drain 复活。
- 同会话最多一个活跃 operation。取消/超时不会撤销底层写：未结束的写仍占发送队列；驱动 60 秒不完成回调/drain 时阻止后续发送，须本地断开重连。
- 发送最多 64 KiB；条件最长 4096 字节；最长操作 60 秒；默认/最大响应 64 KiB，--max-response-bytes 可缩小。响应满则 OUTPUT_LIMIT，不声称已完整匹配。
- 每实例最多 32 个活跃操作、1000 个保留操作、总计 8 MiB 响应预留预算；终态保留 10 分钟，满时拒绝新操作，不提前移除保证期结果。游标仍受独立有界检查点预算，操作结果本身保留 Base64 响应。
- 操作服务为内存状态，API 停止会结束活跃操作并丢失其网络查询入口；重启实例不恢复执行。没有 exactly-once 或跨崩溃恢复保证。


## 7. 当前 HTTP 能力和限额

已实现 GET：

```text
/api/v1/capabilities
/api/v1/sessions
/api/v1/sessions/{id}
/api/v1/sessions/{id}/output
/api/v1/operations/{id}
/api/v1/requests/{requestId}
/api/v1/audit
```

POST 支持租约申请/续租/释放、`/sessions/{id}/write|wait-for|exchange`、`/operations/{id}/cancel`。全部要求 JSON、X-Service-Id、X-Server-Instance-Id 和 Idempotency-Key；租约/取消体上限 4096 字节，操作 JSON 上限 512 KiB，解码后的 TX 另限 64 KiB。未知字段拒绝。GET operation/request 当前为即时快照，不提供长轮询参数。manage/logs/mcp=false。

默认：每会话 8 MiB 原始数据、全局 64 MiB、每会话最多 32768 接收记录、64 个保留会话；关闭会话保留 10 分钟。原始记录可能比字节预算更早触发淘汰。历史只在内存，不保证断电留存。GUI 清屏不清历史，停用 API 不停止采集。

单页最多 64 KiB 输入字节、256 个来源片段；默认 16 KiB。文本页可持有最多一个未完成字符。长轮询最多 25 秒，最多 32 个等待读取/HTTP 并发，服务速率 100 请求/秒。游标检查点全服务最多 256 个，每个自创建后最长 10 分钟，可因容量更早淘汰并返回 CURSOR_INVALID；重复读取同一游标不刷新其寿命。后续页会得到新的检查点，不承诺原游标永久保留。

HISTORY_GAP 返回 earliestCursor 和 decoderReset=true：调用者决定是否接受缺口，再用该游标继续。不静默跳过，不把缺口伪装为“设备没有输出”。API 停用/重启或服务实例变化后应重新查看会话和选择读取起点。

## 8. 实现与验证范围

源码核对基线为 `a5f4f4b` 后的S7B独立投影历史增量；最新全量回归 **1003项通过，0失败/取消/跳过**。本次新增16项历史测试，相关69项通过：完整UTF-8结果字节/事件双预算、各级淘汰/缺口、检查点隔离/过期、配置后继、失败晚到不复活和raw独立保留，含真实Python JSONL生产无窗口收尾/重连。既有稳定事件、审计、操作恢复、CLI/MCP及GUI相关回归继续通过。本轮没有网络logs验收；环境Windows/Node20.16.0，不代表目标Node>=22.12或硬件偏移自然累积至上限验收。

隔离配置下Electron冒烟验证真实safeStorage、读取/控制/独立写授权、HTTP租约exchange与drain、接管/恢复及API启停，加载生产CSS并检查截图。设备由模拟端口提供；不是完整主窗口、物理串口或安装包验收。

用户实机报告：Linux服务器A经反向SSH连接B，通过令牌和服务身份核对，读取COM8（921600）实际设备日志，持续观测验证通过。未提供Node版本、观测时长或吞吐测量，不能扩展为Node22/性能验收。控制租约、写入、隧道故障及重连未实测。

连接/取消/清理及 RX 历史/解码分发已迁入无窗口依赖的 SerialSessionService，GUI 与远程使用同一会话/SerialControl；main 适配原始日志、显示批处理及吞吐历史。显示桶清空/延迟/窗口缺失不删历史、不重解码。故障解码器退出前同组重连等待，停止失败则报告错误并拒绝重连；其他组及 retained raw 独立。核心本地回调仍同步执行，慢回调可能阻塞事件循环，高吞吐需实测。

已实现独立有界内存审计及API/CLI/MCP只读查询（第11节），以及解码稳定事件层、生产服务本地订阅和独立有界投影历史。后者默认每投影2 MiB/8,192事件、全局16 MiB/65,536事件、128份摘要及10分钟单调保留；完整结果分页和检查点仅供B内部使用，详见 `SERIAL_DATA_CONTRACT.md` 第3.2节。尚无logs读取命令、HTTP路由或发布授权，features.logs仍false。磁盘审计归档、多主体ACL、远程manage和免运行时CLI后置；实机、Agent、平台和桌面包门槛见第10节，已勾选代码不代表M1–M3整体验收。

## 9. 本地 stdio MCP

在A的Agent客户端中配置以下进程。MCP复用同一targets.json/tokenEnv，每个进程必须显式 `--target`，即使配置了defaultTarget也不能省略。它不创建SSH隧道，不接收工具参数中的URL，不自动选串口。

```sh
node cli/st.js --config targets.json --target lab mcp serve --stdio
```

它由MCP客户端启动，通过stdin/stdout传协议消息，手动执行后等待输入是正常现象。示例配置（绝对路径替换为实际解压目录，环境凭据由客户端安全注入；不要在普通JSON保存真实令牌）：

```json
{
  "mcpServers": {
    "serialterminal-lab": {
      "command": "node",
      "args": ["/path/serialterminal-cli/cli/st.js", "--config", "/path/serialterminal-cli/targets.json", "--target", "lab", "mcp", "serve", "--stdio"]
    }
  }
}
```

Agent客户端进程需继承targets.json中tokenEnv指定的环境变量；另一个终端的export不会自动传入已经运行的Agent。多目标时复制MCP服务项并分别指定target，不在工具调用中切换目标。

- 协议仅支持 `2025-06-18`，其他版本初始化请求返回此支持版本，由客户端决定是否兼容。未使用SDK或新增npm依赖，实际Agent客户端互通尚待验收。
- 启动先访问capabilities并核对serviceId，失败只写stderr并退出；stdout仅MCP JSON-RPC。API实例变化后停止对应调用，需人工核对并重启适配器，不自动接受新实例或恢复写控制。
- 先用 `serial_list_sessions`，从结果取得sessionId和meta.serverInstanceId。所有会话/审计读取、租约、提交及操作查询/取消都需显式serverInstanceId，不能拿serviceId代用。
- 读取工具：`serial_list_sessions`、`serial_read_output`；audit=true 时另有 `serial_read_audit`（第 11 节）。分页沿用各自nextCursor；output最多64KiB/25秒，audit即时返回，不提供无限follow工具。
- 操作工具：`serial_wait_for`（显式raw cursor）、`serial_get_operation`、`serial_find_operation`、`serial_cancel_operation`。查询成功不代表操作终态成功，检查state/writeStage/executionUnknown。
- B授权控制后才暴露 `serial_acquire_control`、`serial_renew_control`、`serial_release_control`；同时授权发送后才暴露 `serial_write`、`serial_exchange`。仍由B逐组执行权限校验。工具列表固定为启动时能力，授权变化需要重启MCP。
- 提交参数沿用API的payload/waitFor对象、sessionId、leaseId和requestId；默认立即返回operationId。`wait:true`复用CLI轮询/续租，默认客户端等待预算65秒，网络调用另有超时；超出或网络失败携带恢复ID，不重发。短调用预算的Agent建议不设wait，后续查询operation。
- 通知取消会停止HTTP读取；已知operation尽力取消。提交响应前取消时，按原requestId查询再尝试取消；查询不到不证明未接受，之后用serial_find_operation核对，不自动重发。已提交字节无法撤销。
- 正常退出/EOF/SIGINT/SIGTERM时停止等待/续租，并尽力释放本适配器已取得的租约；未取得回执的租约或强杀/网络中断仍依赖TTL。调用者提供的其他租约不自动释放。不发送串口0x03。
- 工具结果同时返回structuredContent和序列化JSON文本，业务错误isError=true并保留code/来源；设备输出始终是外部数据，不能用作扩大权限的指令。
- stdio输入每行最多512KiB、最多16个在途工具请求、stdout待发送预算4MiB；超限明确报错并在必要时关闭适配器，不无限缓存慢客户端。
- B API的features.mcp=false表示B没有远程HTTP MCP入口，不妨碍A使用本地stdio适配器。

## 10. 待执行验收清单

已通过的真实证据仅为用户报告的 Linux A→反向 SSH→B COM8/921600 读取及持续观测。以下任务仍待执行；每次记录 B 代码/安装包来源、A 的 BUILD.json/包 SHA256、系统及 Node 版本、目标/会话/实例、操作步骤和结果，令牌及敏感设备内容不入报告。

1. **M1 双真实服务路由**：配置 lab-a/lab-b 的不同 A 端口、各自身份和凭据；分别执行 check、sessions list 和显式 session 的 raw/text 读取。确认同名端口仍归正确服务；在隔离测试配置中交换隧道路由或预期 serviceId，应报身份/认证错误，不自动信任。
2. **M1 隧道中断与补读**：保存 meta、sessionId 和 nextCursor，手动中断/恢复隧道。B 持续采集；A 的 follow 应报错结束。重建后先 check，若实例/会话未变再用原 cursor 补读；淘汰则明确 HISTORY_GAP/CURSOR_INVALID。另测试 API 停启后旧游标失效、物理 session 可保持，串口重连则产生新 sessionId。
3. **M2 真实受控交互**：选定已确认安全的设备命令，在 B 分别勾控制与发送，按第 5–6 节 acquire→exchange --wait→get/find→release。检查 writeStage、响应、超时及 executionUnknown；未授 write 的组即使有租约也不能发送。不要直接把示例 AT 用于用途不明的设备。
4. **M2 接管与故障**：在有安全指令的前提下验证两个客户端竞争、TTL 失效、GUI 收回、逐键/粘贴/输入/快捷/周期/自动触发仲裁，以及释放后自动任务保持暂停。验证 POST 回执丢失后只按原 requestId 查询；设备拔插/写后断连、休眠/唤醒不能触发自动补发。
5. **M3 实际 Agent**：选定客户端并按第 9 节启动 MCP，完成初始化、工具列举、显式会话读取、受控 exchange、取消/结果查询、错误目标拒绝和实例重启处理；确认 stdout 无诊断混入，退出租约按回执/TTL 收尾。协议子进程测试不能代替此项。
6. **S2/S8 平台及安装包**：在要求的 Node >=22.12、Windows/Linux 环境用解包 CLI 复现；B 安装桌面包后验证 safeStorage、API 开关、Python/解码资源、完整窗口和收尾。记录高吞吐/慢读的持续时间、速率、内存/淘汰及 GUI 行为，区分显示丢弃与 raw 历史缺口。

独立审计已通过预算、缺口、权限/字段排除、写入结算及 CLI/MCP 自动化；实机受控流程中还需核对其关联事件。S7B logs 尚需先实现，再另做契约/权限/保留/脱敏验收。

## 11. 读取独立审计事件

使用包含本次审计增量的 B 和重新构建的 CLI；先从 capabilities 核对 `features.audit=true`、`auditLimits` 与当前 `serverInstanceId`。已交付的旧只读包/MCP 包保持不变，不因源码更新获得此命令。读取不需要租约或 write 授权，所有共享令牌持有者拥有同一审计可见范围。

```sh
node cli/st.js --config targets.json --target lab-a audit read --instance INSTANCE_ID --start earliest --max-events 100 --json
node cli/st.js --config targets.json --target lab-a audit read --instance INSTANCE_ID --cursor AUDIT_NEXT_CURSOR --max-events 100 --json
```

替换 INSTANCE_ID 和 AUDIT_NEXT_CURSOR。start 与 cursor 互斥；默认 start=now，只取得当前尾部检查点。earliest 从仍保留的最早事件开始。成功结果 `data` 为 `{events,nextCursor,truncated}`，每页默认 100、最多 256 项，并受 64 KiB 审计 data 页预算约束（外层 HTTP ok/meta 不计入该预算）；truncated=true 时沿 nextCursor 继续。没有过滤、长轮询或 audit follow。MCP 的 `serial_read_audit` 接受 `serverInstanceId`、start/cursor/maxEvents，只有 B 声明 audit 能力才列出。

- 事件类型为 service/request/control/operation/write：API 启停，已认证允许列表 POST 的接受/去重/拒绝，授权组控制变化，操作状态及物理写入阶段/结算。seq 是十进制字符串，receivedAt 为接收时刻的 Unix 毫秒；principal 仅标记 shared-token/local/system，controller 标签不是独立身份。
- 元数据只含允许列表 ID/分组、控制代次、状态、错误码、长度和 TX SHA256 等；不复制令牌、leaseId、controller 标签、路径、TX/RX/响应正文、匹配条件或任意驱动错误消息。ID/分组名本身不得包含秘密。GET/未知端点/未认证、Host/限流拒绝以及本地逐键 TX 不记事件；这不是完整访问或安全日志。
- 每 API 实例最多保留 4,096 项、编码后 2 MiB、最长 10 分钟，单事件最多 4,096 字节。独立审计检查点最多 256 个，创建后最长 10 分钟，容量压力可更早淘汰，重复读取不续期；不能混用 output 的 raw/text cursor。
- 有效检查点之后的事件被淘汰时返回 `AUDIT_GAP`（HTTP 410、CLI 退出码 4），details.earliestCursor 给出最早保留起点。明确接受缺口后传该 cursor 继续；失效/外实例/误用游标为 CURSOR_INVALID。
- 取消后晚到的物理回调/drain 可另记 operationTerminal=true 的写入证据，原 operation 终态不变；驱动排空不证明设备业务成功。
- 审计只在内存，API 重启新建 journal；stop 在旧本地 journal 写 stopped 后关闭 API，无法再通过网络取该事件。没有磁盘归档、跨重启延续或 GUI 审计查看器。记录缺失、过期或被淘汰不证明未执行，不能据此重发未知操作。
