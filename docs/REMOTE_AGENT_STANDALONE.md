# st 独立可执行版使用说明

## 1. 选择正确的平台包

- `serialterminal-st-0.1.2-linux-x64.tar.gz`：Linux x86_64，内含 `st`。
- `serialterminal-st-0.1.2-win-x64.tar.gz`：Windows 10 x64 及以后版本，内含 `st.exe`。

两者均将 **Node.js v22.24.0** 和当前 CLI/MCP 客户端嵌入一个可执行文件，目标机器**不需要安装 Node.js、npm、Electron、Python 或项目依赖**。这是 Node SEA 单文件应用，不是将 JavaScript 改写成机器码；仍依赖操作系统的标准运行库。Linux 使用 glibc 版官方运行时，要求内核 >=4.18、glibc >=2.28、libstdc++ >=6.0.25（GLIBCXX_3.4.25），不适用于 ARM 或 Alpine/musl。Windows 的凭据文件权限设置/校验使用系统 PowerShell。

B 上的 SerialTerminal 必须保持运行并启用相应 Remote Agent 权限；SSH 客户端、隧道及 B 应用**不包含在 st 中**。st 不安装服务、不修改 SSH/防火墙、不自动启用 B API。两平台文件不通用。

构建使用官方 SEA（当前为实验性打包机制）及固定 postject 版本，关闭跨平台不兼容的快照/代码缓存。产物没有代码签名，不应把 Node 原版签名视为修改后应用的签名。下载并执行前核对交付渠道、SHA256 和 `BUILD.json`。校验值用于完整性核对，不代替可信来源。构建不会自动证明运行验收；本次实际验证范围见另附验证说明，**Linux 交叉产物未在构建机执行**。

## 2. Linux 解压与启动

上传平台包和对应 `.sha256`，在自己控制的目录执行：

```sh
sha256sum -c serialterminal-st-0.1.2-linux-x64.tar.gz.sha256
tar -xzf serialterminal-st-0.1.2-linux-x64.tar.gz
cd serialterminal-st-0.1.2-linux-x64
sha256sum -c FILES.sha256
./st --help
```

归档内 `st` 的可执行位为 0755；若单独复制文件导致权限丢失，在自己控制的文件上执行 `chmod u+x ./st`。不需要 `sudo`。不要执行 `node st`。若提示 GLIBC/GLIBCXX 版本不足，应换用匹配的系统，不建议覆盖系统库。运行目录如被挂载为 noexec，需由部署者选择允许执行的位置。

## 3. Windows 解压与启动

在 PowerShell 中（校验显示值与 `.sha256` 一致）：

```powershell
Get-FileHash .\serialterminal-st-0.1.2-win-x64.tar.gz -Algorithm SHA256
tar -xzf .\serialterminal-st-0.1.2-win-x64.tar.gz
Set-Location .\serialterminal-st-0.1.2-win-x64
.\st.exe --help
```

如果系统安全策略拒绝未签名程序，交由部署者核实来源并处理，不要为测试关闭安全软件或绕过组织策略。

## 4. 配置 target 和保存令牌

复制包内 `targets.example.json` 为 `targets.json`。保持 SSH 已映射的回环 endpoint，把 `expectedServiceId` 替换为 B 面板中核对的真实身份。推荐将模板的 `tokenEnv` 替换为 `tokenFile`：

```json
{
  "targets": {
    "lab": {
      "endpoint": "http://127.0.0.1:17322/api/v1",
      "expectedServiceId": "REPLACE_WITH_SERVICE_ID_FROM_B",
      "tokenFile": "lab.credential.json"
    }
  }
}
```

每个 target 必须恰选一个 `tokenEnv`/`tokenFile`，不能将令牌直接写入 targets.json。`tokenFile` 相对 targets.json 所在目录解析，父目录必须已存在并由自己控制。不要随意更改 serviceId 来消除身份不匹配错误。

Linux 交互终端隐藏输入并持久化：

```sh
./st --config targets.json --target lab credentials set --json
```

Windows 使用 ` .\st.exe` 替代 `./st`，参数完全相同。也保留显式请求的快捷参数：

```sh
./st --config targets.json --target lab --settoken TOKEN --json
```

**`--settoken TOKEN` 的值可能被 Shell 历史或进程列表记录**；程序不回显也无法消除这些外部风险。优先使用隐藏输入。需要管道输入时，用 `credentials set --token-stdin`，提供单行令牌至 EOF；普通 API 命令的 `--token-stdin` 只临时使用、不保存。

保存只在本地进行、不联网、不修改 target 配置；仅新建、不覆盖。凭据为**明文文件**，创建时先限制当前用户专属权限，读取时检查权限并核对 target/serviceId。权限设置失败拒绝继续，不提权、不降级。轮换时明确选择新文件名；失败创建可能保留空/部分文件，不自动删除或覆盖。不要提交、上传或打包真实凭据。

## 5. CLI 检查和读取

隧道已建立且 B API 启用后：

```sh
./st --config targets.json --target lab check --json
./st --config targets.json --target lab check --session SESSION_ID --json
./st --config targets.json --target lab output follow --session SESSION_ID --start now --view text --encoding utf8 --format ndjson
```

SESSION_ID 从上一条结果中明确选择，不固定为 COM8 或任何设备。`check` 只读，不发送。Ctrl+C 退出观察，不向串口发送 Ctrl+C。串口内容保持通用 raw/text 语义，由调用方 AI 解释，不加入设备启动规则或预处理。

原有 CLI 参数、退出码、游标/实例/租约/请求恢复语义保持不变。所有源码用法中的 `node cli/st.js` 直接替换为 `./st` 或 `.\st.exe`；不新增 `st open`/`st capture` shell 命令。远程开关/参数修改、有界 capture 是 MCP 工具，仍需要 B 端单独授权。

## 6. 本地 stdio MCP

先用终端独立保存 tokenFile，再由 AI 客户端启动。Linux 通用配置示例（替换绝对路径）：

```json
{
  "mcpServers": {
    "serial-lab": {
      "command": "/absolute/path/serialterminal-st-0.1.2-linux-x64/st",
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

在 Windows/Linux x64 上使用**相同版本**的 Node 启动构建脚本（这是维护者构建依赖，不是运行者依赖）：

```sh
node scripts/package-st.js --runtime-dir WORKSPACE_RUNTIME_DIRECTORY --out NEW_WORKSPACE_OUTPUT_DIRECTORY
```

构建脚本不联网，严格 allowlist 客户端模块并拒绝动态/外部 require，拒绝输出已存在的目录及工作区外写入。SEA 禁用 snapshot/codeCache；产物保存在全新目录，Linux 归档明确写入 0755。历史源码 CLI 包不会被覆盖，也仍需要外部 Node。

完整 API/CLI 参考在项目 `docs/REMOTE_AGENT_USAGE.md`，AI 验收流程在 `docs/REMOTE_AGENT_SERVER_AI_TEST.md`；这些是源码参考路径，不随此精简可执行包复制。构建机制参考官方 `https://nodejs.org/download/release/v22.24.0/docs/api/single-executable-applications.html`。
