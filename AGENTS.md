# AGENTS.md — TARO / BMW Custom MGU (ID7)

> 적용 범위: `idrive7-apps` 저장소 전체. 신규 앱, 기존 앱, Runtime, 빌드, 테스트, 배포에 적용한다.
> 신규 앱·화면 구조 작업 전 [docs/APP_DEVELOPMENT.md](docs/APP_DEVELOPMENT.md), 차량 데이터 작업 전 [docs/INTERFACES.md](docs/INTERFACES.md)를 읽는다.
> 기준 환경: 2026-12-26. 아래 현황은 사용자 Mac에서 실행한 결과이며 실제 HU 호환성은 별도로 검증한다.

## 1. 가장 중요한 규칙

- **임의 판단·임의 작업 금지. 작업 전에 반드시 사용자에게 묻고 명시적인 승인을 받는다.** 작업 범위, 구현 방법, 기존 동작에 미치는 영향을 먼저 설명하고 답변을 기다린다. 사용자가 이미 명시적으로 승인한 범위 안에서만 진행한다.
- 질문이나 분석 요청을 수정 승인으로 해석하지 않는다. 특히 차량 제어 조건, 차단 로직, 기본값, 대체 동작을 임의로 추가·변경·제거하지 않는다. 작업 중 새로운 판단이나 범위 변경이 필요하면 즉시 멈추고 근거와 선택지를 제시한 뒤 사용자 승인을 받는다.
- **정상 작동이 확인된 코드가 있으면 우선 분석하고 최대한 참조하여 TARO 앱에 통합한다.** 검증된 처리 순서, 분기 조건, 응답 해석을 보존한다. TARO에 통합하면서 동작을 다르게 구현해야 한다면 차이와 이유를 먼저 설명하고 사용자 승인을 받는다.
- 이 프로젝트는 BMW iDrive 7(MGU)의 native OAP 앱 프로젝트다. **TARO 앱의 유일한 개발 저장소는 `~/source/mgu/idrive7-apps`이다.**
- 기존 App Kit, `app.json`, `main.js`, `kit/runtime`, RHMI, `kit/tools/build.py`, MGU Store 패키징을 유지한다.
- MGU, DKOMBI, HUD가 각각 필요한 앱도 하나의 소스와 하나의 도메인 상태를 유지한다. target 차이 때문에 앱을 복제하지 않는다.
- **에뮬레이터는 별도 저장소에서 독립 실행한다.** MGU는 BASE의 emulator, HUD와 Cluster는 BENCH의 기존 bench를 사용한다. 세 화면 동시 표시, 통합 Bench, 공통 simulator server 개발은 요구하지 않는다.
- BASE로 BENCH의 `kit/`, `bench/`, `shared/`, `tools/`를 통째로 이식하지 않는다. 앱 경로 연결 또는 검증된 staging 연결만 검토한다. 이미 있는 기능을 다시 개발하지 않는다.
- 기본 기능은 읽기 전용 차량 정보와 보조 표시다. 실차 쓰기, 차량 제어, 진단 변경, 실차 설치, 서비스 재시작, 펌웨어/코딩 변경은 별도 명시적 승인과 안전성 검토 없이는 실행하지 않는다.
- 미확인 API, enum, service ID, instance, 값의 단위, 신호 의미, 메서드 응답을 추측해 구현하지 않는다. UNKNOWN을 정상 상태로 표시하지 않는다.
- M 계열의 절제된 스포츠 HMI에 어울리는 독자적인 보조 UI를 만든다. native component 우선, 순정 UI의 안전 정보와 내비게이션을 보존하고 보호된 그래픽/폰트/로고 또는 화면의 픽셀 복제를 금지한다.
- 작은 변경으로 해결한다. 코드 주석과 문서는 최종 상태를 설명한다. 변경 이력은 Git에 남긴다. 라벨을 반복하는 UI 도움말을 추가하지 않는다.
- 한국어로 사용자에게 설명하되 코드 식별자, API, Git 메시지는 명확한 영어를 기본으로 한다.

## 2. 저장소 및 로컬 환경

| 별칭 | 로컬 경로 | origin (private) | upstream (공개 원본) | 책임 |
|---|---|---|---|---|
| BASE | `~/source/mgu/idrive7-apps` | `taro0617/idrive7-apps` | `cauliflowermossgrape/idrive7-apps` | 앱 소스·빌드·CID emulator |
| CLUSTER | `~/source/mgu/idrive-apps` | `taro0617/idrive-apps` | `robertnisipeanu/idrive-apps` | 실차 cluster-render 프로토콜·클라이언트 참고 |
| BENCH | `~/source/mgu/apps` | `taro0617/apps` | `bimmer-lab/apps` | DKOMBI·HUD 로컬 테스트 |
| LOCAL-REF | `~/source/bmw-mgu` | 없음/별도 확인 | 해당 없음 | 소유 차량 백업·구 개발 checkout·개인 자료 |

```text
~/source/
├── mgu/
│   ├── idrive7-apps/        # BASE · feature/drive-mode 개발 브랜치
│   │   ├── AGENTS.md
│   │   ├── apps/taro_<feature>/
│   │   ├── kit/runtime/
│   │   ├── kit/tools/
│   │   ├── docs/
│   │   ├── oap-sdk/        # 로컬 전용, Git 제외
│   │   └── dist/           # 로컬 전용, Git 제외
│   ├── idrive-apps/         # CLUSTER
│   └── apps/               # BENCH
│       ├── bench/
│       ├── shared/
│       └── apps/
└── bmw-mgu/                # 별도 reference/기존 작업
    ├── x_call@4.25.3.tgz
    ├── oap_12204.tar
    └── local-ref/x_call-4.25.3/
```

- 작업 시작 시 cwd, `git rev-parse --show-toplevel`, `git status --short`, branch, commit SHA, `git remote -v`를 확인한다. 위 경로/브랜치는 기준 환경이며 실제 checkout을 우선한다.
- BASE의 현재 개발 브랜치는 `feature/drive-mode`, CLUSTER/BENCH는 `main`을 기준으로 확인한다. 다른 feature branch 작업은 사용자 변경을 보존하며 진행한다.
- `origin`은 사용자 소유 private repository, `upstream`은 공개 원본이다. upstream은 조회·fetch·참고용이며 명시 승인 없이 push하지 않는다. 다른 저장소를 병합하거나 upstream sync/reset/force-push하지 않는다.
- 개발 머신: Mac Studio M2 Max / Apple Silicon / macOS. 로컬 Node.js v22.24.0 (nvm), Python 3.15.2가 사용자 환경에서 실행됨. 실제 HU Node 8.x(공개 사례 8.16.2)는 별도 확인한다.
- 로컬·USB·preview·공개 배포 및 이미지 생성, CID, BENCH의 개발 기준은 **Node.js 22 LTS**다. 차량의 Node 8.x 호환성은 별도로 관리한다. Homebrew Node 26의 dyld/llhttp 충돌을 피하도록 §5의 공통 경로 검사를 사용한다.
- 실차 후보: 2020 BMW X4 G02 Pre-LCI, xDrive, B46 계열, 8HP51, HU_MGU ID7 Lite, DKOMBI4 M View. HU 018 계열 및 정확한 I-step은 실차 기록으로 확인한다. F98 M 차량과 같은 기능·인터페이스가 있다고 가정하지 않는다.
- `~/source/bmw-mgu/taro`에 있는 레거시 TARO 작업은 참고 대상이다. 현재 BASE에 `taro_drive_mode`가 실제 존재하는지 확인하며 레거시 파일을 임의로 이식하지 않는다.

### 기준 환경에서 실제로 확인한 결과

