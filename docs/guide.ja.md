# ユーザーガイド — session-peer (TypeScript)

[README に戻る](../README.ja.md)

[English](guide.md) | [한국어](guide.ko.md) | [日本語](guide.ja.md) | [简体中文](guide.zh-CN.md)

このガイドでは CLI のインストールと使い方を説明します。

**ドキュメントとソースのバージョン: 0.7.1。** SSH の両端で同じ TypeScript バージョンを使用してください。

通常の Codex 送信には[ストレージの制約](api.md#codex-storage-configuration)が適用されます。Windows では Codex への送信と dry-run はキューに登録する前に停止します。

## 目次

- [機能と範囲](#機能と範囲)
- [必要条件](#必要条件)
- [インストール](#インストール)
- [使い方](#使い方)
- [成功の意味と安全性](#成功の意味と安全性)
- [移行時の境界](#移行時の境界-040)
- [開発と検証](#開発と検証)
- [npm リリース](#npm-リリース)
- [関連プロジェクト](#関連プロジェクト)
- [エージェントスキルの明示的な導入](#エージェントスキルの明示的な導入)


実行中の **Claude Code と Codex セッション**に、ローカルまたは SSH 経由でメッセージを送る TypeScript クライアントです。Node.js で動作し、Python は不要です。

**0.7.1 の利用ガイドです。** パッケージ名は `session-peer`、CLI コマンドは **`session-peer`**。Relay サーバーやホスティングサービスは提供しません。

## 機能と範囲

- ローカル Claude/Codex セッションと既知の Codex home の検出（0.2.0 の機能、下記参照）。
- `--dry-run` で宛先を確認し、ネイティブの受信箱またはキューにメッセージを一度だけ登録します。Codex は一意かつ安定した live writer が必要です。
- インストール済みの同じクライアントへの SSH 接続、構造化 Reply-To URI、JSON 出力。
- 宛先や所有者が曖昧なら拒否。送信結果が不明でも自動で再送しません。

コア CLI に MCP は同梱されません。別パッケージの[オプション MCP（0.7.0）](../PARITY.md#mcp-in-070)には、完全に一致するバージョンのコアが必要です。既定で許可されるのはローカルの Claude セッション一覧だけです。送信には、宛先とエージェントに対する明示的な権限が必要です。コアの npm 公開は MCP パッケージの公開を示すものではありません。

Relay 通信、wake/resume、Antigravity、自動更新は未実装です。未対応コマンドは明示的に失敗します。汎用オーケストレーターではありません。

クライアント機能の計画は [バージョン別互換性表と npm 移行ガイド](../PARITY.md) で追跡します。計画は現在の対応を意味しません。Relay サーバーやホスティングサービスの提供は本クライアントの範囲外です。

### 0.2.0 の統合一覧

ビルド後の `node dist/cli.js list --json` は Claude/Codex をまとめて表示し、`list --agent codex --json` は既知の home を検索します。公開 npm **0.1.0** では引き続き agent と Codex 一覧の home を明示します。バージョンを明示してインストールする方法や、パラメーターを明示する `list`・`send` の形式は、0.1.0 でも使えます。

対象は既定の `~/.codex`、`CODEX_HOME`、macOS Orca 直下のアカウント home、JSON 配列 `SESSION_PEER_CODEX_HOMES` のみです。`--codex-home` は Codex 一覧を固定して無関係な設定エラーを回避し、`--agent claude` は Codex 探索を省略します。同じ home の別名は統合し、異なる home の同じ UUID は保持します。送信には各行の `codexHome` を使ってください。任意 home の不在はエラーではなく、明示した home の不在・不正は読み取れた行を保持して終了コード 1 を返します。一覧は writer を選択せず、メッセージを提出しません。[一覧契約](../PARITY.md#source-unified-listing-contract--16--020)に順序・診断・`--all`・SSH を記載しています。0.2.0の Codex 送信は `--codex-home` 省略時に一意で安定した live writer を選択します。明示 home でも既知の競合 home をすべて検査します。非アクティブなキュー送信には保存済みスレッド、全候補の非アクティブ検証、および `--codex-home HOME --allow-inactive-codex-home` が必要で、wake/resume は実行しません。Dry-run は提出しません。JSON に診断 `codexHomeResolution` と、ネイティブ出力にある場合のみ `queueId` を追加しますが、消費確認ではありません。[選択契約](../PARITY.md#source-codex-home-selection--17--020)を参照してください。公開 **0.1.0** には明示 live home が必要で、非アクティブ許可オプションはありません。SSH の両端には同じ TypeScript クライアントのバージョン（0.7.1）が必要です。

### 0.2.0 CLI の使いやすさ

0.2.0は `list --help`、`send --help`、`doctor --help`、`--output-format text` を提供します。
出力指定は引き続き必須です: `--json` または `--output-format json|text`。
構文エラーは JSON、有効な text 要求の実行結果・エラーはテキストです。SSH
内部通信は常に JSON です。`send --to TARGET "message" --json` の位置本文に
対応し、`--message`/`-m` との併用は拒否します。本文省略または `-` は stdin、
オプション形式の位置本文には `--` を前置します。空・空白本文は送信者情報の
追加前に拒否します。Claude 名は Unicode 14.0.0 のデフォルト full casefold
による完全一致です。正規化・曖昧検索はせず、衝突時は PID が必要です。
公開済み 0.1.0 にこのソース機能が遡及適用されることはありません。


### macOS の Claude プロファイル

`CLAUDE_CONFIG_DIR` と `ANTHROPIC_CONFIG_DIR` に空でない値がない場合、Claude の探索は `~/.claude/sessions` に加え、`~/Library/Application Support/orca/claude-profiles` 直下の各プロファイルの `home/sessions` を確認します。環境変数でパスを指定した場合は、その登録情報ディレクトリだけを使います。Linux と Windows ではこの macOS パスを探索しません。プロファイル数と登録項目数には上限があります。自動探索したプロファイルのディレクトリと登録ファイルは現在のユーザーが所有し、他のユーザーやグループが書き込めないことが必要です。安全条件を満たさない探索先があれば、探索を不完全として扱います。macOS の自動探索先にある拡張 ACL（追加アクセス権）は、所有者だけを指定したものも含めて保守的に拒否します。制限付きのシステムメタデータ検査を使い、エージェントは実行しません。

別の探索先でエラーが起きても読み取れたセッションは一覧に残し、探索が不完全であることを診断情報と失敗終了コードで示します。送信と送信者の識別には、完全で矛盾のない根拠が必要です。同じ実体の登録ディレクトリを指す別名は一つの行にまとめられますが、PID や inbox の情報が競合する場合は、ディレクトリの順番や PID の指定では解決しません。選択と handoff の連続性検査は元の登録情報の根拠を保持し、提出直前に再確認します。一覧と dry-run は inbox に接続しません。これらの検査は native の世代、メッセージの消費、受領確認 ACK を証明しません。

### 明示的なローカル受領確認

受領確認は通常の送信結果である `posted`・`queued` とは別です。所有者が非公開の状態データを初期化し、ターミナルで収集プロセスを手動で起動します。サービス登録や自動起動はしません。次の `serve` は所有者が停止するまで終了しません。

```sh
session-peer receipt init --state-dir "$HOME/.session-peer-receipts" --json
session-peer receipt serve --state-dir "$HOME/.session-peer-receipts" --json
```

別のターミナルで受領確認用の権限委任を明示的に要求します。受信側は非公開 stdin から receipt 専用 handler を別途呼び出します。下の二つ目のコマンド自体が receipt を取得するわけではありません。トークンをシェルのコマンド文字列、引数、環境変数、URI、公開出力、送信者や collector のファイルに含めず、非公開 stdin/FD で渡せる producer だけを使ってください。許可された受信者の native キューや履歴には残る場合があります。

```sh
session-peer send --to claude:NAME --message "Receipt fixture" --request-ack --receipt-collector "$HOME/.session-peer-receipts/s" --wait-for acknowledged --wait-timeout 30 --json
session-peer receipt respond --collector "$HOME/.session-peer-receipts/s" --receipt - --json
```

`token_possession` は委任されたトークンの所持を示すだけで、モデルの身元、メッセージの消費、作業完了を証明しません。Claude は native 世代が不明な別の v2 delegated receipt context を使います。Codex は元の世代に結び付いた v1 を維持し、非公開 stdin を使う検証済み owned RPC 経路だけを許可します。トークンを native の `--message` 引数に入れる代替経路はありません。既存の手動 `operator_confirmed` 根拠とも異なります。

collector は同じ端末の所有者専用経路です。保存容量の制限が重なり、小さい記録でも約 511 件で新しい受領確認要求を拒否する場合があります。自動削除や初期化で履歴を捨てることはありません。逆向き SSH collector と Windows managed storage は未対応です。明示的に開始した待機には、それぞれ独立した期限があります。status/wait は非公開の状態分類を書き込む場合がありますが、native メッセージを再提出しません。不明な結果から自動再送は行いません。既存の native・プラットフォーム検証範囲は変わらず、fixture の成功は実エージェントの receipt 検証ではありません。

## 必要条件

macOS / Linux / Windows native、Node **22.x の 22.13 以上、または 24.x**。Node 26 は対象外です。ネイティブロック依存には対応する x64/arm64 バイナリが必要で、純 JavaScript パッケージではありません。Codex 送信には `codex` が必要で、macOS/Linux では `lsof`・`ps` も必要です。Windows はネイティブロックと Restart Manager で所有者を確認します。Claude にはアクセス可能な inbox を持つ稼働中 TUI が必要です。SSH は既存の鍵・ホスト信頼と、接続先の**同一バージョン**のクライアントを使います。

## インストール

Node 22.x の 22.13 以上または 24.x を使用し、インストールする正確なバージョンの公開状況を確認してください。Python CLI も同じコマンド名を使うため、既存のインストールがあれば先に PATH を確認してください。

**0.7.1 のインストール:** npm の導入・更新例を実行する前に、レジストリで公開状況と選択したリリースを確認してください。利用できない場合は[レビュー済みソースビルド](#ソースからビルド)を使います。

```sh
npm view session-peer@0.7.1 version dist.integrity
npm install --global --ignore-scripts session-peer@0.7.1
session-peer --version
```

期待値は `session-peer 0.7.1 (typescript)`。

1. `session-peer list --agent claude --json` で宛先を探し、正確な PID を選びます。
2. `session-peer send --to CLAUDE_PID --message 'Please reply after checking.' --dry-run --json` で提出せずに確認します。
3. 送る場合は選んだ PID を使い、同じコマンドから `--dry-run` を外して一度だけ実行します。
4. ACK が必要なら本文で明示的な返信を依頼し、宛先 TUI の応答を別途確認します。`posted` / `queued` は提出のみを示します。

### ソースからビルド

公開済みの npm パッケージではなくレビュー済みのソースを使うには、ビルドして必要ならローカル tarball をインストールします。

```sh
git clone https://github.com/abruption/session-peer-ts.git
cd session-peer-ts
npm ci --ignore-scripts
npm run build
node dist/cli.js --version
npm pack --ignore-scripts
# 任意のグローバルインストール前に PATH の既存コマンドを確認
npm install --global --ignore-scripts ./session-peer-0.7.1.tgz
session-peer --version
```

`./...tgz` を省略せず、ローカルの成果物を選択してください。後のバージョンのソースを使う場合は、チェックアウトしたバージョンを先に確認してください。

### 既存インストールとの共存

インストール前後に `type -a session-peer` と `command -v session-peer` を確認します。他の実装も同名コマンドを提供するため、PATH 上の一つを選ぶか `node /absolute/path/dist/cli.js` を使ってください。`--force` で他の管理ツールのファイルを上書きしないでください。Python パッケージ・スキル・サービスを自動変更しません。削除は `npm uninstall --global session-peer` を使い、PATH を再確認します。

Windows PowerShell では `Get-Command session-peer -All` で既存コマンドを確認します。Python CLI を置換せずに試すには、`npm ci --ignore-scripts`、`npm run build`、`npm pack --ignore-scripts` の後、`npm install --prefix "$env:TEMP\session-peer-ts-source" --ignore-scripts .\session-peer-0.7.1.tgz` を実行し、`& "$env:TEMP\session-peer-ts-source\node_modules\.bin\session-peer.cmd" --version` で確認します。同じ prefix の `npm uninstall --prefix "$env:TEMP\session-peer-ts-source" session-peer` で削除します。

## 使い方

```sh
session-peer list --agent claude --json
session-peer list --agent codex --codex-home "$HOME/.codex" --json
session-peer send --to CLAUDE_PID --message 'Please review the API contract.' --dry-run --json
session-peer send --to codex:THREAD_UUID --codex-home "$HOME/.codex" --message 'Please review the API contract.' --dry-run --json
```

実際に送るときだけ `--dry-run` を外します。`--message` の省略または `--message -` は UTF-8 stdin を読みます。`--all` は古い / アーカイブ済み記録の一覧用で、送信許可にはなりません。Claude の宛先は PID、`claude:PID`、一意な Unicode 14.0.0 casefold 名です。衝突時は PID を使います。Codex 送信には完全な UUID が必要で、home は上記の選択規則に従います。実行ファイルは `--codex-bin` で指定できます。出力には `--json` または `--output-format json|text` が必要です。

### SSH

**0.3.3:** 完全なリモート応答を厳密に検証した後、SSH が 255 で終了したり収集がタイムアウトしたりしても、確認済みの送信登録の事実を保持します。リモート結果の `ok:true` とローカル終了コード 1・`sshTransport` が併存するため、`submitted` と接続診断を確認してください。不完全、不正、上限超過の応答は unknown のままで、自動再送してはいけません。この 0.3.3 の動作は、変更できない公開済み 0.3.2 パッケージを変更しません。[応答契約](design/ordinary-ssh-responses.md)を参照してください。

```sh
session-peer send --host user@machine --remote-bin /absolute/path/session-peer \
  --to CLAUDE_PID --message 'Please review the API contract.' --dry-run --json
```

既定のリモートコマンドは PATH の `session-peer`。絶対パスの `--remote-bin` で対応 Node を使うラッパーも指定できます。TypeScript マーカーと正確なバージョンを確認し、異なる実装は拒否します。BatchMode / StrictHostKeyChecking を使い、新しいホスト鍵の自動受理、リモートランタイムのインストール、Python フォールバックはしません。本文はリモートシェル引数ではなく JSON stdin で渡します。片方向の接続成功は逆方向の接続を保証しません。0.3.0 以降、Tailscale は経路のヒントとしてのみ使います。[返信](#返信)を参照してください。

Windows の SSH 宛先では `--remote-platform win32` を指定し、必要に応じて `--remote-bin 'C:\absolute\path\session-peer.cmd'` を使います。既に認証済みの OpenSSH 制御ソケットは、`--host` が 1 つだけのときに `--ssh-control-path /local/absolute/socket` で選択できます。ホスト鍵の確認や新しいログイン権限を回避しません。Windows ローカルの Codex home には完全な `C:\Users\...\.codex` パスを使います。既存の Python CLI は自動削除・置換しません。

### 複数ホストと接続オプション

0.3.0 以降（0.2.1 以前にはありません）、繰り返しの `--host` と制限付きの `--ssh-opt` を受け付けます。

```sh
session-peer list --host alpha --host user@[2001:db8::1] \
  --ssh-opt=-p --ssh-opt=2222 --ssh-opt=-i --ssh-opt="$HOME/.ssh/id_ed25519" --json
```

- `--host` が 1 つなら従来どおりオブジェクト 1 つを返します。`--host` を繰り返すと同じ順序の JSON 配列を返し、各要素に `schemaVersion`、`ok`、`host`、`command` があります。いずれかのホストが失敗すると終了コードは 1 です。テキスト出力は宛先ごとに `Host: <host>` ブロックを出力します。
- すべてのホストとオプションは、`ssh` プロセスを 1 つも起動する前に検証します。1 つでも不正な値があれば、コマンド全体を `submitted:false` で拒否します。`--` より前の `--host VALUE` と `--host=VALUE` を先に集めるため、それが 2 つ以上あれば、不明なオプションや値の欠落を含むすべての拒否が、ホストごとに 1 要素の配列になります。それより少なければ 1 つのオブジェクトです。
- 同じ宛先の重複指定は `duplicate_ssh_host` です。この確認は宛先の文字列（ユーザー、大文字小文字を区別しないホスト名、正規化した IPv6）だけを比較します。同じ端末を指す別のエイリアスやアドレスは検出しません。
- `--ssh-jump USER@HOST[:PORT]`（1 回のみ、POSIX クライアント）は、すべての `--host` に対するすべての `ssh` 呼び出しを 1 つの踏み台ホスト経由にします。ユーザーは必須で、IPv6 には角括弧が必要です（`hop@[2001:db8::1]:22`）。`%`、`$`、引用符、空白などのシェル文字は拒否します（`invalid_ssh_jump`）。`-J` の代わりに CLI が固定の `ProxyCommand` を組み立てます。踏み台の `ssh` は `BatchMode=yes`、`StrictHostKeyChecking=yes`、`UpdateHostKeys=no`、`ConnectTimeout=10`、`ConnectionAttempts=1`、`ProxyCommand=none`、`ProxyJump=none`、`ControlPath=none`、`ForwardAgent=no`、`ClearAllForwardings=yes`、`PermitLocalCommand=no` で実行され、`-W [宛先]:ポート` で接続します。外側の `ssh` にも `ControlMaster=no`、`ControlPath=none`、`ProxyUseFdpass=no` を指定するため、設定済みの制御マスターが踏み台を迂回することはありません。`ProxyCommand` はログインシェル（`$SHELL`）で実行され、sh、bash、zsh で検証済みで、それ以外のログインシェル（fish、csh など）は未検証です。踏み台ホストにも known_hosts のエントリーが別途必要です。`-4`/`-6` を含む `--ssh-opt` の値は宛先にのみ適用され、踏み台には渡されません。踏み台はそれ以外はそのホストの SSH 設定に従います。踏み台は 1 段のみ対応です。`--ssh-control-path` とは併用できず（`conflicting_ssh_jump`）、Win32-OpenSSH の `ProxyCommand` の扱いを検証するまで Windows クライアントでは拒否します（`ssh_jump_unsupported_platform`）。結果に `sshJump` が加わります。
- タイムアウトは有限です。POSIX では `ssh` ごとに、制御端末を持たない新しいセッション兼プロセスグループとして切り離して起動します。後始末の対象はそのグループだけで、`setsid()` でグループを離れた子孫は対象外です。PID の走査は行いません。タイムアウトや出力上限超過の際は、踏み台の `ProxyCommand` のように出力パイプを保持し続ける子孫プロセスも含めてグループ全体を終了し、すぐに戻ります。CLI が Ctrl-C、SIGTERM、SIGHUP を受けた場合も、終了前にグループを終了します。Windows では直接の子プロセスだけを終了するため子孫が残ることがありますが、呼び出しは期限で戻ります。事前確認のタイムアウトは拒否（`ssh_preflight_timeout`）、リクエストのタイムアウトは `unknown` で、再試行しません。
- 各宛先は順番に、事前確認 1 回とリクエスト最大 1 回だけを受けます。拒否や `unknown` になったホストは次のホストを止めず、再試行も別宛先への再送もしません。要素ごとに結果を確認してから判断してください。
- `--ssh-opt` で使えるのは `-p PORT`、`-l USER`、`-i IDENTITY_FILE`、`-o Port=…`、`-o User=…`、`-o IdentityFile=…`、`-o IdentitiesOnly=yes|no`、`-4`、`-6` だけです。`ProxyCommand`、`LocalCommand`、`-F`、`Include`、`-J`/`ProxyJump`、`BatchMode`/`StrictHostKeyChecking` の変更を含むそれ以外はすべて拒否します（`unsupported_ssh_option`）。`-J` の代わりに `--ssh-jump` を使ってください。OpenSSH 自身の `-J` による踏み台接続には、コマンドラインの `BatchMode` と `StrictHostKeyChecking` が渡りません。
- IPv6 リテラルは角括弧なし（`2001:db8::1`）でも角括弧付き（`[2001:db8::1]`、`user@[2001:db8::1]`）でも指定できます。ゾーン ID（`%`）は拒否します。
- 結果に `sshUser` と `sshUserSource` が加わります。`USER@HOST` または `-l USER` なら `explicit`、`ssh -G` で確認できれば `ssh_config_or_local_default`、確認できなければ `sshUser:null` と `unknown` です。`-l` と `USER@HOST` の併用は拒否します。ユーザーが省略された場合の確認と経路候補のホスト設定の確認に、ローカルで `ssh -G` を実行します。接続はしませんが、ssh(1)・ssh_config(5) のとおり通常の `ssh` と同様に SSH 設定を評価し、`Match exec` のコマンドも実行されます。
- 信頼境界は 2 つです。許可リストが対象とするのは、この CLI がコマンドラインで渡すオプションだけです。ユーザーの `~/.ssh/config`（およびシステム設定）は信頼されたユーザー設定であり、その `ProxyCommand`、`ProxyJump`、`Match exec` などは、自分で実行する `ssh` と同じく、この CLI が起動するすべての `ssh` に適用されます。

Python を使わずに宛先を準備する方法（バージョンごとの専用インストールディレクトリ、整合性検証、所有権とロールバックの規則）と、パッケージのバージョンから独立したプロトコル互換性契約の設計案は [リモート配備 ADR](design/remote-deployment.md) にあります。まだ実装されておらず、上記の同一バージョン要件は引き続き適用されます。

### 返信

`session-peer://v1/reply?...` URI を `--to` に指定できます。不明 / 重複フィールド、不正ホスト・エンコード、明示した経路との矛盾は拒否します。相手から受け取ったメタデータを認可の根拠には使いません。Reply-To URI をシェルコマンドとして実行することもありません。受け取った Reply-To は読み手のためのデータであり、返信を自動で観測・確認することはありません。

0.3.0 以降（0.2.1 以前にはありません）、送信者情報と自動の返信経路を追加します。

- **送信者。** Claude Code 内では、`CLAUDE_CODE_MESSAGING_SOCKET` が登録済みの生存セッションのちょうど 1 つと一致する必要があります。そのセッションの一意で表示可能な名前（そうでなければ PID）が `From: claude:NAME` になります。Codex 内では、有効な `CODEX_THREAD_ID`（または `CODEX_SESSION_ID`）が `From: codex:UUID` になります。証拠が矛盾・入れ子・不正な場合は送信者を決めず、その場合は返信経路も生成しません。`--no-from` は From だけを省きます。
- **自動 Reply-To。** 送信者があり `--no-reply-to` がなければ、ローカル送信には `transport=local` の URI を付けます。SSH 送信または `--reply-to` 指定時は `transport=ssh` の URI を付け、ホストは `--reply-to HOST`、`SESSION_PEER_REPLY_HOST`、`CC_PEER_REPLY_HOST`、この端末の tailnet 名・アドレスの順に決めます。ユーザーのないホストには現在のユーザーを付けます。ホストが見つからなければ SSH 経路は付けません。`--reply-address URI` は従来どおり明示的な代替手段です。`--reply-to`、`--reply-address`、`--no-reply-to` は併用できません。すべての URI は `--to` と同じパーサーで検証します。
- **JSON。** `replyRoute` は生成した経路を示します。ローカル経路は `verified`（`same_machine_route`）、SSH 経路は `unverified`（`reverse_ssh_not_checked`）です。`--to` が URI の場合、`addressResolution` に転送方式を記録し、ローカルに配送したときは `normalizedFrom: "ssh_self"` も記録します。
- **同一端末。** SSH の返信 URI は、ホストに現在の OS ユーザーが含まれ、この端末を正確な形で指し（厳密な `localhost`、正規表記の `127.x.y.z`、`::1`、`::ffff:127.x.y.z`、ホスト名、Tailscale の自ノード。`127.1` や `0177.0.0.1` のような非正規の数値表記や、`::7f00:1` のような IPv4 互換アドレスは該当しません）、`--host` や SSH オプション（`--ssh-jump` を含む）がない場合に限りローカルに配送します。ユーザーが異なる・ない場合は SSH のままです。SSH がインストールされている場合、ループバックでも完全な `ssh -G` の結果で同じホスト、22 番ポート、直接接続を確認します。曖昧な名前や DNS ルートを明示した名前も SSH のままです。SSH 実行ファイルがない場合は、それ以外の条件を満たす自ノードの経路をローカルに維持します。
- **Tailscale。** `tailscale status --json`（上限 3 秒）は経路のヒントです。DNS 名と `100.64.0.0/10` または `fd7a:115c:a1e0::/48` の端末アドレスだけを使い、短い名前は同一 tailnet 内に限ります。明示的な DNS ルート、別の `HostName`、プロキシや制御ソケット（`--ssh-jump`、`--ssh-control-path` を含む）、または不完全な `ssh -G` の出力がある場合は OpenSSH に任せます。SSH 返信 URI は曖昧でない自ノード名で、22 番ポートへの直接接続設定が確認できるか SSH 実行ファイルがない場合のみローカル配送に切り替えます。明示された返信ホスト名は受信側で解決します。直接接続かつ別の宛先に割り当てられていないと確認できた候補がオフライン、または曖昧なら接続前に拒否します（`tailscale_peer_offline`、`tailscale_destination_ambiguous`）。MagicDNS が有効でオンラインなら `HostName` と、未設定の場合のみ元の名前の `HostKeyAlias` を追加できます。候補名で `Match` 規則を再確認し、ユーザー、ポート、設定済みのホスト鍵別名を維持します。2 回の照会は合計 5 秒までで、`Match exec` が実行されることがあります。適用時の `host` は MagicDNS 名、`sshHost` は指定名です。状態不明なら通常の SSH を使います。`SESSION_PEER_TAILSCALE=off` でヒントを無効にできます。
- **返信経路の確認。** `doctor --check-return-route [--reply-to USER@HOST]` は、診断対象の端末（`--host` の宛先またはこの端末）から `ssh … USER@HOST 'exit 0'` を実行します。batch モード、パスワード・キーボード対話プロンプトなし、厳格なホスト鍵、ホスト鍵の更新なし、制御ソケットなし、接続タイムアウト 5 秒です。8 秒の上限は最後の `ssh` コマンドだけに適用され、その前の Tailscale 状態（3 秒）と `ssh -G`（5 秒）の確認にはそれぞれ別の上限があります。`exit 0` は POSIX シェル、cmd.exe、PowerShell のいずれでも何もしないため、返信先はこれらのいずれかを既定シェルとする OpenSSH サーバーであればよいです（フィクスチャでの検証は POSIX の返信先のみ）。`returnRoute` は `verified` または `failed` と理由（`return_host_unavailable`、`return_host_is_receiver`、`ssh_executable_missing`、`authentication_failed`、`host_key_failed`、`timeout`、`transport_failed`、`remote_command_failed`）です。ローカルでの確認では、上記の同一端末の条件に従ってローカル経路として扱います。`--host` を使う場合、端末を指しうる返信先（DNS を使わずに判定：`localhost`、`*.localhost`、正規表記の 127.0.0.0/8 と 0.0.0.0/8、`::1`、`::`、それらの `::ffff:` マップ形式、IPv4 互換 IPv6（`::a.b.c.d`）、およびリゾルバーによって解釈が分かれるすべての非正規の数値表記：先頭ゼロ、4 部未満、16 進・8 進の部分、単一の整数、`127.1`・`0177.0.0.1`・`2130706433`・`4294967296` のような範囲外）は宛先が自分自身と解釈するため SSH の前に拒否します（`invalid_return_route`）。宛先側では、宛先自身の既知の名前（ユーザーにかかわらず、`ssh -G` で確認した `HostName` を含む）または証明できない数値表記の返信先が `return_host_is_receiver` として失敗し、検証済みのローカル経路とは報告しません。宛先側で SSH 設定を完全に確認できない場合は接続前に `transport_failed` で返信経路確認が失敗します。既知の名前とは OS のホスト名、または Tailscale の自ノードの名前・アドレスに一致するもの（同一 IPv6 アドレスの別表記を含む）で、SSH 設定で確認できない DNS や LAN 上の別名は検出しません。リモート送信も、ループバックや非正規の数値表記の返信先を通知しません（`invalid_reply_host`）。自動実行も再試行もせず、片方向の接続成功をこの確認の代わりにはしません。この CLI が起動する他の `ssh` と同じく、この確認とその `ssh -G` によるユーザー確認は、確認する端末の信頼された SSH 設定（`ProxyCommand`、`Match exec` を含む）を使います（上記の信頼境界を参照）。設定されたプロキシが最終的なネットワーク宛先を選ぶ場合があり、接続前の確認で判断できるのは設定上の `HostName` までです。コマンドラインの許可リストはその設定ファイルには適用されません。

## 成功の意味と安全性

| 結果 | 意味 |
| --- | --- |
| `validated`, `submitted:false` | dry-run 成功。未送信。 |
| `posted` / `queued` | inbox 書き込み / queue 受理。**消費や ACK ではありません**。 |
| `refused`, `submitted:false` | 提出前の拒否。 |
| `unknown`, `submitted:null` | 提出済みの可能性あり。自動再送禁止。 |

提出後に返信がない、または宛先が終了したという事実だけでは、消費や失敗を確定できません。自動再送しないでください。

`consumptionConfirmed` は常に false。実際の ACK は宛先 TUI で別途確認し、queue や transcript polling から推定しません。終了コードは、成功時が 0、処理エラー時が 1、コマンドの指定に誤りがある場合が 2 です。エラーは固定コードで、ネイティブ stderr や本文を返しません。Codex は実際の kernel flock、ファイル同一性、同一ユーザーの所有者開始時刻を複数回調べ、提出直前にも再検証します。lock の削除や所有エージェントへのシグナル送信はしません。一覧の名前・パス・ID は共有前に伏せてください。

<a id="移行時の境界-033-候補"></a>

## 移行時の境界 (0.4.0)

通常の Codex キュー提出も、`auth.json` があるログイン済み home など、クラウドポリシーの適用範囲を判定できない場合は `codex_cloud_storage_unverified` で拒否します。認証情報やキャッシュの内容は読まず、別途検証する owned app-server 経路では実際のストレージとの結び付きを確認する必要があります。

このソースは Codex home、システム設定、macOS 管理設定、送信側と対象プロセスの実際の作業ディレクトリに適用されるプロジェクト設定を確認します。[ストレージ検証の範囲と拒否条件](api.md#codex-storage-configuration)を参照してください。Windows の Codex 送信・dry-run は、ローカルストレージ検査方式の検証が済むまでキュー提出前に拒否します。doctor と dry-run は Codex を実行せず、ローダーのバージョンは未確認のままです。

現在の機能差と移植方針は[日付を明記した比較表](../PARITY.md#current-scoped-feature-matrix)を参照してください。TypeScriptで公開済みの機能と、別途固定したPythonの比較基準を区別しています。

[0.3.0 の変更点](../PARITY.md#030-remote-usability-and-maintenance)、[0.3.1 の信頼性修正](../PARITY.md#031-reliability-fixes)、[0.3.1 の公開記録](../VALIDATION.md#public-031--2026-10-04-kst)を参照してください。0.1.0 の記述は旧バージョンについてです。

[0.3.2 の公開記録](../VALIDATION.md#public-032--2026-10-07-kst)はリリースのソースと成果物を固定しています。SSH の事前確認は TS のバージョン表示の完全一致を検査しますが、コミットハッシュは検査しません。ソースビルドのレビュー済みコミットは運用者が別途揃える必要があります。

- Python の Claude JSON は `status`、`submitted`、`consumptionConfirmed` を省略する場合があります。TS は `validated`/`posted`、明示的な `submitted`、`consumptionConfirmed:false` を使います。欠けたフィールドは false や null ではありません。Claude の名前は null の場合があり、Codex の `queueId` は任意です。提出は ACK の証拠ではありません。
- Claude のセッションディレクトリがない場合は空の一覧と `status:ok` を返します。任意の Codex ホームがない場合は `absent`、読める DB もエラーもない場合は全体が `not_installed` です。空の一覧や doctor の完了は送信許可ではありません。
- `--host` を繰り返すと要求順の配列を返します。ホスト別の実行中の失敗は終了コード 1 に集約しますが、実行前のコマンド全体の拒否（重複ホストや空のメッセージなど）は配列出力でも終了コード 2 を維持します。公開 0.3.2 は SSH の終了 255 やタイムアウト後に完全な応答の証拠も失う場合があります。0.3.3 は要求に一致する完全な事実を保持し、ローカル終了コード 1 と `sshTransport` を返します。不完全・不正な証拠は unknown のままです。unknown の場合は自動再送しません。
- 0.2.0 で導入した基本 doctor は Codex を実行せず inbox に提出しません。0.3.0 以降の明示的な `--check-return-route` は、利用できる非ローカル宛先に対してのみ、時間を制限した逆方向 SSH の無操作コマンドを実行します。自分自身への経路は SSH なしで `verified`、`transport:local`、`self_route_normalized` を返し、ホストがない場合は接続確認前に失敗します。`--check-reply-to` は未対応です。verified はローカル経路の正規化または 1 回の SSH 無操作コマンドの成功であり、ACK の認証や一般的な逆方向アクセスの保証ではありません。
- 同じ端末の Reply-To をローカルに正規化するには、明示した OS ユーザーの一致、認識できる正確なローカル名、明示的な SSH オプションがないことが必要です。送信者の証拠が競合した場合は識別情報を省き、Claude の名前が使えない場合は PID を使います。
- npm、Python、リモートホスト、スキルは別管理です。TS は自己更新やリモート更新を提供しません。通知は既定で無効で、無効化指定が優先します。明示的な `update --check` はレジストリを照会します。公開 TS 0.3.5 は公開スキル `0.2.1` と旧 `0.1.0`・`0.2.0` の厳密なプロファイルを受け入れます。公開 TS 0.3.2・0.3.3・0.3.4 は `0.2.1` を拒否します。導入の節には独立して公開されたスキルのソースを固定しています。
- Windows の検証は公開 0.3.1、Windows 10 x64、管理者アカウント、PowerShell 5.1、Node 24.16.0 で行いました。オフライン導入、ラッパー・ネイティブロック、運用者の doctor・存在しない宛先の dry-run、ローカル fixture 31 件を検証しました。Node 22 はバージョン表示とネイティブロックの確認のみです。非管理者、他のアーキテクチャ、F6 のランタイム検査、以前の Linux 実験の最新規則は未検証です。0.3.2 の実機 ACK やデプロイ補助ツールの検証ではありません。

[移行の詳細](../PARITY.md#ordinary-cli-migration-notes--117)と [Windows の検証記録](../VALIDATION.md#windows-ssh-destination-f5--2026-10-07-kst)を参照してください。上の日付付き移行比較は当時の公開版を対象にしています。0.4.0 ソースの開発時の比較基準は Python 1.1.0 ですが、公開 npm 0.3.3 の従来の 1.0.2 表示は変わりません。Python 1.1.0 には実験的なローカル Claude の受領確認専用 ACK 経路があります。これは TS 実装の自動 ACK、元の送信者側の SSH 受領確認収集、Windows handoff 対応を意味しません。どちらの基準もエンドツーエンドの消費を保証せず、Side Session は実験段階です。Relay/MCP は比較対象外です。


[0.4.0 handoff 設計と実装の範囲](../PARITY.md#handoff-v1-design-candidate--69)

## 開発と検証

```sh
npm ci --ignore-scripts
npm run build
node scripts/check-repository.mjs
SESSION_PEER_PYTHON_ROOT=/path/to/python-reference npm test
npm run test:package
npm audit
```

Python は開発時の比較基準です（v1.1.0、`8ca77cf31254c8287a2593fe484bb30a7dba2727`）。実行時依存ではありません。検証範囲は通常の一覧・探索結果であり、送信や handoff 全体の相互運用性を証明するものではありません。POSIX 契約テストには C コンパイラーと lsof も必要です。CI は三つの OS で Node 22/24 を使います。macOS/Linux は固定した基準に対する全契約・パッケージ検査、Windows x64 はビルド・型検査、ネイティブ Claude inbox、保持/未保持ロック、writer 所有権と提出直前の競合、CLI queue 結果、隔離した模擬 SSH 宛先での実 PowerShell/.cmd フレーミング、パッケージのインストール・ネイティブ読込・削除と audit を実行します。これらは fixture 検査で、Windows では POSIX/Python 参照スイートを実行しません。Windows x64/Node 24 の実機 ACK は別の一回限りの証拠です。SQLite・Unix inbox・実 lock の fixture と、専用実 TUI の証拠 [VALIDATION.md](../VALIDATION.md) は別です。fixture 成功は ACK ではありません。パッケージ内容、反復 pack ハッシュ、新規インストール、アンインストールも検証します。ネイティブ依存の通常の install script は実行せず、検証した prebuilt 経路は `--ignore-scripts` を使います。SQLite 読み取り専用接続も WAL 共有メモリー管理に関与し得るため、スナップショットではありません。

[CONTRIBUTING.md](../CONTRIBUTING.md)、[RELEASING.md](../RELEASING.md)、[SECURITY.md](../SECURITY.md) を参照してください。今後のリリースの公開には別途承認が必要で、自動 npm 公開はありません。[MIT](../LICENSE) ライセンスです。

## npm リリース

公開 **0.3.2** は 2026-10-07 KST に検証されました（[固定された公開記録](../VALIDATION.md#public-032--2026-10-07-kst)）。以下のレジストリ照会で 0.7.1 の現在の公開状況と npm タグを確認してください。日付付きの準備記録は、その後の公開結果を証明しません。

0.2.1 は 2026-09-29 KST、0.2.0 は 2026-09-28 KST に公開・検証されました。
[0.2.1 公開記録](../VALIDATION.md#public-021--2026-09-29-kst)を参照し（以降のリリースはそれぞれ日付付きの記録を追加します）、導入前に正確なバージョンと現在のタグを確認してください。

```sh
npm view session-peer@0.7.1 version dist.integrity
npm view session-peer dist-tags
```

0.1.0 tarball の古い記述と検証結果は[日付付き記録](../VALIDATION.md#public-010--2026-09-27-kst)に保存しています。
OIDC staging と別途の 2FA 承認を使用します。Staging 成功は公開完了ではありません。
[RELEASING.md](../RELEASING.md) を参照してください。

## 関連プロジェクト

[Python session-peer](https://github.com/abruption/session-peer) は独立して保守・リリースされ、任意機能や `pipx install session-peer` などの導入方法はそちらで案内します。同じ `session-peer` コマンドなので上記 PATH の注意が必要です。このクライアントはそのインストールに依存せず、全機能・フラグの同等性を約束しません。

### 0.2.0 の読み取り専用診断

```sh
session-peer doctor --json
session-peer doctor --agent codex --codex-home /absolute/home --json
session-peer doctor --host user@host --json
```

公開 npm 0.1.0 には含まれません。診断の成功（`ok:true`、終了コード 0）と
エージェントの準備状態（`ready`、エージェント・home ごとの結果）は別です。
限定されたメタデータと実行ファイルのパスのみを確認し、Codex の実行、inbox 接続、
writer ロック取得、メッセージ送信はしません。Windows では生存プロセスによる
pipe の広告を確認するだけで、pipe の存在や接続可能性は保証しません。
`capabilities` は wake/wait/ACK と消費確認を未対応と明示します。任意の TS スキル
メタデータ検査もインストールを行いません。[診断の境界](../PARITY.md#source-read-only-doctor--18--020)
を参照してください。SSH の両端には同じ TypeScript クライアントのバージョンが必要です。

### 更新確認と通知（0.3.0、#22）

```sh
session-peer update --check --json
session-peer update --check --channel preview --output-format text
```

0.3.0 で追加されたコマンドで、0.2.1 以前にはありません。`update --check` は `session-peer` の npm dist-tag を
1 回だけ取得し（3 秒のタイムアウト、再試行なし）、`current`、`latest`、`channel`（既定は
`latest`、または `preview`）、`source: "npm_registry"`、`status`（`update_available`、
`up_to_date`、`ahead`）、`managedBy`、`updateCommand`、`guidance` を返します。コマンドは、
実行中の CLI のパスからインストールの管理者を確実に特定できた場合にだけ示します。
対象は、自身の `session-peer` ランチャーがこのパッケージを指す npm グローバル prefix
（既定、Homebrew、nvm、nvm-windows、fnm。例：
`npm install --global --ignore-scripts session-peer@0.7.1`）、マニフェストで
`session-peer` を宣言している pnpm・Yarn・Bun のグローバルストア、Volta、npx キャッシュ
です。プロジェクトへのインストール（`npm_project`、`pnpm_project`）、ソースチェック
アウト（`source`）、それ以外（`unknown`）では `updateCommand: null` と `guidance` の文だけを
返すため、無関係なカレントディレクトリを変更するコマンドは出しません。npm のバージョン
だけを扱い、Python 版 `session-peer` のリリースは別の系列なので比較しません。レジストリの
失敗は終了コード 1 と `registry_timeout`、`registry_unreachable`、`registry_http_error`、
`registry_response_invalid`、`dist_tag_missing` のいずれかで報告し、応答本文は出力しません。

`--check` なしの `update` は何も変更しません。`self_update_unsupported`（終了コード 2）で
拒否し、`managedBy`、`updateCommand`、`guidance`、`checkCommand` を返します。`update`
自体はローカル専用で、`--host` も SSH wire 経由の要求も拒否します。リモートホスト、
Python のインストール、別管理の `session-peer-ts` スキルは更新しません。結果にはローカルの
TS スキルメタデータ（`skills`、`doctor` と同じ契約）と `skillsManagedBy: "separate"` が
含まれます。

`list`、`send`、`doctor` のキャッシュ通知は**既定で無効**です。この CLI は主に
エージェントやスクリプトから実行され、要求されていないネットワーク通信をすべきでない
ためです。`SESSION_PEER_UPDATE_NOTICE=1` で有効にすると、24 時間以内のキャッシュが
より新しい npm の安定版を示す場合に、JSON 結果へ `clientUpdate` オブジェクトを追加し、
テキスト出力では stderr に 1 行を出します。キャッシュがない・不正・期限切れの場合は
切り離した更新プロセスを 1 つ起動し、コマンドの結果や終了コードを遅らせたり変えたり
しません。更新に失敗した場合は 1 時間後まで再試行しません。バックグラウンド更新でも明示的な確認でも、`npm-update.lock` を取得したプロセスだけが、既存の記録より新しい結果を書き込めます。自分が作成して
いないロックを引き継いだり削除したりすることはありません。更新が異常終了したり、I/O エラーでロックを解放できなかったりしてロックが残った
場合、バックグラウンド更新は止まり、`update --check` は `cache: "skipped_stale_lock"` を
報告します。session-peer のプロセスが動いていないときに `npm-update.lock` を手動で削除して
ください。

`--no-update-notice` と `SESSION_PEER_NO_UPDATE_NOTICE=1` は、これらのバックグラウンド
通知と更新を抑止します。明示的な `update --check` は意図された要求なので、常に
レジストリに問い合わせ、`latest` チャネルではロックが空いていればキャッシュを書き込みます
（`cache` は `written`、`skipped_locked`、`skipped_stale_lock`、`skipped_newer`、`failed`
のいずれか）。通知はローカルの
クライアントに属します。`--host` を使うと、クライアントは SSH で得た結果を含む自身の
最上位出力に `clientUpdate`（または stderr の 1 行）を追加します。`--host` を繰り返して JSON
配列になる場合は、配列と各要素の形をそのまま保ち `clientUpdate` は追加しません。テキスト出力では
stderr の 1 行を出します。ホストの数にかかわらず、更新は 1 回の呼び出しにつき最大 1 回です。失敗した単一ホストの結果
（例：拒否された SSH の事前確認）にも通知が付くことがありますが、構文エラーやローカルの拒否には
付きません。通知が状態・終了コード・再試行の判断を変えることはありません。リモートホストが返した
`clientUpdate` は破棄します。`--stdio-request`
モードの受信側はキャッシュを読まず、更新せず、通知も生成しません。

キャッシュは `SESSION_PEER_CACHE_DIR`（絶対パス）の `npm-update.json` で、未設定なら
`$XDG_CACHE_HOME/session-peer`、`~/Library/Caches/session-peer`（macOS）、
`~/.cache/session-peer`（Linux）、`%LOCALAPPDATA%\session-peer\Cache`（Windows）です。
0700 のディレクトリに 0600 で原子的に書き込み、公開されたバージョン情報だけを保存します。
`SESSION_PEER_UPDATE_REGISTRY` でミラーを指定できます（HTTPS、または loopback のみ HTTP。
認証情報は不可）。npm の設定や `.npmrc` は読みません。
[更新の境界](../PARITY.md#source-update-checks--22)を参照してください。

## エージェントスキルの明示的な導入

別の `session-peer-ts` スキルは [スキル 0.2.1](https://github.com/abruption/session-peer-skill/releases/tag/session-peer-ts-v0.2.1) として公開されています。バージョンは npm ランタイムとは独立しており、一方をインストールしても他方はインストールされません。Python の `session-peer` スキルも別に維持します。

[固定したスキルのソース](https://github.com/abruption/session-peer-skill/tree/0f494cabd05901c03161dc91792dcf89f8e96631/session-peer-ts)を確認してから、エージェントと導入範囲を選択してください。
以下の例は **Codex、現在のプロジェクト** を指定します。そのプロジェクトのディレクトリで実行してください。
Claude Code では `--agent claude-code` を使用します。ユーザー単位の場合は add/list/remove の
すべてに `--global` を付けてください。既存の `session-peer-ts` を置き換える前にローカルの変更を確認してください。
Codex の `.agents/skills` は、このパスを探索する他のクライアントと共有されます。

公開 TS 0.3.5 はスキル 0.2.1 の厳密なプロファイル（`typescript`、最小 `0.1.0`、文書化した機能の参照 `0.3.2`、`probe-help`）と旧 0.1.0・0.2.0 プロファイルを受け入れます。公開 TS 0.3.2・0.3.3・0.3.4 は 0.2.1 プロファイルを拒否するため、このスキルを使う前に元の管理ツールでランタイムを更新してください。`verification:metadata_only` を伴う `compatible` は範囲を限定したメタデータ検査であり、内容の認証、送信許可、配信・ACK の証拠ではありません。最小バージョンは基本 CLI の互換下限、全機能の参照は文書が扱う公開機能の参照バージョンです。いずれも doctor の受け入れ基準ではなく、受け入れはレビュー済みの有限の判定表に従います。任意機能には実際の実行ファイルの version/help とプラットフォーム・ネイティブツールの前提条件が必要です。ランタイムとスキルはそれぞれの管理ツールで別々に更新し、postinstall は追加しません。[有限の判定表と読み取りの制限](design/typescript-skill-compatibility.md)を参照してください。

```sh
npx -y skills@1.7.0 add https://github.com/abruption/session-peer-skill/tree/0f494cabd05901c03161dc91792dcf89f8e96631/session-peer-ts --skill session-peer-ts --agent codex --copy --yes
npx -y skills@1.7.0 list --agent codex --json
npx -y skills@1.7.0 remove session-peer-ts --agent codex --yes
```

固定バージョンを更新するには、別の正確なコミットを確認し、同じエージェントと範囲で `add` を再実行します。
一覧がキャッシュされている場合はエージェントを再起動してください。ランタイムとスキルは独立して管理されます。
npm `--ignore-scripts` は利用でき、postinstall は Skills CLI を呼び出しません。
このスキルの導入は Python スキルを上書きせず、ランタイムもインストールしません。
[互換性と検証](../PARITY.md#source-ts-skill-guidance--25--020)を参照してください。

## 任意の sp 短縮名

任意の `sp` 短縮名は 0.3.0 以降に含まれ（0.2.1 以前にはありません）、自動では有効になりません。
[明示的な有効化・衝突・解除(英語)](shorthand.md)を参照してください。


<a id="unreleased-handoff"></a>

## 非公開 handoff と配送観測（0.4.0）

0.4.0 には opt-in private POSIX handoff ledger が含まれます。必須の証拠が `unsupported` の場合、キューや受信箱に書き込む前に拒否します。best-effort で証拠が未対応の場合も、ACK は確認できません。自動受領確認の接続設定、Windows ledger、元の送信者側の SSH 受領確認収集は未対応です。POSIX SSH opt-in は明示的に初期化した宛先 ledger で送信しない準備を行い、対象・home・generation を固定して一度だけ送信します。[宛先側 SSH の説明](api.md#unreleased-destination-side-ssh-handoff)を参照してください。模擬 SSH fixture と実ネットワーク検証は区別します。

[CLI の仕様](api.md#unreleased-opt-in-handoff-cli--040-work)


native 観測は、macOS arm64 の厳密な Codex 0.160.1/0.162.1 と既存のメタデータ保存先に限って配送を観測します。検証根拠が保存された提出は、別の `handoff wait` で native 状態を読み取り専用で観測できます。この操作は非公開 ledger に待機・終了記録を保存しますが、native 提出は繰り返しません。各待機は自分の期限だけで判定し、他の待機と過去の終了結果を保持します。専用の新規 Codex 0.162.1・Claude Code 2.1.296 セッションによる実機根拠と合成テストを区別します。queued/posted、注入、ターン終了、通常の返信は受領確認 ACK ではありません。自動 ACK と Windows handoff は未対応です。

[配信観測の仕様](api.md#unreleased-local-delivery-observation--72)

Linux・Windows の native 注入観測は未対応です。 0.7.1 のソースは選択できない Linux arm64 の Codex 0.162.1 候補（固定された上流 `aarch64-unknown-linux-musl` 実行ファイル、スキーマ、注入テスト 1 回）を記録しますが、Linux 観測を有効化しません。Linux の native 観測は引き続き未対応です。対応する POSIX ledger では、運用者が明示的に確認した受領を `operator_confirmed` として記録できますが、自動 ACK 収集ではありません。0.4.0 の範囲は、検証済みの macOS 観測と明示的な運用者確認です。Linux・Windows 観測と receipt bootstrap は [#130](https://github.com/abruption/session-peer-ts/issues/130)、[#131](https://github.com/abruption/session-peer-ts/issues/131)、[#132](https://github.com/abruption/session-peer-ts/issues/132) の後続作業です。
