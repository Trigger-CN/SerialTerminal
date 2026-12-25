# 用户自定义日志解码器：审核修订方案

状态：初版实现已接入；本文仍保留长期规范和未完成的扩展，不能把全部设计视为现有能力。已实现范围、操作方法和已验证/未验证边界见 [LOG_CODEC_USAGE.md](LOG_CODEC_USAGE.md)。Pigweed 数据格式见 [PIGWEED_LOG_INTEGRATION_RESEARCH.md](PIGWEED_LOG_INTEGRATION_RESEARCH.md)。JSONL v1 已有参考适配器和测试，尚未承诺长期冻结。

## 1. 审核结论

采用用户可导入的“解码器描述文件 + 常驻适配脚本/程序”。用户无需修改或重新编译终端。内置 Pigweed 必须通过同一外部接口运行，用真实需求验证扩展能力；普通文本保留轻量内置实现。

上一版需要修正的要点：

| 原问题 | 修订 |
| --- | --- |
| 文档仍限定随应用发布、禁止用户代码 | 支持本地描述文件导入，明确启用；不提供插件市场和任意网页脚本 |
| feed/done 无法表示半帧是否已输出 | 每个响应原子提交输出单元和连续 committed 游标 |
| 每条日志独立输出后再 done，崩溃时可能重显 | 一个请求只有一个 result；完整校验并入队后一次性更新游标 |
| 含糊地从 renderer 文本分支提交 | 原始接收处分流到主进程管理的解码服务，解码不依赖界面/HEX |
| 跨 await 复用 currentBatchReceivedAt 等全局变量 | 所有事件携带来源、代次和字节位置，显式传递时间 |
| 同步断开先增会话号并关闭日志 | 连接接收结束与旧解码 drain 分离，旧输出结算后再关闭对应日志 |
| “任意解码器”暗示无条件通用 | v1 支持有界状态、按序输出的字节流变换；全量文件工具后续单独扩展 |

不承诺崩溃后恢复适配器的内部算法状态；承诺的是在宿主仍运行且未提交原始字节仍可用的范围内，有序转为原始显示并报告故障。应用整体崩溃、磁盘失败或输入超过保留上限时，不能承诺绝对无丢失。

## 2. 层次与职责

```mermaid
flowchart TB
    Serial["串口接收"] --> Source["来源管理：偏移、接收时间、run"]
    File["离线文件读取"] --> Source
    Source --> RawLog["可选原始日志"]
    Source --> RawIPC["原始 IPC：HEX / 实时自动发送触发"]
    Source --> Host["解码宿主：有界队列、保留缓冲、进程管理"]
    Host --> Plain["内置普通文本适配器"]
    Host <-->|"JSON Lines"| Adapter["Pigweed / 用户外部适配器"]
    Binding["每来源配置：适配器 + 固件资源绑定"] --> Host
    Binding --> Resources["对应构建的 ELF / CSV / 清单"]
    Resources -->|"只读加载"| Adapter
    Plain --> Commit["校验结果并提交 committed"]
    Adapter --> Commit
    Commit --> Events["raw / records / diagnostics"]
    Events --> UI["字符解码与格式化：终端、过滤、文本日志"]
```

通用层不解析 Pigweed token、Base64 帧或其他厂商格式。适配器负责分帧、字典、载荷解释、协议内重同步；宿主负责进程、顺序、限额、配置、切换与事件归属。每个来源同时选择一个解码器；混合格式由该适配器处理，不在第一版并行试解或自动识别格式。

每个运行会话一份进程，一次仅一个未完成请求；每次断开重连、切库、离线重解创建全新会话。adapter ID、适配器版本、wire 协议版本、选项 schemaVersion、数据库/资源指纹分别记录。sourceId/sessionId/generation 由宿主管理，wire 只用不透明 runId 避免把应用内部命名规则暴露给脚本。

内置与外部实现共用 `{committed, units, diagnostics}` 语义。运行中不热改配置、不复用流缓存；资源缓存与进程池在有实测必要时再考虑。

## 3. 用户提供什么

目录示例：

```text
my-decoder/
  decoder.json
  adapter.py
  README.md
```

描述文件草案：