| 검증 | 결과 |
|---|---|
| BASE `"$NODE_BIN" kit/tools/test_runtime.js` | runtime: all ok |
| BASE `python3 kit/tools/build.py redline` | Redline 2.2.9, `dist/redline@2.2.9.mgu`, 2206 KiB |
| BASE `"$NODE_BIN" kit/tools/emu.js redline` | 8077, renderer 연결 및 CID 화면 출력 |
| BENCH `"$NODE_BIN" bench/server.js` | 8078, 원본 HUD Widgets 화면 출력 |
| BENCH `"$NODE_BIN" bench/server.js cluster_themes` | 8078, 원본 Cluster Themes 화면 출력 |
| BASE Git 상태 | feature/drive-mode, clean; oap-sdk/ 및 dist/ ignore 확인 |
| TARO 신규 앱의 BENCH 호환 및 실차 테스트 | NOT RUN; 앱별 검증 필요 |

위 결과는 baseline의 성공 여부이며 모든 앱이나 실차 설치의 성공을 뜻하지 않는다.

## 3. 참조 프로젝트와 근거 확인

| 역할 | 공개 원본 | 조사 대상 |
|---|---|---|
| BASE | https://github.com/cauliflowermossgrape/idrive7-apps | apps/, kit/runtime, build.py, emu.js, hu-stub.js, README 앱/신호 문서 |
| CLUSTER | https://github.com/robertnisipeanu/idrive-apps | native/cluster-render, client, protocol, capability/target |
| BENCH | https://github.com/bimmer-lab/apps | bench/server.js, run-app.js, page.html, shared, Cluster Themes와 HUD Widgets |
| Sakura Cluster | https://github.com/romeoatoyandeveloper/sakura-cluster | `/Users/taro/source/bmw-mgu/local-ref/sakura-cluster/apps/drive_mode/` · 읽기 전용. FES 원시값·변형 구분, 일부 하이브리드 이름, 계기판 출력과 종료 처리 비교. [계약](docs/INTERFACES.md#sakura-drive-mode) · [개발 계획](docs/NATIVE_UI.md#drive-mode-plan) |
| IX | https://github.com/suhailpatel/id7-apps | template, 앱 생성, preview, Store 빌드, Node 호환 사례 |
| EVA | https://github.com/PenguinDukeYDAuto/idrive7-EVAHUD | BASE/BENCH/CLUSTER 사용 사례 |
| STORE | https://github.com/robertnisipeanu/mgu-store | Store 설치/업데이트, donor SDK, requires, release 규칙 |
| ITERIO | https://github.com/IterioDev/car-apps | Car Data, Seats, Comfort, overlay 인터페이스 후보 |
| SIGNALS | https://github.com/mlurker/bmw-idrive7-apps | 공개 HUD/차량 신호 분석 도구 |
| SIGNAL-UI | https://github.com/ALMSTRA/idv7lol | 렌더러/신호 아키텍처 참고 |

- 실제 checkout → 기존 앱 구현 → BASE runtime → CLUSTER 프로토콜 → BENCH 구현 → 실차 카탈로그/관측을 대조한다. 다른 공개 레퍼런스는 기능 발견에 활용한다.
- 신호·API의 구체적인 계약은 대상 HU의 카탈로그와 실제 raw 응답 또는 검증된 코드 등 독립된 근거를 교차확인한다. 동일 이름이 실제 지원을 의미하지 않는다.
- reference를 들여올 때 원본 URL, commit SHA, 경로, 변경 내용, 라이선스/SPDX/NOTICE를 앱 README 또는 provenance 문서로 기록한다.
- 공개 코드라 하더라도 파일별 라이선스를 확인한다. CLUSTER renderer 서비스는 GPL 계열, client 등 일부는 MPL-2.0, BENCH/BASE에도 별도 라이선스가 있다. MIT라는 루트 표시만으로 전체 파일을 단정하지 않는다.
- 권리 불명확한 BMW SDK·펌웨어·순정 이미지·상용 앱·폰트·보호된 리소스를 Git이나 Store에 포함하지 않는다.

## 4. 신규 앱 생성·구조

신규 앱 요청은 [docs/APP_DEVELOPMENT.md](docs/APP_DEVELOPMENT.md)를 함께 읽어 실제 앱 패턴을 확인한다.

```text
idrive7-apps/apps/taro_<feature>/
├── app.json          # 필수: 기존 BASE manifest schema
├── main.js           # 필수: native OAP entry/lifecycle
├── README.md         # 필수: 기능, target, 데이터, 빌드/테스트
├── icon.png          # Store 타일에 필요한 원본 디자인 아이콘
├── NOTICE            # 제3자 코드/asset 사용 시
├── signals.js        # 필요할 때만: raw adapter/decoder
├── state.js          # 필요할 때만: 도메인 상태
└── render.js         # 필요할 때만: target별 renderer
```

- Folder와 app.json.id는 `taro_<feature>`로 동일하게 관리한다. 소문자·숫자·underscore, 짧은 title, 고유 loggingId, Semantic Versioning. 신규 앱의 기본 초기 버전은 별도 요청 없으면 0.1.0.
- 이미 존재하는 앱의 ID/storage/loggingId를 임의 변경하지 않는다. 기능/target 차이만으로 `_v2`, `_hud`, `_cluster`, `_emu`, `_test` 사본을 만들지 않는다.
- 앱은 app.json과 main.js의 native OAP 패턴을 따른다. 작은 앱에서는 불필요한 service/adapter 파일이나 폴더 계층을 만들지 않는다.
- system UID, HU 설치 경로, RHMI generated IDs, catalog를 수동 생성하지 않고 기존 빌더·설치 도구가 결정하도록 한다.
- app.json은 권한, 화면·설정, version의 단일 원천이다. 기존 BASE app.json에서 실제로 지원하는 키/타입만 선언한다. BENCH 전용 `shared`, `config.target`를 BASE가 지원한다고 가정하지 않는다.
- main.js는 기존 `mgu.run`/lifecycle, ctx.signals, ctx.ui/renderer 패턴을 활용한다. renderer transport/clock/fixtures와 도메인 상태를 분리하고 동일 기능 로직을 유지한다.
- Node 8.x용 shipped JS는 해당 런타임 문법, CommonJS, 실제 지원 API에 맞춘다. optional chaining, nullish coalescing, ESM 전용 모듈 등 미지원 구문을 포함하지 않는다. Node 22는 개발 도구/테스트에 사용할 수 있다.
- 기존 테스트 구조(`kit/tools/test_*.js` 등)를 우선 사용한다. 신규 framework나 독립 generator, package manager, React/Next.js/Vite/Electron, 웹 대시보드 기반 OAP 재작성은 하지 않는다.
- 다른 앱에서도 실제로 사용하는 코드만 기존 공통 모듈에 포함할 수 있다. `shared/` 자동 복사 기능이 필요한 경우 먼저 현재 빌더의 packaging과 상대 경로를 확인하고 별도 변경으로 검토한다.

## 5. 빌드 및 SDK 계약

**기존 BASE 빌더가 유일한 실차·Store 빌드 기준이다.** 새 `build_local.py`, 독립 패키지 시스템, 전체 Runtime 교체를 만들지 않는다.

| 빌드 구분 | 목적 | SDK/산출물 |
|---|---|---|
| Offline preview | 개발 및 미리보기 | 공식 `--preview-only`, 설치 불가 |
| Local private build | 소유 차량용 검증 | BASE의 실제 로컬 donor SDK, private .mgu |
| Store source/catalog | MGU Store를 통한 설치 | SDK/firmware 제외; Store가 HU donor로 연결 |

