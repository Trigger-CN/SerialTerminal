# 远程 Agent 接入：当前实现使用说明

当前提供回环HTTP API、多目标CLI、raw/text历史、租约/接管、write/wait-for/exchange恢复、有界审计和固定target的本地stdio MCP。新增独立本地批准的串口管理（发现获准组/端口、打开、关闭、参数重配）及MCP `serial_capture` 有界紧凑采样，见第13节。解码日志仍需B逐投影批准；管理授权不扩大日志发布。新增内嵌Node v22.24.0的Linux/Windows x64单文件st，见[独立可执行版](REMOTE_AGENT_STANDALONE.md)；历史源码便携包仍需Node>=22.12、无须npm install。先按[快速开始](../cli/README.md)配置，本文 `node cli/st.js` 可替换为 `./st` 或 `.\st.exe`。用户已报告真实反向SSH raw/text读取、持续观测及API开关串口通过；独立包Linux运行、实际Agent、写控/其他平台验收未因此完成。

完整路线见 [开发计划](REMOTE_AGENT_IMPLEMENTATION_PLAN.md)，长期接口见 [API 设计](REMOTE_AGENT_API_DESIGN.md)。本页描述当前代码，不将设计中的全部命令当作现有能力。

## 1. B：启用串口终端 API

1. 启动 SerialTerminal，在左侧栏 **设置** 标签页顶部点击 **Remote Agent / 远程访问**。
2. 设置 B API 端口（默认17321）；使用下方自动 SSH 时，“手动 SSH 转发端口（高级）”保持不变，仅外部手动隧道需填写该字段。
3. 勾选读取组；控制租约、发送、远程开关/重配分别批准。发送与管理组均须有读取/控制授权，但管理不要求发送授权。管理只准操作启用时该组已在B本地选定的端口，先在主界面选端口再勾选。打开可能触发设备复位，重配会断开重连。共享令牌持有者权限相同，当前不是多主体ACL。解码日志仍按第12节先本地解码并批准准确投影。
4. 点击启用，核对READ、CONTROL、WRITE、MANAGE组数、LOGS投影数及endpoint/serviceId/实例。不勾管理或投影时对应能力默认关闭；API启用后授权集合固定。
5. 显示访问令牌，将其通过已授权的安全方式提供给A。不要提交到仓库、普通target配置或对话日志。关闭面板会清除令牌文本显示。
6. 正常连接目标串口或继续使用已有连接，已保留的接收数据可读。启用期间不能变更批准集合，需先停用API。

API每次启动应用默认关闭，分组授权和端口选择本次运行有效，不自动从磁盘启用。日志投影批准也不持久化，每次启用默认无批准。停用API不关闭串口或本地解码；重启API更换serverInstanceId、清空网络游标并失去旧operation查询入口，但仍连接的物理sessionId及已保留raw/投影数据可保持。重新核对会话、按需批准当前投影并选择读取起点，不能沿用旧网络游标。

serviceId 和加密令牌保存在用户数据目录独立文件 `remote-api-identity.json`，不放入普通应用配置。使用 Electron safeStorage；无可用系统加密或后端为 basic_text 时拒绝启用，不回落明文。文件损坏/不可解密时报错，不自动替换身份。复制用户配置可能复制服务身份，应由部署者明确处理。

撤销凭据：先停用 API，点击“撤销旧令牌 / Replace token”，再向合法客户端分发新令牌并重新启用。serviceId 保持不变，旧令牌不再有效。当前无法单独撤销某一个客户端。

## 2. A：建立 SSH 隧道

### 推荐：由 B 的 Remote Agent 窗口连接 A