```json
{
  "manifestVersion": 1,
  "id": "example.custom-log",
  "name": "自定义设备日志",
  "version": "1.0.0",
  "protocolVersion": 1,
  "optionsVersion": 1,
  "capabilities": {"decode": true, "live": true, "file": true},
  "launch": {
    "runtime": "python",
    "args": ["-u", "${adapterDir}/adapter.py"]
  },
  "resourceInputs": [
    {"key": "firmware", "label": "对应固件的 ELF", "required": true, "acceptedFormats": ["elf"]}
  ],
  "settings": []
}
```

`runtime` 引用用户在本机设置的可执行文件，例如 Python、Node 或适配器自带程序；也允许描述文件使用 `${adapterDir}/bin/decoder` 形式的可执行文件路径。平台差异通过明确的 Windows/Linux/macOS 启动配置覆盖表达，不把所有语言运行时随终端打包。随包 Pigweed 可有专用运行时，但不承诺第三方脚本可任意使用它。

启动使用 executable + 参数数组，`shell:false`，不支持管道或 shell 片段；.bat/.cmd 不是可直接移植的适配器入口。脚本可自行调用旧工具，README 说明依赖与版本。变量展开仅限已定义的 adapterDir/runtime，展开后每个参数仍为独立参数，路径含空格不要求用户手动加引号。v1 不在命令行传递用户选项、固件资源路径或密钥；普通选项通过 init.options、ELF/数据库等通过 init.resources 发送，串口句柄与访问职责始终留在宿主。launch 不设置任意环境变量；stdin/stdout/stderr 协议句柄除外，运行环境使用宿主控制的明确策略。适配器进程的工作目录默认为其目录或应用指定的隔离临时目录，绝不依赖当前交互 shell 的 cwd。

导入默认登记用户选择的目录引用，不执行脚本、不递归搜盘、不自动复制依赖、不在线安装包。目录被移动时提示重新定位。工作区保存适配器 ID 和选项，本机登记表保存执行路径；导入别人的工作区不能自动获得脚本执行授权。第三方 ID 不得覆盖保留的内置 ID，同 ID 冲突要求明确处理。

settings 第一版只支持 file/directory/string/number/boolean/enum 及简单默认值和范围；不执行脚本生成 UI，不渲染外部 HTML。宿主校验结构，脚本验证文件内容与业务规则。未安装 ID/未知选项保留原值并显示不可用，避免无提示降级或丢配置。

### 3.1 固件资源绑定与匹配

很多日志解码器需要运行固件对应的 ELF，利用其中的字符串表、token 数据段、符号或调试信息还原日志。只有脚本和字节流通常不够。通用界面应把“适配器”和“固件资源配置”并列展示，每个串口分组、离线查看任务独立绑定；同一种适配器可用于不同设备，但不能共享可变的固件资源选择。

`resourceInputs` 是描述文件的声明字段，区别于普通 settings：定义资源 key、名称、是否必需和可接受格式。常见格式为 elf/token-csv/manifest，适配器可声明其他格式标识。宿主展示选择器、校验路径可读并计算内容摘要；扩展名只用于筛选，ELF 结构及所需 section、符号/调试信息由适配器验证。一个 stripped ELF 可能合法但不能满足解码需求，不能仅凭扩展名或 ELF magic 判定可用。

例如，上述自定义适配器强制要求 ELF；Pigweed 可把 firmware 声明为 required=true、acceptedFormats=[elf, token-csv]，含义是二选一，并可另声明可选 manifest。使用 CSV 的条件是它由同一固件构建导出并包含解码所需信息。不是所有解码器都必须使用 ELF，也不能把当前 Pigweed 可用 CSV 的结论推广为其他解码器无需 ELF。普通文本不声明资源。

运行时资源通过 init.resources 传入，不塞入进程参数、不用普通 options 重复保存路径。资源绑定保存为 resourceBindings[key]，至少包含本机路径和选定格式；加载后记录实际 SHA256、可提取的 build ID、适配器版本和原始/派生资源关系。多核或多镜像由适配器声明不同 key，例如 apElf/dspElf；第一版不自动猜测不同日志属于哪个镜像。

资源匹配要分开显示两类结论：

