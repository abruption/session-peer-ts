# 用户指南 — session-peer (TypeScript)

[返回 README](../README.zh-CN.md)

[English](guide.md) | [한국어](guide.ko.md) | [日本語](guide.ja.md) | [简体中文](guide.zh-CN.md)

本指南介绍如何安装和使用 CLI。

**文档和源码版本：0.7.1。** SSH 两端必须使用相同的 TypeScript 版本。

普通 Codex 发送受[存储检查规则](api.md#codex-storage-configuration)约束。Windows 上的 Codex 发送和 dry-run 会在消息入队前停止。

## 目录

- [功能与边界](#功能与边界)
- [环境要求](#环境要求)
- [安装](#安装)
- [使用](#使用)
- [成功含义与安全性](#成功含义与安全性)
- [迁移边界](#迁移边界-040)
- [开发与验证](#开发与验证)
- [npm 版本](#npm-版本)
- [相关项目](#相关项目)
- [显式安装代理技能](#显式安装代理技能)


向正在运行的 **Claude Code 和 Codex 会话**发送消息，支持本机和跨机器 SSH。这是运行于 Node.js 的 TypeScript 客户端，不需要 Python。

**这是 0.7.1 使用指南。**包名为 `session-peer`，CLI 命令为 **`session-peer`**。本项目不提供 Relay 服务器或托管服务。

## 功能与边界

- 发现本机 Claude/Codex 会话与已知 Codex home（面向 0.2.0 的功能，见下文）。
- 先用 `--dry-run` 验证目标，再向原生 inbox / queue 提交一次消息。Codex 通常要求唯一且稳定的活跃 writer。
- 通过 SSH 调用远端已安装的同版本客户端，支持结构化 Reply-To URI 和 JSON 输出。
- 目标或进程归属不明确时拒绝操作；不会自动重试结果不确定的提交。

核心 CLI 不附带 MCP。[独立可选的 0.7.0 MCP 配套包](../PARITY.md#mcp-in-070)要求核心版本完全匹配，默认仅允许列出本地 Claude 会话。发送需要在策略中明确授权对应的目标和 agent。核心包在 npm 上发布，并不代表 MCP 配套包也已发布。

未实现 Relay 传输、wake/resume、Antigravity 或自动更新。不支持的命令会明确失败；这不是通用编排器。

客户端功能计划见 [版本化兼容性表与 npm 迁移指南](../PARITY.md)；计划不代表当前支持。提供 Relay 服务器或托管服务不属于本客户端范围。

### 0.2.0 统一列表

构建后，`node dist/cli.js list --json` 合并列出 Claude/Codex，`list --agent codex --json` 查找已知 home。公开 npm **0.1.0** 仍要求显式 agent，以及 Codex 列表所需的 home；安装命令和显式的 `list`、`send` 命令也适用于 0.1.0。

范围仅限默认 `~/.codex`、`CODEX_HOME`、macOS Orca 下的直接账户 home，以及 JSON 数组 `SESSION_PEER_CODEX_HOMES`。`--codex-home` 固定 Codex 列表并绕过无关配置错误；`--agent claude` 完全跳过 Codex 探索。同一 home 的别名合并，不同 home 的相同 UUID 保留。发送时使用每行的 `codexHome`。可选 home 缺失不是错误；显式 home 缺失或无效会保留成功读取的行，并返回退出码 1。列表不会选择 writer 或提交消息。[列表契约](../PARITY.md#source-unified-listing-contract--16--020)说明排序、诊断、`--all` 和 SSH 行为。当前源码中，Codex 发送在省略 `--codex-home` 时选择唯一且稳定的 live writer；显式 home 仍会检查所有已知竞争 home。非活动队列提交需要已保存的线程、所有候选均确认非活动，以及 `--codex-home HOME --allow-inactive-codex-home`，不会执行 wake/resume。Dry-run 不提交。JSON 新增诊断 `codexHomeResolution`，且仅在原生输出提供时包含 `queueId`；两者均不代表消费确认。请参阅[选择契约](../PARITY.md#source-codex-home-selection--17--020)。公开 **0.1.0** 仍需要显式 live home，且没有非活动许可选项。SSH 两端需要相同的 TypeScript 客户端版本（0.7.1）。

### 0.2.0 CLI 易用性

0.2.0新增 `list --help`、`send --help`、`doctor --help` 和 `--output-format text`。
仍须明确选择输出格式：`--json` 或 `--output-format json|text`。解析错误
使用 JSON；有效 text 请求的操作结果和错误使用文本。SSH 内部始终传输 JSON。
支持 `send --to TARGET "message" --json` 位置正文，不可同时使用
`--message`/`-m`。省略正文或使用 `-` 从 stdin 读取；选项形式的位置正文
前须加 `--`。空或纯空白正文在添加发件人信息前被拒绝。Claude 名称使用
Unicode 14.0.0 默认 full casefold 精确匹配，不进行规范化或模糊匹配；
冲突时须指定 PID。这些源码功能不会追溯到已经发布的 0.1.0 包。


### macOS 上的 Claude 配置档案

如果 `CLAUDE_CONFIG_DIR` 和 `ANTHROPIC_CONFIG_DIR` 都没有非空值，Claude 探索除 `~/.claude/sessions` 外，还会检查 `~/Library/Application Support/orca/claude-profiles` 下各直接子档案的 `home/sessions`。显式设置环境变量时只使用指定的会话登记目录。Linux 和 Windows 不会扫描这一 macOS 路径。配置档案数和登记项数均有上限。自动发现的配置档案目录和登记文件必须归当前用户所有，且其他用户或用户组不可写入；不满足安全条件的来源会使探索被标记为不完整。对 macOS 自动探索来源的扩展 ACL（额外访问权限）一律保守拒绝，包括仅指定所有者的 ACL。检查使用受限的系统元数据工具，不执行代理。

部分来源查询失败时，列表会保留已读取的会话，并返回非零退出码和诊断信息，说明结果不完整。发送和发件人识别要求信息完整且无冲突。指向同一实际登记目录的别名可以合并为一行；PID 或收件端点信息冲突时，不会按目录顺序或指定 PID 来决定目标。选择和 handoff 连续性检查保留原始登记信息的依据，并在提交前重新检查。列表和 dry-run 不连接收件端点。这些检查不证明 native 代次、消息消费或收讫确认 ACK。

### 显式本地收讫确认

receipt 与通常的 posted/queued 提交依据分开。所有者显式初始化私有状态，并手动启动前台 collector；不会注册服务或自动启动。以下 `serve` 会持续运行，直到所有者将其停止。

```sh
session-peer receipt init --state-dir "$HOME/.session-peer-receipts" --json
session-peer receipt serve --state-dir "$HOME/.session-peer-receipts" --json
```

在另一个终端中显式请求委托 receipt 权限。接收方必须通过私有 stdin 单独调用 receipt 专用 handler。下面第二个命令不会自行获取 receipt。只能使用能够通过私有 stdin/FD 传输令牌的 producer，不得把令牌放入 shell 命令文本、参数、环境变量、URI、公开输出或发送方/collector 的文件中。获准接收方的 native 队列和历史记录可能保留令牌。

```sh
session-peer send --to claude:NAME --message "Receipt fixture" --request-ack --receipt-collector "$HOME/.session-peer-receipts/s" --wait-for acknowledged --wait-timeout 30 --json
session-peer receipt respond --collector "$HOME/.session-peer-receipts/s" --receipt - --json
```

`token_possession` 仅证明持有获委托的令牌，不证明模型身份、消息消费或任务完成。Claude 使用单独的 v2 delegated receipt context，native 代次仍未知。Codex 保持绑定原始代次的 v1，仅允许使用私有 stdin 的已验证 owned RPC 路径；不会退回到把令牌放入 native `--message` 参数的路径。它也不同于现有的手动 `operator_confirmed` 依据。

collector 仅限同一设备上的所有者私有路径。保留容量的限制共同生效，小记录约 511 条时就可能拒绝新的收讫确认请求；不会通过自动清理或重置丢弃历史记录。反向 SSH collector 和 Windows managed storage 仍不支持。每次显式 wait 保留自己的截止时间。status/wait 可以记录私有状态分类，但不重新提交 native 消息。未知结果不会触发自动重发。现有 native/平台验证范围保持不变；fixture 成功不代表已验证真实代理的 receipt。

## 环境要求

macOS、Linux 或 Windows native；Node **22.x 中的 22.13 及以上，或 24.x**。不支持 Node 26。原生锁依赖需要匹配的 x64/arm64 预编译二进制，本包不是纯 JavaScript 实现。Codex 发送需要 `codex`，macOS/Linux 还需要 `lsof`、`ps`；Windows 使用原生锁和 Restart Manager 验证所有者。Claude 需要运行中的 TUI 及可访问的原生 inbox。SSH 使用已有密钥和主机信任，远端必须安装**同版本**客户端。

## 安装

使用 Node 22.x 的 22.13 及以上或 24.x，并确认要安装的确切版本是否已发布。Python CLI 也使用同一个命令名；若已有安装，请先检查 PATH。

**安装 0.7.1：** 运行 npm 安装或更新示例前，请确认注册表可用性并审核所选发布版本。如该版本不可用，请使用[已审核的源码构建](#从源码构建)。

```sh
npm view session-peer@0.7.1 version dist.integrity
npm install --global --ignore-scripts session-peer@0.7.1
session-peer --version
```

预期输出：`session-peer 0.7.1 (typescript)`。

1. 用 `session-peer list --agent claude --json` 查找目标并选择准确 PID。
2. 用 `session-peer send --to CLAUDE_PID --message 'Please reply after checking.' --dry-run --json` 验证，不提交。
3. 确定发送时使用选定 PID，移除同一命令中的 `--dry-run`，只执行一次。
4. 若需要 ACK，在消息中明确请求回复，并单独确认目标 TUI 的响应。`posted` / `queued` 仅表示提交。

### 从源码构建

若要使用经审查的源码而非公开的 npm 包，请构建源码，并按需安装本地 tarball：

```sh
git clone https://github.com/abruption/session-peer-ts.git
cd session-peer-ts
npm ci --ignore-scripts
npm run build
node dist/cli.js --version
npm pack --ignore-scripts
# 可选：全局安装前先检查 PATH 选择的现有命令
npm install --global --ignore-scripts ./session-peer-0.7.1.tgz
session-peer --version
```

保留 `./...tgz` 路径以选择本地产物。使用后续版本的源码时，请先确认检出的版本。

### 与已有安装共存

安装前后用 `type -a session-peer` 和 `command -v session-peer` 检查实际执行项。其他实现也可能提供同名命令；请选择 PATH 上的一种，或显式运行 `node /absolute/path/dist/cli.js`。不要用 `--force` 覆盖其他管理器的文件。本包不会自动安装、删除或调整 Python 包、技能或服务。卸载使用 `npm uninstall --global session-peer`，随后再次检查 PATH。

在 Windows PowerShell 中用 `Get-Command session-peer -All` 检查已有命令。为了不替换 Python CLI，可先执行 `npm ci --ignore-scripts`、`npm run build`、`npm pack --ignore-scripts`，再用 `npm install --prefix "$env:TEMP\session-peer-ts-source" --ignore-scripts .\session-peer-0.7.1.tgz` 安装到隔离目录。以 `& "$env:TEMP\session-peer-ts-source\node_modules\.bin\session-peer.cmd" --version` 验证，并可用 `npm uninstall --prefix "$env:TEMP\session-peer-ts-source" session-peer` 卸载。

## 使用

```sh
session-peer list --agent claude --json
session-peer list --agent codex --codex-home "$HOME/.codex" --json
session-peer send --to CLAUDE_PID --message 'Please review the API contract.' --dry-run --json
session-peer send --to codex:THREAD_UUID --codex-home "$HOME/.codex" --message 'Please review the API contract.' --dry-run --json
```

只有确定要投递时才移除 `--dry-run`。省略 `--message` 或使用 `--message -` 会读取 UTF-8 stdin。`--all` 仅让列表包含陈旧 / 已归档记录，不授予发送权限。Claude 支持 PID、`claude:PID` 或唯一的 Unicode 14.0.0 casefold 名称；冲突时使用 PID。Codex 发送需要完整 UUID，home 遵循上述选择规则；`--codex-bin` 可指定可执行文件。输出必须选择 `--json` 或 `--output-format json|text`。

### 跨机器 SSH

**0.3.3：** 完整的远程响应通过严格验证后，即使 SSH 随后以 255 退出或收集超时，已确认的提交事实也会保留。远程结果的 `ok:true` 可与本地退出码 1 和 `sshTransport` 同时出现，请结合 `submitted` 与传输诊断判断结果。不完整、无效或超过输出上限的响应仍为 unknown，禁止自动重发。此 0.3.3 行为不会改变不可变的公开 0.3.2 包。请参阅[响应契约](design/ordinary-ssh-responses.md)。

```sh
session-peer send --host user@machine --remote-bin /absolute/path/session-peer \
  --to CLAUDE_PID --message 'Please review the API contract.' --dry-run --json
```

默认远程命令是 PATH 中的 `session-peer`。绝对路径 `--remote-bin` 也可选择使用受支持 Node 的包装器。握手检查 TypeScript 标记及精确版本，不同实现会被拒绝。SSH 使用 BatchMode 和 StrictHostKeyChecking，不自动接受新主机密钥、不安装远程运行时，也不会退回 Python。消息通过 JSON stdin 传输，不放进远程 shell 参数。正向访问不意味着反向访问已配置。自 0.3.0 起 Tailscale 只用作路由提示，见[回复](#回复)。

对于 Windows SSH 目标，请指定 `--remote-platform win32`；若远端 PATH 中没有命令，再使用 `--remote-bin 'C:\absolute\path\session-peer.cmd'`。仅有一个 `--host` 时，可用 `--ssh-control-path /local/absolute/socket` 选择已认证的 OpenSSH 控制套接字；这不会跳过主机密钥验证或授予新登录。Windows 本机的 Codex home 使用完整 `C:\Users\...\.codex` 路径。已有 Python CLI 不会被自动删除或替换。

### 多主机与连接选项

自 0.3.0 起（0.2.1 及更早版本没有）接受重复的 `--host` 和受限的 `--ssh-opt`：

```sh
session-peer list --host alpha --host user@[2001:db8::1] \
  --ssh-opt=-p --ssh-opt=2222 --ssh-opt=-i --ssh-opt="$HOME/.ssh/id_ed25519" --json
```

- 只有一个 `--host` 时与以前一样返回单个对象。重复 `--host` 时按相同顺序返回 JSON 数组，每个元素都有 `schemaVersion`、`ok`、`host` 和 `command`。任一主机失败时退出码为 1。文本输出为每个目标打印一个 `Host: <host>` 块。
- 在启动任何 `ssh` 进程之前校验所有主机和选项。只要有一个值无效，就拒绝整个命令并返回 `submitted:false`。`--` 之前的 `--host VALUE` 和 `--host=VALUE` 会先被收集，因此当它们有两个或更多时，任何拒绝（包括未知选项或缺少值）都会输出为每个主机一个元素的数组；少于两个时输出单个对象。
- 重复指定同一目标会返回 `duplicate_ssh_host`。该检查只比较目标文本（用户、不区分大小写的主机名、规范化的 IPv6），无法识别指向同一台机器的不同别名或地址。
- `--ssh-jump USER@HOST[:PORT]`（只能指定一次，限 POSIX 客户端）让所有 `--host` 的每次 `ssh` 调用都经过同一台跳板机。必须指定用户，IPv6 需要方括号（`hop@[2001:db8::1]:22`），`%`、`$`、引号、空格等 shell 字符会被拒绝（`invalid_ssh_jump`）。CLI 不使用 `-J`，而是构造一个固定的 `ProxyCommand`：跳板段的 `ssh` 以 `BatchMode=yes`、`StrictHostKeyChecking=yes`、`UpdateHostKeys=no`、`ConnectTimeout=10`、`ConnectionAttempts=1`、`ProxyCommand=none`、`ProxyJump=none`、`ControlPath=none`、`ForwardAgent=no`、`ClearAllForwardings=yes`、`PermitLocalCommand=no` 运行，再通过 `-W [目标]:端口` 连接。外层 `ssh` 也会设置 `ControlMaster=no`、`ControlPath=none` 和 `ProxyUseFdpass=no`，因此已配置的控制主连接无法绕过跳板机。`ProxyCommand` 通过你的登录 shell（`$SHELL`）运行，已在 sh、bash 和 zsh 中验证，其他登录 shell（如 fish、csh）未验证。跳板机也需要自己的 known_hosts 条目。`--ssh-opt` 的值（包括 `-4`/`-6`）只作用于目标，不会传给跳板机；除此之外，跳板段遵循你的 SSH 配置中该主机的设置。只支持一级跳板。它与 `--ssh-control-path` 冲突（`conflicting_ssh_jump`），在验证 Win32-OpenSSH 的 `ProxyCommand` 处理之前，Windows 客户端会拒绝它（`ssh_jump_unsupported_platform`）。结果新增 `sshJump`。
- 超时是有界的。在 POSIX 上，每个 `ssh` 都以分离方式启动：位于一个没有控制终端的新会话和进程组中。清理只覆盖该进程组；通过 `setsid()` 离开该组的子孙进程不在范围内，也不会扫描 PID。超时或输出超限时，会终止整个进程组，包括仍占用输出管道的跳板 `ProxyCommand` 等子孙进程，随后调用很快返回。CLI 收到 Ctrl-C、SIGTERM 或 SIGHUP 时，也会在退出前终止该进程组。在 Windows 上只终止直接子进程，子孙进程可能残留，但调用仍会在截止时间返回。预检超时视为拒绝（`ssh_preflight_timeout`），请求超时为 `unknown`，且不会重试。
- 每个目标按顺序只进行一次预检和最多一次请求。被拒绝或 `unknown` 的主机不会阻止下一个主机，也不会重试或改发到其他目标。请逐个检查元素后再采取行动。
- `--ssh-opt` 只接受 `-p PORT`、`-l USER`、`-i IDENTITY_FILE`、`-o Port=…`、`-o User=…`、`-o IdentityFile=…`、`-o IdentitiesOnly=yes|no`、`-4` 和 `-6`。其他选项一律拒绝（`unsupported_ssh_option`），包括 `ProxyCommand`、`LocalCommand`、`-F`、`Include`、`-J`/`ProxyJump` 以及对 `BatchMode`/`StrictHostKeyChecking` 的修改。请用 `--ssh-jump` 代替 `-J`：OpenSSH 自带的 `-J` 跳板连接不会获得命令行中的 `BatchMode` 和 `StrictHostKeyChecking`。
- IPv6 字面量可以不带方括号（`2001:db8::1`），也可以带方括号（`[2001:db8::1]`、`user@[2001:db8::1]`）；区域 ID（`%`）会被拒绝。
- 结果新增 `sshUser` 和 `sshUserSource`：`USER@HOST` 或 `-l USER` 为 `explicit`；通过 `ssh -G` 得到的为 `ssh_config_or_local_default`；无法确定时为 `sshUser:null` 和 `unknown`。同时使用 `-l` 和 `USER@HOST` 会被拒绝。本地 `ssh -G` 用于查询未指定的登录用户和候选路由的主机配置。它不建立连接，但如 ssh(1) 和 ssh_config(5) 所述，会像普通 `ssh` 一样解析 SSH 配置，包括执行 `Match exec` 命令。
- 存在两条信任边界。允许列表只约束本 CLI 在命令行上传递的选项。你自己的 `~/.ssh/config`（以及系统配置）属于受信任的用户配置，其中的 `ProxyCommand`、`ProxyJump`、`Match exec` 等设置，会像你自己运行 `ssh` 时一样，作用于本 CLI 启动的每个 `ssh`。

关于在不依赖 Python 的情况下准备目标机器（按版本划分的专用安装目录、完整性校验、所有权与回滚规则），以及独立于包版本的协议兼容性约定，设计提案见[远程部署 ADR](design/remote-deployment.md)。该提案尚未实现，上述相同版本要求仍然适用。

### 回复

可将 `session-peer://v1/reply?...` URI 用作 `--to`。未知 / 重复字段、不安全主机、错误编码及与显式路由的冲突都会被拒绝。peer 元数据不是授权，Reply-To URI 也不会作为 shell 文本执行。收到的 Reply-To 只是供阅读的数据，不会自动观察或确认回复。

自 0.3.0 起（0.2.1 及更早版本没有）新增发送者信息和自动生成的回复路由：

- **发送者。** 在 Claude Code 中，`CLAUDE_CODE_MESSAGING_SOCKET` 必须恰好匹配一个已注册且存活的会话；该会话唯一且可打印的名称（否则用 PID）成为 `From: claude:NAME`。在 Codex 中，有效的 `CODEX_THREAD_ID`（或 `CODEX_SESSION_ID`）成为 `From: codex:UUID`。证据冲突、嵌套或无效时不确定发送者，此时也不生成回复路由。`--no-from` 只省略 From。
- **自动 Reply-To。** 有发送者且未指定 `--no-reply-to` 时，本机发送附加 `transport=local` 的 URI；SSH 发送或指定 `--reply-to` 时附加 `transport=ssh` 的 URI，主机依次取 `--reply-to HOST`、`SESSION_PEER_REPLY_HOST`、`CC_PEER_REPLY_HOST`、本机的 tailnet 名称或地址。不含用户的主机会加上当前用户。找不到主机时不附加 SSH 路由。`--reply-address URI` 仍是显式的替代方式。`--reply-to`、`--reply-address` 和 `--no-reply-to` 互斥。所有 URI 都用与 `--to` 相同的解析器校验。
- **JSON。** `replyRoute` 报告生成的路由：本机路由为 `verified`（`same_machine_route`），SSH 路由为 `unverified`（`reverse_ssh_not_checked`）。`--to` 为 URI 时，`addressResolution` 记录其传输方式；若改为本机投递，还会记录 `normalizedFrom: "ssh_self"`。
- **同一台机器。** 只有当 SSH 回复 URI 的主机包含当前操作系统用户、以精确形式指向本机（精确的 `localhost`、规范的 `127.x.y.z`、`::1`、`::ffff:127.x.y.z`、主机名或 Tailscale 自身节点；`127.1`、`0177.0.0.1` 等非规范数字形式以及 `::7f00:1` 等 IPv4 兼容地址都不算），且未给出 `--host` 或 SSH 选项（包括 `--ssh-jump`）时，才改为本机投递。用户不同或缺失时仍走 SSH。如果已安装 SSH，即使是回环名称也必须通过完整的 `ssh -G` 输出确认相同主机、22 端口和直接连接。歧义名称或显式 DNS 根仍使用 SSH。SSH 可执行文件缺失时，满足其他条件的自身路由仍按本机投递。
- **Tailscale。** `tailscale status --json`（限时 3 秒）只提供路由提示。仅通过 DNS 名称及 `100.64.0.0/10` 或 `fd7a:115c:a1e0::/48` 中的设备地址匹配节点，短名称仅适用于当前 tailnet。显式 DNS 根、不同的 `HostName`、代理或控制套接字路径（包括 `--ssh-jump`、`--ssh-control-path`）以及不完整的 `ssh -G` 输出均由 OpenSSH 处理。只有唯一的自身名称且确认 SSH 直接连接到 22 端口，或没有 SSH 可执行文件时，才将 SSH 回复 URI 转为本地投递。显式指定的回复主机名由接收端解析。对于已确认直接连接且未另行映射的目标，节点离线或名称有歧义时会在连接前拒绝（`tailscale_peer_offline`、`tailscale_destination_ambiguous`）。启用 MagicDNS 且节点在线时，可添加 `HostName`，仅在未配置时添加使用原名称的 `HostKeyAlias`。CLI 会用候选名称再次检查 `Match` 规则，并保留登录用户、端口及已配置的主机密钥别名。两次查询共用 5 秒时限，可能执行 `Match exec`。此时 `host` 为 MagicDNS 名称，`sshHost` 为请求的名称。状态未知时使用普通 SSH。设置 `SESSION_PEER_TAILSCALE=off` 可关闭提示。
- **回程路由检查。** `doctor --check-return-route [--reply-to USER@HOST]` 在被诊断的机器（`--host` 目标或本机）上执行 `ssh … USER@HOST 'exit 0'`：batch 模式、禁止密码和键盘交互提示、严格主机密钥、不更新主机密钥、不使用控制套接字、连接超时 5 秒。8 秒时限只作用于最后这条 `ssh` 命令；此前的 Tailscale 状态查询（3 秒）和 `ssh -G` 查询（5 秒）各有自己的时限。`exit 0` 在 POSIX shell、cmd.exe 和 PowerShell 中都是空操作，因此回程主机可以是以其中任一为默认 shell 的 OpenSSH 服务器（只有 POSIX 回程主机有夹具覆盖）。`returnRoute` 为 `verified` 或 `failed`，并附原因（`return_host_unavailable`、`return_host_is_receiver`、`ssh_executable_missing`、`authentication_failed`、`host_key_failed`、`timeout`、`transport_failed`、`remote_command_failed`）。本机检查时，按上述同一台机器的条件处理本机路由。使用 `--host` 时，可能指向某台机器自身的回程主机（不经 DNS 判断：`localhost`、`*.localhost`、规范形式的 127.0.0.0/8 和 0.0.0.0/8、`::1`、`::`、它们的 `::ffff:` 映射形式、IPv4 兼容 IPv6（`::a.b.c.d`），以及各解析器解释不一的所有非规范数字形式：前导零、少于四段、十六进制或八进制段、单个整数、`127.1`、`0177.0.0.1`、`2130706433`、`4294967296` 等越界值）会被目标机器理解为它自己，因此在 SSH 之前被拒绝（`invalid_return_route`）。在目标机器上，若回程主机是目标机器自身的已知名称（无论用户，含 `ssh -G` 确认的 `HostName`）或无法证明的数字形式，则以 `return_host_is_receiver` 失败，绝不报告为已验证的本机路由。若接收端无法完整检查 SSH 配置，则在连接前以 `transport_failed` 结束回程检查。“已知名称”仅指与操作系统主机名或 Tailscale 自身节点的名称、地址一致（含同一 IPv6 地址的不同写法）；SSH 配置未体现的其他 DNS 或局域网别名无法识别。远程发送同样不会公布回环或非规范数字形式的回复主机（`invalid_reply_host`）。该检查从不自动运行、从不重试，正向可达也绝不代表回程可达。与本 CLI 启动的其他 `ssh` 一样，该检查及其 `ssh -G` 用户查询会使用执行检查的机器上受信任的 SSH 配置（包括 `ProxyCommand` 和 `Match exec`，见上文的信任边界）。配置的代理可能决定最终网络目标；连接前的检查仅能观察配置中的 `HostName`。命令行允许列表不适用于该配置文件。

## 成功含义与安全性

| 结果 | 含义 |
| --- | --- |
| `validated`, `submitted:false` | dry-run 检查通过，尚未发送。 |
| `posted` / `queued` | inbox 已写入 / queue 已接受，**不能确认接收方已处理消息或发回 ACK**。 |
| `refused`, `submitted:false` | 提交前被拒绝。 |
| `unknown`, `submitted:null` | 可能已经提交，不要自动重发。 |

消息提交后，没有回复或目标会话退出，都不足以判断接收方是否已处理消息，也不足以判断发送是否失败。不要自动重发。

`consumptionConfirmed` 始终为 false。必须在目标 TUI 中另行确认实际 ACK，不可由排队或轮询 transcript 推断。退出码 0/1/2 分别表示成功/错误/用法错误。错误只返回固定代码，不返回原生 stderr 或消息内容。Codex 使用真实内核 flock、文件身份和同用户进程开始时间进行多次核验，排队前再次检查。不删除 lock，也不向拥有它的代理进程发送信号。发现结果仍包含本地名称、路径、ID，分享前请脱敏。

<a id="迁移边界-033-候选"></a>

## 迁移边界 (0.4.0)

普通 Codex 队列也会拒绝无法判定云端策略适用范围的上下文，包括存在 `auth.json` 的登录 home，并返回 `codex_cloud_storage_unverified`。不会读取凭据或缓存内容；另行验证的 owned app-server 路径仍需实际存储绑定证据。

此源码检查 Codex home、系统配置、macOS 管理配置，以及队列进程和目标进程实际工作目录所适用的项目配置。详见[存储检查范围与拒绝条件](api.md#codex-storage-configuration)。Windows 的 Codex 发送和 dry-run 在本地存储检查方式通过验证前会拒绝队列提交。doctor 和 dry-run 不执行 Codex，加载器版本仍标为未验证。

当前功能差异与移植决策见[注明日期的对照表](../PARITY.md#current-scoped-feature-matrix)。表中区分 TypeScript 已发布的功能与单独固定的 Python 比较基准。

另见 [0.3.0 变更](../PARITY.md#030-remote-usability-and-maintenance)、[0.3.1 可靠性修复](../PARITY.md#031-reliability-fixes)和 [0.3.1 发布记录](../VALIDATION.md#public-031--2026-10-04-kst)。本文提到的 0.1.0 指旧版本。

[0.3.2 公开记录](../VALIDATION.md#public-032--2026-10-07-kst)固定了发布源码和产物。SSH 预检验证 TS 版本标识完全一致，不检查提交哈希；源码构建使用的已审核提交需要由操作人员另行对齐。

- Python 的 Claude JSON 可能省略 `status`、`submitted`、`consumptionConfirmed`。TS 使用 `validated`/`posted`、明确的 `submitted` 和 `consumptionConfirmed:false`。缺失字段不等于 false 或 null。Claude 名称可以为 null，Codex `queueId` 是可选字段。提交不能证明 ACK。
- Claude 会话目录缺失时，返回空列表和 `status:ok`。可选 Codex home 缺失时为 `absent`；没有可读 DB 且没有错误时，整体为 `not_installed`。空列表或 doctor 完成都不授予发送权限。
- 重复 `--host` 返回按请求顺序排列的数组。主机分别执行期间发生的失败汇总为退出码 1；执行前的命令整体拒绝（如主机重复或消息为空）在数组输出中仍保持退出码 2。公开 0.3.2 在 SSH 退出 255 或超时后，也可能丢失完整响应的证据。0.3.3 保留与请求匹配的完整事实，并返回本地退出码 1 和 `sshTransport`。不完整或无效证据仍为 unknown。unknown 时不得自动重发。
- 0.2.0 引入的基础 doctor 不执行 Codex，也不向 inbox 提交。0.3.0 起，显式 `--check-return-route` 仅对可用的非本地目标执行有时间限制的反向 SSH 无操作命令。同机自身路由无需 SSH 即返回 `verified`、`transport:local`、`self_route_normalized`；缺少主机时在任何探测前失败。`--check-reply-to` 不受支持。verified 表示本地路由归一化或一次 SSH 无操作命令成功，不是 ACK 认证或通用反向访问保证。
- 将同机 Reply-To 归一化为本地路径，必须明确指定匹配的 OS 用户、使用可识别的准确本机名称，且没有显式 SSH 选项。发送者证据冲突时省略身份；Claude 名称不可用时使用 PID。
- npm、Python、远程主机、技能分别管理。TS 不提供自身更新或远程更新。通知默认关闭，禁用设置优先。显式 `update --check` 仍会查询注册表。公开 TS 0.3.5 接受公开技能 `0.2.1` 及旧 `0.1.0`、`0.2.0` 的精确配置；公开 TS 0.3.2、0.3.3 和 0.3.4 拒绝 `0.2.1`。安装部分固定了独立发布的技能源码。
- Windows 验证使用公开 0.3.1、Windows 10 x64、管理员账号、PowerShell 5.1 和 Node 24.16.0。验证范围包括离线安装、包装器与原生锁、操作端 doctor 和不存在目标的 dry-run，以及 31 项本地 fixture。Node 22 仅确认版本标识和原生锁。非管理员、其他架构、F6 运行时校验、此前 Linux 实验的最新规则仍未验证。这不是 0.3.2 实机 ACK 或部署辅助工具的验证。

请参阅[迁移详情](../PARITY.md#ordinary-cli-migration-notes--117)和 [Windows 验证记录](../VALIDATION.md#windows-ssh-destination-f5--2026-10-07-kst)。上述带日期的迁移比较针对当时的公开版本。0.4.0 源码的开发比较基准为 Python 1.1.0；公开 npm 0.3.3 原有的 1.0.2 标识保持不变。Python 1.1.0 包含实验性的本地 Claude 收件确认专用 ACK 路径。这不表示 TS 实现支持自动 ACK、原发送方的 SSH 收件确认收集器或 Windows handoff。两种基准均不保证端到端消费，Side Session 仍属实验功能。Relay/MCP 不在比较范围内。


[0.4.0 handoff 设计与实现范围](../PARITY.md#handoff-v1-design-candidate--69)

## 开发与验证

```sh
npm ci --ignore-scripts
npm run build
node scripts/check-repository.mjs
SESSION_PEER_PYTHON_ROOT=/path/to/python-reference npm test
npm run test:package
npm audit
```

Python 只用作开发时的比较基准（v1.1.0，`8ca77cf31254c8287a2593fe484bb30a7dba2727`），不是运行时依赖。验证范围为普通列表和发现结果，不代表发送或 handoff 的完整互操作性。POSIX 契约测试还需要 C 编译器和 lsof。CI 在三种 OS 上使用 Node 22/24。macOS/Linux 对固定基准执行完整契约与包检查；Windows x64 执行构建、类型检查、原生 Claude inbox、持有锁和空闲锁的测试用例、writer 归属与提交前重新验证的竞态、CLI 队列结果，以及通过隔离的模拟 SSH 目标验证 PowerShell/.cmd 帧处理、包安装/原生加载/卸载及 audit。这些属于 fixture 检查；Windows 不运行 POSIX/Python 参考测试套件。Windows x64/Node 24 实机 ACK 是单独的一次性证据。临时 SQLite、Unix inbox、真实锁 fixture 与 [VALIDATION.md](../VALIDATION.md) 中专用真实 TUI 的证据分开记录；fixture 通过不是 ACK。包测试检查文件清单、重复打包哈希、全新安装与卸载。原生依赖通常有安装脚本，已验证的预编译路径使用 `--ignore-scripts`。SQLite 只读连接仍可能参与 WAL 共享内存管理，不能视为快照。

参见 [CONTRIBUTING.md](../CONTRIBUTING.md)、[RELEASING.md](../RELEASING.md) 和 [SECURITY.md](../SECURITY.md)。后续版本的发布需单独批准，未启用自动 npm 发布。采用 [MIT](../LICENSE) 许可证。

## npm 版本

公开 **0.3.2** 于 2026-10-07 KST 完成验证（[不可变公开记录](../VALIDATION.md#public-032--2026-10-07-kst)）。请用下方注册表查询确认 0.7.1 的当前可用性和 npm 标签；带日期的准备证据不能证明后续发布结果。

0.2.1 已于 2026-09-29 KST、0.2.0 已于 2026-09-28 KST 公开并验证。请参阅
[0.2.1 公开记录](../VALIDATION.md#public-021--2026-09-29-kst)（之后的版本各自追加带日期的记录），
安装前核对准确版本与当前标签。

```sh
npm view session-peer@0.7.1 version dist.integrity
npm view session-peer dist-tags
```

0.1.0 tarball 的历史措辞差异和验证保留在[日期记录](../VALIDATION.md#public-010--2026-09-27-kst)。
发布使用 OIDC staging 和单独的 2FA 批准。Staging 成功不等于公开发布。
请参阅 [RELEASING.md](../RELEASING.md)。

## 相关项目

[Python session-peer](https://github.com/abruption/session-peer) 独立维护和发布，其可选功能与安装指南（例如 `pipx install session-peer`）见该项目。同样使用 `session-peer` 命令，请注意上述 PATH 规则。本客户端不依赖该安装，也不承诺功能和参数完全对等。

### 0.2.0 只读诊断

```sh
session-peer doctor --json
session-peer doctor --agent codex --codex-home /absolute/home --json
session-peer doctor --host user@host --json
```

公开 npm 0.1.0 不包含此命令。诊断成功（`ok:true`、退出码 0）与代理就绪状态
（`ready`、各代理和 home 的结果）分开报告。只检查限定的元数据和可执行文件路径，
不会执行 Codex、连接 inbox、获取 writer 锁或提交消息。Windows 就绪状态只表示
存活进程公布了 pipe，并不证明 pipe 存在或可以连接。`capabilities` 明确将
wake/wait/ACK 和消费确认标为不支持。可选的 TS 技能元数据检查也不会安装任何内容。
参见[诊断边界](../PARITY.md#source-read-only-doctor--18--020)。SSH 两端需要相同的 TypeScript 客户端版本。

### 更新检查与提示（0.3.0，#22）

```sh
session-peer update --check --json
session-peer update --check --channel preview --output-format text
```

此命令在 0.3.0 中加入，0.2.1 及更早版本没有。`update --check` 只请求一次 `session-peer` 的 npm
dist-tag（3 秒超时，不重试），并报告 `current`、`latest`、`channel`（默认 `latest`，
或 `preview`）、`source: "npm_registry"`、`status`（`update_available`、`up_to_date`、
`ahead`）、`managedBy`、`updateCommand` 和 `guidance`。只有根据当前 CLI 路径能确切识别
安装的管理方时才给出命令：其自身 `session-peer` 启动器指向本包的 npm 全局 prefix
（默认、Homebrew、nvm、nvm-windows、fnm，例如
`npm install --global --ignore-scripts session-peer@0.7.1`），清单中声明了
`session-peer` 的 pnpm、Yarn、Bun 全局存储，Volta，或 npx 缓存。项目安装
（`npm_project`、`pnpm_project`）、源码检出（`source`）以及其他情况（`unknown`）只返回
`updateCommand: null` 和一句 `guidance`，因此不会给出可能修改无关当前目录的命令。它只报告
npm 版本，Python 版 `session-peer` 的发布是独立的版本序列，从不与之比较。注册表失败时
退出码为 1，错误为 `registry_timeout`、`registry_unreachable`、`registry_http_error`、
`registry_response_invalid` 或 `dist_tag_missing`，不会输出响应正文。

不带 `--check` 的 `update` 不会修改任何内容：它以 `self_update_unsupported`（退出码 2）
拒绝，并返回 `managedBy`、`updateCommand`、`guidance` 和 `checkCommand`。`update` 本身
仅限本地：拒绝 `--host`，也拒绝经由 SSH wire 的请求。远程主机、Python 安装和单独管理的
`session-peer-ts` 技能都不会被更新；结果会列出本地 TS 技能元数据（`skills`，与 `doctor`
相同的约定）以及 `skillsManagedBy: "separate"`。

`list`、`send`、`doctor` 的缓存提示**默认关闭**，因为此 CLI 主要由代理和脚本调用，
不应发起未经请求的网络访问。设置 `SESSION_PEER_UPDATE_NOTICE=1` 开启后，若 24 小时内的
缓存显示有更新的 npm 稳定版，JSON 结果会增加 `clientUpdate` 对象，文本输出则在 stderr
写一行。缓存缺失、无效或过期时会启动一个分离的刷新进程，不会延迟或改变命令结果与退出码；
刷新失败后 1 小时内不再尝试。无论是后台刷新还是显式检查，都只有持有 `npm-update.lock` 的进程可以写入缓存，且只覆盖更旧的记录。任何调用都不会接管或
删除不是自己创建的锁。若刷新异常退出，或因 I/O 错误未能释放锁而留下锁，后台刷新会停止，`update --check` 会报告
`cache: "skipped_stale_lock"`。请在没有 session-peer 进程运行时手动删除 `npm-update.lock`。

`--no-update-notice` 和 `SESSION_PEER_NO_UPDATE_NOTICE=1` 会抑制这些后台提示和刷新。
显式的 `update --check` 是有意的请求，总会访问注册表；对 `latest` 通道，在锁空闲时写入缓存
（`cache` 为 `written`、`skipped_locked`、`skipped_stale_lock`、`skipped_newer` 或 `failed`）。提示
属于本地客户端：使用 `--host` 时，客户端会在自身的顶层输出（包括经由 SSH 获得的结果）中
加入 `clientUpdate`（或 stderr 中的一行）。重复 `--host` 产生 JSON 数组时，数组及其元素保持原样，
不加入 `clientUpdate`；文本输出仍在 stderr 写一行。无论主机数量多少，每次调用最多刷新一次。失败的单主机结果（例如被拒绝的 SSH 预检）也可能带有提示，
但解析错误和本地拒绝不会带；提示从不改变状态、退出码或重试判断。远程主机返回的 `clientUpdate`
会被丢弃。`--stdio-request` 模式的接收端从不读取或刷新
缓存，也不会产生提示。

缓存文件为 `SESSION_PEER_CACHE_DIR`（绝对路径）下的 `npm-update.json`，否则依次为
`$XDG_CACHE_HOME/session-peer`、`~/Library/Caches/session-peer`（macOS）、
`~/.cache/session-peer`（Linux）或 `%LOCALAPPDATA%\session-peer\Cache`（Windows）。
以 0600 权限原子写入 0700 目录，仅包含公开的版本信息。`SESSION_PEER_UPDATE_REGISTRY`
可指定镜像（HTTPS，或仅限 loopback 的 HTTP；不允许凭据）。不会读取 npm 配置或 `.npmrc`。
参见[更新边界](../PARITY.md#source-update-checks--22)。

## 显式安装代理技能

独立的 `session-peer-ts` 技能已发布为[技能 0.2.1](https://github.com/abruption/session-peer-skill/releases/tag/session-peer-ts-v0.2.1)。技能版本与 npm 运行时独立，安装其中一个不会安装另一个。Python 的 `session-peer` 技能也独立保留。

先检查[固定提交的技能源码](https://github.com/abruption/session-peer-skill/tree/0f494cabd05901c03161dc91792dcf89f8e96631/session-peer-ts)，再选择代理和安装范围。
以下示例选择 **Codex、当前项目**；请在该项目目录中运行。
Claude Code 使用 `--agent claude-code`。用户范围安装应在 add/list/remove 中一致添加 `--global`。
批准替换已有的 `session-peer-ts` 副本前，请检查本地修改。
Codex 的 `.agents/skills` 目录与其他扫描该路径的客户端共享。

公开 TS 0.3.5 接受技能 0.2.1 的精确配置（`typescript`、最低 `0.1.0`、文档功能参考 `0.3.2`、`probe-help`）以及旧 0.1.0 和 0.2.0 配置。公开 TS 0.3.2、0.3.3 和 0.3.4 拒绝 0.2.1 配置，因此使用此技能前，应通过原安装管理工具升级运行时。带有 `verification:metadata_only` 的 `compatible` 仅表示有界元数据检查，不代表内容认证、发送授权、投递或 ACK 证据。最低版本是基础 CLI 兼容下限，完整功能版本是文档所涵盖的公开功能参考版本。二者均不是 doctor 的接受规则；是否接受以经过审核的有限判定表为准。可选操作仍需检查实际执行文件的 version/help 以及平台和原生工具条件。运行时与技能由各自管理工具独立升级，不引入 postinstall。请参阅[有限判定表与读取边界](design/typescript-skill-compatibility.md)。

```sh
npx -y skills@1.7.0 add https://github.com/abruption/session-peer-skill/tree/0f494cabd05901c03161dc91792dcf89f8e96631/session-peer-ts --skill session-peer-ts --agent codex --copy --yes
npx -y skills@1.7.0 list --agent codex --json
npx -y skills@1.7.0 remove session-peer-ts --agent codex --yes
```

更新固定版本时，请检查另一个准确的提交，然后以相同代理和范围重新运行 `add`。
如果代理缓存了技能目录，请重启代理。运行时和技能独立管理：npm `--ignore-scripts` 可正常使用，
postinstall 不会调用 Skills CLI，安装此技能不会覆盖 Python 技能或安装运行时。
参见[兼容性和验证](../PARITY.md#source-ts-skill-guidance--25--020)。

## 可选 sp 简写

可选的 `sp` 简写包含在 0.3.0 及更高版本中（0.2.1 及更早版本没有），不会自动启用。
请参阅[显式启用、冲突与停用(英文)](shorthand.md)。


<a id="unreleased-handoff"></a>

## 私有 handoff 与投递观测（0.4.0）

0.4.0 包含 opt-in private POSIX handoff ledger。所需证据通道 unsupported 时在提交前拒绝；best-effort 提交并不证明 ACK。自动收件确认连接设置、Windows ledger 和原发送方的 SSH 收件确认收集器尚不支持。POSIX SSH opt-in 在已明确初始化的目标 ledger 上进行无发送的准备，固定目标、home、generation 后只发送一次。请参阅[目标端 SSH 说明](api.md#unreleased-destination-side-ssh-handoff)。模拟 SSH fixture 与实际网络验证分别记录。

[CLI 规范](api.md#unreleased-opt-in-handoff-cli--040-work)


原生观测仅支持 macOS arm64 上的 Codex 0.160.1 或 0.162.1，且要求元数据存储已初始化并处于可观测状态。保留验证依据的提交可通过独立的 `handoff wait` 只读观测 native 状态。该操作会在私有 ledger 中保存等待和终态记录，但不会再次进行 native 提交。每项等待只按自己的截止时间判断，并保留其他等待及过去的终态。新建专用 Codex 0.162.1、Claude Code 2.1.296 会话的实机依据与合成测试分开记录。queued/posted、注入、轮次结束及普通回复均不等于收件确认 ACK。自动 ACK 和 Windows handoff 仍不支持。

[投递观测规范](api.md#unreleased-local-delivery-observation--72)

Linux、Windows 的 native 注入观察尚不支持。 0.7.1 源码记录了不可选用的 Linux arm64 Codex 0.162.1 候选（固定的上游 `aarch64-unknown-linux-musl` 可执行文件、schema 及一次注入测试），但不启用 Linux 观测；Linux native 观测仍不支持。支持的 POSIX ledger 可将操作人员明确确认的收件事实记录为 `operator_confirmed`，但这不是自动 ACK 收集。0.4.0 范围是已验证的 macOS 观察和操作人员的明确确认。Linux、Windows 观察及 receipt bootstrap 分别作为 [#130](https://github.com/abruption/session-peer-ts/issues/130)、[#131](https://github.com/abruption/session-peer-ts/issues/131)、[#132](https://github.com/abruption/session-peer-ts/issues/132) 的后续工作。