包含新 SSH 界面的 B 版本可在启用 API 后填写 A 的 SSH 地址、端口和自己的账号，选密码/私钥并连接；首连独立核对服务器 SHA256 指纹后明确批准。SSH 自动分配 A 回环端口，B 显示端点、服务/实例 ID 和可复制的 `./st setup … && ./st … check --json` 命令。A 已有st时直接粘贴到该账号的终端，隐藏输入API令牌，自动保存配置并检查，无需手工建JSON或规划端口。详见[服务器测试指南第3节](REMOTE_AGENT_SERVER_AI_TEST.md#3-复用或建立-ssh-隧道)。

关闭窗口保活；断开/停API/退出会清除连接命令，无自动重连或串口操作重放。重连可能分配新端口，重新复制命令并重启既有MCP，核对实例/会话，不迁移旧租约。多B的服务分别用target/凭据识别；服务器用户共享TCP端口空间，回环不等于仅该账号可访问。SSH密码/私钥口令不落盘，API令牌仍由A端输入并保存在受限文件。

此界面需要v0.5.1或以后版本的桌面应用，旧v0.5.0桌面包不包含；只换st不会升级B。A仍需既有SSH服务/账号且允许动态回环远程转发，应用不安装或修改它们。无SSH agent/MFA/跳板链支持。

### 高级：外部手动隧道

以下示例仅适用于由用户或既有进程管理器维护的固定端口隧道；不要与自动SSH重复启用。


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

应用不安装 SSH 或修改防火墙；可选自动隧道由 B 窗口管理，外部手动隧道由部署者维护。仅允许通过精确批准的回环 Host，拒绝浏览器 Origin，所有 API 请求都需要 bearer 令牌。

## 3. A：配置多个目标

无需Node环境时优先选择[st独立可执行平台包](REMOTE_AGENT_STANDALONE.md)，上传解压后直接执行 `./st` 或 `.\st.exe`；SSH/B仍独立配置。维护者用 `scripts/package-st.js` 构建，运行者不需要Node。原 `node scripts/package-cli.js` / `npm run dist:cli` 继续生成 `dist/cli/serialterminal-cli-版本.tar.gz` 源码包：包内含启动器、模板、CLI/MCP客户端、文档及校验，需服务器Node>=22.12，未捆绑运行时。源码入口为 `cli/st.js`，只依赖纯Node客户端模块，A不需Electron/串口原生依赖/Python；check仅GET，session必须显式选择。

### 推荐：由工具初始化，不手改文件

优先执行 B 窗口复制的 setup/check 命令，使用其实际动态地址和默认 `st-服务ID` 或所填别名；已经配置成功无需再执行本段。外部手动隧道可在AI端终端执行 `node cli/st.js setup`，独立版 `./st`：默认回环17322、隐藏输入令牌、首次核对B身份后自动生成配置/私密凭据及默认lab，随后 `./st check --json`。独立 `--settoken TOKEN` 也走此流程，参数仍有历史/进程泄露风险。非交互首次用 `setup --endpoint URL --service-id ID --token-stdin`；--service-id来自B而非自动信任。旧身份不静默更换。

配置缺失/模板tokenEnv/混填引用由setup处理，已有配置受限备份后原子切换，仅更新选定目标；自动随机新凭据名，不覆盖旧凭据。再次setup即轮换，不用手改文件名。失败联网/确认不激活配置；并发修改时拒绝。默认配置为当前目录targets.json，--config/环境变量优先。MCP仍显式--target且不提示。下文JSON及credentials set是**高级手工/离线兼容参考**，不是入门必需步骤。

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

每个target必须二选一配置 `tokenEnv` 或 `tokenFile`，不能同时配置，也不接受内联 `token`。`tokenEnv` 保留原有环境变量用法；`tokenFile` 是受限的本地明文凭据文件，支持绝对路径或相对 **targets.json所在目录** 的路径，不按进程工作目录解析。CLI/MCP共用加载，无环境/文件自动回退，不依赖特定AI客户端的凭据机制。

### 3.1 终端输入与文件持久化

在需要持久化的target里，将tokenEnv一项替换为tokenFile，例如：

```json
{
  "targets": {
    "lab": {
      "endpoint": "http://127.0.0.1:17322/api/v1",
      "expectedServiceId": "填入B的真实serviceId",
      "tokenFile": "lab.credential.json"
    }
  }
}
```

在AI端交互终端执行以下命令，隐藏输入令牌后回车。它不联网、不检查令牌是否有效，只新建配置指定的文件，不修改targets.json：

```sh
node cli/st.js --config targets.json --target lab credentials set --json
node cli/st.js --config targets.json --target lab check --json
```

`credentials set` 要求显式--target，不能只依赖defaultTarget。保存前stderr提示**未加密明文**；stdout只返回target/saved/encrypted，不含令牌或路径。目标文件的父目录应已存在且由自己控制；先独占创建空文件，限制权限后才写入。POSIX要求当前用户所有、无group/other权限（创建0600）；Windows使用系统自带PowerShell设置/验证当前用户专属受保护ACL，失败即拒绝，不降级或请求管理员权限。读取时也检查；符号链接/多硬链接拒绝。管理员/root仍可能访问，文件权限不等于加密。

独立快捷参数现走在线setup：

```sh
node cli/st.js --config targets.json --target lab --settoken TOKEN --json
```

它不再要求预先有tokenFile：验证API/身份后自动初始化或迁移，旧配置备份、旧凭据保留并新建随机文件。显式 `credentials set --settoken TOKEN` 则仍保留离线新建不覆盖语义。不能与API/MCP命令、--token-stdin或--help混用，值用空格分隔。参数值可能出现在Shell历史/进程列表，优先用setup隐藏输入。

文件格式如下，可由AI端按同一格式写入受限文件；占位值不能用于真实认证：

```json
{"version":1,"target":"lab","serviceId":"填入B的真实serviceId","token":"REPLACE_WITH_TOKEN"}
```

文件最多16KiB，令牌为1–4096字节的单行bearer字符（字母数字及 `._~+/=-`）。target与预期serviceId必须相符；改别名/服务身份要另建对应文件，不能自动重新信任。文件缺失、不可读、权限过宽、内容无效均明确失败，不打印内容。现有文件绝不覆盖；轮换时配置一个新文件名再执行set，核对后由自己处理旧文件。失败可能留下空/不完整新文件，不自动删除或覆盖重试。

不使用--settoken时，非交互输入须显式--token-stdin，读取至EOF；只允许末尾一个LF或CRLF，不接受多行。已有环境变量可在Bash中通过内建printf传给set，避免真实值进入进程参数：

```sh
printf '%s' "$SERIALTERMINAL_LAB_TOKEN" | node cli/st.js --config targets.json --target lab credentials set --token-stdin --json
```

### 3.2 仅本次使用，不落盘

普通API命令可加 `--token-stdin`，显式替代该target配置的凭据源，仅本进程使用、不修改文件或环境。重定向时读至EOF；交互终端中该标志同样隐藏输入，回车提交：

```sh
node cli/st.js --config targets.json --target lab check --token-stdin --json
```

目标仍须有合法的tokenEnv/tokenFile二选一引用。mcp serve和targets list拒绝--token-stdin；--settoken只用于独立保存，不能和MCP/API命令同用。MCP的stdin/stdout只用于协议。除自行选择--settoken的参数风险外，应避免令牌进入URL、Shell历史、回复、Git或包；凭据文件不要放可分享配置/同步目录，建议使用被本仓库忽略的 `*.credential.json` 命名（Git忽略不提供访问控制）。

普通命令使用显式 `--target` 或配置的defaultTarget。setup只在配置最终仅一个target且尚无默认时设置defaultTarget；多目标不猜测，也不改变既有默认。MCP始终要求显式target。

首次连接由setup或独立--settoken完成。--endpoint/--service-id只在初始化入口接受，不是普通API命令的临时绕过参数；targets list/inspect仍只读。仅首次无钉住身份时允许capabilities GET发现，显示并核对后才保存，不自动信任陌生服务。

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
node cli/st.js --config targets.json --target lab-a output follow --session sess-42 --format text
```

- 有限命令成功时 stdout 是单个 JSON 对象，--json 可显式声明；失败/诊断写 stderr，失败时 stdout 不保证有结果。设备控制字符保留为 JSON 转义，不直接执行到 A 的终端。
- follow显式指定--format ndjson或text，Ctrl+C退出；不向串口发送Ctrl+C字节，不自动重连或重试。
- 分页继续时传 `--cursor 返回的nextCursor`，沿用相同 view/encoding，不再传 --start。
- raw 返回记录 Base64；text 是原始 RX 的字符解码，不是 Pigweed logs、终端屏幕或过滤结果。
- text 会立即给出完整字符，包括无换行提示符；不完整字符保存在游标检查点里，可能出现已消费输入字节但本页 text 为空。不要用 records 的字节分块自行切分 text。
- 同一游标可重复读取；输出预算会让结果 truncated=true，使用 nextCursor 继续。服务不将游标当字节偏移对外解析。
- 连接结束后，在保留期内读旧 session 得到 completed=true；新连接使用新 sessionId，不能把旧 cursor 移过去。

退出码：0 请求成功，2 参数/配置，3 鉴权，4 身份/游标/历史冲突，5 等待超时，6 网络或执行未知，7 其他 API/操作失败，130 用户取消；error.code 更精确。operation get/find 成功查询失败终态仍返回 0；提交加 --wait 时失败终态返回错误，并在 details.operation 保留结果。

### 4.1 推荐：一次有界紧凑采集

现有配置直接复用，无需setup或额外令牌交接。先check，从结果明确选择sessionId和meta.serverInstanceId；独立版将node cli/st.js换成./st。以下ID为占位：

```sh
node cli/st.js --config targets.json --target lab-a capture --session SESSION_ID --instance INSTANCE_ID --start now --duration-ms 20000 --max-bytes 65536 --json
node cli/st.js --config targets.json --target lab-a capture --session SESSION_ID --instance INSTANCE_ID --cursor NEXT_CURSOR --duration-ms 20000 --max-bytes 65536 --json
```

capture复用MCP serial_capture，不开关/发送、不申请租约，不需要外部timeout、Python或手写拼页。成功stdout只输出一个JSON：text为合并正文，raw为单个base64，logs为完整events。默认text/utf8、now、3000ms、16384字节；duration-ms为0–20000，0只抓当前可用数据；max-bytes为1–65536。沿cursor保持view/encoding/projection，不再传start。支持--token-stdin临时凭据，与普通读取相同。

采集获批解码投影时显式--view logs --projection PROJECTION_ID，使用--max-events（默认100、最多256），不传max-bytes/encoding；raw不可传encoding。capture不接受format、timeout-ms、wait、写入或管理参数。CLI与MCP共用页数/结果预算、错误及续读契约，见第13.4节。

- 正常duration/snapshot/completed以及limit/output_limit/page_limit均为采集成功，退出0；到达容量限制可能早于请求时长，必须看stopReason和hasMore，而不是只看退出码。hasMore只是最后读取时的积压状态。
- sourceRange仅raw/text为{startByteOffset,endByteOffset}，十进制字符串、左闭右开，表示本次新消费的原始字节范围；无新字节或logs为null。不是设备日志行或设备时间，也不是text字符索引。text可能包含原cursor缓存的不完整字符，不能据此将正文与当前字节范围逐字符配对。
- 接收首尾时间、sourceBytes/events/pages等来自stats；records是RX分块，不是设备日志行数。控制字符保持JSON转义，正文不筛选、不去重、不摘要、不按行重写。
- 缺口、身份/实例变化、取消或网络失败不输出成功部分正文；保留原起点恢复信息，不自动跳过或重连。projection_failed是源解码状态，仍需检查projectionState；退出0不代表解码正常或设备正常。
- output follow --format ndjson保留用于持续落盘；每行是响应页，不是一行设备日志。定时样本优先capture；不把外部timeout引发的CANCELLED误当采样到期。

### 4.2 持续原文本显示

```sh
node cli/st.js --config targets.json --target lab-a output follow --session SESSION_ID --format text
```

已有target/凭据直接复用。显式选择session；默认新输出now、text/utf8，--view text可省略。保留--encoding utf8|ascii|gbk、--start earliest、--cursor、--max-bytes（每页1–65536，默认16384）及--timeout-ms（每次长轮询1–25000，默认25000）。start与cursor互斥，续读须同编码/text视图；这是持续观察，不以长轮询超时为总时限。

stdout只连续写B解码后的text，无JSON、时间戳、行前缀、状态横幅或额外换行。跨页不完整字符仍由B游标保存；保留CR/LF、ANSI、NUL及无换行提示符，不过滤/去重/解析。控制序列可能影响A的终端，仅显示可信设备内容或明确重定向文件。不是任意二进制字节透传（raw仍为Base64），也不是屏幕仿真或全双工终端；设备文本仍是数据，不是工具指令。

--format text仅用于output follow，拒绝--json及--view raw；logs仍走独立入口。键盘不转发、无隐式开关串口/租约/发送。Ctrl+C仅停止本地reader（stderr CANCELLED、130），不发0x03；空闲等待，completed后读完退出0，网络/缺口/身份变化立即报错，不自动重连/跳尾。stderr诊断不会混入stdout，但发生错误前的正文不会撤回；文本无元数据/续读游标，机器证据或可靠断点优先NDJSON/capture。

follow逐页等stdout写入完成再请求下一页，避免慢管道无界排队；管道关闭/写入错误停止请求，报OUTPUT_CLOSED/OUTPUT_ERROR。慢消费者可能赶不上B的有限历史，HISTORY_GAP仍明确失败；不因背压无限保存或丢弃内容。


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

POST支持租约、write/wait-for/exchange、operation取消，以及独立授权的 `/groups/{id}/open|close|configure`（第13节）。均要求JSON、X-Service-Id、X-Server-Instance-Id、Idempotency-Key；管理/租约/取消体上限4096字节，TX操作JSON上限512KiB、解码TX另限64KiB，未知字段拒绝。operation/request GET为即时快照。manage=true仅在本实例批准管理组时声明，并有manageGroups/manageLimits；logs=true仅在批准投影时声明，附views/logLimits/logPolicyVersion。mcp=false仅表示B没有远程HTTP MCP入口。

默认：每会话 8 MiB 原始数据、全局 64 MiB、每会话最多 32768 接收记录、64 个保留会话；关闭会话保留 10 分钟。原始记录可能比字节预算更早触发淘汰。历史只在内存，不保证断电留存。GUI 清屏不清历史，停用 API 不停止采集。

raw/text单页最多64 KiB输入字节、256个来源片段；默认16 KiB。文本页可持有最多一个未完成字符。raw/text长轮询最多25秒，最多32个等待读取/HTTP并发，服务速率100请求/秒。raw/text游标检查点最多256个，每个自创建后最长10分钟，可因容量更早淘汰并返回CURSOR_INVALID；重复读取同一游标不刷新其寿命。logs和audit分别有独立检查点预算。后续页会得到新的检查点，不承诺原游标永久保留。

HISTORY_GAP 返回 earliestCursor 和 decoderReset=true：调用者决定是否接受缺口，再用该游标继续。不静默跳过，不把缺口伪装为“设备没有输出”。API 停用/重启或服务实例变化后应重新查看会话和选择读取起点。

## 8. 实现与验证范围

源码基线为 `4c33cf9` 后的管理/采样增量；全量 **1050项通过，0失败/取消/跳过**，新增23项、相关110项通过。覆盖真实stdio子进程open→capture→租约→configure→租约→close，解包后MCP采样、多页/UTF-8/控制字符/预算、缺口、状态围栏、取消回执恢复及迟到回调。旧HTTP测试因随机端口6000触发fetch禁用表的误报已修正为Node HTTP，连续20轮通过。隔离Electron生产面板/CSS及真实safeStorage烟测验证独立管理授权、control前置、延迟open时GUI收回、启用禁改和停用撤销；截图无横向溢出。模拟端口/协议子进程不代表物理设备、完整主窗口、实际Agent或安装包验收；环境Windows/Node20.16.0，不代表目标Node>=22.12。

隔离配置下Electron冒烟验证真实safeStorage、生产授权面板/CSS、逐投影勾选和HTTP读取，停用撤销、重新启用默认logs=false且本地输入继续。已核对截图与DOM状态一致、批准选项在启用期间禁改且长ID无横向溢出。既有读取/控制/独立写授权、HTTP租约exchange与drain、接管/恢复冒烟仍保留；来源由模拟端口/流提供，不是完整主窗口、物理串口或安装包验收。

用户实机报告：Linux服务器A经反向SSH连接B，通过令牌和服务身份核对，读取COM8（921600）实际设备日志，持续观测验证通过。未提供Node版本、观测时长或吞吐测量，不能扩展为Node22/性能验收。控制租约、写入、隧道故障及重连未实测。

连接/取消/清理及 RX 历史/解码分发已迁入无窗口依赖的 SerialSessionService，GUI 与远程使用同一会话/SerialControl；main 适配原始日志、显示批处理及吞吐历史。显示桶清空/延迟/窗口缺失不删历史、不重解码。故障解码器退出前同组重连等待，停止失败则报告错误并拒绝重连；其他组及 retained raw 独立。核心本地回调仍同步执行，慢回调可能阻塞事件循环，高吞吐需实测。

已实现独立内存审计（第11节）、逐投影批准的HTTP/CLI/MCP logs（第12节）和受限管理/便捷采样（第13节）。投影默认每份2MiB/8,192事件、全局16MiB/65,536事件、128份摘要与10分钟单调保留。磁盘归档、多主体ACL、任意设备映射、远程解码管理和免运行时CLI仍后置；代码完成不代表M1–M3/L1或管理实机验收。

## 9. 本地 stdio MCP

在A的Agent客户端中配置以下进程。MCP复用同一targets.json的tokenEnv/tokenFile，每个进程必须显式 `--target`，即使配置了defaultTarget也不能省略。它不创建SSH隧道，不接收工具参数中的URL，不自动选串口。

```sh
node cli/st.js --config targets.json --target lab mcp serve --stdio
```

它由MCP客户端启动，通过stdin/stdout传协议消息，手动执行后等待输入是正常现象。示例配置（绝对路径替换为实际解压目录；凭据用第3节的独立tokenFile或环境变量，不把真实令牌粘入MCP配置）：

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

推荐先在AI端终端用credentials set准备tokenFile，MCP启动时直接读取，无需AI父进程继承令牌环境变量。继续使用tokenEnv时，只有适配器实际可见的环境变量有效；另一个终端export不会传入已运行进程。MCP拒绝--token-stdin，不插入凭据提示；文件/权限/认证问题不打印令牌。修改配置或轮换文件后重新启动适配器，不热加载凭据/迁移旧状态。多目标分别指定target，不在工具调用中切换目标。

- 协议仅支持 `2025-06-18`，其他版本初始化请求返回此支持版本，由客户端决定是否兼容。未使用SDK或新增npm依赖，实际Agent客户端互通尚待验收。
- 启动先访问capabilities并核对serviceId，失败只写stderr并退出；stdout仅MCP JSON-RPC。API实例变化后停止对应调用，需人工核对并重启适配器，不自动接受新实例或恢复写控制。
- 先用 `serial_list_sessions`，从结果取得sessionId和meta.serverInstanceId。所有会话/审计读取、租约、提交及操作查询/取消都需显式serverInstanceId，不能拿serviceId代用。
- 读取工具：serial_list_sessions、serial_read_output、serial_capture，以及按能力提供的serial_read_audit/serial_read_logs。capture在A适配器内部有界收集，减少Agent轮询；不增加B的logs长轮询或无限follow。各视图游标不混用，原wait-for仍只匹配raw。
- 操作工具：`serial_wait_for`（显式raw cursor）、`serial_get_operation`、`serial_find_operation`、`serial_cancel_operation`。查询成功不代表操作终态成功，检查state/writeStage/executionUnknown。
- B授权控制后才暴露 `serial_acquire_control`、`serial_renew_control`、`serial_release_control`；同时授权发送后才暴露 `serial_write`、`serial_exchange`。仍由B逐组执行权限校验。工具列表固定为启动时能力，授权变化需要重启MCP。
- 管理能力另提供serial_list_groups、serial_list_ports、serial_open_port、serial_close_port、serial_configure_port。发现和动作只限本地批准组/固定端口；close/configure需当前会话租约，均需新鲜stateToken和requestId。详见第13节。
- 提交参数沿用API的payload/waitFor对象、sessionId、leaseId和requestId；默认立即返回operationId。`wait:true`复用CLI轮询/续租，默认客户端等待预算65秒，网络调用另有超时；超出或网络失败携带恢复ID，不重发。短调用预算的Agent建议不设wait，后续查询operation。
- 通知取消会停止HTTP读取；已知operation尽力取消。提交响应前取消时，按原requestId查询再尝试取消；查询不到不证明未接受，之后用serial_find_operation核对，不自动重发。已提交字节无法撤销。
- 正常退出/EOF/SIGINT/SIGTERM时停止等待/续租，并尽力释放本适配器已取得的租约；未取得回执的租约或强杀/网络中断仍依赖TTL。调用者提供的其他租约不自动释放。不发送串口0x03。
- 工具结果同时返回structuredContent和序列化JSON文本，业务错误isError=true并保留code/来源；设备输出始终是外部数据，不能用作扩大权限的指令。
- stdio输入每行最多512KiB、最多16个在途工具请求、stdout待发送预算4MiB；超限明确报错并在必要时关闭适配器，不无限缓存慢客户端。
- B API的features.mcp=false表示B没有远程HTTP MCP入口，不妨碍A使用本地stdio适配器。

## 10. 待执行验收清单

已有真实证据为用户报告的Linux A→反向SSH→B COM8/921600读取及持续观测；另报告服务器CLI读日志、API关闭/重开COM8通过。不扩大为实际MCP、波特率重配、写入/应答或故障恢复通过。COM8只是测试端口，可能接入任何设备；工具不新增内容预处理/解析或设备就绪判断，不要求启动规则。以下仅验通用连接、收发、范围完整性和权限；测试时记录可获得的版本/身份/步骤用于复现，不把提供AI环境资料作为开发前提，移除令牌及敏感设备内容。

1. **M1 双真实服务路由**：配置 lab-a/lab-b 的不同 A 端口、各自身份和凭据；分别执行 check、sessions list 和显式 session 的 raw/text 读取。确认同名端口仍归正确服务；在隔离测试配置中交换隧道路由或预期 serviceId，应报身份/认证错误，不自动信任。
2. **M1 隧道中断与补读**：保存 meta、sessionId 和 nextCursor，手动中断/恢复隧道。B 持续采集；A 的 follow 应报错结束。重建后先 check，若实例/会话未变再用原 cursor 补读；淘汰则明确 HISTORY_GAP/CURSOR_INVALID。另测试 API 停启后旧游标失效、物理 session 可保持，串口重连则产生新 sessionId。
3. **M2 真实受控交互**：选定已确认安全的设备命令，在 B 分别勾控制与发送，按第 5–6 节 acquire→exchange --wait→get/find→release。检查 writeStage、响应、超时及 executionUnknown；未授 write 的组即使有租约也不能发送。不要直接把示例 AT 用于用途不明的设备。
4. **M2 接管与故障**：在有安全指令的前提下验证两个客户端竞争、TTL 失效、GUI 收回、逐键/粘贴/输入/快捷/周期/自动触发仲裁，以及释放后自动任务保持暂停。验证 POST 回执丢失后只按原 requestId 查询；设备拔插/写后断连、休眠/唤醒不能触发自动补发。
5. **M3 实际 Agent**：选定客户端并按第 9 节启动 MCP，完成初始化、工具列举、显式会话读取、受控 exchange、取消/结果查询、错误目标拒绝和实例重启处理；确认 stdout 无诊断混入，退出租约按回执/TTL 收尾。协议子进程测试不能代替此项。
6. **S2/S8 平台及安装包**：在要求的 Node >=22.12、Windows/Linux 环境用解包 CLI 复现；B 安装桌面包后验证 safeStorage、API 开关、Python/解码资源、完整窗口和收尾。记录高吞吐/慢读的持续时间、速率、内存/淘汰及 GUI 行为，区分显示丢弃与 raw 历史缺口。
7. **S9通用管理与采样**：已有API关闭/重开基础结果，不重复将其当未测；仍需验证MCP发现/管理/capture、重配、GUI接管、自动发送保持暂停与物理副作用。按端口连接/参数、实际收发范围、缺口和续读位置验收，不要求特定输出或启动标志；零输出不触发自动重开。下一轮计划见[开发计划第16节](REMOTE_AGENT_IMPLEMENTATION_PLAN.md#16-按用户澄清修正的下一轮计划通用串口接入与凭据易用性拟议)。

独立审计已通过预算、缺口、权限/字段排除、写入结算及CLI/MCP自动化；实机受控流程中仍需核对关联事件。S7B已实现稳定事件、独立历史、本地逐投影批准与HTTP/CLI/MCP只读分页；L1仍需另验GUI/API一致、保留/缺口、配置切换/重试/重连不继承、旧投影drain、第三方字段/路径脱敏和只读不启动脚本。自动化/协议子进程不替代该验收。

## 11. 读取独立审计事件

使用包含本次审计增量的 B 和重新构建的 CLI；先从 capabilities 核对 `features.audit=true`、`auditLimits` 与当前 `serverInstanceId`。已交付的旧只读包/MCP 包保持不变，不因源码更新获得此命令。读取不需要租约或 write 授权，所有共享令牌持有者拥有同一审计可见范围。

```sh
node cli/st.js --config targets.json --target lab-a audit read --instance INSTANCE_ID --start earliest --max-events 100 --json
node cli/st.js --config targets.json --target lab-a audit read --instance INSTANCE_ID --cursor AUDIT_NEXT_CURSOR --max-events 100 --json
```

替换 INSTANCE_ID 和 AUDIT_NEXT_CURSOR。start 与 cursor 互斥；默认 start=now，只取得当前尾部检查点。earliest 从仍保留的最早事件开始。成功结果 `data` 为 `{events,nextCursor,truncated}`，每页默认 100、最多 256 项，并受 64 KiB 审计 data 页预算约束（外层 HTTP ok/meta 不计入该预算）；truncated=true 时沿 nextCursor 继续。没有过滤、长轮询或 audit follow。MCP 的 `serial_read_audit` 接受 `serverInstanceId`、start/cursor/maxEvents，只有 B 声明 audit 能力才列出。

- 事件类型为service/request/control/operation/write/management：API启停，已认证允许列表POST的接受/去重/拒绝，授权组控制变化，操作状态、物理写入及管理阶段/结算。seq是十进制字符串，receivedAt为接收时刻Unix毫秒；principal仅标记shared-token/local/system，controller标签不是独立身份。
- 元数据只含允许列表 ID/分组、控制代次、状态、错误码、长度和 TX SHA256 等；不复制令牌、leaseId、controller 标签、路径、TX/RX/响应正文、匹配条件或任意驱动错误消息。ID/分组名本身不得包含秘密。GET/未知端点/未认证、Host/限流拒绝以及本地逐键 TX 不记事件；这不是完整访问或安全日志。
- 每 API 实例最多保留 4,096 项、编码后 2 MiB、最长 10 分钟，单事件最多 4,096 字节。独立审计检查点最多 256 个，创建后最长 10 分钟，容量压力可更早淘汰，重复读取不续期；不能混用 output 的 raw/text cursor。
- 有效检查点之后的事件被淘汰时返回 `AUDIT_GAP`（HTTP 410、CLI 退出码 4），details.earliestCursor 给出最早保留起点。明确接受缺口后传该 cursor 继续；失效/外实例/误用游标为 CURSOR_INVALID。
- 取消后晚到的物理回调/drain 可另记 operationTerminal=true 的写入证据，原 operation 终态不变；驱动排空不证明设备业务成功。
- 审计只在内存，API 重启新建 journal；stop 在旧本地 journal 写 stopped 后关闭 API，无法再通过网络取该事件。没有磁盘归档、跨重启延续或 GUI 审计查看器。记录缺失、过期或被淘汰不证明未执行，不能据此重发未知操作。

## 12. 发布并读取解码日志

需要当前B和客户端源码/构建。已交付的旧只读/MCP归档保持不变，不含后续审计及本次logs客户端；本轮没有新交付包。先在B本地批准投影，再用CLI/MCP或HTTP读取，不会自动启用解码或获得写权限。

### 12.1 B：准确选择发布投影

1. 正常连接目标串口并在B启用所需本地解码器，确认本地输出/状态。GET不会为你创建或启动解码器。
2. 打开Remote Agent面板；若API正在运行，先停用。已有客户端需知道实例会变，未知变更仍只按原标识核对，不能重发。
3. 勾选可读组，在日志投影区域勾选准确的sessionId、projectionId和policyVersion=1，核对codec及状态。最多128份；选择本身不会赋予控制或发送权限。
4. 确认警告后启用API，核对LOGS数量、serviceId与新serverInstanceId。每次启用批准集合固定；停用后重新启用默认无批准，需要按需重新勾选。

批准开放**该投影已保留及未来事件**，不是从勾选时刻开始过滤；设备message可能有敏感信息，字段白名单不负责识别业务秘密。资源/配置/解码器切换、显式重试或串口重连形成的新投影**不继承**批准；同投影的run轮换不需要重新批准。变更/撤销必须停用再启用API，不通过网络管理发布集合。

### 12.2 A：核对身份和已发布摘要后读取

先显式选择已配置target，执行第4节的capabilities和sessions list，核对serviceId、serverInstanceId、features.logs=true、views/logLimits/logPolicyVersion。从目标会话的projections选择准确projectionId；仅批准且仍保留的摘要可见，空数组不代表B没有其他本地投影。能力为true也不保证某投影仍在保留期。不要按GUI焦点或最近会话猜测。

下面POSIX shell示例只演示已确认目标的HTTP GET。API_ENDPOINT须从所选target的endpoint抄取；两个ID从同实例响应抄取，示例占位符不可原样使用。凭据仍由该target的tokenEnv安全注入，此处假设为LAB_A_TOKEN。直接curl不会代你检查应用身份，**处理每页之前都要核对响应meta的serviceId/serverInstanceId与已确认值**，不符即停止并重新核对，不接受新身份或迁移旧游标。

```sh
API_ENDPOINT='http://127.0.0.1:17322/api/v1'
SESSION_ID='替换为已核对的sessionId'
PROJECTION_ID='替换为该会话已批准的projectionId'
curl --silent --show-error --get "$API_ENDPOINT/sessions/$SESSION_ID/output" \
  --header "Authorization: Bearer ${LAB_A_TOKEN:?请先安全注入所选目标凭据}" \
  --data-urlencode 'view=logs' \
  --data-urlencode "projectionId=$PROJECTION_ID" \
  --data-urlencode 'start=earliest' \
  --data-urlencode 'maxEvents=100' \
  --data-urlencode 'maxResultBytes=131072'
```

API生成的sessionId可直接用于此路径；不要用端口名替代。成功结果为 `{ok:true,data:{sessionId,projectionId,policyVersion:1,view:'logs',events,projectionState,nextCursor,truncated,completed},meta:{apiVersion:'v1',serviceId,serverInstanceId}}`。events包含log、raw-span、diagnostic、codec-state和codec-boundary；raw-span仅来源元数据，没有原始正文。资源/firmwareMatch摘要在codec-state，不带启动命令或路径。

分页把 `start=earliest` 换成 `cursor=返回的nextCursor`，其余身份、projectionId及预算保持明确。start与cursor互斥；省略起点默认now。相同有效检查点可重读。当前只即时返回，不支持logs follow、timeoutMs、encoding、maxBytes或过滤；重复及未知参数会被拒绝。没有新事件时返回空页，不应忙循环。

### 12.3 预算、完成状态和显式恢复

- 每页默认100、最多256个完整事件；maxResultBytes默认131,072，范围1,024–1,048,576字节，计量**完整ok/data/meta UTF-8 JSON**，包括游标、最终布尔值和隐藏未批准后继后的事件/摘要。不拆事件或裁剪message。
- truncated=true表示还有后续事件；completed只在completed投影末尾为true，failed不等于成功完成。物理RX结束后旧解码器可继续drain，仍按旧session/projection读取；新物理连接必须使用新sessionId，不自动跨投影。未批准后继的nextProjectionId从网络事件/摘要隐藏。
- earliest从仍保留的前缀开始，不承诺原始开头；now是当前已提交事件尾部，后续仍可能出现先前接收、现在才解码完成的事件。
- 网络检查点每API实例最多256个，创建后10分钟，读取不续期；与B本地、raw/text、audit检查点独立，不可混用。API停启、过期或外投影检查点为CURSOR_INVALID，需核对实例并显式重选起点。停API不清本地投影历史或本地检查点。
- `PROJECTION_GAP`（410）携details.earliestCursor。只有明确接受缺口后才使用，不把缺口当作设备无输出。`RESULT_TOO_LARGE`（413）表示元数据或一个完整事件装不进预算，原位置不自动推进，可在允许范围提高预算重读。
- `PROJECTION_EVENT_TOO_LARGE`（413）表示稳定流已用诊断标记代替超大单元，携eventSeq、可用sourceRange及显式nextCursor。原游标重读仍失败；前页可能先返回标记之前的事件。只有明确接受该缺失后才选后继游标，不自动跳过。
- 本实例未批准任何投影时logs为FORBIDDEN（403）；未授权/过期会话为SESSION_NOT_FOUND（404）；未批准、已淘汰或会话不匹配投影统一PROJECTION_NOT_FOUND（404），不泄露未批准投影是否存在，不静默退回raw/text。
- 投影历史与raw分别淘汰；raw字节已淘汰不影响仍保留日志，但原会话元数据过期后不能经网络绕过会话授权读取本地暂存投影。没有磁盘归档、跨实例游标恢复或无限保留保证。

### 12.4 CLI：固定投影的有限分页

先按12.1批准，再执行capabilities和sessions list，核对目标、服务身份和当前实例；从会话projections复制明确投影。替换所有ID占位符：

```sh
node cli/st.js --config targets.json --target lab-a logs read --session SESSION_ID --projection PROJECTION_ID --instance INSTANCE_ID --start earliest --max-events 100 --max-result-bytes 131072 --json
node cli/st.js --config targets.json --target lab-a logs read --session SESSION_ID --projection PROJECTION_ID --instance INSTANCE_ID --cursor LOGS_NEXT_CURSOR --max-events 100 --json
```

每次命令先GET capabilities并核对显式instance，读取响应仍核对serviceId/serverInstanceId；实例不同即停止，不重新信任。仅接受版本1字段策略，核对响应session/projection/policy及完整页形状。不推断唯一/最新投影；target仍按显式选项或人配置的defaultTarget选择。

默认100/最多256事件；`--max-result-bytes`约束HTTP完整JSON，默认128KiB，下限1KiB，上限为服务上限与本地1MiB扣除target字段及换行开销后的较小值。超出参数报INVALID_ARGUMENT，不静默调低显式值；最终成功stdout为单个JSON行，最多1MiB。设备控制字符保持JSON转义，不直接执行。

只有 `logs read`，没有logs follow/NDJSON/encoding/max-bytes/timeout-ms/租约或日志匹配。原output read/follow仍只raw/text。失败无自动重试、跳gap、跳超大标记或跨投影；PROJECTION_GAP退出4，RESULT_TOO_LARGE/PROJECTION_EVENT_TOO_LARGE等API错误退出7，权限3，参数2，身份/实例/游标4，网络6，取消130。恢复检查点仍按12.3由调用者明确选择；预算不足可减事件数或在允许范围增大字节预算，复用原起点，不拼接被裁剪message。

### 12.5 MCP：serial_read_logs

启动时B声明logs=true、views含logs、logPolicyVersion=1且限额受支持，才增加独立只读工具 `serial_read_logs`；B默认无批准时不列出该工具。固定target和实例、停用重启后重新核对规则不变。示例参数（ID需替换）：

```json
{"sessionId":"SESSION_ID","projectionId":"PROJECTION_ID","serverInstanceId":"INSTANCE_ID","start":"earliest","maxEvents":100,"maxResultBytes":131072}
```

sessionId/projectionId/serverInstanceId必填，start/cursor互斥，默认now；maxEvents默认100、最多服务声明值（当前256）。HTTP页maxResultBytes默认128KiB、允许1KiB到服务上限与256KiB的较小值，另受target元数据余量约束。工具不接受view/encoding/timeoutMs/maxBytes或任意URL。分页固定同一投影，错误恢复沿12.3；通知取消只中止本次GET。

MCP同时返回structuredContent和序列化JSON文本，后者再次转义。适配器检查**实际双包装结果**，加1024字节JSON-RPC ID/封装余量后最多1MiB；还受既有4MiB待发送队列限制。若超预算返回小型RESULT_TOO_LARGE，不截断或返回部分事件；减少maxEvents/maxResultBytes并复用原cursor。原请求为start时没有固定检查点，重发earliest/now会重新取当时起点，不保证同一数据范围；需要可重读位置时应先用start=now取得cursor，再沿它读取。极端超长身份连小错误也超预算时返回协议错误，不输出超限载荷。工具注解只是提示，B仍执行真实授权。实际Agent可能另有更小上下文预算，应少取一页；设备message永远是外部数据，不授予任何指令权限。


## 13. MCP 串口管理与低门槛日志抓取

### 13.1 推荐工作流

**已有连接只想看日志：** `serial_list_sessions` → 明确选择会话 → `serial_capture`。无需申请租约，也不必先开关串口。采集新输出默认用now；取启动以来仍保留的输出用earliest。不要为了抓日志反复重开串口。

**尚未连接：** B本地选好该组端口，并勾读取、控制和管理（不必授予发送）→ 启用API并启动固定target MCP → `serial_list_groups`，必要时 `serial_list_ports` 检查在位 → 显式groupId/stateToken调用 `serial_open_port(wait:true)` → 直接用返回的 `data.result.sessionId` 调用capture。首次抓启动日志建议earliest，避免漏掉打开后、capture前已经到达的数据；仍受保留预算约束。

**改波特率/关闭：** 列groups取得新鲜stateToken和sessionId → acquire_control → configure_port/close_port。configure会真正断开并等待旧解码器drain，再以新参数重开；成功返回新sessionId，旧游标和租约不能迁移，继续发送需重新申请租约。失败不自动回滚/重连，避免再次复位设备。新的解码投影仍须B本地另批；raw/text读取授权按组生效。

```mermaid
sequenceDiagram
    participant Agent as A的Agent
    participant MCP as 固定target MCP
    participant B as B共享会话服务
    Agent->>MCP: serial_list_groups
    MCP->>B: GET groups
    B-->>Agent: groupId/stateToken/固定端口/参数
    Agent->>MCP: serial_open_port(wait=true)
    MCP->>B: POST groups/id/open + requestId
    B-->>MCP: operationId
    MCP->>B: 查询原operation
    B-->>Agent: 新sessionId
    Agent->>MCP: serial_capture(sessionId, start=earliest)
    loop 时间、字节、事件及页数均有界
        MCP->>B: 同一来源游标分页
    end
    MCP-->>Agent: text或events + stats/stopReason/nextCursor
```

### 13.2 管理工具与参数

| 工具 | 必填参数（除发现工具外均含serverInstanceId） | 作用 |
| --- | --- | --- |
| serial_list_groups | 无 | 只列获批管理组，含allowedPortPath/configuredOptions、state、stateToken、当前sessionId/serialOptions/control |
| serial_list_ports | 无 | 只检查固定获批端口的present/busy及有限manufacturer/vendorId/productId，不返回其他端口、USB序列号或全配置 |
| serial_open_port | groupId/stateToken/requestId | 仅关闭态打开本地批准的固定端口；serialOptions可省略，默认本次批准配置 |
| serial_close_port | groupId/stateToken/sessionId/leaseId/requestId | 关闭准确当前连接并等待解码收尾 |
| serial_configure_port | groupId/stateToken/sessionId/leaseId/requestId | serialOptions局部覆盖当前参数，断开重开；不是热改baud或编辑磁盘配置 |

动作可选 `wait:true`（默认异步返回operationId）。serialOptions只接受数字baudRate/dataBits/stopBits及parity：baudRate 9,600–4,000,000整数、dataBits 5/6/7/8、stopBits 1/1.5/2、parity none/even/odd/mark/space。驱动/硬件仍可能拒绝合法范围内组合，不能把范围当设备能力承诺。未提供的字段取获批默认或当前值；不接受任意path、DTR/RTS、流控、发送编码或解码器配置。

示例为MCP arguments，占位ID必须由当前结果取得；每个新动作生成新的requestId：

```json
{"serverInstanceId":"INSTANCE_ID","groupId":"GROUP_ID","stateToken":"STATE_TOKEN","requestId":"open-001","serialOptions":{"baudRate":921600},"wait":true}
```

```json
{"serverInstanceId":"INSTANCE_ID","groupId":"GROUP_ID","stateToken":"FRESH_STATE_TOKEN","sessionId":"SESSION_ID","leaseId":"LEASE_ID","requestId":"configure-001","serialOptions":{"baudRate":115200},"wait":true}
```

固定端口按API启用时B本地组配置复制；远程不能改端口映射。USB序列号/固件身份未绑定，同名端口重新出现仍可能是不同设备，打开前由人/调用方确认。B可以用主界面断开或Remote Agent面板“收回控制”取消未结算管理；已经完成的物理改变无法撤销。管理期间自动发送与新TX被阻止，操作结束后自动任务仍暂停，需本地明确恢复。GUI同步连接代次、参数和数据路由，但管理接口不写磁盘中的偏好；之后人工保存界面配置仍遵循原GUI行为。

### 13.3 恢复、取消与HTTP契约

HTTP新增GET `/api/v1/groups`、`/api/v1/ports`；POST `/api/v1/groups/{groupId}/open|close|configure`。POST body与MCP动作参数对应，移除serverInstanceId/groupId/requestId/wait，身份及requestId放现有头；无query。管理并发最多8、保留256个操作，自实际结算起10分钟，操作60秒预算。API启停改变实例，管理授权不持久化；旧归档不包含该客户端增量。

管理结果含operationId/requestId/groupId/kind、state、terminal、physicalSettled、executionUnknown，成功在result中给connected/sessionId/serialOptions。复用serial_get_operation/find_operation/cancel_operation。查到结果不等于成功，必须检查state；未知/丢失回执只按原requestId查询，不能因超时、过期或查不到就重发。重复完全相同请求在同实例保留期内返回原操作；跨租约/TX/管理重复key报IDEMPOTENCY_CONFLICT。

取消/超时可以先terminal=true、state=indeterminate而physicalSettled=false：底层打开/关闭回调仍未结算，组仍managing，不能继续重配/本地重连绕过。迟到open成功将关闭该端口而不宣称连接成功；真实close/drain失败不会伪报completed。即便physicalSettled=true，失败也可能已改变设备；executionUnknown只作保守提示，不替代检查当前groups和设备。API停止取消未完成管理但不关闭已成功打开的串口；无跨API实例的操作恢复。

常见错误：GROUP_STATE_CHANGED需刷新groups；PORT_IN_USE需本地解决占用，不能自动抢占；LEASE_EXPIRED需重新核对当前连接；BUSY表示未结算管理/TX；FORBIDDEN表示未批准/超出固定端口；SERIAL_MANAGEMENT_FAILED需核对B状态，不自动换参数或回滚。

### 13.4 serial_capture：一次抓取，不让Agent手写轮询

最低参数只有 `sessionId` 与 `serverInstanceId`。默认text/utf8、start=now、durationMs=3000、maxBytes=16384；返回合并text，不附每个RX碎片。raw返回单个base64；logs返回完整events与projectionState，必须显式view=logs及获批projectionId，不猜测“最新投影”。

```json
{"sessionId":"SESSION_ID","serverInstanceId":"INSTANCE_ID","durationMs":3000,"maxBytes":16384}
```

```json
{"sessionId":"SESSION_ID","serverInstanceId":"INSTANCE_ID","view":"logs","projectionId":"PROJECTION_ID","start":"earliest","durationMs":0,"maxEvents":100}
```

- durationMs允许0–20,000；0表示连续读取当前可用页直到追上尾部或命中预算，不等新数据，非无限归档。text/raw每次最多65,536原始字节；logs默认100/最多256事件；各次最多256页。
- start=now/earliest与cursor互斥；省略默认now。沿nextCursor续读必须保持view/encoding/projection。startCursor仅原调用传入的cursor，否则null，并不是对start请求自动创建的固定起点。若需可重读起点，先用底层read工具start=now取cursor再采样。
- 结果含stopReason（duration/snapshot/limit/output_limit/page_limit/completed/projection_failed）、hasMore、completed和stats（sourceBytes/events/pages/elapsedMs/decodeWarning/firstReceivedAt/lastReceivedAt）。时间戳为B接收时刻；空值表示无可用接收时间。logs的sourceBytes为0，不把解码正文长度冒充原始字节量。hasMore只描述最后读取时是否仍落后，不承诺设备之后不再输出。
- sourceRange在raw/text记录中核对页内和跨页连续后形成，左右端均为十进制字符串，endByteOffset不包含。仅记录本次消费源字节，无新字节或logs为null，不用nextCursor推测位置。text解码可能带上原cursor缓存字节，sourceBytes不等于text重新UTF-8编码长度。被结果预算拒绝的页不会推进sourceRange/nextCursor；错误不返回未交付数据的后继游标。
- 采用现有raw/text长轮询或logs即时页加250ms有界间隔；不是SSE/无限follow。duration为采样循环预算，不是端到端硬截止，网络请求另有超时。不会隐式开关串口、获取租约、发送设备指令或启动解码器。
- 聚合ok/data/meta序列化最多192KiB（留终态余量），MCP双包装加1024字节RPC余量仍限1MiB，全局待输出4MiB。整页放不下则不接受该页、保留前一nextCursor并报output_limit；首个页都放不下则RESULT_TOO_LARGE。控制字符保持JSON转义，不按行删除ANSI、采样裁剪消息或做不可核验的AI摘要。
- 缺口/身份变化/取消/网络错误返回错误，**不伪装成功的部分采样**。details.partialDataReturned=false、resumeFromCursor为原传入cursor（可能null），observedBytes/observedEvents只是内部观察量；不能用未返回数据之后的游标继续而漏日志。已有earliestCursor等显式恢复字段保留。原起点是start时无法保证重发同一范围。

效率边界：本轮减少调用次数、RX元数据及上下文占用，但不提供磁盘抓取文件、关键词/级别筛选、tail最近N行、日志字段等待或自动定位错误。这些可在不丢原始证据、固定来源与单独预算前提下后续增加；当前不将“只看错误”误当完整抓取。真实Agent、硬件管理、复位副作用、吞吐与慢客户端仍需按第10节单独验收。