| 检查 | 证据与状态 |
| --- | --- |
| 本地资源有效且相互一致 | ELF/CSV 可加载、所需段存在；清单摘要与文件是否一致：valid/invalid/unknown |
| 与日志来源固件匹配 | 来自设备启动信息或日志元数据的 build ID，与资源构建标识比较：matched/mismatched/unknown |

required 资源缺失、格式无效、缺少必要段、已知摘要/构建标识冲突时，不将该配置标为可用；正在切换时维持旧配置。首次启用失败则保持原始显示并提示。缺少设备身份信息时标为 unknown，不声称自动匹配；允许用户明确按已选择的资源尝试解码，界面保留“匹配未确认”提示。用户填写的版本标签只是说明，不作为设备验证证据。运行后才发现明确不匹配时停止该 run、按未提交范围回退，保留诊断。

协议输入可携带 source.firmwareIdentity，其值必须包含证据来源，例如设备启动信息或离线元数据；宿主不内置任意固件启动串解析。适配器可从 feed 中识别构建身份，在原子的 result 中可选返回 firmwareMatch 更新，包含 status、observedIdentity 与 evidence（输入范围/元数据来源）；宿主保存证据并更新状态。若发现 mismatched，则该 result 的 units 仍须遵守范围规则，不提交已知错误的解码文本，应 raw 输出相关未提交范围并停止 run。已提交历史不静默改写；离线可用正确资源重新解码，实时历史回放依赖原始记录，不能从屏幕文本恢复。

```mermaid
flowchart TD
    Select["选择适配器和资源绑定"] --> Need{"必需的 ELF / 数据库已选择？"}
    Need -->|"否"| Reject["不启用目标配置；保持旧解码或原始显示"]
    Need -->|"是"| Load["宿主检查路径和摘要；适配器验证结构与所需段"]
    Load --> Valid{"资源有效且无已知冲突？"}
    Valid -->|"否"| Reject
    Valid -->|"是"| Identity{"日志来源构建身份可比较？"}
    Identity -->|"不匹配"| Reject
    Identity -->|"匹配"| Ready["记录资源指纹；目标 ready"]
    Identity -->|"未知"| Confirm["显示匹配未确认；用户明确选择尝试"]
    Confirm --> Ready
    Ready --> Switch["按字节边界激活新 run"]
```

ELF 等文件以只读方式访问，不上传、不复制进描述文件目录、不修改其原件。资源路径变化、同路径内容变化或重新刷写固件后需要重新加载/校验，走创建新 run 的切换流程，不能在正在解码的 run 内替换字典。大文件摘要采用流式读取；可缓存提取结果，但键须包含内容指纹、适配器版本与提取选项，不能只按路径缓存。

离线日志建议同时保存来源版本/构建标识与资源指纹的伴随元数据，元数据不内嵌大型 ELF。共享给另一台电脑后重新定位资源，内容指纹用于检查是否选回同一份；没有伴随元数据的旧日志允许手动绑定并标记匹配未确认。


## 4. wire 协议 v1 草案

### 4.1 传输与状态

UTF-8、无 BOM、每行一个 JSON 对象，以 LF 结束（接收方可接受 CRLF）。必须按字节增量拼行，不能把一次 stdout data 回调当成一条消息。原始输入使用标准 Base64；stdout 只传协议，日志写 stderr，响应后 flush。ANSI、打印横幅或 traceback 混入 stdout 均为协议错误。

生命周期：starting → ready → feeding → finishing → closed；故障进入 failed。宿主发送 init，成功接收 ready 后才发送 feed；同一会话请求 ID 单调增长，不复用。wire 消息均含 type/runId；响应匹配 runId、id。未知 type、版本不匹配、重复响应或越界范围作为协议错误关闭当前运行。允许未知可选字段以便增加非破坏性扩展，已有字段含义变化需要新主版本。

最小消息集：init/ready、feed/result、finish/result、close/closed、error。没有独立 record 推送、heartbeat 或后台异步日志输出；stderr 不延长处理超时。

### 4.2 初始化