```bash
cd ~/source/mgu/idrive7-apps
# nvm을 사용하는 셸에서 특정 22.x를 고정할 때
NODE_BIN="$(nvm which 22)" || exit 1
export NODE_BIN
python3 kit/tools/node22.py
"$NODE_BIN" --version
python3 --version
git check-ignore oap-sdk/ dist/

# 원본 baseline 및 앱 단위 빌드
"$NODE_BIN" kit/tools/test_runtime.js
python3 kit/tools/build.py redline
python3 kit/tools/build.py taro_drive_mode  # 앱이 존재할 때

# SDK 없이 검증하는 preview
python3 kit/tools/build.py --preview-only taro_drive_mode
# 실제 빌더/preview 옵션은 checkout에서 확인
```

- SDK는 사용자가 보유한 `x_call@4.25.3.tgz`를 로컬에서 풀고 공식 `kit/tools/extract_sdk.js`로 생성한 `oap-sdk/`를 사용한다. `oap_12204`는 비교·인터페이스 참고 후보이며 권한과 모듈 차이를 확인한다.
- `oap-sdk/`가 이미 있다면 덮어쓰거나 BENCH stub으로 대체하지 않는다. BASE SDK와 BENCH v0.0.0-bench-stub은 물리적으로 분리한다.
- 사용자 차량의 SDK/firmware-derived 자료, 빌드된 `javascript/app.js`, private 설치 패키지, 실차 로그와 식별 데이터는 private Git이라도 커밋하지 않는다.
- BASE의 builder가 app.json → stage → RHMI/manifest → .mgu 등으로 생성하는 흐름, 상대 import 및 기존 localization/권한 처리를 보존한다.
- build.py/Runtime 변경은 신규 앱만으로 해결 불가능한 경우에 한하여 원인, 범위와 호환성 테스트를 먼저 제안한다. 공용 변경은 대표 기존 앱을 회귀 테스트한다.
- 실제 Store 배포는 현재 checkout의 `mgu-repo.json`, package catalog, requires 및 installable schema로 확인한다. source-discovery 규칙을 확인하고 wildcard에 개발용 항목/심볼릭 링크가 노출되지 않게 한다.
- 실차 배포는 SDK-free package + HU donor 방식 등 현재 Store 계약을 우선한다. 로컬 preview·벤치용 산출물은 절대 차량에 설치하지 않는다.

### Node 22 실행 경로

- `kit/tools/node22.py`는 명시한 `NODE_BIN` → `$NVM_DIR/versions/node`(기본 `~/.nvm/versions/node`)의 최신 정식 v22.x → PATH 순으로 찾는다. 명시한 값은 실행 가능한 절대 경로여야 한다. 선택한 실행 파일의 `--version`이 v22.x.y인지 검사하고 경로와 버전을 stderr에 기록한다. 잘못된 경로, 다른 major, dyld 실패는 빌드를 중단한다. 자동 선택으로 돌아갈 때는 `unset NODE_BIN`을 사용한다.
- nvm이 없는 셸과 CI에서는 `export NODE_BIN=/absolute/path/to/node`로 설치한 Node 22를 지정한다. 자동 검색 결과를 셸에서 쓰려면 `NODE_BIN="$(python3 kit/tools/node22.py)" || exit 1` 실행 후 `export NODE_BIN`을 사용한다. 시스템 링크와 전역 Node 설정은 변경하지 않는다.
- BASE의 이미지 도구와 빌더는 검증된 절대 경로를 인수 배열로 넘긴다. WebP 인코더와 디코더는 기존 libwebp를 사용한다. CID·BENCH 실행 스크립트는 하위 도구의 PATH 앞에 같은 bin 디렉터리를 두고 BENCH는 서버와 앱의 BENCH_NODE를 일치시킨다. 새 셸에서는 설정을 다시 확인한다.
- 루트에서 `./build.sh`는 로컬·USB, `./build_release.sh`는 공개 빌드다. `./mgu_run.sh`는 CID 8077, `./hud_run.sh`는 HUD 8079, `./cluster_run.sh`는 계기판 8078이다. BENCH 포트가 이미 사용 중이면 `BENCH_PORT=18079 ./hud_run.sh`처럼 해당 실행만 변경한다.

### 5.1 taro_drive_mode 공개 패키지와 GitHub Releases

저장소 루트에서 Python 3, Node 22, libwebp의 `cwebp`와 `dwebp`를 사용한다. 로컬·USB 빌드와 공개 빌드는 출력 파일명이 같을 수 있어 경로 전체를 확인한다.

```bash
# 로컬·USB 전용. 개인 SDK 포함
python3 kit/tools/build.py taro_drive_mode

# GitHub Releases 전용. SDK 없이 실행
python3 kit/tools/build_release.py
NODE_BIN="$(python3 kit/tools/node22.py)" || exit 1
version=$("$NODE_BIN" -p "require('./apps/taro_drive_mode/app.json').version")
asset="dist/release/taro_drive_mode@${version}.tgz"
python3 kit/tools/build_release.py --verify "$asset"
python3 kit/tools/test_release.py
```

