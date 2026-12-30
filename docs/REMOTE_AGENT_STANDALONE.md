# st 独立可执行版使用说明

## 1. 选择正确的平台包

- `serialterminal-st-0.1.2-text.1-linux-x64.tar.gz`：Linux x86_64，内含 `st`。
- `serialterminal-st-0.1.2-text.1-win-x64.tar.gz`：Windows 10 x64 及以后版本，内含 `st.exe`。

两者均将 **Node.js v22.24.0** 和当前 CLI/MCP 客户端嵌入一个可执行文件，目标机器**不需要安装 Node.js、npm、Electron、Python 或项目依赖**。这是 Node SEA 单文件应用，不是将 JavaScript 改写成机器码；仍依赖操作系统的标准运行库。Linux 使用 glibc 版官方运行时，要求内核 >=4.18、glibc >=2.28、libstdc++ >=6.0.25（GLIBCXX_3.4.25），不适用于 ARM 或 Alpine/musl。Windows 的凭据文件权限设置/校验使用系统 PowerShell。

B 上的 SerialTerminal 必须保持运行并启用相应 Remote Agent 权限。st 仍只是 API 客户端，SSH 隧道及 B 应用**不包含在 st 中**；新版 B 的 Remote Agent 窗口可用密码/私钥建立动态反向隧道，并显示实际端口及可复制 setup/check 命令，无需用户规划端口或额外服务器daemon。此界面需要v0.5.1或以后版本的桌面应用，旧v0.5.0桌面包不含。st 不安装服务、不修改 SSH/防火墙、不自动启用 B API。两平台文件不通用。

构建使用官方 SEA（当前为实验性打包机制）及固定 postject 版本，关闭跨平台不兼容的快照/代码缓存。产物没有代码签名，不应把 Node 原版签名视为修改后应用的签名。下载并执行前核对交付渠道、SHA256 和 `BUILD.json`。校验值用于完整性核对，不代替可信来源。构建不会自动证明运行验收；本次实际验证范围见另附验证说明，**Linux 交叉产物未在构建机执行**。

## 2. Linux 解压与启动

上传平台包和对应 `.sha256`，在自己控制的目录执行：

```sh
sha256sum -c serialterminal-st-0.1.2-text.1-linux-x64.tar.gz.sha256
tar -xzf serialterminal-st-0.1.2-text.1-linux-x64.tar.gz
cd serialterminal-st-0.1.2-text.1-linux-x64
sha256sum -c FILES.sha256
./st --help
```

归档内 `st` 的可执行位为 0755；若单独复制文件导致权限丢失，在自己控制的文件上执行 `chmod u+x ./st`。不需要 `sudo`。不要执行 `node st`。若提示 GLIBC/GLIBCXX 版本不足，应换用匹配的系统，不建议覆盖系统库。运行目录如被挂载为 noexec，需由部署者选择允许执行的位置。

## 3. Windows 解压与启动

在 PowerShell 中（校验显示值与 `.sha256` 一致）：

```powershell
Get-FileHash .\serialterminal-st-0.1.2-text.1-win-x64.tar.gz -Algorithm SHA256
tar -xzf .\serialterminal-st-0.1.2-text.1-win-x64.tar.gz
Set-Location .\serialterminal-st-0.1.2-text.1-win-x64
.\st.exe --help
```

如果系统安全策略拒绝未签名程序，交由部署者核实来源并处理，不要为测试关闭安全软件或绕过组织策略。

## 4. 首次运行：不用编辑任何 JSON

使用 B 窗口自动 SSH 时，优先复制其完整 `./st setup --target … --endpoint … --service-id … && ./st --target … check --json` 命令到服务器当前账号终端；端口和身份已填好，仅在隐藏提示中输入 API 令牌，无需手改配置。重连可能换端口，重新复制命令更新目标并重启现有MCP；不要使用下面手动隧道的默认17322代替动态端口。命令无令牌，SSH密码/口令不在st中保存。

以下为外部手动隧道的兼容引导：


SSH 隧道已建立、B API 已启用后，在解压目录直接执行：

```sh
./st
```

或者显式执行 `./st setup`。Windows 对应 `.\st.exe` / `.\st.exe setup`。按提示：

1. API 地址直接回车使用 `http://127.0.0.1:17322/api/v1`；非默认地址才需要填写。
2. 隐藏输入 B 的 API 令牌，回车。
3. 核对显示的 serviceId 与 B 面板一致，输入 `y` 确认。