```json
{"type":"init","runId":"r-1","id":0,"protocolVersion":1,"optionsVersion":1,"options":{},"resources":{"firmware":{"path":"/selected/build/firmware.elf","format":"elf","sha256":"<宿主计算的摘要>"}},"limits":{"maxFeedBytes":65536,"maxPendingBytes":1048576,"maxLineBytes":8388608},"source":{"kind":"serial"}}
{"type":"ready","runId":"r-1","id":0,"protocolVersion":1,"adapterVersion":"1.0.0","resources":[{"key":"firmware","format":"elf","validation":"valid","sha256":"<实际加载内容的摘要>"}],"firmwareMatch":{"status":"unknown","reason":"日志来源尚未提供构建标识"}}
```

宿主提供允许的限额，适配器不支持时返回明确错误，不能自行扩大限额。资源由宿主提供路径、选定格式和已计算摘要；适配器确认实际加载内容及必要段，并在 ready.resources 按 key 报告 validation/指纹/可用 build ID。firmwareMatch.status 使用 matched/mismatched/unknown，区分本地可加载与来源匹配。宿主核对摘要和已知来源身份；第三方的自报内容不是可信签名，文件 SHA256 也不能单独证明设备正在运行该固件。required 资源无效或已知不匹配返回 error，不先 ready 再悄悄加载另一份资源。

### 4.3 输入与原子提交

每个 run 从偏移 0 开始，字节区间均为半开区间 `[start,end)`。JSON 整数限定在 JavaScript safe integer 范围内。宿主以BigInt保存绝对来源偏移，并映射run局部偏移；默认单run输入预算为Number.MAX_SAFE_INTEGER-maxFeedBytes，继续feed前按同配置自动轮换，绝不发送不精确offset。轮换先预加载新进程，旧run以finish(offset-limit)完整结算，再将新run的0映射到旧输入末尾。

自动轮换的宿主内部run-boundary保留同一物理source/session、projectionId和连续eventSeq，不清空raw字符解码残留；适配器不会收到该宿主事件。插件帧状态不跨进程迁移，旧finish须将无法解码的半帧转raw等方式完整结算，不能保证跨run帧仍识别为日志。新进程启动或旧finish失败、源关闭/处置及队列压力沿用原字节回退与清理规则，不反复重启。显式改选配置仍使用普通切换boundary和新投影。

```json
{"type":"feed","runId":"r-1","id":1,"offset":0,"data":"SGVsbG8K"}
{"type":"result","runId":"r-1","id":1,"committed":6,"units":[{"start":0,"end":6,"kind":"records","records":[{"message":"Hello","ending":"lf","level":"INFO"}]}],"diagnostics":[]}
```

offset 必须等于此前已发送输入的末尾。适配器返回 result 表示此请求处理结束，但 committed 只表示已经完成最终输出的连续前缀。它不能超过已输入末尾，也不能倒退；请求处理结束不等于全部输入已提交。

`units` 必须按顺序、无重叠、无空洞地覆盖 `[previousCommitted, committed)`。unit 分为：

- `raw`：只有 start/end/kind，宿主从自己保留的输入取原字节；不让脚本重传或伪造“原始”字节。
- `records`：该范围被替换为 records 数组。每个 record 的 message 为 Unicode，ending 为 none/lf/crlf；模块、文件、行号、设备时间、级别可选，专有字段放在 attributes。一个帧生成多条记录时放在同一 unit。记录的 ending 表示源格式的显示语义，宿主不得再次无条件添加换行。

v1 不允许空 records 静默吞掉输入；头部、未知帧或损坏数据可以 raw + diagnostic。适配器无法映射来源范围、需要全流任意重排或长期无限缓存时，不属于此最小协议支持范围。

diagnostics 是旁路提示，不消费字节、不混入设备日志；包括 code/message/severity 和可选输入范围。未知级别保留原字符串，无级别不默认赋值 INFO；deviceTimestamp 必须携带单位/时基，主机接收时间由宿主通过来源范围计算，不接受脚本返回时刻替换接收时刻。

宿主先完整解析与校验 result，再一次性把 units 加入有序输出队列并推进 committed。不能在看到半条 JSON 或单条 record 时提前显示。一次提交不等于磁盘事务或 xterm 已完成渲染；这些是独立下游状态。

半帧示例：输入末尾为 6，但只完成前 4 字节，则 committed=4，units 只覆盖 [0,4)，[4,6) 在脚本和宿主中都保留。下一次 feed 的 offset 仍为 6，后续 unit 可以覆盖 [4,10)。一条日志跨多个 feed 不影响确认语义。

