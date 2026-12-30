# 사용자 가이드 — session-peer (TypeScript)

[README로 돌아가기](../README.ko.md)

[English](guide.md) | [한국어](guide.ko.md) | [日本語](guide.ja.md) | [简体中文](guide.zh-CN.md)

이 가이드에서는 CLI 설치와 사용 방법을 설명합니다.

**문서와 소스의 기준은 0.7.1 버전입니다.** SSH 양쪽에서 같은 TypeScript 버전을 사용해야 합니다.

일반 Codex 전송에는 [저장소 검사 규칙](api.md#codex-storage-configuration)이 적용됩니다. Windows에서 Codex 전송과 dry-run은 큐에 넣기 전에 중단됩니다.

## 목차

- [주요 기능과 범위](#주요-기능과-범위)
- [요구사항](#요구사항)
- [빠른 시작](#quick-start)
- [설치](#설치)
- [사용법](#사용법)
- [성공의 의미](#성공의-의미)
- [마이그레이션 경계](#마이그레이션-경계-040)
- [개발·검증](#개발검증)
- [npm 릴리스](#npm-릴리스)
- [관련 프로젝트](#관련-프로젝트)
- [에이전트 스킬: 명시적 설치](#에이전트-스킬-명시적-설치)


**Claude Code와 Codex에서 실행 중인 세션을 찾아 로컬 또는 SSH(보안 원격 접속)로 메시지를 전달**하는
TypeScript 클라이언트입니다. Python을 설치하지 않아도 Node.js에서 실행됩니다.

패키지와 명령줄 도구(CLI) 이름은 모두 **`session-peer`**입니다. 이 프로젝트는 Relay
중계 서버나 호스팅 서비스를 제공하지 않습니다.

<a id="what-it-does"></a>
## 주요 기능과 범위

- 로컬 Claude/Codex 세션과 알려진 Codex 홈(설정·세션 파일이 있는 디렉터리)을 탐색합니다(0.2.0 기능, 아래 참고).
- `--dry-run`으로 대상을 검증한 뒤 애플리케이션의 기본 받은 메시지함(inbox)이나
  대기열(queue)에 메시지를 한 번 제출합니다. Codex 전송에는 보통 고유하고 안정적으로
  실행 중인 writer(메시지를 기록하는 프로세스)가 필요합니다.
- 원격에 별도로 설치한 같은 버전의 클라이언트를 통해 SSH로 전송
- 회신 경로를 나타내는 Reply-To URI(회신 주소)를 수신 대상으로 지정할 수 있고 JSON(구조화된 데이터 형식) 결과를 제공합니다.
- 모호한 대상이나 소유권을 확인할 수 없는 경우 거부하며, 제출 여부가 불확실하면 자동
  재시도하지 않습니다.

코어 CLI에는 MCP가 포함되지 않습니다. 별도의 [선택형 0.7.0 MCP 패키지](../PARITY.md#mcp-in-070)는
정확히 같은 버전의 코어가 필요하며, 기본값은 로컬 Claude 세션 목록 조회만 허용합니다.
전송하려면 정책에서 목적지와 에이전트별 전송 권한을 명시해야 합니다. 코어가 npm에
공개됐다고 해서 MCP 패키지도 공개된 것은 아닙니다.

Relay 전송, wake/resume(세션 깨우기·재개), Antigravity, 자동 업데이트는 지원하지 않습니다.
지원하지 않는 명령은 명시적으로 실패합니다. 여러 에이전트 작업을 조정하는 범용
오케스트레이터가 아닙니다.

추가 기능 계획은 [버전별 호환성 표와 npm 마이그레이션 가이드](../PARITY.md)에서
관리합니다. 계획된 기능은 현재 제공되는 기능이 아닙니다. Relay 서버나 호스팅 서비스도
이 클라이언트의 범위에 포함되지 않습니다.

<a id="unified-listing-in-020"></a>
### 0.2.0 통합 목록

소스에서 빌드한 뒤 `node dist/cli.js list --json`을 실행하면 Claude와 Codex 세션을 함께
조회하고, `list --agent codex --json`은 알려진 Codex 홈을 조회합니다. 공개 npm **0.1.0**은
에이전트와 Codex 목록용 홈을 명시해야 합니다. 이 가이드의 설치 명령과 명시적인
`list`/`send` 명령 형식은 이전 공개 버전인 0.1.0에서도 사용할 수 있습니다.

기본 탐색 대상은 `~/.codex`, `CODEX_HOME`, macOS Orca 계정의 바로 아래 홈,
JSON 배열 `SESSION_PEER_CODEX_HOMES`입니다. `--codex-home`을 지정하면 Codex 목록을
해당 홈에서만 조회하며, 관련 없는 홈의 목록 탐색 오류에는 영향을 받지 않습니다.
`--agent claude`는
Codex 탐색을 생략합니다. 같은 홈을 가리키는 별칭은 하나로 합치지만 서로 다른 홈의
동일 UUID는 각각 보존합니다. 전송할 때는 각 결과의 `codexHome` 값을 사용하세요.
선택적으로 탐색하는 홈이 없으면 오류가 아니지만, 명시한 홈이 없거나 유효하지 않으면
조회에 성공한 행을 보존한 채 종료 코드 1을 반환합니다. 목록 조회는 메시지를 기록할
프로세스(writer)를 선택하거나 메시지를 제출하지 않습니다.
정렬·진단·`--all`·SSH는 [목록 계약](../PARITY.md#source-unified-listing-contract--16--020)을 참고하세요.
0.2.0 소스에서 Codex로 전송할 때 `--codex-home`을 생략하면, 실행 중이며 하나뿐인
안정된 writer가 있는 홈을 선택합니다. 홈을 명시해도 알려진 다른 후보를 모두 검사합니다.
비활성 세션에 메시지를 대기열로 보내려면 저장된 스레드, 모든 후보가 비활성이라는 확인,
`--codex-home HOME --allow-inactive-codex-home` 옵션이 필요합니다. 이 동작은 세션을
깨우거나 다시 시작하지 않습니다. `--dry-run`은 메시지를 제출하지 않습니다.
JSON에는 정제된 `codexHomeResolution`이 포함되며, 네이티브 응답에 식별자가 있을 때만
`queueId`도 포함됩니다. 둘 다 메시지를 읽거나 처리했음을 확인하지 않습니다.
[홈 선택 계약](../PARITY.md#source-codex-home-selection--17--020)을 참고하세요.
공개 **0.1.0**은 여전히 실행 중인 홈을 명시해야 하며 비활성 세션 허용 옵션이 없습니다.
SSH를 사용할 때는 발신·수신 양쪽에 같은 TypeScript 클라이언트 버전(0.7.1)을 설치해야
합니다.

<a id="020-cli-사용성"></a>
<a id="cli-usability-in-020"></a>
### 0.2.0 명령줄 인터페이스 사용성

0.2.0에서는 `list --help`, `send --help`, `doctor --help`와 명시적인
`--output-format text`를 사용할 수 있습니다. 출력 형식은 계속 지정해야 합니다.
`--json` 또는 `--output-format json|text`를 사용하세요. 구문 오류는 JSON으로,
형식이 올바른 text 요청의 실행 결과와 오류는 텍스트로 출력합니다. SSH 요청은 내부에서
항상 JSON으로 주고받습니다.

`send --to TARGET "message" --json`처럼 메시지 본문을 위치 인자로 전달할 수 있습니다.
이 방식과 `--message`/`-m`은 함께 쓸 수 없습니다. 본문을 생략하거나 `-`로 지정하면
표준 입력(stdin)에서 읽습니다. 옵션처럼 보이는 본문 앞에는 `--`를 두세요. 비어 있거나
공백뿐인 본문은 발신자 머리말을 붙이기 전에 거부합니다.

Claude 이름은 Unicode 14.0.0의 기본 완전 대소문자 접기(full casefold)로 정확히 비교합니다.
유니코드 정규화나 유사 이름 검색은 하지 않으므로 같은 이름이 겹치면 PID를 지정하세요.
이 소스 기능은 이미 발행된 0.1.0 패키지에 소급 적용되지 않습니다.


<a id="requirements"></a>
### macOS의 Claude 프로필

`CLAUDE_CONFIG_DIR`과 `ANTHROPIC_CONFIG_DIR`에 비어 있지 않은 값이 없으면, Claude 탐색은 `~/.claude/sessions`와 함께 `~/Library/Application Support/orca/claude-profiles` 바로 아래 프로필의 `home/sessions`를 확인합니다. 환경변수로 경로를 지정하면 해당 registry(세션 등록 정보 디렉터리)만 사용합니다. Linux와 Windows에서는 이 macOS 경로를 탐색하지 않습니다. 프로필 수와 등록 항목 수에 상한을 둡니다. 자동 탐색한 프로필 디렉터리와 등록 파일은 현재 사용자 소유여야 하며 다른 사용자나 그룹이 쓸 수 없어야 합니다. 안전 조건을 충족하지 못한 경로가 있으면 탐색을 불완전한 것으로 처리합니다. macOS 자동 탐색 경로의 확장 ACL(추가 접근 권한)은 소유자만 지정한 경우까지 보수적으로 거부합니다. 제한된 시스템 메타데이터 검사 도구를 사용하며 에이전트는 실행하지 않습니다.

다른 탐색 경로에서 오류가 나더라도 읽은 세션은 목록에 남기고, 탐색이 불완전하다는 진단과 실패 종료 코드를 반환합니다. 전송과 발신자 식별에는 완전하고 충돌 없는 근거가 필요합니다. 같은 실제 등록 디렉터리를 가리키는 별칭은 한 행으로 합칠 수 있지만, PID나 받은 메시지함 정보가 충돌하면 디렉터리 순서나 PID 지정으로 대상을 결정하지 않습니다. 선택과 handoff 연속성 검사는 원래 등록 정보의 근거를 유지하고 제출 직전에 다시 확인합니다. 목록과 dry-run은 받은 메시지함에 연결하지 않습니다. 이 검사가 native 세대, 메시지 소비 또는 수령 확인 ACK를 증명하지는 않습니다.

### 명시적 로컬 수령 확인

수령 확인은 일반 전송의 `posted`·`queued` 결과와 별개입니다. 소유자가 비공개 상태를 초기화한 뒤 터미널에서 수집기를 실행합니다. 서비스 등록이나 자동 시작은 하지 않습니다. 다음 명령의 `serve`는 사용자가 중지할 때까지 종료되지 않습니다.

```sh
session-peer receipt init --state-dir "$HOME/.session-peer-receipts" --json
session-peer receipt serve --state-dir "$HOME/.session-peer-receipts" --json
```

다른 터미널에서 수령 확인 권한 위임을 명시적으로 요청합니다. 수신자는 비공개 표준 입력으로 receipt 전용 처리기를 별도로 호출해야 합니다. 아래 두 번째 명령이 스스로 receipt를 가져오지는 않습니다. 권한 토큰을 셸 명령문·인자·환경변수·URI·공개 출력·발신자 또는 수집기 파일에 넣지 않고 비공개 stdin/FD로 전달할 수 있는 도구만 사용하세요. 허용된 수신자의 native 큐·대화 기록에는 토큰이 남을 수 있습니다.

```sh
session-peer send --to claude:NAME --message "Receipt fixture" --request-ack --receipt-collector "$HOME/.session-peer-receipts/s" --wait-for acknowledged --wait-timeout 30 --json
session-peer receipt respond --collector "$HOME/.session-peer-receipts/s" --receipt - --json
```

검증 결과의 `token_possession`은 위임받은 토큰의 소지만 증명하며, 모델 신원·메시지 소비·작업 완료를 증명하지 않습니다. Claude는 native 세대를 알 수 없는 별도의 v2 위임 receipt context를 사용합니다. Codex는 원래 세대에 결합한 v1을 유지하고, 비공개 stdin을 사용하는 검증된 owned RPC 경로만 허용합니다. 토큰을 native `--message` 인자로 넘기는 대체 경로는 없습니다. 기존 수동 `operator_confirmed` 근거와도 다릅니다.

수집기는 같은 기기의 소유자 전용 경로만 사용합니다. 보존 용량 제한이 함께 적용되어 작은 기록 약 511개부터 새 수령 확인 요청이 거부될 수 있으며, 자동 정리·초기화로 이력을 버리지 않습니다. 역방향 SSH 수집기와 Windows managed 저장소는 미지원입니다. 명시적으로 시작한 대기 작업마다 별도의 마감 시각을 정하며, 그 시각은 바뀌지 않습니다. status/wait는 비공개 상태 분류를 기록할 수 있지만 native 메시지를 다시 제출하지 않습니다. 결과를 알 수 없다고 자동 재전송하지 않습니다. 기존 native·플랫폼 검증 범위는 그대로이며, fixture 성공이 실제 에이전트 receipt 검증을 뜻하지는 않습니다.

## 요구사항

macOS, Linux 또는 Windows와 **Node 22.x의 22.13 이상 또는 24.x**가 필요합니다.
Node 26은 지원하지 않습니다. 순수 JavaScript 패키지가 아니므로 운영체제와
아키텍처(x64/arm64)에 맞는 `flock`(프로세스 간 파일 잠금 기능) 네이티브 의존성의 사전 빌드 바이너리가 필요합니다.
Codex로 전송하려면 `codex`가 있어야 하며, macOS/Linux에서는 `lsof`와 `ps`도 필요합니다.
Windows에서는 운영체제 잠금과 Restart Manager(파일을 사용 중인 프로세스를 확인하는 기능)로 소유 프로세스를 확인합니다.
Claude Code에는 받은 메시지함에 접근할 수 있는 실행 중 TUI(터미널 사용자
인터페이스)가 필요합니다. SSH를 사용하려면 OpenSSH, 기존 키와 호스트 신뢰 설정, 그리고
원격과 **같은 버전의 클라이언트**가 필요합니다.

<a id="quick-start"></a>
## 빠른 시작

Node 22.x의 22.13 이상 또는 24.x를 사용하세요. Python CLI도 같은 `session-peer`
명령 이름을 쓰므로, 설치 전에 PATH(명령 검색 경로)에서 어떤 실행 파일을 찾는지
확인하세요. 아래 명령은 선택한 0.7.1 버전을 npm으로 설치하는 예입니다.
CLI 자체는 패키지를 설치하거나 업데이트하지 않습니다.

**0.7.1 설치:** npm 설치·업데이트 예시를 실행하기 전에 레지스트리 제공 여부와 선택한 릴리스를 확인하세요. 해당 버전이 제공되지 않으면 [검토한 소스 빌드](#소스에서-빌드)를 사용하세요.

```sh
npm view session-peer@0.7.1 version dist.integrity
npm install --global --ignore-scripts session-peer@0.7.1
session-peer --version  # session-peer 0.7.1 (typescript)
session-peer list --agent claude --json
session-peer send --to CLAUDE_PID --message 'Please review the API contract.' --dry-run --json
```

예상 결과는 `session-peer 0.7.1 (typescript)`입니다.

1. 세션을 조회하고 `CLAUDE_PID`를 대상으로 선택한 정확한 PID로 바꾸세요.
2. `--dry-run`으로 검증합니다. 이 단계에서는 메시지를 제출하지 않습니다.
3. 실제로 전달할 때는 같은 명령에서 `--dry-run`을 빼고 한 번 실행합니다.
4. ACK(수신 확인 응답)가 중요하면 메시지에 명시적인 회신을 요청하고 수신 측 TUI에서
   응답을 별도로 확인하세요. `posted` / `queued`는 제출 또는 큐 수락만 뜻하며, 메시지
   소비나 ACK를 확인한 결과는 아닙니다. [성공의 의미](#성공의-의미)를 참고하세요.

## 설치

npm 설치 절차는 위의 [빠른 시작](#quick-start)을 참고하세요. 아래에서는 소스 빌드와
기존 설치본을 확인하는 방법을 설명합니다.

<a id="build-from-source"></a>
### 소스에서 빌드

공개된 npm 패키지 대신 검토한 소스를 실행하려면 직접 빌드하세요. 필요하다면 로컬에서
만든 패키지 파일(tarball)도 설치할 수 있습니다.

```sh
git clone https://github.com/abruption/session-peer-ts.git
cd session-peer-ts
npm ci --ignore-scripts
npm run build
node dist/cli.js --version
npm pack --ignore-scripts
# Optional global install: first check which session-peer your PATH selects.
npm install --global --ignore-scripts ./session-peer-0.7.1.tgz
session-peer --version
```

0.7.1에서 예상되는 결과는 `session-peer 0.7.1 (typescript)`입니다. 로컬 빌드
산출물을 선택하려면 `./...tgz` 경로를 그대로 두세요. 이후 버전에 이 명령을 사용할
때는 먼저 체크아웃한 소스의 버전을 확인하세요.

<a id="existing-installations"></a>
### 기존 설치본과 PATH

다른 구현도 `session-peer`를 설치할 수 있습니다. 전후에 `type -a session-peer`와
`command -v session-peer`로 확인하고 PATH에서 하나를 선택하거나
`node /absolute/path/dist/cli.js`처럼 명시적으로 실행하세요. 다른 설치 관리자의 파일을
`--force`로 덮어쓰지 마세요. 이 클라이언트는 Python 패키지·스킬·서비스를 자동으로
설치·제거하거나 재설정하지 않습니다. npm 설치본은 사용자가
`npm uninstall --global session-peer`로 직접 제거한 뒤 PATH를 다시 확인하세요.

Windows PowerShell에서는 `Get-Command session-peer -All`로 기존 설치본을 확인하세요.
Python CLI를 덮어쓰지 않으려면 격리 prefix에 설치·제거할 수 있습니다.

```powershell
npm ci --ignore-scripts
npm run build
npm pack --ignore-scripts
npm install --prefix "$env:TEMP\session-peer-ts-source" --ignore-scripts .\session-peer-0.7.1.tgz
& "$env:TEMP\session-peer-ts-source\node_modules\.bin\session-peer.cmd" --version
# Later: npm uninstall --prefix "$env:TEMP\session-peer-ts-source" session-peer
```

<a id="use"></a>
## 사용법

```sh
session-peer list --agent claude --json
session-peer list --agent codex --codex-home "$HOME/.codex" --json
session-peer send --to CLAUDE_PID --message 'Please review the API contract.' --dry-run --json
session-peer send --to codex:THREAD_UUID --codex-home "$HOME/.codex" --message 'Please review the API contract.' --dry-run --json
```

실제 전달할 때만 `--dry-run`을 제거합니다. `--message`를 생략하거나 `--message -`를
사용하면 UTF-8 stdin을 읽습니다. `--all`은 오래된·보관된 기록을 목록에 포함할 뿐
전송을 허용하지 않습니다. Claude 대상은 PID, `claude:PID`, 모호하지 않은 Unicode 14.0.0 casefold 이름입니다. 충돌 시 PID를 지정하세요.
Codex 전송에는 전체 UUID가 필요하며 홈은 위의 선택 규칙을 따릅니다. `--codex-bin`으로 실행 파일을 고를 수 있습니다. 출력에는
`--json` 또는 `--output-format json|text`이 필요합니다.

<a id="another-machine-over-ssh"></a>
### 다른 머신으로 SSH 전송

**0.3.3:** 완전한 원격 응답을 엄격하게 검증한 뒤 SSH가 255로 종료되거나 수집 시간이 초과되어도 확인된 제출 사실은 보존합니다. 원격 결과의 `ok:true`와 로컬 종료코드 1·`sshTransport`가 함께 나올 수 있으므로 `submitted`와 전송 진단을 함께 확인하세요. 잘리거나 잘못된 응답, 출력 상한을 넘긴 응답은 계속 unknown으로 처리하며 자동 재전송하지 않습니다. 이 0.3.3 동작은 변경할 수 없는 공개 0.3.2 패키지를 바꾸지 않습니다. [응답 계약](design/ordinary-ssh-responses.md)을 참고하세요.

```sh
session-peer send --host user@machine --remote-bin /absolute/path/session-peer \
  --to CLAUDE_PID --message 'Please review the API contract.' --dry-run --json
```

원격에서 기본으로 실행하는 명령은 PATH에 있는 `session-peer`입니다. `--remote-bin`에는
지원되는 Node 실행 파일을 선택하는 래퍼의 절대 경로를 지정할 수 있습니다. 연결 과정에서
TypeScript 구현 표시와 정확한 버전을 확인하고, 다른 구현이면 거부합니다. BatchMode
(대화형 입력 없음)와 StrictHostKeyChecking(알려진 호스트 키만 허용)을 적용하며 새 호스트
키를 승인하거나 원격 런타임을 설치하거나 Python으로 대체 실행하지 않습니다. 메시지는
원격 셸 인자가 아니라 JSON 표준 입력(stdin) 요청으로 전달합니다. 이쪽에서 대상에 접속할
수 있어도 대상에서 이쪽으로 회신할 수 있다는 뜻은 아닙니다. 0.3.0부터 Tailscale(기기 간 가상 사설망 서비스)은
경로 선택에 참고하는 정보로만 사용합니다. [회신](#회신)을 참고하세요.

Windows SSH 대상에는 `--remote-platform win32`를 명시하고, 원격 PATH에 없다면
`--remote-bin 'C:\absolute\path\session-peer.cmd'`를 지정하세요. 이미 인증된 OpenSSH
제어 소켓은 `--host`가 정확히 하나일 때 `--ssh-control-path /local/absolute/socket`으로 선택할 수 있습니다. 이 옵션은 호스트 키
검증을 우회하거나 새 로그인을 허용하지 않습니다. Windows 로컬 Codex 홈은
`C:\Users\...\.codex`처럼 전체 경로를 사용합니다. 기존 Python CLI는 자동 제거·교체하지 않습니다.

<a id="several-hosts-and-connection-options"></a>
### 여러 호스트와 연결 옵션

0.3.0부터(0.2.1 이하에는 없음) 반복 `--host`와 제한된 `--ssh-opt`를 받습니다.

```sh
session-peer list --host alpha --host user@[2001:db8::1] \
  --ssh-opt=-p --ssh-opt=2222 --ssh-opt=-i --ssh-opt="$HOME/.ssh/id_ed25519" --json
```

- `--host`가 하나면 기존처럼 객체 하나를 반환합니다. `--host`를 반복하면 같은 순서의
  JSON 배열을 반환하며, 모든 원소에 `schemaVersion`, `ok`, `host`, `command`가 있습니다.
  한 호스트라도 실패하면 종료 코드는 1입니다. 텍스트 출력은 대상마다 `Host: <host>`
  블록을 출력합니다.
- 모든 호스트와 옵션은 `ssh` 프로세스를 하나라도 시작하기 전에 검증합니다. 값 하나가
  잘못되면 명령 전체를 `submitted:false`로 거부합니다. `--` 앞의 `--host VALUE`와
  `--host=VALUE`를 먼저 모으므로, 이런 값이 둘 이상이면 알 수 없는 옵션이나 값 누락을
  포함한 모든 거부가 호스트마다 원소가 하나씩인 배열로 나옵니다. 그보다 적으면 객체
  하나로 나옵니다.
- 같은 대상을 두 번 지정하면 `duplicate_ssh_host`입니다. 이 검사는 대상 문자열(사용자,
  대소문자 무시 호스트 이름, 정규화한 IPv6)만 비교합니다. 같은 장비를 가리키는 서로 다른
  별칭이나 주소는 감지하지 않습니다.
- `--ssh-jump USER@HOST[:PORT]`(한 번만 지정, POSIX 클라이언트 전용)은 모든 `--host`의 모든 `ssh`
  호출을 점프 호스트 하나를 거쳐 보냅니다. 사용자는 필수이고, IPv6는 괄호가 필요하며
  (`hop@[2001:db8::1]:22`), `%`, `$`, 따옴표, 공백 등 셸 문자는 거부합니다
  (`invalid_ssh_jump`). `-J` 대신 CLI가 고정된 `ProxyCommand`를 만듭니다. 점프 구간의
  `ssh`는 `BatchMode=yes`, `StrictHostKeyChecking=yes`, `UpdateHostKeys=no`,
  `ConnectTimeout=10`, `ConnectionAttempts=1`, `ProxyCommand=none`, `ProxyJump=none`,
  `ControlPath=none`, `ForwardAgent=no`, `ClearAllForwardings=yes`,
  `PermitLocalCommand=no`로 실행되고 `-W [target]:port`로 연결합니다. 바깥쪽 `ssh`에도
  `ControlMaster=no`, `ControlPath=none`, `ProxyUseFdpass=no`를 지정하므로, 설정된 제어
  마스터가 점프 구간을 우회할 수 없습니다. `ProxyCommand`는 로그인 셸(`$SHELL`)로
  실행됩니다. sh, bash, zsh로 검증했으며 그 밖의 로그인 셸(예: fish, csh)은 검증하지
  않았습니다. 점프 호스트에도 known_hosts 항목이 따로 필요합니다. `-4`/`-6`을 포함한
  `--ssh-opt` 값은 대상에만 적용되고 점프 호스트에는 전달되지 않으며, 점프 구간은 그 밖에는 해당 호스트의 SSH 설정을 따릅니다. 점프는 한 단계만
  지원합니다. `--ssh-control-path`와 함께 쓸 수 없고(`conflicting_ssh_jump`), Win32-OpenSSH의
  `ProxyCommand` 처리를 검증하기 전까지 Windows 클라이언트에서는 거부합니다
  (`ssh_jump_unsupported_platform`). 결과에 `sshJump`가 추가됩니다.
- 시간 제한은 유한합니다. POSIX에서는 `ssh`마다 제어 터미널이 없는 새 세션·프로세스 그룹으로 분리해 시작합니다.
  정리는 그 그룹에만 적용되며, `setsid()`로 그룹을 벗어난 하위 프로세스는 범위 밖이고 PID
  검색은 하지 않습니다.
  시간 초과나 출력 한도 초과 시 점프 `ProxyCommand`처럼 출력 파이프를 붙잡은 하위 프로세스를
  포함해 그룹 전체를 종료하고 곧바로 반환합니다. CLI가 Ctrl-C, SIGTERM, SIGHUP을 받아도
  종료 전에 그룹을 함께 종료합니다. Windows에서는 직접 실행한 자식만 종료하므로 하위
  프로세스가 남을 수 있지만, 호출은 기한에 반환합니다. 사전 확인 시간 초과는 거부
  (`ssh_preflight_timeout`), 요청 시간 초과는 `unknown`이며 재시도하지 않습니다.
- 각 대상은 순서대로 사전 확인 한 번과 요청 최대 한 번만 받습니다. 거부되거나
  `unknown`인 호스트가 다음 호스트를 막지 않으며, 재시도하거나 다른 곳으로 다시 보내지
  않습니다. 원소마다 결과를 확인한 뒤 판단하세요.
- `--ssh-opt`는 `-p PORT`, `-l USER`, `-i IDENTITY_FILE`, `-o Port=…`, `-o User=…`,
  `-o IdentityFile=…`, `-o IdentitiesOnly=yes|no`, `-4`, `-6`만 허용합니다.
  `ProxyCommand`, `LocalCommand`, `-F`, `Include`, `-J`/`ProxyJump`,
  `BatchMode`/`StrictHostKeyChecking` 변경을 포함한 나머지는 모두 거부합니다
  (`unsupported_ssh_option`). `-J` 대신 `--ssh-jump`를 쓰세요. OpenSSH 자체의 `-J`
  점프 구간에는 명령줄의 `BatchMode`와 `StrictHostKeyChecking`이 전달되지 않습니다.
- IPv6 리터럴은 괄호 없이(`2001:db8::1`) 또는 괄호로(`[2001:db8::1]`,
  `user@[2001:db8::1]`) 쓸 수 있습니다. 영역 ID(`%`)는 거부합니다.
- 결과에 `sshUser`, `sshUserSource`가 추가됩니다. `USER@HOST`나 `-l USER`이면
  `explicit`, `ssh -G`로 확인하면 `ssh_config_or_local_default`, 확인하지 못하면
  `sshUser:null`과 `unknown`입니다. `-l`과 `USER@HOST`를 함께 쓰면 거부합니다. 로컬
  `ssh -G`로 생략된 사용자와 경로 후보의 호스트 설정을 확인합니다. 접속하지는
  않지만 ssh(1)·ssh_config(5)에 설명된 대로 일반 `ssh`와 똑같이 SSH 설정을 평가하며,
  `Match exec` 명령도 실행됩니다.
- 신뢰 경계는 두 가지입니다. 허용 목록은 이 CLI가 명령줄로 넘기는 옵션에만 적용됩니다.
  사용자의 `~/.ssh/config`(와 시스템 설정)는 신뢰하는 사용자 설정이며, 그 안의
  `ProxyCommand`, `ProxyJump`, `Match exec` 등은 직접 실행하는 `ssh`와 똑같이 이 CLI가
  시작하는 모든 `ssh`에 적용됩니다.

Python 없이 SSH 대상 머신을 준비하는 방법(버전별 전용 설치 디렉터리, 무결성 검증,
소유권과 롤백 규칙)과 패키지 버전과 분리된 프로토콜 호환성 계약에 대한 설계 제안은
[원격 배포 ADR](design/remote-deployment.md)(ADR: 아키텍처 결정 기록)에 있습니다.
이 ADR은 아직 구현되지 않은 설계 제안입니다.
따라서 위에서 설명한 SSH 양쪽의 동일 버전 요구 사항은 그대로 적용됩니다.

<a id="replies"></a>
### 회신

`session-peer://v1/reply?...` URI를 `--to`로 사용할 수 있습니다. 알 수 없거나 중복된
필드, 안전하지 않은 호스트, 잘못된 인코딩, 명시적 경로와의 충돌은 거부합니다.
상대(peer)의 메타데이터는 권한의 근거가 아니며 Reply-To URI를 셸 명령으로 실행하지
않습니다. 받은 Reply-To는 읽는
사람을 위한 데이터일 뿐이고, 회신을 자동으로 관찰하거나 확인하지 않습니다.

0.3.0부터(0.2.1 이하에는 없음) 발신자 정보와 자동 회신 경로를 추가합니다.

- **발신자.** Claude Code 안에서는 `CLAUDE_CODE_MESSAGING_SOCKET`이 등록된 살아 있는
  세션 정확히 하나와 일치해야 합니다. 그 세션의 고유하고 출력 가능한 이름(아니면 PID)이
  `From: claude:NAME`이 됩니다. Codex 안에서는 유효한 `CODEX_THREAD_ID`(또는
  `CODEX_SESSION_ID`)가 `From: codex:UUID`가 됩니다. 증거가 충돌하거나 중첩되거나
  유효하지 않으면 발신자를 정하지 않고, 이때는 회신 경로도 만들지 않습니다.
  `--no-from`은 From만 생략합니다.
- **자동 Reply-To.** 발신자가 있고 `--no-reply-to`가 없으면, 로컬 전송에는
  `transport=local` URI를 붙입니다. SSH 전송이나 `--reply-to`를 쓰면 `transport=ssh`
  URI를 붙이며, 호스트는 `--reply-to HOST`, `SESSION_PEER_REPLY_HOST`,
  `CC_PEER_REPLY_HOST`, 이 장비의 tailnet(기기 간 가상 사설망) 이름·주소 순으로 정합니다. 사용자가 없는
  호스트에는 현재 사용자를 붙입니다. 호스트를 찾지 못하면 SSH 경로를 붙이지 않습니다.
  `--reply-address URI`는 기존처럼 명시적인 대안입니다. `--reply-to`,
  `--reply-address`, `--no-reply-to`는 함께 쓸 수 없습니다. 모든 URI는 `--to`와 같은
  파서로 검증합니다.
- **JSON.** `replyRoute`는 생성한 경로를 알려 줍니다. 로컬 경로는 `verified`
  (`same_machine_route`), SSH 경로는 `unverified`(`reverse_ssh_not_checked`)입니다.
  `--to`가 URI이면 `addressResolution`에 전송 방식을 기록하고, 로컬로 전달했다면
  `normalizedFrom: "ssh_self"`를 함께 기록합니다.
- **같은 장비.** SSH 회신 URI는 호스트에 현재 OS 사용자가 포함되고 이 장비를 가리키며
  (정확한 `localhost`, 정규 표기 `127.x.y.z`, `::1`, `::ffff:127.x.y.z`, 호스트 이름,
  Tailscale 자기 노드. `127.1`, `0177.0.0.1` 같은 비정규 숫자 표기나 `::7f00:1` 같은
  IPv4 호환 주소는 해당하지 않음), `--host`나 SSH 옵션(`--ssh-jump` 포함)을 주지
  않았을 때만 로컬로 전달합니다. 사용자가 다르거나 없으면 SSH로 남습니다. SSH가
  설치되어 있으면 루프백도 완전한 `ssh -G` 결과에서 같은 호스트, 22번 포트 및 직접
  경로를 확인해야 합니다. 모호하거나 DNS 루트가 명시된 이름도 SSH로 남습니다.
  SSH 실행 파일이 없으면 그 밖의 조건을 충족하는 자기 경로는 로컬로 유지합니다.
- **Tailscale.** `tailscale status --json`(3초 제한)은 경로를 정할 때만 참고합니다.
  DNS 이름과 `100.64.0.0/10` 또는 `fd7a:115c:a1e0::/48`의 장비 주소만 사용하고,
  짧은 이름은 현재 tailnet 안에서만
  사용합니다. 명시적인 DNS 루트, 다른 `HostName`, 프록시나 제어 소켓 경로
  (`--ssh-jump`, `--ssh-control-path` 포함), 불완전한 `ssh -G` 결과는 OpenSSH 설정을
  따릅니다. SSH 회신 URI는 모호하지 않은 자기 이름이며 22번 포트로 직접 접속하는
  설정이거나 SSH 실행 파일이 없을 때만 로컬로 전달합니다. 명시한 회신 호스트 이름은
  수신자가 해석합니다. 직접 접속하며 별도 매핑이 없는 것으로 확인된 대상은 오프라인이거나
  모호하면 접속 전에 거부합니다
  (`tailscale_peer_offline`, `tailscale_destination_ambiguous`). MagicDNS가 켜진
  온라인 피어에는 `HostName`과 설정에 없는 경우 원래 이름의 `HostKeyAlias`를
  추가할 수 있습니다. 변경할 이름으로 `Match` 규칙을 다시 확인하고 사용자, 포트,
  설정된 호스트 키 별칭을 보존합니다. 두 조회는
  총 5초를 공유하며 `Match exec`를 실행할 수 있습니다. 이때 `host`는 MagicDNS 이름,
  `sshHost`는 요청한 이름입니다. 상태가 불명확하면 일반 SSH를 사용합니다.
  `SESSION_PEER_TAILSCALE=off`로 힌트를 끌 수 있습니다.
- **회신 경로 점검.** `doctor --check-return-route [--reply-to USER@HOST]`는 진단 대상
  장비(`--host` 대상 또는 현재 장비)에서 `ssh … USER@HOST 'exit 0'`을 실행합니다. batch
  모드, 비밀번호·키보드 대화형 프롬프트 없음, 엄격한 호스트 키, 호스트 키 갱신 없음,
  제어 소켓 없음, 접속 제한 5초를 적용합니다. 8초 제한은 마지막 `ssh` 명령에만
  적용되며, 그 전의 Tailscale 상태(3초)와 `ssh -G`(5초) 조회에는 각자의 제한이 있습니다.
  `exit 0`은 POSIX 셸, cmd.exe, PowerShell에서 모두 아무 일도 하지 않으므로, 회신
  호스트는 이 중 하나를 기본 셸로 쓰는 OpenSSH 서버면 됩니다(픽스처 검증은 POSIX 회신
  호스트만). `returnRoute`는 `verified` 또는 `failed`와 사유(`return_host_unavailable`,
  `return_host_is_receiver`, `ssh_executable_missing`, `authentication_failed`,
  `host_key_failed`, `timeout`, `transport_failed`, `remote_command_failed`)입니다. 로컬
  점검에서는 위의 동일 장비 조건을 충족하는 경우에 로컬 경로로 처리합니다. `--host`를 쓰면
  장비를 가리킬 수 있는 회신 호스트(DNS 없이 판단: `localhost`, `*.localhost`, 정규 표기
  127.0.0.0/8·0.0.0.0/8, `::1`, `::`, 이들의 `::ffff:` 매핑 형태, IPv4 호환 IPv6(`::a.b.c.d`),
  그리고 리졸버마다 해석이 달라지는 모든 비정규 숫자 표기: 앞자리 0, 네 부분 미만, 16진·8진
  부분, 단일 정수, `127.1`·`0177.0.0.1`·`2130706433`·`4294967296` 같은 범위 초과)는 대상이 자기 자신으로 읽으므로 SSH
  전에 거부합니다(`invalid_return_route`). 대상 쪽에서는 대상 자신의 알려진 이름(사용자와
  무관)이거나 `ssh -G`에서 확인된 `HostName`이 자신의 이름인 경우 및 증명할 수 없는
  숫자 표기인 회신 호스트가 `return_host_is_receiver`로 실패하며
  검증된 로컬 경로로 보고하지 않습니다. 수신자가 SSH 설정을 완전하게 확인하지 못하면
  접속 전에 `transport_failed`로 역방향 점검을 종료합니다. 여기서 알려진 이름은 OS 호스트 이름 또는 Tailscale
  자기 노드의 이름·주소와 일치하는 경우(동일한 IPv6 주소의 다른 표기 포함)를 뜻하며, SSH
  설정에서 확인되지 않는 다른 DNS·LAN 별칭은 감지하지 않습니다. 원격 전송도 루프백이나 비정규 숫자 표기의 회신 호스트를 알리지 않습니다
  (`invalid_reply_host`). 자동 실행이나 재시도는 하지 않으며, 정방향 접속이 된다고 이 점검을
  통과한 것으로 보지 않습니다. 이 CLI가 시작하는 다른 `ssh`와 마찬가지로, 점검과 그
  `ssh -G` 사용자 확인은 점검하는 장비에서 신뢰하는 SSH 설정(`ProxyCommand`, `Match exec`
  포함)을 사용합니다(위의 신뢰 경계 참고). 설정된 프록시가 최종 네트워크 대상을 결정할 수 있으며
  접속 전 점검은 설정에서 확인한 `HostName`까지만 판단합니다. 명령줄 허용 목록은 그 파일에 적용되지 않습니다.

<a id="what-success-means"></a>
## 성공의 의미

| 결과 | 의미 |
| --- | --- |
| `validated`, `submitted:false` | dry-run 검증 통과. 메시지를 제출하지 않음 |
| `posted` / `queued` | 네이티브 받은 메시지함에 기록 / 큐 수락. **소비나 ACK를 확인한 상태가 아님** |
| `refused`, `submitted:false` | 제출 전에 요청을 거부 |
| `unknown`, `submitted:null` | 제출됐을 수도 있어 상태가 불확실함. 자동 재전송 금지 |

제출 후 회신이 없거나 대상이 종료됐다는 사실만으로 소비나 실패를 확정할 수 없습니다. 자동 재전송하지 마세요.

`consumptionConfirmed`는 항상 `false`입니다. 실제 ACK는 수신 측 TUI에서 별도로
확인하며, 큐 결과나 대화 기록(transcript)을 반복 조회해 추정하지 않습니다. 종료 코드는
성공/오류/사용법에
0/1/2를 사용합니다. 오류는 고정 코드로 반환하며 원문 표준 오류(stderr)·메시지를 노출하지 않습니다.
Codex는 커널의 flock, 파일 식별자, 같은 사용자가 소유한 프로세스의 시작 시각을 여러
차례 확인한 뒤 큐에 넣기 직전에 다시 검증합니다. 잠금을 삭제하거나 소유 프로세스에
신호를 보내지 않습니다. 탐색 결과에 포함된 이름·경로·ID는 공유 전에 가리세요.

<a id="development-and-verification"></a>
<a id="마이그레이션-경계-033-후보"></a>

## 마이그레이션 경계 (0.4.0)

일반 Codex 큐는 `auth.json`이 있는 로그인 home 등에서 클라우드 정책 적용 여부를 분류할 수 없으면 `codex_cloud_storage_unverified`로 거부합니다. 자격정보·캐시 내용은 읽지 않으며, 별도로 검증하는 owned app-server 경로에는 실제 저장소 바인딩 증거가 필요합니다.

이 소스는 Codex home·시스템·macOS 관리 설정과 큐 실행 프로세스 및 대상 프로세스의 실제 작업 경로에 적용되는 프로젝트 설정을 검사합니다. [저장소 검증 범위와 거부 조건](api.md#codex-storage-configuration)을 확인하세요. Windows Codex 전송과 dry-run은 로컬 저장소 검사 방식이 검증될 때까지 큐 제출 전에 거부합니다. doctor와 dry-run은 Codex를 실행하지 않으며 로더 버전을 검증하지 않습니다.

현재 기능 차이와 포팅 결정은 [날짜가 명시된 비교표](../PARITY.md#current-scoped-feature-matrix)에서 확인하세요. TypeScript의 공개 기능과 별도로 고정한 Python 비교 기준을 구분합니다.

[0.3.0 변경 사항](../PARITY.md#030-remote-usability-and-maintenance), [0.3.1 신뢰성 수정](../PARITY.md#031-reliability-fixes), [0.3.1 공개 기록](../VALIDATION.md#public-031--2026-10-04-kst)을 참고하세요. 문서의 0.1.0 설명은 이전 버전을 가리킵니다.

[0.3.2 공개 기록](../VALIDATION.md#public-032--2026-10-07-kst)은 릴리스 소스와 산출물을 고정합니다. SSH 사전 확인은 정확히 같은 TS 버전 표시를 검사하며 커밋 해시는 검사하지 않습니다. 소스 빌드의 검토 커밋 일치는 운영자가 별도로 확인해야 합니다.

- Python Claude JSON에서는 `status`, `submitted`, `consumptionConfirmed`가 생략될 수 있습니다. TS는 `validated`/`posted`, 명시적 `submitted`, `consumptionConfirmed:false`를 사용합니다. 없는 필드는 false나 null이 아닙니다. Claude 이름은 null일 수 있고 Codex `queueId`는 선택 필드입니다. 제출은 ACK를 증명하지 않습니다.
- Claude 세션 디렉터리가 없으면 빈 목록과 `status:ok`가 반환됩니다. 선택적 Codex 홈이 없으면 `absent`, 읽을 수 있는 DB와 오류가 모두 없으면 전체 상태가 `not_installed`입니다. 빈 목록이나 doctor 완료는 전송 권한을 부여하지 않습니다.
- 반복 `--host`는 요청 순서대로 배열을 반환합니다. 호스트별 실행 단계의 실패는 종료코드 1로 집계하지만, 실행 전 명령 전체 거부(호스트 중복이나 빈 메시지 등)는 배열 출력에서도 종료코드 2를 유지합니다. 공개 0.3.2는 SSH 종료 255나 시간 초과 후 완전한 응답의 근거도 잃을 수 있습니다. 0.3.3은 요청에 맞는 완전한 사실을 보존하며 로컬 종료코드 1과 `sshTransport`를 반환합니다. 불완전하거나 잘못된 근거는 unknown으로 남습니다. unknown이면 자동 재전송하지 않습니다.
- 0.2.0에 도입된 기본 doctor는 Codex를 실행하거나 inbox에 제출하지 않습니다. 0.3.0부터 명시적 `--check-return-route`는 사용할 수 있는 비로컬 대상에 한해 제한된 역방향 SSH 무동작 명령을 실행합니다. 자기 경로는 SSH 없이 `verified`, `transport:local`, `self_route_normalized`를 반환하며, 호스트가 없으면 접속 확인 전에 실패합니다. `--check-reply-to`는 지원하지 않습니다. verified는 로컬 경로 정규화 또는 한 번의 SSH 무동작 명령 성공을 의미하며, ACK 인증이나 일반적인 역방향 접근 보장이 아닙니다.
- 같은 기기의 Reply-To를 로컬로 바꾸려면 명시된 OS 사용자가 일치하고 정확한 로컬 이름으로 확인되며 명시적 SSH 옵션이 없어야 합니다. 발신자 근거가 충돌하면 신원을 생략하고, Claude 이름을 사용할 수 없으면 PID를 사용합니다.
- npm, Python, 원격 호스트, 스킬은 각각 별도로 관리합니다. TS는 자체·원격 업데이트를 제공하지 않습니다. 알림은 기본 꺼짐이며 비활성화 설정이 우선합니다. 명시적 `update --check`는 레지스트리를 조회합니다. 공개 TS 0.3.5는 공개 스킬 `0.2.1`과 기존 `0.1.0`·`0.2.0`의 정확한 프로필을 허용하며, 공개 TS 0.3.2·0.3.3·0.3.4는 `0.2.1`을 거부합니다. 설치 절에는 별도로 공개된 스킬 소스를 고정했습니다.
- Windows 검증은 공개 0.3.1, Windows 10 x64, 관리자 계정, PowerShell 5.1, Node 24.16.0에서 수행했습니다. 오프라인 설치, 래퍼·네이티브 잠금, 운영자의 doctor·없는 대상 dry-run과 로컬 fixture 31개가 검증됐습니다. Node 22는 버전 표시·네이티브 잠금 확인만 수행했습니다. 비관리자, 다른 아키텍처, F6 런타임 검사, 이전 Linux 실험의 최신 규칙 검증은 남아 있습니다. 이는 0.3.2 실기 ACK나 배포 도우미 검증이 아닙니다.

[마이그레이션 상세](../PARITY.md#ordinary-cli-migration-notes--117)와 [Windows 검증 기록](../VALIDATION.md#windows-ssh-destination-f5--2026-10-07-kst)을 참고하세요. 위 날짜별 마이그레이션 비교는 당시 공개 버전을 기준으로 합니다. 0.4.0 소스의 개발 비교 기준은 Python 1.1.0이며, 공개 npm 0.3.3의 기존 1.0.2 표시는 바뀌지 않습니다. Python 1.1.0에는 실험적인 로컬 Claude 수신 확인 전용 ACK 경로가 있습니다. 이것이 TS 구현의 자동 ACK·원래 발신자의 SSH 수신 확인 수집기·Windows handoff 지원을 뜻하지는 않습니다. 어느 기준도 종단 간 소비를 보장하지 않으며 Side Session은 실험 범위입니다. Relay/MCP는 이 비교에서 제외합니다.


[0.4.0 handoff 설계와 구현 범위](../PARITY.md#handoff-v1-design-candidate--69)

## 개발·검증

```sh
npm ci --ignore-scripts
npm run build
node scripts/check-repository.mjs
SESSION_PEER_PYTHON_ROOT=/path/to/python-reference npm test
npm run test:package
npm audit
```

Python은 개발 시 동작을 대조하는 기준 구현입니다(v1.1.0 커밋
`8ca77cf31254c8287a2593fe484bb30a7dba2727`). 런타임 의존성이 아닙니다.
검증 범위는 일반 목록·탐색 결과이며, 전체 전송·handoff 상호운용성을 입증하지 않습니다. POSIX 계약 테스트에는
C 컴파일러와 lsof도 필요합니다. CI(지속적 통합)는 세 OS에서 Node 22/24를 사용합니다.
macOS/Linux는 고정된 참조 기준으로 전체 계약·패키지 검사를 실행하고, Windows는
x64에서 빌드·타입 검사, 네이티브 Claude 받은 메시지함·잠금 점유/해제, writer 소유권·재검증
경합, CLI 큐 결과, 격리된 가짜 엔드포인트를 통한 PowerShell/.cmd SSH 프레이밍,
패키지 설치·네이티브 로드·삭제와 취약점 검사(audit)를 확인합니다. 이는 fixture(테스트용 고정 데이터·환경)
검사이며 Windows에서 POSIX(유닉스 계열 운영체제 표준)/Python 참조 스위트를 실행한다는 뜻은 아닙니다.
Windows x64/Node 24에서 실제 TUI로 확인한 ACK는 별도의 일회성 증거입니다. 임시 SQLite·Unix
받은 메시지함·실제 잠금 fixture 검사와 [VALIDATION.md](../VALIDATION.md)의 실제 TUI 증거는
구분합니다. fixture 통과는 ACK가 아닙니다. 패키지 내용·반복 빌드 해시·
새 환경 설치·삭제도 검사합니다. 네이티브 의존성에는 설치 스크립트가 있지만 검증한 사전
빌드 경로는 `--ignore-scripts`를 사용합니다. SQLite를 읽기 전용으로 열어도 WAL(미리 쓰기
로그)의 공유 메모리 관리에 참여할 수 있습니다. 별도 스냅샷에서 읽는 방식은 아닙니다.

[CONTRIBUTING.md](../CONTRIBUTING.md), [RELEASING.md](../RELEASING.md),
[SECURITY.md](../SECURITY.md)를 참고하세요. 이후 릴리스 발행도 수동으로 진행하며 별도
승인이 필요합니다. [MIT 라이선스](../LICENSE)를 따릅니다.

<a id="package-release"></a>
## npm 릴리스

아래 레지스트리 조회로 0.7.1의 현재 제공 여부와 npm 태그를 확인하세요. 날짜가 기록된 준비 근거는 이후 발행 결과를 입증하지 않습니다.

0.3.2는 2026-10-07 KST에, 0.3.1은 2026-10-04 KST에 공개·검증했습니다.
[0.3.2 공개 기록](../VALIDATION.md#public-032--2026-10-07-kst)과
[0.3.1 공개 기록](../VALIDATION.md#public-031--2026-10-04-kst)을 참고하세요.
이전 버전인 0.2.1과 0.2.0도 각각 2026-09-29 KST와 2026-09-28 KST에
공개·검증했습니다. [0.2.1 공개 기록](../VALIDATION.md#public-021--2026-09-29-kst)과
[0.2.0 공개 기록](../VALIDATION.md#public-020--2026-09-28-kst)에서 확인할 수 있습니다.
설치 전에는 정확한 버전과 현재 npm 태그를 확인하세요.

```sh
npm view session-peer@0.7.1 version dist.integrity
npm view session-peer dist-tags
```

변경할 수 없는 0.1.0 아카이브에는 발행 전 README 문구가 남아 있습니다. 이 아카이브는
기능을 버전별로 구분해 설명하며, 날짜별 발행 기록은
[0.1.0 공개 기록](../VALIDATION.md#public-010--2026-09-27-kst)에 있습니다.
릴리스 워크플로는 Trusted Publisher의 OpenID Connect(OIDC) 방식으로 사전 업로드(staging)를 진행하고,
메인테이너의 별도 2단계 인증(2FA) 승인을 받습니다. 사전 업로드만으로는 공개 릴리스가 되지 않습니다.
[RELEASING.md](../RELEASING.md)를 참고하세요.

<a id="related-project"></a>
## 관련 프로젝트

Python 구현인 [session-peer](https://github.com/abruption/session-peer)는 별도로
유지·배포합니다. 선택 기능과 설치법(예: `pipx install session-peer`)은 해당 저장소에서
확인하세요. Python CLI와 이 TypeScript CLI는 서로 다른 구현이지만 명령 이름은 모두
`session-peer`이므로, 위 PATH 안내에 따라 사용할 구현을 선택하세요. 이 클라이언트는
Python 패키지에 의존하지 않으며 모든 기능과 플래그가 서로 호환된다고 보장하지 않습니다.

<a id="read-only-diagnostics-in-020"></a>
### 0.2.0 읽기 전용 진단

```sh
session-peer doctor --json
session-peer doctor --agent codex --codex-home /absolute/home --json
session-peer doctor --host user@host --json
```

공개 npm 0.1.0에는 없는 소스 기능입니다. 진단 성공(`ok:true`, 종료 코드 0)과
에이전트 준비 상태(`ready`, 에이전트·홈별 결과)는 별개입니다. 범위를 제한해 메타데이터와
실행 파일 경로만 검사하며 Codex를 실행하거나 받은 메시지함에
연결하거나 writer 잠금을 획득하거나 메시지를 제출하지 않습니다. Windows에서 받은
메시지함이 준비됐다는 표시는 실행 중인 프로세스가 파이프(named pipe)를 알렸다는 뜻일
뿐, 파이프가 실제로 존재하거나 연결을 받아들인다는 보장은 아닙니다. `capabilities`는
wake/wait/ACK와 소비
확인을 미지원으로 표시합니다. 선택적 TS 스킬 메타데이터 검사도 설치를 하지 않습니다.
[진단 경계](../PARITY.md#source-read-only-doctor--18--020)를 참고하세요. SSH를 사용할 때는
양쪽에 같은 버전의 TypeScript 클라이언트를 설치해야 합니다.
<a id="update-checks-and-notices-030-22"></a>

### 업데이트 확인과 알림 (0.3.0, #22)

```sh
session-peer update --check --json
session-peer update --check --channel preview --output-format text
```

0.3.0에서 추가된 명령이며 0.2.1 이하에는 없습니다. `update --check`는 `session-peer`의 npm
배포 태그(dist-tag)를 한 번 요청합니다(제한 시간 3초, 재시도 없음). 응답에 `current`,
`latest`, `channel`(기본 `latest`, 또는 `preview`), `source: "npm_registry"`,
`status`(`update_available`,
`up_to_date`, `ahead`), `managedBy`, `updateCommand`, `guidance`를 보고합니다.
`updateCommand`는 실행 중인 CLI 경로로 설치 주체를 확인할 수 있을 때 사용자에게 안내합니다.
해당하는 경우는
자체 `session-peer` 실행기가 이 패키지를 가리키는 npm 전역 prefix(기본, Homebrew, nvm,
nvm-windows, fnm. 예: `npm install --global --ignore-scripts session-peer@0.7.1`),
매니페스트에 `session-peer`가 선언된 pnpm·Yarn·Bun 전역 저장소, Volta, npx 캐시입니다.
프로젝트 설치(`npm_project`, `pnpm_project`), 소스 체크아웃(`source`), 그 밖의
경우(`unknown`)에는 `updateCommand: null`과 `guidance` 문장만 돌려주므로, 관련 없는 현재
디렉터리를 변경하는 명령을 안내하지 않습니다. 업데이트는 사용자가 안내된 npm 명령을
직접 실행해야 합니다. 이 기능은 npm 버전만 보고하며 Python `session-peer`
릴리스는 별개의 버전 흐름이라 비교하지 않습니다. 레지스트리 실패는 종료 코드 1과
`registry_timeout`, `registry_unreachable`, `registry_http_error`,
`registry_response_invalid`, `dist_tag_missing` 중 하나로 보고하며 응답 본문은 출력하지
않습니다.

`--check` 없는 `update`는 아무것도 바꾸지 않습니다. `self_update_unsupported`(종료 코드
2)로 거부하고 `managedBy`, `updateCommand`, `guidance`, `checkCommand`를 돌려줍니다.
`update` 자체는 로컬 전용이라 `--host`를 거부하고 SSH를 통해 전달된 원격 요청도
거부합니다. 원격 호스트, Python 설치, 별도로 관리되는 `session-peer-ts` 스킬은 갱신하지 않습니다. 결과에는
로컬 TS 스킬 메타데이터(`skills`, `doctor`와 같은 계약)와 `skillsManagedBy: "separate"`가
포함됩니다.

`list`, `send`, `doctor`의 캐시 기반 알림은 **기본적으로 꺼져 있습니다**. 이 CLI는 주로
에이전트와 스크립트가 실행하므로 요청하지 않은 네트워크 호출을 하지 않아야 하기
때문입니다. `SESSION_PEER_UPDATE_NOTICE=1`로 켜면, 24시간 이내의 캐시가 더 새로운 npm
안정 버전을 가리킬 때 JSON 결과에 `clientUpdate` 객체를 추가하고 텍스트 출력에서는
stderr에 한 줄을 씁니다. 캐시가 없거나 잘못됐거나 만료되면 분리된 갱신 프로세스를 하나
시작하며 명령 결과와 종료 코드를 지연시키거나 바꾸지 않습니다. 갱신에 실패하면 다음
시도까지 1시간 동안 대기합니다. 캐시 쓰기는 한 번에 하나만 허용하며(single-flight), 안전을
확인할 수 없으면 기록하지 않습니다(fail closed). 백그라운드 갱신이든 명시적 확인이든
모든 쓰기는 `npm-update.lock`을 보유한 동안에만, 더 오래된 기록 위에만
이뤄집니다. 자신이 만들지 않은 잠금을 인계받거나 지우는 일은 없습니다. 갱신이 비정상 종료하거나 I/O 오류로 잠금을
해제하지 못해 잠금이 남으면 백그라운드 갱신은 멈추고 `update --check`는
`cache: "skipped_stale_lock"`을 보고합니다. 실행 중인 session-peer 프로세스가 없을 때
`npm-update.lock`을 직접 삭제하세요.

`--no-update-notice`와 `SESSION_PEER_NO_UPDATE_NOTICE=1`은 이 백그라운드 알림과 갱신을
억제합니다. 명시적인 `update --check`는 사용자가 의도한 요청이므로 항상 레지스트리에
접속하며, `latest` 채널에서는 잠금이 비어 있을 때 캐시를 씁니다(`cache`는 `written`,
`skipped_locked`, `skipped_stale_lock`, `skipped_newer`, `failed` 중 하나). 알림은 로컬 클라이언트에 속합니다.
`--host`를 쓰면 클라이언트가 SSH로 받은 결과를 포함한 자신의 최상위 출력에
`clientUpdate`(또는 stderr 한 줄)를 추가합니다. `--host`를 반복해 JSON 배열이 나오면 배열과
각 요소의 형태를 그대로 유지하고 `clientUpdate`를 추가하지 않으며, 텍스트 출력에는 stderr 한
줄을 그대로 씁니다. 호스트 수와 관계없이 호출당 갱신은 최대 한 번입니다. 실패한 단일 호스트 결과(예: 거부된 SSH 사전
확인)에도 알림이 붙을 수 있지만, 구문 오류와 로컬 거부에는 붙지 않으며, 알림은 상태·종료 코드·
재시도 판단을 바꾸지 않습니다. 원격 호스트가 보낸 `clientUpdate`는 버립니다. `--stdio-request` 모드의 수신 측은
캐시를 읽거나 갱신하지 않으며 알림을 만들지 않습니다.

캐시 파일은 `SESSION_PEER_CACHE_DIR`(절대 경로)의 `npm-update.json`이며, 없으면
`$XDG_CACHE_HOME/session-peer`, `~/Library/Caches/session-peer`(macOS),
`~/.cache/session-peer`(Linux), `%LOCALAPPDATA%\session-peer\Cache`(Windows)를 씁니다.
0700 디렉터리에 0600 권한으로 원자적으로 기록하며 공개 버전 정보만 담습니다.
`SESSION_PEER_UPDATE_REGISTRY`로 미러를 지정할 수 있습니다(HTTPS 또는 loopback 전용
HTTP, 자격 증명 불가). npm 설정과 `.npmrc`는 읽지 않습니다.
[업데이트 경계](../PARITY.md#source-update-checks--22)를 참고하세요.

<a id="agent-skill-explicit-installation"></a>
## 에이전트 스킬: 명시적 설치

별도 `session-peer-ts` 스킬은 [스킬 0.2.1](https://github.com/abruption/session-peer-skill/releases/tag/session-peer-ts-v0.2.1)로 공개되었습니다. 스킬 버전은 npm 런타임과 독립적이며, 어느 한쪽을 설치해도 다른 쪽은 설치되지 않습니다. Python의 `session-peer` 스킬도 별도로 유지합니다.

[고정된 스킬 소스](https://github.com/abruption/session-peer-skill/tree/0f494cabd05901c03161dc91792dcf89f8e96631/session-peer-ts)를 검토한 뒤 에이전트와 설치 범위를 선택하세요.
아래 예시는 **Codex, 현재 프로젝트**를 선택합니다. 해당 프로젝트 디렉터리에서 실행하세요.
Claude Code는 `--agent claude-code`를 사용합니다. 사용자 범위는 add/list/remove 모두에
`--global`을 동일하게 추가하세요. 기존 `session-peer-ts` 사본을 교체하기 전에 로컬 수정 사항을
확인하세요. Codex의 `.agents/skills` 디렉터리는 이 경로를 탐색하는 다른 클라이언트와 공유됩니다.

공개 TS 0.3.5는 스킬 0.2.1의 정확한 프로필(`typescript`, 최소 `0.1.0`, 문서화된 기능 기준 `0.3.2`, `probe-help`)과 기존 0.1.0·0.2.0 프로필을 허용합니다. 공개 TS 0.3.2·0.3.3·0.3.4는 0.2.1 프로필을 거부하므로 이 스킬을 사용하기 전에 기존 설치 관리자로 런타임을 업데이트하세요. `verification:metadata_only`를 포함한 `compatible`은 제한된 메타데이터 검사 결과이며, 내용 인증·전송 허가·전달 또는 ACK의 근거가 아닙니다. 최소 버전은 기본 CLI 호환 하한이고, 전체 기능 기준은 문서가 다루는 공개 기능의 참조 버전입니다. 두 값 모두 doctor의 허용 기준은 아니며, 허용 여부는 검토된 유한 판정표를 따릅니다. 선택 기능은 실제 실행 파일의 version/help와 플랫폼·네이티브 도구 조건을 따로 확인해야 합니다. 런타임과 스킬은 각 관리자로 별도 업데이트하며 postinstall은 추가하지 않습니다. [유한 판정표와 읽기 제한](design/typescript-skill-compatibility.md)을 참고하세요.

```sh
npx -y skills@1.7.0 add https://github.com/abruption/session-peer-skill/tree/0f494cabd05901c03161dc91792dcf89f8e96631/session-peer-ts --skill session-peer-ts --agent codex --copy --yes
npx -y skills@1.7.0 list --agent codex --json
npx -y skills@1.7.0 remove session-peer-ts --agent codex --yes
```

고정 버전을 업데이트하려면 다른 정확한 커밋을 검토한 뒤 같은 에이전트와 범위로 `add`를 다시 실행합니다.
스킬 목록을 캐시하는 에이전트는 다시 시작하세요. 런타임과 스킬은 별도로 관리합니다.
npm `--ignore-scripts`로 설치해도 되며, 설치 후 Skills CLI를 호출하는 postinstall 스크립트는 없습니다.
이 스킬 설치는 Python 스킬을 덮어쓰거나 런타임을 설치하지 않습니다.
[호환성과 검증](../PARITY.md#source-ts-skill-guidance--25--020)을 참고하세요.

<a id="optional-sp-shorthand"></a>
## 선택적 sp 단축 이름

선택적 `sp` 단축 이름은 0.3.0 이상에 포함되며(0.2.1 이하에는 없음) 자동으로 켜지지 않습니다.
[명시적 활성화와 이름 충돌 안내(영문)](shorthand.md)를 참고하세요.

<a id="unreleased-handoff"></a>

## 비공개 handoff와 전송 관측 (0.4.0)

0.4.0에는 opt-in private POSIX handoff ledger가 포함됩니다. 필수 증거 채널이 `unsupported`이면 제출 전에 거부합니다. best-effort 전송에서도 지원되지 않는 증거로는 ACK를 확인할 수 없습니다. 자동 수신 확인 연결 설정, Windows ledger 및 원래 발신자의 SSH 수신 확인 수집기는 미지원입니다. POSIX SSH opt-in은 명시적으로 초기화한 목적지 ledger에서 전송 없는 준비 단계로 대상·home·generation을 고정한 뒤 한 번만 전송합니다. [목적지 SSH 설명](api.md#unreleased-destination-side-ssh-handoff)을 참고하세요. 가짜 SSH fixture는 실제 네트워크 검증과 구분합니다.

[CLI 명세](api.md#unreleased-opt-in-handoff-cli--040-work)


native 전송 관찰은 macOS arm64의 정확한 Codex 0.160.1/0.162.1과 이미 생성된 메타데이터 저장소에 한정됩니다. 검증 근거가 보존된 전송은 별도 `handoff wait`로 native 상태를 읽기 전용으로 관찰할 수 있습니다. 이 작업은 비공개 ledger에 대기·종료 기록을 저장하며, native 전송을 반복하지 않습니다. 각 대기는 자신의 마감 시각으로만 판단하고 다른 대기와 기존 종료 결과를 보존합니다. 새로 만든 Codex 0.162.1·Claude Code 2.1.296 테스트 세션의 실기 근거와 합성 테스트는 구분합니다. queued/posted, 실제 주입, 턴 종료, 일반 응답은 수령 확인 ACK와 다릅니다. 자동 ACK와 Windows handoff는 미지원입니다.

[전달 관측 명세](api.md#unreleased-local-delivery-observation--72)

Linux·Windows의 native 주입 관측은 미지원입니다. 0.7.1 소스는 선택할 수 없는 Linux arm64 Codex 0.162.1 후보(고정된 업스트림 `aarch64-unknown-linux-musl` 실행 파일, 스키마, 주입 테스트 1회)를 기록하며 Linux 관측을 활성화하지 않습니다. Linux native 관측은 계속 미지원입니다. 지원되는 POSIX ledger에서는 운영자가 명시적으로 확인한 수령 사실을 `operator_confirmed`로 기록할 수 있지만, 자동 ACK 수집은 아닙니다. 0.4.0 범위는 검증된 macOS 관측과 명시적 운영자 확인입니다. Linux·Windows 관측과 receipt bootstrap은 각각 [#130](https://github.com/abruption/session-peer-ts/issues/130), [#131](https://github.com/abruption/session-peer-ts/issues/131), [#132](https://github.com/abruption/session-peer-ts/issues/132)에서 후속 작업으로 관리합니다.