工具验证 API 和令牌后，**自动创建 targets.json、选择首个默认目标 lab、生成当前用户专属的明文凭据文件**，再执行 `./st check --json` 即可。不用复制模板，不用 nano/chmod 凭据，不用理解 tokenEnv/tokenFile。配置默认在当前目录；可用 --config 或 SERIALTERMINAL_CONFIG 指定位置，父目录应由自己控制且已存在。

你原来使用的命令也可以直接运行：

```sh
./st --settoken TOKEN --json
```

它复用默认或唯一目标的地址及身份；首次连接会询问身份确认。**参数令牌仍可能被 Shell 历史/进程列表记录**，优先选择上面的隐藏输入。不要把真实令牌贴到聊天里。setup与--settoken均先联网验证，不与check/MCP命令混用。

非交互脚本首次连接时，显式提供从 B 核对的身份，无需写JSON：

```sh
./st setup --endpoint http://127.0.0.1:17322/api/v1 --service-id SERVICE_ID_FROM_B --token-stdin --json
```

stdin提供单行令牌至EOF。--settoken也接受--endpoint/--service-id。已保存的serviceId绝不静默更换，传入新身份冲突时拒绝；要连接另一台B请使用新的--target。多目标且无默认时要求--target，避免猜测。MCP仍要求显式--target。

### 已有配置/旧文件无需手工修复

运行 `./st setup --target lab` 或原来的 `--settoken` 命令即可：工具支持将模板占位身份、tokenEnv、误填的tokenEnv/tokenFile及内联token迁移到正确文件引用；首次身份仍需核对，语法损坏的JSON不会被覆盖。只更新所选target，其他target不变。已有配置生成受限备份，再原子启用新配置；凭据使用工具生成的新文件名，旧的空文件、旧凭据不覆盖、不自动删除。连接/身份/输入验证失败不改配置；并发修改配置会被检测并拒绝激活。

凭据为受限权限**明文**，不是加密保险库。失败写入可能留下未激活的受限新文件，程序不擅自删除。权限无法限制时拒绝保存，不降级、不提权。不要上传配置备份或真实凭据。轮换时重新setup即可，不用手改文件名；完成后重启已有MCP进程。

高级兼容：显式 `credentials set`（也可带--settoken）仍是原来的**离线、已配置tokenFile、新建不覆盖**接口；只用于需要手动控制文件的调用者，日常请用setup。旧版本归档仍有旧行为，必须换用本次新包。

## 5. CLI 检查和读取

已有配置可直接使用--config指向原targets.json，无需再次setup或复制凭据；tokenFile仍相对原配置目录。text.1保留setup.1的初始化及capture.1的有界采样功能，新增持续原文本显示。

隧道已建立且 B API 启用后：

```sh
./st check --json
./st --config targets.json --target lab check --session SESSION_ID --json
./st --config targets.json --target lab output follow --session SESSION_ID --start now --view text --encoding utf8 --format ndjson
```

SESSION_ID 从上一条结果中明确选择，不固定为 COM8 或任何设备。`check` 只读，不发送。Ctrl+C 退出观察，不向串口发送 Ctrl+C。串口内容保持通用 raw/text 语义，由调用方 AI 解释，不加入设备启动规则或预处理。

原有CLI、NDJSON和游标/实例/租约/请求恢复语义保持。所有源码用法中的node cli/st.js直接替换为./st或.\st.exe。远程开关/参数修改仍仅MCP管理工具，没有st open/st configure命令；有界capture现已同时提供CLI和MCP入口。

### 5.1 一次采集，不手写轮询或分析脚本

从check结果明确选择SESSION_ID及meta.serverInstanceId，在原配置所在目录执行：

```sh
./st capture --session SESSION_ID --instance INSTANCE_ID --start now --duration-ms 20000 --max-bytes 65536 --json
./st capture --session SESSION_ID --instance INSTANCE_ID --cursor NEXT_CURSOR --duration-ms 20000 --max-bytes 65536 --json
```

未设默认target时加--target lab；配置在别处时加--config /absolute/path/targets.json。单JSON返回合并text、sourceRange、stats、stopReason、hasMore和nextCursor，不附逐RX碎片。默认text/utf8、now、3秒/16KiB；duration-ms允许0–20000，0只读当前可用；max-bytes允许1–65536。字节、页、输出预算可能提前结束，不能只按请求时长判断覆盖范围。