### 4.3.1 分包提交和故障恢复流程

```mermaid
flowchart TD
    Input["收到输入；保存原字节和接收位置"] --> Queue["有界队列；最多一笔未完成请求"]
    Queue --> Feed["发送 feed：offset + Base64"]
    Feed --> Result{"收到完整且合法的 result？"}
    Result -->|"否：超时 / 崩溃 / 协议错误"| Fail["失效旧 run；拒收迟到响应"]
    Fail --> Fallback["将未提交输入按序 raw 回退并提示"]
    Result -->|"是"| Validate["检查 units 连续覆盖到 committed"]
    Validate --> Good{"范围与大小合法？"}
    Good -->|"否"| Fail
    Good -->|"是"| Commit["一次入队结果并推进 committed"]
    Commit --> Release["释放已提交恢复缓冲；保留半帧"]
    Release --> Output["格式化显示与文本日志"]
    Release --> Queue
```


### 4.4 空闲、结束、关闭

允许 `feed` 在当前末尾发送空 data，并带 `reason:"idle"`。宿主按适配器声明且经宿主允许的 idleIntervalMs 调用；它与普通 feed 相同，必须返回 result。用于交互提示符或有超时策略的分帧器，不能由宿主擅自认为串口短暂无数据等于帧结束。离线文件默认不模拟墙钟空闲；依赖时序分帧的解码器要明确声明无时间信息的文件输入是否可用。

finish 携带 reason=eof/switch/disconnect/offset-limit；offset-limit表示同配置run的偏移预算轮换。适配器对结束原因应按说明性字符串处理，均须结算所有已输入数据，包括把无法解码的尾部转raw，成功结果的committed必须等于输入末尾。finish后不再feed。随后close释放资源并等待closed/退出；超时由宿主终止其拥有的进程。close本身不负责悄悄输出尚未提交字节。

宿主现统一跟踪已脱离活动worker的停止承诺，涵盖fallback、预加载失败及优雅close。raw回退可立即输出，finish/切换须等待这些停止结算，同组重连因此不会在旧进程退出前启动新连接。close拒绝时报告诊断并强制dispose；停止本身拒绝时finish/切换明确失败，不悬挂调用、不报告completed。主动dispose用于退出/取消，仍尽力清理并等待全部停止结算，不作为解码成功凭据。停止去重按worker对象保存，已结算流程不占待停止集合。

init/feed/finish 的 error 为致命错误，包含稳定 code 与可读 message。单帧异常应通过 result 内的 raw/records 和 diagnostic 表示，不让一次坏帧结束整条串口连接。

## 5. 故障、限额与背压

第一版每次仅一笔未完成请求；输入继续到达时先进入宿主有上限的队列。宿主保留 `[committed, receivedEnd)` 的原始字节和时间映射，不依赖用户开启磁盘 raw 日志才能恢复。持久 raw 记录是可独立开启的能力，不能把内存保留等同于永久保存。

协议默认预算建议：feed 最大 64 KiB、单帧/pending 最大 1 MiB、单条 JSON 最大 8 MiB、解码待处理总输入最大 8 MiB、stderr 尾部最多 256 KiB；同时限制 unit/record 数量及输出队列大小。值须通过验收测量后确定，用户/适配器可申请更小限制或在宿主允许范围内调整，不能无限制输出。初始化、请求和关闭各自有超时；超时按主机墙钟判断，不能把 stderr 活跃当进展。

异常退出、超时、输出格式错误：先使该 run 失效并停止接受其迟到结果，然后把未提交但已接收的字节按原顺序作为 raw 输出，发诊断并进入 fallback 状态。已提交结果不重放，不自动反复重启脚本。界面同时显示“选择的解码器”与“实际运行状态/当前 raw 回退”，保留用户选择，允许显式重试。

实时队列接近上限时停止向故障/过慢脚本提交，按上述规则回退；不能为解码而暂停真实串口并假设设备不会丢数据。离线读取可以自然暂停等待 result，并支持取消。若连 raw 显示队列也耗尽，沿用可见的丢弃提示与字节范围记录；独立原始落盘只有写成功时才能声称已保留。

