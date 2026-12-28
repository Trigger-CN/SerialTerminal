# SerialTerminal CLI / st 使用入口

**无需 Node 的独立可执行版已提供构建支持**：Linux x64 使用 `./st`，Windows x64 使用 `.\st.exe`，平台包名为 `serialterminal-st-版本-平台.tar.gz`，内嵌 Node v22.24.0。解压、令牌设置、MCP 配置和平台限制见 [st 独立可执行版](../docs/REMOTE_AGENT_STANDALONE.md)。下文的 `node cli/st.js` 可直接替换为对应可执行文件。

以下保留原 `serialterminal-cli-版本.tar.gz` **源码便携包**说明：它用于上传到运行 Agent 的服务器（A），访问另一台连接物理串口并运行 SerialTerminal 的电脑（B）。无需复制整个项目或 npm install、Electron、串口驱动、管理员安装，但该源码包仍需 **Node.js >=22.12** 和 SSH 客户端；它不含 Node 运行时，不要与新的 st 独立版混淆。

B 必须运行包含 Remote Agent 功能的当前版本并保持 GUI 运行；仅上传本 CLI 无法启用旧版没有的功能。首次用setup生成默认target，之后普通CLI可复用；多目标不猜测，MCP仍显式固定target。

## 本轮服务器 AI 测试入口

当前源码包含审计、logs读取、MCP串口管理、serial_capture和终端/文件凭据接入。已交付ai-test及更早归档保持不变，**未自动获得本次凭据能力**；后续新构建请核对BUILD.json/sourceRevision及SHA256。随包 `docs/REMOTE_AGENT_SERVER_AI_TEST.md` 含SSH、target/凭据、通用MCP与只读/管理任务；详细凭据用法见 `docs/REMOTE_AGENT_USAGE.md` 第3节。

只测试已有连接时不用授予管理。测试新管理功能时B也必须运行包含 `a77232d` 功能的代码或之后版本，并单独批准管理；仅更新A包不会升级B。管理仍通过MCP工具，未提供st open/st configure；有界采样已有CLI capture与MCP serial_capture。

## 1. 上传、解压

将 `serialterminal-cli-0.1.2.tar.gz`（文件名版本随构建变化）上传到服务器，在选定目录执行：

```sh
tar -xzf serialterminal-cli-0.1.2.tar.gz
cd serialterminal-cli-0.1.2
node --version
node cli/st.js --help
```

Unix 可用 `sh ./st --help`（保留可执行位时可用 `./st`）；Windows 用 `st.cmd --help` 或 `node cli/st.js --help`。下面统一使用 node。`BUILD.json` 记录构建来源，`FILES.sha256` 校验包内文件；发布的 `.tar.gz.sha256` 校验归档。已交付的只读包与后续 MCP 包都使用开发版本 `0.1.2`，仅看文件名不能区分，请核对构建来源/校验值；旧包没有的命令需取得对应新包。

## 2. B 只做一次配置

1. 打开真实串口，确认本地有输出。
2. 在左侧栏 **设置** 标签页顶部打开 **Remote Agent / 远程访问**，读取授权勾选该组。
3. B API port 保持 17321，A forwarded port 保持 17322；先不要勾控制或发送。
4. 启用，复制serviceId；安全传递令牌。可以在A的受限独立凭据文件持久化，但不要写入可分享targets/MCP配置或测试报告。

API 只监听 B 的回环地址，GUI 必须保持运行。SSH 账号和服务需已配置，本工具不安装或配置 SSH。

## 3. 服务器建立隧道

在服务器一个终端运行（替换账号和 B 地址），人工核对 SSH 主机密钥：

```sh
ssh -N -T -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -L 127.0.0.1:17322:127.0.0.1:17321 user@computer-b
```

若只有 B 能主动 SSH 连接 A，可改为在 B 建立反向隧道（核对 A 的主机密钥，替换账号/主机；A 的 SSH 服务需允许该回环转发）：

```sh
ssh -N -T -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -R 127.0.0.1:17322:127.0.0.1:17321 user@server-a
```

两种方式都让 A 访问自身回环 17322，B API 仍仅回环监听。A 的 forwarded port 与 B 面板 Host 设置需一致；SSH 由部署者管理，CLI 不自动建隧道或重连。

在服务器另一个终端进入解压目录，**直接初始化，无需复制或编辑JSON**：

```sh
node cli/st.js setup
```

独立可执行版只需运行 `./st`（或 `./st setup`）；Windows运行 `.\st.exe`。地址回车使用默认17322，隐藏输入令牌，再核对显示serviceId与B面板一致并确认。工具验证成功后自动创建targets.json、首目标lab/defaultTarget及私密凭据文件。

原 `--settoken TOKEN` 现在也会自动初始化/迁移/轮换：

```sh
node cli/st.js --settoken TOKEN --json
```

参数值仍可能进入Shell历史/进程列表，优先用setup隐藏输入。非交互首次提供B面板身份：`setup --endpoint URL --service-id ID --token-stdin`，令牌单行至EOF。已有正常身份不会静默变更。默认从当前目录targets.json加载，--config/环境变量可覆盖。