- 공개 빌더는 임시 작업 공간에서 BASE의 RHMI, 이미지 변환, npm 포장을 재사용한다. 차량별 카탈로그와 SDK를 읽지 않는다. Store의 `tools/oap_link.js`가 차량에서 SDK를 만들도록 `javascript/kit/mgu.js`의 외부 `require('oap-sdk')`를 유지한다. [Store 배포 계약](https://github.com/robertnisipeanu/mgu-store/blob/8ce0caf70da1b34b8d794b99980497245caf7d90/docs/PUBLISHING.md#1-releases)
- 공개 입력은 검토한 앱 모듈, 직접 제작한 타일, Kit와 라이선스, 생성한 RHMI 및 문자형 계기판 그래픽으로 제한한다. `kit/tools/release_icons.js`가 C/E/S/SI/S+를 임시 WebP로 그린다. 기존 51×49 RGBA8 변환과 pack 경로를 사용한다. 로컬 assets/, 캐시, BMW 순정 그래픽·폰트·원본 앱과 차량 추출 자료는 업로드 대상에서 제외한다.
- 검증기는 완성된 tgz에서 node_modules, 번들 표식, 외부 SDK import, ID7 메타데이터, 전체 파일 경로 및 SHA-256을 검사한다. 검증 성공 시에만 dist/release/ 파일을 교체한다. 실패 시 이전 파일이 남을 수 있으므로 업로드를 중단한다.
- 다음 버전의 app.json, 앱 코드, Kit 또는 리소스가 바뀌면 `python3 kit/tools/build_release.py --review`로 변경 파일과 해시를 확인한다. JS에 SDK가 삽입되지 않았는지 소스와 생성 경로를 대조하고 이미지·폰트·제3자 코드의 배포 권리와 고지를 검토한 뒤 승인한 항목만 `kit/tools/taro_drive_mode.release.json`에 수동 반영한다. 해시 목록 자동 갱신은 금지한다. 바이너리 해시가 달라지면 libwebp와 zlib 버전도 확인한다.

**배포 절차**

1. 새 버전과 대상 커밋을 확정한다. 회귀 테스트, 승인된 정차 실차 검증, 의존 서비스 호환성 및 공개 권리 검토를 마치고 별도 배포 승인을 받는다.
2. 소스 자동 압축본까지 공개 가능한 GitHub 저장소를 선택한다. 별도 배포 저장소를 사용하면 프로젝트의 비공개 이력 노출을 피할 수 있다. Store가 Releases를 조회하는지 확인한다. 기존 catalog가 있으면 해당 저장소의 게시 규칙을 먼저 확인한다.
3. GitHub Releases에서 앱별 새 태그(예시 `taro_drive_mode-v0.1.4`)로 Draft를 만들고 위에서 검증한 `$asset` 한 개만 첨부한다. dist/ 전체 선택, 와일드카드, 로컬 tgz, mgu, SDK, report 업로드를 금지한다.
4. Draft에서 내려받은 파일을 동일한 이름으로 별도 폴더에 저장한다. `--verify <경로>`를 다시 실행하고 공개 빌드가 출력한 SHA-256과 대조한다. 버전·ID7·필요한 renderer·검증 범위를 릴리스 노트에 기재한다.
5. 승인 범위 내에서 정식 Release로 게시한다. Store는 draft와 prerelease를 제외한다. MGU Store에서 해당 GitHub 저장소의 앱 ID, 버전, 대상과 표시 정보를 확인한다. 차량 설치와 업데이트는 §10을 따른다.

## 6. 화면별 독립 에뮬레이터 정책

### 6.1 MGU(CID) — BASE에서 실행

```bash
cd ~/source/mgu/idrive7-apps
NODE_BIN="$(python3 kit/tools/node22.py)" || exit 1
export NODE_BIN
"$NODE_BIN" kit/tools/emu.js redline
# 자신의 앱이 생성된 후:
"$NODE_BIN" kit/tools/emu.js taro_drive_mode
# http://localhost:8077
```

- native OAP 화면, settings, input, iDrive knob/touch, Home/Back, 앱 lifecycle과 mgu-render 출력 검증에 사용한다.
- stock BMW HMI 전체 메뉴/팝업, 모든 SOME/IP RPC/UDS 응답, 실차 timing/GPU/펌웨어 동작을 재현하는 완전한 차량 에뮬레이터가 아니다.
- 앱이 CID 화면을 제공하지 않으면 해당 화면 테스트를 N/A로 보고한다.

### 6.2 HUD와 DKOMBI — BENCH에서 각각 실행

```bash
cd ~/source/mgu/idrive7-apps
NODE_BIN="$(python3 kit/tools/node22.py)" || exit 1
export NODE_BIN BENCH_NODE="$NODE_BIN"
export PATH="${NODE_BIN%/*}:$PATH"
cd ../apps

# HUD: 원본 앱 기준
"$NODE_BIN" bench/server.js
# 기본 http://localhost:8078

# 위 서버를 종료한 뒤 계기판:
"$NODE_BIN" bench/server.js cluster_themes
# 기본 http://localhost:8078
```

Drive Mode는 BASE 루트의 전용 실행 스크립트를 우선한다. 별도 차량용 Node 8 호환성 시험은 BENCH 원본의 지원 아키텍처와 옵션을 확인한다.

### 6.3 TARO 앱의 경로 연결 — 소스 복제 금지

- 먼저 BASE에서 신규 앱을 작성하고 **BASE build 및 해당 화면 단위 테스트를 통과**시킨다.
- BENCH의 `APP_ID`는 앱 ID이고, `APP_DIR`은 BENCH 루트의 `apps/<id>`다. 임의의 절대 경로를 전달하면 자동 연결된다고 가정하지 않는다.
- 필요할 때만 BENCH checkout에서 BASE 앱 폴더에 대한 로컬 심볼릭 링크를 생성한다. 링크는 BENCH의 Git/Store source에서 제외한다. 경로·ID 충돌, 실제 링크 대상, 빌더의 symlink 처리와 필요한 imports를 확인한다.
- 이 연결은 아직 TARO 신규 앱에 대해 검증되지 않았다. 예시 명령과 예외 처리는 docs/APP_DEVELOPMENT.md §8.2에 있다.
- 기본 BENCH는 자체 build.py, kit, HU stub, fake cluster-render를 사용한다. 하나의 소스라도 BASE의 빌드 결과와 BENCH의 실행은 다르다. 화면 검증을 위해 사용하며 제품 패키지는 BASE에서만 빌드한다.
- BENCH의 app manifest, settings schema, renderer socket, fake state와 BASE Runtime의 차이가 있으면 먼저 진단 로그와 양쪽 API를 확인한다. 테스트 어댑터나 BASE staging을 받는 작은 경로 옵션이 필요할 경우 **BENCH 안에서만** 변경을 제안한다. 앱 소스와 제품 빌더를 검증 도구에 맞춰 왜곡하지 않는다.
- BASE에 bench/shared/tools를 복사하거나 두 App Kit를 병합하지 않는다. 별도의 3화면 동기화 서버, 공통 빌더 또는 새 에뮬레이터를 구성하지 않는다.
- 포트/IPC/staging이 충돌하지 않게 한 화면씩 실행한다. 불가피하게 동시 실행하면 문서화된 별도 포트/소켓/출력 설정을 확인한다.
- 동일 raw fixture와 expected normalized state를 이용해 각 화면이 같은 정보 의미를 표시하는지 검증한다. 실시간 동기 실행은 완료 조건이 아니다.

### 6.4 CLUSTER의 역할

CLUSTER는 실제 DKOMBI/HUD 출력에 사용하는 cluster-render 구현과 프로토콜의 기준이다. 독립 브라우저 emulator로 간주하지 않는다. renderer 서비스 변경은 일반 앱 개발 범위에 포함하지 않는다. 대상 capability·버전 및 Store dependency를 확인하고, 고객 차량에서 임의 scene 교체나 안전 경고 가림을 하지 않는다.

## 7. SOME/IP 인터페이스 및 데이터 계약

상세 후보·응답 계약·검증 상태 양식은 [docs/INTERFACES.md](docs/INTERFACES.md)에 있다.

- 자체 HU 카탈로그, oap_12204의 로컬 백업 someipInterfaces, 실제 raw 이벤트/응답을 우선한다. 공개 앱의 선언/decoder는 교차 확인용이다. 파일 존재와 실제 G02 수신을 구분한다.
- `app.json.signals`에서 최소 필드만 선언한다. r=getter, s=notifier, w=setter(기본 금지). 실제 flags/instance/method/broadcast schema 및 getter/event ID를 확인한다.
- 요청, 응답, notifier, broadcast, UDS, renderer IPC를 구분한다. method ACK와 실제 차량 상태 변경을 혼동하지 않는다.
- 신규 인터페이스마다 interface/field, instance/version, service ID, request/response/event schema, raw type/sample, normalized unit, enum mapping, invalid sentinel, timeout, evidence(commit/catalog/device), 검증 상태를 기록한다.
- 데이터 흐름: raw → 검증 → decoder(단위·enum) → timestamped state → view model → target renderer. 기존 ctx.signals/car.js가 변환했다면 중복 변환하지 않는다.
- FES drive mode, actual gear, M Setup, M1/M2, DL은 서로 다른 상태다. BASE 소스의 읽기 계약은 `de.bmw.infotainment.drivingexcitement.FES` → `statusFESVehicleDynamicSwitchHMI` → `actualValueModeDrivingExperience`, instance `1`, access `rs`다. [docs/INTERFACES.md §3.1](docs/INTERFACES.md)의 코드·모의 enum과 G02 실차 검증 단계를 구분한다.
- M1/M2·DL(D1~D3/S1~S3)·배기 상태는 대상 차량의 확인되지 않은 값으로 표시하거나 추정하지 않는다. Sport+와 패들 입력을 DL로 대체하지 않는다.
- valid/unknown/stale/disconnected/unsupported를 구분한다. unknown을 Comfort, 0, D1 등의 정상값으로 변환하지 않는다. 유효하지 않은 자체 overlay는 숨기거나 해제한다.
- TTL은 신호 갱신 특성에 따라 정한다. 레거시 Drive Mode의 6초 정책은 초기 후보이며 event-on-change 신호의 건강 상태와 별도 검증한다.
- 앱 종료·OFF·disconnect에서 timer, listener, socket, layer를 해제한다. 필요한 조회만 하고 차량 sleep을 방해하는 자원/폴링을 유지하지 않는다.
- Demo는 명시적 opt-in, 실차 기본 OFF. fixture와 실차 history를 섞지 않고 demo fallback으로 장애를 숨기지 않는다.
- `kit/tools/check_signals.py`, `sigdoc.py` 등 실제 CLI를 확인해 카탈로그 검증한다. 카탈로그 부재 또는 raw 미수집은 NOT RUN/BLOCKED라고 보고한다.

### G02 MGU 카탈로그 우선 조사

- 차량 인터페이스 조사 시 [G02 조회 절차](docs/INTERFACES.md)를 먼저 적용한다. 원본은 `~/source/bmw-mgu/local-ref/oap/someip-interfaces.json`이다. 첫 실행·교체 후 `python3 kit/tools/taro_someip.py build`, 세션 시작 시 같은 도구의 `check`로 SHA256을 검증한다.
- 로컬 인덱스에서 find/type/refs로 후보를 좁힌 뒤 show로 필요한 필드·요청·응답·참조 타입만 확인한다. 전체 원본·인덱스·대량 결과를 대화로 보내지 않는다. 원본이 없으면 BLOCKED로 기록한다. 다른 HU의 서비스명, 필드, enum을 임의로 보충하지 않는다.
- 신규 기능은 Getter, Setter, Notifier와 eventgroups, instance, 버전, 유효성 계약을 확인한다. 초기 조회 및 구독 순서와 재접속을 함께 설계한다. 미수신을 기본 상태로 바꾸지 않는다. 처음에는 읽기만 검증한다. 제어는 대상 차량 지원·권한·별도 승인을 모두 확인한 뒤 구현한다.
- 실차 관측은 docs/INTERFACES.md에 수신 조건과 비식별 근거를 누적한다. CATALOG_CONFIRMED, REFERENCE_CONFIRMED, VEHICLE_CONFIRMED, UNVERIFIED를 기능·필드별로 구분한다. 원본과 someip-index.json, 순정 이미지·펌웨어는 로컬에만 두며 Git, 앱 리소스 및 배포 패키지에서 제외한다.

### 7.1 Drive Mode CHECK / G02 2020 ID7

- [진단 계약과 모의 주입](apps/taro_drive_mode/CHECK.md) 및 [수신 모델](apps/taro_drive_mode/gearbox.js)부터 확인한다. 메인 앱 원본에 CHECK 하위 화면만 추가했다. `de.bmw.powertrain.Powertrain` instance 1 `dataDisplayGearboxSecure: s`와 `de.bmw.infotainment.misc.MDrive` instance 1 `dataDisplayGearbox: s`, `controlDisplayMSystems: rs`를 각각 _optional로 둔다. 설치된 config에 getter가 있으면 초기 동기화에만 사용한다. setter·메서드·CAN 송신·진단 세션·차량 제어·강제 polling 금지.
- 제한된 참조는 `~/source/bmw-mgu/local-ref/` 아래 ambient-drive/native/dorin-ambient/profile.json:15–57, 같은 앱 driver.js 구독/fallback, ambient-drive/tests/ms-live-13.json 첫 40행, compatibility.test.js:12–32, verified-bindings.test.js:23–36, sakura-cluster/shared/hud.js:424–425,832–845, sakura-cluster/apps/drive_mode/app.json:76–80이다. 기존 oap/oap_12204/someipInterfaces는 서비스별 파일명과 ACL만 대조한다. 대규모 grep, minified JSON 통출력, firmware 전체 탐색 금지.
- 사용자 제공 G01 2020 ID7 44프레임의 예는 아래와 같다. 당시 dummy2는 D/S/M 전환에 따라 DUNKELSCHALTUNG, S_MINUS_PROGRAMM, M_MINUS_PROGRAMM을 보였고 dummy4는 D였다. dummy1과 기존 단수 표시는 분리한다. dummy3, 5–8 의미는 미확인이다. 1/2 프로그램은 MDrive 참고값이다. DL에 적용하지 않는다.

```json
{
  "cRC_DataDisplayGearbox": 34,
  "aLIV_DataDisplayGearbox": 14,
  "dummy1": "DUNKELSCHALTUNG",
  "dummy2": "DUNKELSCHALTUNG",
  "dummy3": "NICHT_BLINKEN",
  "dummy4": "D",
  "dummy5": "SIGNAL_UNGUELTIG",
  "dummy6": "SIGNAL_UNGUELTIG",
  "dummy7": "DUNKELSCHALTUNG",
  "dummy8": "SIGNAL_UNGUELTIG",
  "statusAvailabilityInterventionPowertrainGearbox": "SIGNAL_UNBEFUELLT",
  "gap1": 3,
  "displayProgramGearbox": "DUNKELSCHALTUNG",
  "displayDriveLogicGearbox": "SIGNAL_UNGUELTIG"
}
```

- 0x8007 및 0x8041은 참고 테스트의 후보다. SDK·설치 시 생성한 interface·실제 ACL·서비스 가용성·G02 이벤트를 각각 확인한다. 샘플, 소프트웨어 fixture, 참고 차량, 대상 G02에서의 수신 증거를 분리한다. G02 사용자 정차 관측에서 MAP 아이콘과 우측 BC·미디어·안내 동시 표시, HUD 위치 및 MD의 D/M 양쪽 _1, _2, _3이 확인되었다. PT는 No sample이다. 서비스 미지원으로 단정하지 않는다.
- DUNKELSCHALTUNG 단독으로 D 확정 금지. 미수신, 미지원, 무효, 오래된 값과 연결 오류를 구분하고 원시 타입과 센티널을 보존한다. FES·단수·기어박스 프로그램·DL 사이의 추론과 확인되지 않은 DL 1/2/3 상수 매핑을 금지한다.
- 진단 메모리는 최근 20회 변경까지 유지한다. CRC/Alive 제외, 통지 수와 변경 수를 구분한다. FREEZE는 표시만 고정하고 수신은 계속한다. 진단 화면은 초당 최대 2회 갱신하고 버튼은 즉시 반영한다. 사진용 데이터 파일 저장·전송 금지. CHECK를 닫을 때는 DETAIL과 공유하는 구독을 유지한다.

### 7.2 MAP 상세 위젯 0.1.13

- [입력 계약 및 시험 순서](apps/taro_drive_mode/DETAIL.md)를 읽는다. G02의 MD 변경 알림 _1/_2/_3만 DL 1/2/3이다. 원본 숫자를 순번으로 추정하지 않는다. DUNKELSCHALTUNG은 표시 생략이다. VI의 명시적 D, 위치 필드 생략 시 실단수 G1~G8 또는 주 표본 미수신 시 보조 전진 1~8단과 결합할 때만 D 프로그램을 표시한다. 보조 단수로 기어봉 위치를 만들지 않는다. M_MINUS_PROGRAMM은 M, S_MINUS_PROGRAMM은 S 후보다. P/R/N, 무효 및 미수신 시 단계는 숨긴다. PT의 1.5초 비교 정책을 MD에 적용하지 않는다.
- [subscription.js](apps/taro_drive_mode/subscription.js)에서 수신 등록 후 온라인 시 지원 getter를 읽는다. 최초 실패 뒤 최대 2회 재시도한다. 새 이벤트와 세션 변경은 이전 응답·재시도를 폐기한다. 알림 전용 필드는 첫 통지 전 미확인이다. 연결 중 변경형 상태는 나이로 폐기하지 않는다. 무효·서비스 단절·종료 시 현재 표시에 쓰지 않으며 복귀 시 새로 동기화한다. 상시 조회 금지.
- MAP 1088×480, 중심 (544,240), 주요 콘텐츠 기준 (286,72,504,368). COMPACT는 (309,411)부터 가로형 Engine을 배치한다. 옛 panel 설정은 보존만 한다. BC 보존을 위해 panel 획득·대체 출력 금지. HUD는 독립 처리한다.
- 상세 설정이 켜지고 순정 INACTIVE와 CarPlay·Android Auto false가 모두 확인되어야 DETAIL이다. 안내 시작·미확인·단절은 상세를 즉시 해제한다. 안내 중 자동 전환 OFF는 상세를 강제하지 않고 계기판 표시를 쉰다. COMPACT에서도 입력을 유지한다.
- [기어 렌더링 계약](apps/taro_drive_mode/GEAR.md)과 [그룹 배치](apps/taro_drive_mode/gear.js)를 확인한다. 사용자 G02에서 기존 텍스트 MAP과 BC·미디어 동시 표시를 확인했다. 기어 위치는 VehicleInformation, 프로그램과 DL은 MD를 우선한다. P/R/N에서는 기어 문자만 표시하고 단수와 DL을 숨긴다. 유효한 전진 위치와 MD 프로그램이 함께 있어야 D/M을 표시한다.
- app.json의 gearSprites는 로컬 PNG 원본을 읽어 빌드 때만 분할한다. 원본·gear.pack은 소유자 로컬 전용이다. GitHub나 공개 stage에 넣지 않는다. 동일 세션에서 이미 등록한 그림은 set으로 이동·숨김·불투명도만 수정한다. DL 3장은 아래에서 위 순으로 켠다. 같은 입력에서 전송 0회, 내비게이션 시작·종료와 렌더러 재접속 시 레이어 잔존 여부를 점검한다.
- 계기판 Gear Position의 10축은 -50..50px 정수다. 그룹은 하단 바도 옮긴다. 원점 정렬 뒤 개별 보정을 적용한다. 바와 DL 3장은 각각 고유 ref를 갖는다. 장식·시프트 라이트 확장 시 장치의 실제 레이어 상한과 경고 우선권을 다시 확인한다. 독립 MAP BENCH에서 노출·숨김을 따로 집계한다. 순정 BC·안내·경고 보존의 최종 판정은 정차 실차에서 한다.

- [하단 표시](apps/taro_drive_mode/drive_mode.js)는 MAP 하단 바 중심과 하단+13을 사용한다. 서스펜션 기준 엔진은 왼쪽 117px, 핸들은 오른쪽 123px, 개별 보정은 그룹 정렬 후 적용한다. Drive Mode Position 10축은 ±50px, 1px 단위로 각각 저장·초기화한다. 축소 그룹은 독립 보정한다.
- Engine만 유효한 FES에 따라 갱신한다. Suspension Sport, Steering Comfort는 고정 시안이다. 수신값으로 기록하지 않는다. 모드 PNG 18장은 로컬 전용이며 기존 gear.pack에 포함한다. MAP 최대 30 refs(표시 최대 13, 축소 5), HUD 별도 1장이다. 안내 전환과 연결 단절 시 잔존 표시를 검사한다.
- 일반 모드는 Engine → Suspension → Steering 순으로 블록 없이 표시한다. 축소 모드만 문구·단계를 같은 왼쪽에 맞춘다. [Gear Spacing](apps/taro_drive_mode/GEAR.md)에서 공통 자동 슬롯 12/6, DL 피치 기준값 2를 조정한다. 원본 Y=0/14/27 및 48px 폭을 기준으로 배율을 함께 적용한다. D/M 각각 실제 표시 경계로 가운데 및 하단을 맞춘 뒤 사용자 보정을 적용한다. 자동·수동 1~8단과 경로 전환에서 픽셀 경계를 검증한다.
- MAP BENCH는 ./cluster_map_run.sh로 시작한다. [로컬 주입기](kit/tools/bench_taro_gearbox.js)는 /signals로 원본 NAV·CP·AA를 주입한다. 화면 정책은 앱 route()에만 둔다. 실제 신호 코드에 임의 초기값 또는 테스트 플래그를 넣지 않는다. 일반 3열 간격은 129px, 아이콘·문구 기본 16px, 축소 86×8 블록 피치는 원본 알파 중첩을 피한 81px이다.
- [확정 기본값과 단수별 관측](report/2026-12-27_20-06-03/README.md). 기존의 유효한 저장값은 보존한다. 현재 키로 설치·개별 초기화·재시작을 검증한다. Panel (703,672)는 호환 저장값이다. 실제 MAP에 더하지 않는다. 자동 숫자는 42px 높이, 가장 넓은 4단(58px) 기준 슬롯 안에서 오른쪽 정렬한다. 수동은 D 기준 영역에 놓는다. 일반 3열 아이콘과 문구는 원본 PNG의 폭·높이를 그대로 쓰고 가시 영역을 정수 좌표로 정렬한다. 가로형 축소 위젯은 별도 크기를 쓴다.
- [프로그램 전환](report/2026-12-27_20-35-55/README.md)에서 Gear Number Y와 Drivelogic Y 기본값 -5를 확인한다. Gear Number는 자동 숫자, Gear Mode는 D와 수동 큰 숫자의 공통 위치다. manualDriveLogicGap 키는 저장 호환용으로만 둔다. 단수·프로그램으로 DL 좌표를 다시 계산하지 않는다. 새 PNG로 교체할 때 번호별 알파 중심과 슬롯 최대 폭을 다시 확인한다.

## 8. UI 및 렌더링 계약

- 신규 MGU UI 페이지 구현 전에 [docs/NATIVE_UI.md](docs/NATIVE_UI.md), 관련 upstream README·기술 문서와 실제 빌더·Runtime 구현을 반드시 확인한다. API와 데이터 구조는 근거를 확인하고 미확인은 UNKNOWN으로 기록한다.
- 메뉴와 설정은 Native RHMI 우선이다. 기존 native 컴포넌트로 구현 가능한 메뉴와 설정을 Custom Canvas로 다시 만들지 않는다.
- Ambient Drive와 LocalSend는 읽기 전용 Native UI 참조로 활용한다. 참조 앱의 확장 키를 BASE 지원으로 간주하지 않는다. 기존 BASE 빌더·Runtime과 화면별 독립 에뮬레이터 운영 방식을 유지한다.

- MGU native HMI 페이지를 추가하거나 수정하기 전 적용 가능한 RHMI 컴포넌트와 허용된 stock 앱의 동작, SDK의 지원 widget을 조사한다. UX 목적에 가장 적합한 native 목록·설정·선택·슬라이더·대화상자를 고른다.
- 모든 것을 label/button/Canvas로 만들지 않는다. 커스텀 계측/그래프/overlay에만 필요한 drawing API를 사용한다. 기존 navigation/focus/input/Back/Home을 유지한다.
- M 스타일의 간결함: 어두운 중립 또는 투명 배경, 읽기 쉬운 숫자, 일관된 정렬/폰트 역할, 절제된 스포츠 accent. 불필요한 카드/배지/그림자/라벨 설명을 금지한다.
- UI는 사용 가능한 정보를 한눈에 구분하게 한다. 화면 크기, 긴 문구, 한글 glyph, 단위, 양수/음수, invalid 상태, 낮/밤을 점검한다. 보호된 이미지/로고/폰트/순정 화면의 복제 및 무단 배포는 금지한다.
- HUD와 DKOMBI는 cluster-render client의 광고된 target/capability, viewport, layer/asset memory 제한을 적용한다. 공개 예시 panel 1920×720, map 1088×480, hud 800×480은 대상 차량 고정값이 아니다.
- CID는 mgu-render/RHMI, DKOMBI/HUD는 cluster-render를 사용한다. 서로 교체하지 않는다.
- HUD의 실제 가시 영역과 DKOMBI의 계기판 가림 영역은 BENCH car view 및 승인된 정차 실차 테스트로 확인한다. 영역 숫자를 G02 공통 사양으로 단정하지 않는다.
- 작은 투명 보조 overlay만 만들고 속도, 실제 기어, 안전벨트, Check Control, ADAS, 방향지시등, 경고, navigation 안내와 OEM 팝업을 가리지 않는다. 우선순위 충돌/오류 시 자체 layer를 해제한다.
- 불필요한 프레임 갱신, 큰 texture/PNG encode, frame당 I/O, polling, 무한 queue를 피한다. 저빈도 신호는 변경 시 갱신한다.
- 사용자 입력을 독점하거나 안전 display를 override하지 않는다. raw data와 view model을 분리하며 각 target에는 필요한 정보만 제공한다.

<a id="drive-mode-rendering"></a>
### Drive Mode · 좌표와 출력 규칙

[앱 설정](apps/taro_drive_mode/app.json)의 steps와 default가 조정값의 단일 기준이다. 타깃 좌상단이 (0,0)이며 아래 값은 사용자가 사진을 BENCH에 맞춰 정한 초기 추정치다. 해상도를 임의 환산하지 않는다. 두 토글 hud와 cluster의 기본 OFF 및 사용자 저장값을 보존한다.

| 타깃과 가시 영역 | MGU 설정 | 기본값 | 범위와 간격 |
|---|---|---:|---|
| DKOMBI map 1088×480 | MAP Icon | (309,411) | 51×49 고정 |
| HUD 가시 창 560×280 | Drive Mode Position X | 58 | -120–149, 1px |
| 순정선 왼쪽 끝 기준 | Drive Mode Position Y | 228 | -97–280, 1px |
| HUD Settings | HUD COMFORT Enable | ON | ON/OFF |
| HUD Settings | HUD Drive Mode Opacity (%) / HUD Drive Logic Opacity (%) | 100 | 0~100, 5% |
| 36×4 RGBA8 | HUD Drive Mode Preview | OFF | ECO, SPORT, SPORT PLUS, SPORT INDIVIDUAL, COMFORT |

- HUD_WINDOW 원점 (120,100)을 기준으로 상대 좌표를 저장한다. 음수는 창 바깥이므로 가시성을 확인한다.
- [Hud.x/y](apps/taro_drive_mode/hud.js)는 (120+X,100+Y−4)에 원본 이미지를 표시한다. 순정선은 차량이 그린다.
- [저장값 이관](apps/taro_drive_mode/layout.js)은 시작 시 0.1.3 절대 좌표인 hudX 150–200에서 120, hudY 300–350에서 100을 빼고 기존 키에 저장한다. 축마다 판정하며 새 범위와 겹치지 않아 재시작해도 중복 차감되지 않는다. 부분 이관·한 축 누락·잘못된 값·다른 설정 보존과 재시작을 시험한다. 새 규격이 과거 범위와 겹치게 되면 별도 데이터 버전을 도입한다.
- BENCH에서 기본 영역 [178,214)×[324,328)의 RGBA를 원본 PNG와 비교하고 1px 이동과 재접속을 검증한다.
- HUD 가시 창과 속도, RPM, 안내, 경고 영역을 정차 상태에서 확인한다. ambient 비독점 레이어를 유지한다.
- [mode.js](apps/taro_drive_mode/mode.js)가 FES raw를 해석한다. [panel.js](apps/taro_drive_mode/panel.js)는 확인된 Comfort 전체를 comfort, Eco 전체를 eco로 묶고 Sport, Sport+, Sport Individual을 sport, sport_plus, sport_individual로 구분한다. 확인된 PHEV 세부 모드만 포함한다. 원본 이름과 표시 이름을 보존한다. 확인되지 않은 계열, 무효·미수신에는 타일을 만들지 않는다.
- [hud.js](apps/taro_drive_mode/hud.js)는 assets/hud/drive_mode의 comfort, eco, sport, sport_plus, sport_individual 전용 PNG를 로컬 gear.pack에서 읽는다. COMFORT는 흰색 사선을 표시하고 무효 상태에서는 모드 이미지를 숨긴다.
- 사용자 제공 또는 권리가 확인된 무손실 WebP를 assets/에 보존한다. BASE build.py의 panelIcons 경로로 dwebp, pack_data를 사용한다. 51×49 straight RGBA8, R/G/B/A 순서, 무헤더 .rgba 한 장 9,996바이트다. 크기·색·알파를 유지한다. .packignore로 원본의 중복 배포를 방지한다. 생성 .rgba, panel_icons.pack, 빌드 폴더와 SDK 포함 패키지를 Git에서 제외한다. 원본과 빌드 선언을 관리한다. [리소스 계약](docs/APP_DEVELOPMENT.md#panel-icons)
- UI에서 기존 Kit 숫자 목록과 Native dropDownMenu를 쓴다. 대상별 Reset to Default는 해당 메뉴의 보이는 항목만 복구한다. 유효했던 설정과 ON/OFF를 유지하고 범위 밖·비정수 저장값은 그 항목의 기본값으로 복구한다. ID7 Native 선택 action.row는 Kit만 처리한다. 현재 화면의 변경은 즉시 반영하며 다른 타깃과 공유 구독을 다시 만들지 않는다.
- HUD 모드 이미지를 캐시하고 동일 이미지 전송을 생략한다. 설정 좌표는 기존 ref에 반영한다. OFF, 신호 소실, 종료 시 해당 레이어를 정리하고 재연결 시 유효한 상태를 복원한다.
- BASE에서 `./build.sh` 실행 후 `"$(python3 kit/tools/node22.py)" kit/tools/test_taro_drive_mode.js`와 `./mgu_run.sh`를 사용한다. BENCH는 `./cluster_run.sh`와 `./hud_run.sh`로 각각 실행한다. [실행 안내](apps/taro_drive_mode/README.md)와 BENCH_TARGET 지원·앱 링크·Node 버전을 확인한다. /drive, /setting, /events, /px와 브라우저 출력을 함께 검사한다. 상태 전환·반복·좌표 양끝·재시작·복원·OFF·무효·재접속을 시험한다. 픽셀·레이어·제어 패킷 수를 구분하고 순정 가시성 미검증을 명시한다.

## 9. 테스트 및 완료 기준

1. 실제 checkout/branch/기존 변경사항과 baseline 확인.
2. 기존 앱·runtime·interface reference 조사, target(CID/Cluster/HUD)과 필요한 데이터 정의.
3. 최소 신규 앱 skeleton 및 read-only decoder/state 테스트 작성.
4. BASE 공식 빌드, 관련 기존 테스트, 권한/패키지 확인.
5. 사용하는 화면 각각 독립 emulator에서 실제 output·입력·실패 상태 확인.
6. version/ID/asset/라이선스/Store schema 확인, README와 검증 보고서 갱신.
7. 실차 테스트가 필요한 경우 사용자에게 승인 요청. 정차 환경, 현재 설치 버전, rollback 방법을 먼저 확인.

| 확인 영역 | 필수 검증 |
|---|---|
| Decoder | valid/invalid/unknown enum, 단위, 중복·순서 역전, timeout |
| SOME/IP | 카탈로그/flags/instance, request/reply/event, malformed/오류·disconnect |
| CID | 메인·설정·입력, Back/Home, lifecycle, 실제 emulator 출력 |
| Cluster | fake cluster-render 연결, target, layout, 가시 영역, OFF/cleanup |
| HUD | fake cluster-render 연결, 투명 overlay, native 경고 보존, OFF/cleanup |
| Cross-target | 동일 source/decoder/fixture의 normalized state 일치; 동시 실행 불필요 |
| Package | BASE build, id/version, manifest, assets, requires, secret/SDK 제외 규칙 |
| Version | 제품 Node 호환, published dependency 호환성 |
| 안정성 | resource/layer limit, listener/timer/socket 정리, reconnect, car sleep |
| Vehicle | 명시 승인 후 정차 테스트, 실제 HU/firmware/renderer/결과 기록 |

- 변경 영향에 해당하는 화면만 테스트하고 나머지는 N/A로 명시한다. 화면에서 앱이 실제로 그려지지 않으면 서버 기동만으로 PASS라 하지 않는다.
- 로컬 fixture 성공, emulator 성공, 실차 성공은 다른 검증 단계다. PASS/FAIL/NOT RUN/BLOCKED/N/A와 실제 명령·출력을 기록한다.
- UI 변경은 before/after screenshot(페이지, dialog, tile, icon, 문구 포함), 이동/애니메이션/입력 반응은 녹화 또는 실제 연속 프레임을 남긴다.
- Drive Mode 전환, 앱 OFF, 미지원 상태, 신호 소실, 연결 복귀, renderer 종료, 장비 차이 등을 검증한다. M1/M2·DL mock은 실제 신호로 표현하지 않는다.
- 정차 테스트에서도 블랙 화면, HU/계기판 오류, 경고 발생 시 자동 후속 작업을 중단하고 상태를 보존한다.

## 10. 배포, 업데이트 및 복구

- 사용자의 차량에 적용되는 앱·도구 설치 및 업데이트는 **MGU Store UI 및 승인된 Store 업데이트 경로로만 제공한다.** 사용자에게 차량 SSH/shell 명령이나 수동으로 배치할 파일을 전달하여 설치 절차를 우회하지 않는다. SDK 준비와 emulator를 위한 Mac 로컬 명령은 이 제한과 별개다.
- 이 문서는 차량 접근·제어·설치·publish 권한을 부여하지 않는다. 기존 개인 백업의 로컬 분석을 기본으로 한다.
- Store/updater/deploy/renderer/uplink/Python이 각자 임의의 순서로 업데이트되는 점을 고려한다. 새로운 최소 의존 버전이 필요하면 실제 schema에 따라 component.json 또는 app release.json의 `requires`에 선언한다(Store source의 별도 schema가 적용되면 해당 schema를 확인).
- updater는 필요한 dependency를 먼저 설치하며 자체 업데이트도 포함한다. catalog의 requirement가 충족되지 않는 상태로 publish하지 않는다.
- 명시 requirement를 추가하지 않으면 published 상대 버전의 요청·응답, 파일, 설정, CLI 옵션과 호환되어야 한다. 기존 앱 + 새 의존성, 새 앱 + 기존 의존성, 양쪽 신규, rollback을 검증한다.
- Store와 의존성의 상호 의존적인 변경을 publish할 때는 승인된 test HU/차량을 published baseline 상태로 시작한다. Store repo의 scratch checkout에서 `MGU_RELEASE_LABELS=off node release/release.js stamp`로 다음 version/next를 확정하고 `MGU_PUBLISH=dir:<folder> node release/release.js publish`로 테스트 catalog를 만든다. 실제 계약과 명령을 해당 checkout에서 확인한다.
- 각 변경 컴포넌트에 대해 해당 USB catalog에서 그 컴포넌트만 Store UI로 업데이트(필수 requires 동반), 요청 시 재시작, updater 실행·Store tile/open·나머지 업데이트 가능 여부 확인. 순서마다 published baseline에서 새로 시작한다.
- `deploy/hu install`은 branch deploy tool도 설치하므로 독립 업데이트 순서 검증을 대체하지 못한다. 위 절차는 STORE repo 변경에 해당하며 BASE 신규 앱 작업마다 Store를 변경하거나 publish하지 않는다.
- 필요한 실차 테스트가 수행되지 않으면 미검증 release를 publish하지 않는다.

## 11. Git 및 보안

- 타인의 변경이 있을 수 있으므로 작업 전 상태를 확인한다. reset --hard, clean -fdx, rebase/force-push, 임의 stash/drop, 자동 commit/push 금지.
- `oap-sdk/`, `dist/`, preview 출력, 실제 HU 원본, `reference/` 자료, VIN/계정/위치/키/토큰, firmware, 생성 번들, 개인 로그, BENCH `.data`와 로컬 앱 링크는 Git 제외. private origin도 예외가 아니다.
- `git check-ignore`, `git status --short`, staged diff 및 패키지 내용으로 확인한다. 기존 user 파일을 삭제하거나 임의로 .gitignore 전체 교체하지 않는다.
- 앱 shipped content 변경 시 app.json.version을 적절히 bump한다. 기존 공개 버전을 재사용하지 않는다. 순수 문서/로컬 테스트 변경은 제품 산출물에 영향이 없으면 bump하지 않는다.
- TARO 앱의 `app.json.version`을 올릴 때마다 같은 변경에 저장소 루트의 `release/<버전>.md`를 포함한다. 파일명은 새 버전과 일치시킨다. 한 버전당 한 파일에 앱 ID, 이전 버전 대비 주요 변경, 설정·사용법 변경, 테스트 결과와 실차 미검증 항목을 한국어로 간단히 기록한다. 같은 버전의 추가 작업은 해당 파일에 합치고 이전 버전 기록은 보존한다. 실차 로그 원문과 개인 식별 정보는 제외한다.
- 공통 Runtime/권한/packaging 변경은 영향 앱 및 requires를 확인한다. 기존 에뮬레이터의 문제를 해결하기 위해 전체 앱/빌드 시스템을 재작성하지 않는다.
- 실차 설치, 시스템 변경, 비공개 remote 설정 변경, 외부 PR/publish는 모두 별도 사용자 승인 후 진행한다.

### PR 필수 항목

- **AI:** 제품 및 정확한 모델 이름/버전. 여러 모델이면 각각 기록. 알 수 없는 버전을 추측하지 않는다. AI 없음은 `AI: none`.
- **Tested:** 실제 실행한 suite/명령과 결과, emu/test HU/실차 여부, iDrive/firmware, 미실행 항목.
- **Human review:** PR 열기 전 실제 사람이 검토했는지.
- **Screenshots:** 모든 변경 화면의 before/after, 입력/동작 변화는 녹화. 비공개 정보가 보이지 않도록 한다.
- 원본 Store/앱 저장소의 PR template 및 해당 repo의 규칙을 유지한다.

## 12. 작업 완료 보고

매 작업마다 변경 파일·기능·근거(원본 commit/경로), 실제 빌드·테스트 명령과 결과, CID/Cluster/HUD 개별 상태, 인터페이스/미확인 값, 실차 작업 유무, 가정과 남은 위험·후속 작업을 보고한다.

다음 개발 목표는 BASE의 `apps/taro_drive_mode/`를 작성하거나 기존 코드에서 해당 기능을 확인하고, FES 읽기 전용 상태 → CID 또는 필요한 투명 Cluster/HUD 표시를 각각 검증하는 것이다. M1/M2, DL, 배기, TBT는 실제 인터페이스와 사용자가 요청한 범위가 확인된 뒤 독립적으로 구현한다. 개발 환경을 통합하는 별도 프로젝트를 만들지 않는다.

- Drive Mode [기어 프로그램 검증](apps/taro_drive_mode/DETAIL.md#gear-source)은 물리적 게이트와 표시 프로그램을 따로 판정한다. 전진 D·표시 M·패들 입력·경과 시간만으로 조작 출처를 단정하지 않는다. 독립 레버 필드는 대상 HU 정의와 패들/기어봉 비교 로그로 확인한다. BENCH의 mockLever는 차량 manifest와 배포 번들에 넣지 않는다.