宿主可以限制协议流量和自己持有的缓冲，普通子进程隔离不能保证强制限制第三方 CPU/RAM 或阻止它访问文件/网络。适配器内部长期保留已提交字典状态是允许的，但从已提交字节派生的后续日志仍必须归属后续未提交输入；不支持无来源的自主日志推送。

## 6. 切换与连接生命周期

```mermaid
sequenceDiagram
    participant U as 用户
    participant H as 来源管理器
    participant O as 旧解码器
    participant N as 目标解码器
    participant V as 显示与日志
    U->>H: 选择解码器及匹配固件资源
    H->>N: init（options、ELF 等 resources）
    Note over H,O: 目标预加载时旧会话继续处理
    alt 加载失败或已知固件不匹配
        N-->>H: error
        H-->>U: 提示失败，维持旧配置
    else 资源有效且目标 ready
        N-->>H: ready（资源指纹与匹配状态）
        H->>H: 设定字节边界 B，暂存 B 后输入
        H->>O: finish（switch）
        alt 旧会话正常结束
            O-->>H: result（提交至 B）
        else 旧会话故障或超时
            H->>H: 对 B 前未提交范围 raw 回退
        end
        H->>V: 完成旧尾部，写切换标记
        H->>N: feed（B 后输入映射到 offset 0）
        H->>O: close
        H-->>U: 显示新 run 和资源版本
    end
```


1. 目标会话预加载并 ready，旧会话继续正常工作；失败保持旧选择。
2. 在主进程接收序列设定字节边界 B；旧 run 只接受 B 前数据，B 后数据保留给目标。
3. 旧 run 完成已有请求后 finish(switch)；完整提交尾部，必要时由宿主 raw 恢复。字符解码器和行解析器完成旧尾部，写切换标记。
4. 激活新 run，把 B 后输入映射为从 0 开始的 offset。原始来源位置保持连续；提交配置，释放旧 run。

切换前可取消预加载；设定边界后仅中止尚未进入不可逆结束步骤的切换。旧 run 已 finish 后不承诺恢复同一流状态；目标此时故障则 B 后输入 raw 回退。快速连续选择用每源串行状态机处理，后续请求不得重分配已提交输入。

物理断开后立即停止接收和释放串口，不等待解码器；旧 run 以 draining 身份继续结算旧输入，在超时内 finish(disconnect)，文本日志待结算完成后关闭。新连接可使用新 run，日志句柄与旧输出必须按 source/connection/run 隔离，不能写进新连接文件。

主进程当前 `cleanupSerialConnection` 同步递增 sessionId 并关闭日志，不可直接原样复用该部分；需要把“禁止新输入”“允许旧 run drain”“日志终结”拆开。renderer 当前 currentBatchReceivedAt/currentBatchTimestamp 是同步全局变量，不可跨 await；解码事件必须显式携带时间并用独立入口处理，不能重新触发快捷发送。

HEX 是原始旁路，解码持续运行，但同一输入只向当前选定视图写一次。隐藏文本视图不补写已显示过的 HEX，也不丢弃解码管线状态；文本日志按明确选定的保存模式处理。实时切换不重写已有屏幕历史；离线切换取消旧任务并从原始文件重新解码。

## 7. 文本、结构化字段与旧工具适配

普通 raw 段使用现有配置的增量字符解码器；records 已是 Unicode，不能再按 GBK/UTF-8 猜测转换。连续 raw 段共享字符状态，遇到 records 替换段时明确结束前一字符段；未完成字符显示替换符及诊断，不能把字符半段跨编码帧拼接。记录显示采用安全文本，外部 records 不执行 ANSI/OSC 或 HTML；plain 原始终端模式维持现有控制序列行为。

只有完整文件输入/输出的旧 CLI，无法自动获得低延迟流式能力。v1 的 file=true 表示能以同一 feed/finish 协议处理文件分块；不是承诺支持另一套文件路径调用接口。后续可增加独立 file-job 协议，届时再定义文件授权、进度、取消、输出映射；不能用无限缓存整个文件冒充 live=true。

Pigweed 现有 StreamDecoder 直接返回混合 bytes，未提供范围和提交信息，需要在项目内适配分帧层，复用 Decoder 的实际载荷解码并生成 raw/records unit。不能只在现有 CLI 外包一个 JSON 壳就宣称满足 v1。不修改用户外部工具目录；随包副本保留许可和版本。