已有tokenEnv、模板tokenFile混填、手动建立的空凭据文件不再阻碍初始化：工具只迁移选定target，生成新凭据名并备份旧配置，旧凭据及其他target不动。多目标无默认时用--target明确选择；不用手工编辑。连接/认证/身份检查失败不激活配置。凭据为当前用户专属权限的明文；不提权、不降级，不得上传真实文件/备份。

高级的 `credentials set` 仍保留旧离线新建语义，要求预先配置tokenFile；它不是推荐入门路径。详见 `docs/REMOTE_AGENT_USAGE.md` 第3节。已交付旧归档不会自动获得setup，需本轮新包。

## 4. 两条命令完成首次测试

先检查身份和会话：

```sh
node cli/st.js --config targets.json --target lab check --json
```

预期：`ok:true`，meta.serviceId 与 B 一致，sessions 中出现目标串口。手动从中复制目标 sessionId，再预览输出（替换 SESSION_ID）：

```sh
node cli/st.js --config targets.json --target lab check --session SESSION_ID --json
```

预期：`data.output.text` 出现设备输出。预览固定读取最早保留的最多4096字节，可能为空或截断；设备尚无输出时为空并不表示 SSH 失败。此命令不申请控制、不发送、不改变设备状态，也不会自动选择会话或信任陌生服务。

需要约20秒的紧凑样本时，优先使用capture，不用timeout/Python或手动拼页。INSTANCE_ID取check结果meta.serverInstanceId：

```sh
node cli/st.js --config targets.json --target lab capture --session SESSION_ID --instance INSTANCE_ID --start now --duration-ms 20000 --max-bytes 65536 --json
```

正常到期退出0，返回合并text、sourceRange、stats、stopReason和nextCursor。容量预算可能提前停止，按nextCursor保持同视图/编码续读。sourceRange是本次原始字节左闭右开范围，不是设备日志行；空采样为null。正文不筛选/摘要，缺口/网络失败不伪装成功。独立版将node cli/st.js替换为./st。已有配置可直接用，不必重新setup。

需要像串口终端一样持续看原文本时：

```sh
node cli/st.js --config targets.json --target lab output follow --session SESSION_ID --format text
```

默认从当前新输出开始，UTF-8；加--start earliest读保留历史，或--cursor TEXT_CURSOR续读（不同时传start），编码可选utf8/ascii/gbk。已有配置直接复用，不需setup。正文不加JSON、时间戳、前缀或额外换行；CR/LF、ANSI、NUL和无换行提示符原样通过，终端可能解释控制序列，只对可信来源显示或重定向到文件。这是字符解码后的文本，不是任意二进制字节透传，也不提供终端屏幕仿真。

模式只读，键盘不转发；Ctrl+C仅退出本地观察（130），不发送串口Ctrl+C。无数据时继续等待，会话结束读完后退出0；错误/取消写stderr，已输出正文不撤回。不自动重连、切会话或跳缺口；慢管道逐页等待，管道关闭/写入失败停止并报错。--format text仅用于output follow，不能与--json/--view raw混用。

需要元数据和可续读游标的持续记录仍用NDJSON（控制字符JSON转义），定时样本用capture：

```sh
node cli/st.js --config targets.json --target lab output follow --session SESSION_ID --start now --view text --encoding utf8 --format ndjson
```

首次通过可记录“真实服务器→SSH→B API→物理串口读取”的基础证据，仍需单独验证持续观测、双真实服务、故障、写控及实际 Agent。报告保留版本和结果/错误码，移除令牌及敏感设备内容。完整待验收清单见随包 `docs/REMOTE_AGENT_USAGE.md` 第 10 节。

## 故障定位与后续交互

- SSH 无法连接：检查账号、地址、SSH 服务及网络可达性。
- 网络错误/ECONNREFUSED：确认隧道仍在、B API 已启用、两侧端口一致。
- UNAUTHENTICATED：确认当前终端已设置正确令牌。
- FORBIDDEN：检查 B 的 A forwarded port 是否匹配17322及组授权。
- SERVICE_ID_MISMATCH：停止并核对 B 的身份与隧道路由，不自动替换 expectedServiceId。
- sessions 为空：确认 B 串口组被授权且物理串口已打开。

写入/租约/exchange/操作恢复命令见随包的 `docs/REMOTE_AGENT_USAGE.md`。写入必须在 B 另行勾选控制和发送授权，并明确选择会话、实例、租约；不要用不熟悉的命令测试设备。

本包仅包含显式列出的公开客户端和文档，不含凭据、用户配置、设备日志或桌面端运行时。生成命令：在项目根目录执行 `node scripts/package-cli.js`；输出位于 `dist/cli/`。用户已报告Linux服务器经反向SSH读取COM8（921600）实际日志及持续观测通过；Node版本、持续时长和吞吐量未记录，控制/写入/故障/安装包仍待验收。