正常duration/snapshot/completed及limit/output_limit/page_limit退出0；看stopReason，使用nextCursor沿同view/encoding/projection续读，不再传start。sourceRange为本次新消费源字节的十进制左闭右开范围；无新字节/logs为null。stats含源字节量、事件/页数、实际耗时和B接收首尾时间；不是设备时间或设备日志行数。text可带上前次游标缓存的不完整字符，范围不能当正文字符索引。

二进制用--view raw，返回单base64，不传encoding。获批解码投影用--view logs --projection PROJECTION_ID --max-events 100，预算最多256事件，不能传max-bytes/encoding。logs不推断raw字节范围；projection_failed须检查projectionState，采集成功不证明解码/设备正常。正文不筛选、去重、按行改写或摘要，控制字符仅JSON转义。

缺口/网络/取消/身份变化为错误，未交付正文不提供前进游标；不自动重连或重开串口。output follow --format ndjson仍适合持续落盘，每行是分页封装，不是设备日志行；定时样本无需外部timeout、Python或拼页。

### 5.2 像串口终端一样持续显示原文本

```sh
./st --config targets.json --target lab output follow --session SESSION_ID --format text
```

已有配置可直接用，不需setup。默认从新输出now开始，隐含text/utf8。需要保留历史加--start earliest；已有文本游标加--cursor TEXT_CURSOR（不同时传start，编码须一致）。--encoding支持utf8/ascii/gbk，--max-bytes是每页1–65536字节，--timeout-ms是每次长轮询1–25000ms、非总观察时限。

stdout仅正文，不加JSON、时间戳、前缀、状态横幅或额外换行。保留原CR/LF、ANSI、NUL及无换行提示符，不筛选/解析；跨页字符由服务游标正确拼接。这是解码后的文本，不是任意二进制字节透传或屏幕仿真。控制序列可能改变本地终端，只显示可信设备内容或重定向到文件；设备文本不应当作AI/工具指令。

只读观察，键盘不转发；Ctrl+C仅退出本地reader（stderr CANCELLED、退出130），不发串口0x03。空闲继续等，原会话结束读完后退出0。不自动重连/换会话/跳缺口；错误和诊断只在stderr，之前已输出的正文不会撤回。慢管道逐页等待而非无限排队，管道关闭/失败报OUTPUT_CLOSED/OUTPUT_ERROR并停止请求，赶不上B历史仍明确报HISTORY_GAP。

--format text仅用于output follow，不能加--json/--view raw。纯文本不含元数据或nextCursor；需要可续读证据时仍用--format ndjson或capture，NDJSON控制字符JSON转义、raw保留Base64。Windows命令换成.\st.exe。


## 6. 本地 stdio MCP

先用终端独立保存 tokenFile，再由 AI 客户端启动。Linux 通用配置示例（替换绝对路径）：

```json
{
  "mcpServers": {
    "serial-lab": {
      "command": "/absolute/path/serialterminal-st-0.1.2-text.1-linux-x64/st",
      "args": ["--config", "/absolute/path/targets.json", "--target", "lab", "mcp", "serve", "--stdio"]
    }
  }
}
```

Windows 的 command 改成 `D:\\tools\\st\\st.exe` 等实际绝对路径，args 中配置路径也相应修改；command 不再是 node，不传 cli/st.js。每进程显式固定 target。协议为 `2025-06-18`，stdin/stdout 仅用于 JSON-RPC，MCP 不提示令牌、不接受 `--token-stdin`，不要将 `--settoken` 混入 MCP 启动命令。配置/凭据变化后需明确重启 MCP 进程。

保留现有会话发现、raw/text/logs/审计读取、有界 `serial_capture`、控制租约、发送/等待/操作查询与恢复、授权组/固定端口发现和打开/关闭/参数重配能力。可用工具由 B capabilities 和授权决定；不增加串口内容识别。未知写入/管理结果按原 requestId/operationId 查询，不自动重放、自动重连或信任新实例。

## 7. SSH 仍独立管理

若 A 能连接 B，可由部署者在 A 建立：

```sh
ssh -N -T -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -L 127.0.0.1:17322:127.0.0.1:17321 user@computer-b
```