编码方向暂不实现、不声明稳定 wire 接口。未来 encode 属于显式发送功能，需要输入模型、字典、发送预览及错误规则；接收解码器选择不影响现有串口写入行为。

## 8. 信任与可移植性

导入只读描述文件，点击自检或启用前明确显示实际程序、参数和工作目录，用户确认本地代码执行来源。不要在打开工作区、预览设置或扫描目录时执行脚本。脚本/入口/启动配置变化需重新确认；大型资源哈希只在加载时校验，不能声称消除了所有文件替换竞态。

第三方代码以当前用户权限运行，独立进程不是安全沙箱。无内置提权、自动依赖安装、自动更新或终端 UI 操作 API。运行环境不额外传入应用令牌；继承环境的处理必须说明，但不能因此声称脚本无法读取系统私有信息。强沙箱留待专门的平台实现。

宿主管理自己启动的进程。适配器需负责清理自己创建的子进程；Windows/Linux 进程树退出须分别验收，不允许用按名称杀进程处理残留。取消整个适配器只能终止属于该运行的进程。

协议跨平台不等于适配器跨平台。本机路径与运行时映射不直接随共享工作区传播；可移植配置使用显式的目录相对路径，宿主解析为本机路径，避免依赖当前工作目录。路径字段只代表配置，不能授予脚本文件访问隔离。

## 与远程 Agent API 的共用层

共用来源标识、原始接收历史、结构化日志载荷和投影读取语义见 `SERIAL_DATA_CONTRACT.md`，API 的 raw/text/logs 入口及权限见 `REMOTE_AGENT_API_DESIGN.md`。共用层位于主进程服务，不在 renderer 或 HTTP handler 内重复解析。GUI、日志和远程观察者消费同一投影，不按每个读者启动一个适配器。

wire 的 units/committed 维持本文 run 局部安全整数契约；宿主转换为会话绝对范围并分配 projectionId/eventSeq，对外 seq/绝对偏移使用十进制字符串。API cursor 不透明，不能从 committed 构造。wire records 是输入替换单元，网络投影还需加来源、状态和字段脱敏，不能直接转发 wire/stdout。

日志源码路径、任意 attributes、诊断和 ELF 路径不默认原样发往网络。logs 发布需 B 本地明确允许；API read/write/manage 不授予导入执行适配脚本或修改固件资源的权限。客户端读取取消不停止本地解码，物理断开使写租约/等待器结束但允许旧 run 限时 drain 到旧连接的日志历史。


## 9. 实施与验收

实施顺序：

1. 协议解析/校验与宿主状态机，plain 内置实现和独立 Node 回环参考适配器。
2. Python SDK/模板封装 JSON、Base64、偏移、提交与 finish；用户主要实现 process_bytes 和配置校验。Node 参考实现验证协议不绑定 Python。
3. 同协议 Pigweed 适配器、已提供样例对照和故障恢复。
4. 自定义适配器登记、配置表单、显式启用与按组切换。
5. 离线查看、导出及 Windows/Linux 打包验收。

不在本次设计审核阶段提前写 SDK 或引入依赖。自检是与产品一起交付的功能；自检会执行代码，也需要启用授权。

验收至少覆盖：JSON 按任意字节拆分/合并、Unicode、空响应、跨 feed 半帧、一次多记录、committed 不前进、错误游标/范围、超大行、stdout 污染、错误版本、进程退出/卡死/大量 stderr；正常与崩溃时结果覆盖无重叠/无空洞；跨组交错、快速切换、目标加载失败、finish 超时、断开后旧响应、新连接并发、HEX 切换；路径含空格/中文、依赖缺失、不同工作目录、离线取消和队列回退。固件资源需覆盖：ELF 缺失/损坏/stripped 后缺所需段、错误构建、来源身份未知、ELF/CSV 同构建替代、清单摘要冲突、同路径替换、重新刷机、多个镜像绑定及大 ELF 流式校验。

原有 Pigweed 1192 帧样例与分包比对只证明载荷解码库可用；不证明本协议、宿主和切换已实现或通过验收。