## Agent 的 MCP 接入

当前MCP适配器共用targets.json的tokenEnv/tokenFile，无须npm install。若现有0.1.2包不识别命令，按BUILD.json/校验值确认来源；旧包没有的文件凭据能力不会自动出现：

```sh
node cli/st.js --config targets.json --target lab mcp serve --stdio
```

由Agent客户端启动并通过stdin/stdout通信，手动运行等待输入属正常行为。可先在AI端终端保存tokenFile再启动MCP，不必继承环境令牌；tokenEnv方式仍有效。每进程显式固定target，MCP不提示令牌、不接受--token-stdin、stdout仅协议。通用配置见 `docs/REMOTE_AGENT_USAGE.md` 第9节；协议2025-06-18，模拟API/子进程不代替实际Agent验收。

## 只读审计查询

本次源码新增 `audit read` 和 MCP `serial_read_audit`。需要重新构建的客户端及 B 的 `features.audit=true`；此前已交付的两个 `0.1.2` 归档保持不变，不包含此增量。用 capabilities/check 取得并核对当前实例，替换 INSTANCE_ID：

```sh
node cli/st.js --config targets.json --target lab audit read --instance INSTANCE_ID --start earliest --max-events 100 --json
```

后续传 `--cursor 返回的nextCursor`，不同时传 --start；默认 now，只取得尾部检查点。每页默认100/最多256项，并受64KiB审计data页预算约束。审计记录允许列表的控制/请求/操作/物理写入元数据，不复制令牌、leaseId或TX/RX正文；共享令牌持有者共用可见范围。每实例最多4096项/2MiB/10分钟，API重启不保留，缺口明确报AUDIT_GAP。不能据记录缺失推断未执行或重发。详细字段、检查点和限制见 `docs/REMOTE_AGENT_USAGE.md` 第11节。

## 只读解码日志

当前源码支持独立 `logs read` 和MCP `serial_read_logs`，需要当前B逐投影本地批准及新客户端构建；之前两个已交付0.1.2归档不变，不含此增量。B先打开串口/本地解码，在API停用时选择可读组和准确session/projection/policy=1，再启用。批准开放已保留与未来敏感设备文本，切换/重试/重连的新投影不继承，撤销需停API。

从显式target的capabilities和sessions list核对身份/实例及已发布投影，替换下面占位符：

```sh
node cli/st.js --config targets.json --target lab logs read --session SESSION_ID --projection PROJECTION_ID --instance INSTANCE_ID --start earliest --max-events 100 --max-result-bytes 131072 --json
node cli/st.js --config targets.json --target lab logs read --session SESSION_ID --projection PROJECTION_ID --instance INSTANCE_ID --cursor LOGS_NEXT_CURSOR --json
```

start与cursor互斥，默认now；只即时整事件分页，不自动follow、跨投影或跳gap/超大事件。每页默认100/最多256事件，HTTP预算默认128KiB、最小1KiB；CLI成功JSON行最多1MiB，HTTP上限为服务上限与扣target/换行余量后的本地上限较小值。MCP页最多256KiB，实际双结果包装含RPC余量限1MiB。超预算不裁剪message；减少事件数/调整允许预算并复用原起点。原output raw/text与wait-for不变，日志不授予租约或发送权限。完整错误/显式恢复、MCP参数和实机L1待验清单见 `docs/REMOTE_AGENT_USAGE.md` 第12节。


## MCP 管理与一键采样

当前源码另有 `serial_list_groups`、`serial_list_ports`、`serial_open_port`、`serial_close_port`、`serial_configure_port` 和 `serial_capture`，此前已交付归档不含本增量。没有新增CLI manage命令；用上述stdio MCP入口或文档中的HTTP契约。B本地先给分组选择准确端口，再单独勾选读取、控制与管理（不必授予发送）；管理只准该固定端口，默认关闭。打开可能复位设备，改波特率会断开重开并换sessionId；关闭/重配必须持当前控制租约，日志新投影不继承发布批准。

只抓已有连接：list_sessions→明确选择sessionId→serial_capture。默认UTF-8文本、新输出3秒/16KiB，返回合并text、统计/结束原因与nextCursor；Agent不用手写轮询。读当前保留输出可用 `start:"earliest",durationMs:0`。logs仍需显式view/projection；不自动选设备、不隐式开串口、不做日志指令执行。需要连接时先list_groups取得stateToken，open_port(wait:true)成功直接返回新sessionId，再capture。短预算Agent可异步提交后get/find查询，不因网络超时重发。

```json
{"sessionId":"SESSION_ID","serverInstanceId":"INSTANCE_ID","durationMs":3000,"maxBytes":16384}
```

管理状态围栏/恢复与capture参数、预算、故障处理见 `docs/REMOTE_AGENT_USAGE.md` 第13节。能力已通过模拟端口、真实stdio子进程和隔离Electron授权面板测试，不代表真实硬件/实际Agent、目标Node>=22.12或平台验收。