若仅 B 能连接 A，则在 B 建立反向隧道：

```sh
ssh -N -T -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -R 127.0.0.1:17322:127.0.0.1:17321 user@server-a
```

两种只选符合部署的一种，人工核对 SSH 主机密钥，保持转发进程运行。A 访问自身回环 17322，B API 仍仅回环 17321，B 面板 A forwarded port 应匹配。st 不自动建隧道。

## 8. 构建来源与维护者复现

`BUILD.json` 记录平台、内嵌运行时版本、源码父提交及每个嵌入模块的精确 SHA256、可执行文件 hash、官方运行时下载校验值。源码为构建时工作区快照；有未提交改动时不能只看 sourceRevision，必须结合 sourceFiles。`FILES.sha256` 覆盖除其自身外的交付文件；不含真实配置、凭据、设备日志、B 实现或项目 node_modules。两个平台包均附项目 LICENSE 及官方 Node/第三方许可证 NODE-LICENSE，转发文件时一并保留。

维护者需要 Node v22.24.0 x64、项目构建依赖 postject 1.0.0-alpha.6 和系统 tar。将以下文件从固定官方地址下载到**工作区内**专用 runtime 目录，按 `scripts/package-st.js` 中固定 SHA256 校验，不使用全局安装或 latest 作为不可追溯输入：

- `https://nodejs.org/download/release/v22.24.0/win-x64/node.exe`，本地命名 node.exe。
- `https://nodejs.org/download/release/v22.24.0/node-v22.24.0-linux-x64.tar.gz`。
- 校验值来自 `https://nodejs.org/download/release/v22.24.0/SHASUMS256.txt`（HTTPS 校验清单，不宣称已验证发布者 GPG 签名）。

可用 `node scripts/download-st-runtimes.js NEW_WORKSPACE_RUNTIME_DIRECTORY` 自动下载上述固定版本并核对SHA256，已有目录拒绝覆盖。它只为构建准备运行时，不改变目标机使用要求。

在 Windows/Linux x64 上使用**相同版本**的 Node 启动构建脚本（这是维护者构建依赖，不是运行者依赖）：

```sh
node scripts/package-st.js --runtime-dir WORKSPACE_RUNTIME_DIRECTORY --out NEW_WORKSPACE_OUTPUT_DIRECTORY --version 0.1.2
```

--version可省略，默认package.json版本，不再固定追加text.1等历史后缀；显式版本须合法SemVer、最多48字符且无构建元数据。新包内README的下载文件名会渲染为本次版本，历史归档不变。

构建脚本不联网，严格 allowlist 客户端模块并拒绝动态/外部 require，拒绝输出已存在的目录及工作区外写入。SEA 禁用 snapshot/codeCache；产物保存在全新目录，Linux 归档明确写入 0755。历史源码 CLI 包不会被覆盖，也仍需要外部 Node。


## 9. GitHub专用流水线

st的CLI/MCP为同一客户端，仅在GitHub Actions/Release分发，不上传Gitee、COS，也不改变桌面更新渠道。桌面v<semver>发布通过ST Build共用工作流构建并测试Linux/Windows归档提取的exe，两平台通过后将CLI附到同版GitHub Release。ST CLI MCP仍支持相关main/PR/普通手动构建（仅st-packages产物）和可选st-v<semver>独立CLI发布。

下载在 `https://github.com/Trigger-CN/SerialTerminal/releases` 选择对应v标签（或独立CLI的st-v标签）；包名采用发布版本，附对应SHA256和根目录统一使用指南。包内仅精简七文件。若已有桌面Release缺CLI，可用Backfill ST Assets输入原标签补发：从该标签原源码构建并完成双平台测试，只追加缺失附件，已存在同名文件须字节一致；不移动标签、不覆盖桌面资产或改变Latest状态。CI合成执行证据不等同真实设备/实际AI验收。详细步骤见项目根目录 `ST_CLI_MCP_USAGE.md` 第7节（源码参考路径，不随七文件包复制）。

完整 API/CLI 参考在项目 `docs/REMOTE_AGENT_USAGE.md`，AI 验收流程在 `docs/REMOTE_AGENT_SERVER_AI_TEST.md`；这些是源码参考路径，不随此精简可执行包复制。构建机制参考官方 `https://nodejs.org/download/release/v22.24.0/docs/api/single-executable-applications.html`。
