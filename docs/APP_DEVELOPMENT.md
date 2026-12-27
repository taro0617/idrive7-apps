# APP_DEVELOPMENT.md — TARO 신규 앱 개발 규약

> 적용 범위: 새로운 TARO 앱의 기획, 생성, 구현, 테스트 및 패키징.
> 항상 저장소 루트 AGENTS.md와 함께 읽는다. 차량 신호를 추가할 때는 INTERFACES.md도 읽는다.
> 기준: 2026-12-26, BASE 앱 구조 및 별도 BENCH checkout을 유지하는 TARO 규약. 아래 신규 경로·ID 규칙은 프로젝트 정책이며, 참조 저장소에서 확인한 사실과 구별한다.

## 1. 앱 생성 전에 기존 구조부터 확인한다

신규 앱 요청은 항상 현재 Git 저장소 루트에서 시작한다. canonical 개발 저장소는 `~/source/mgu/idrive7-apps`이다. `~/source/mgu/apps`는 독립 BENCH, `~/source/mgu/idrive-apps`는 CLUSTER 참고 저장소다. `~/source/bmw-mgu`는 백업 및 레거시 참조이며 현재 checkout과 구별한다. 공개 upstream, 사용자의 private fork/독립 저장소, 참조 repository를 혼동하지 않는다.

1. `git rev-parse --show-toplevel`, `git status --short`, `git remote -v`로 대상 저장소/변경사항 확인.
2. `apps/`, `kit/runtime/`, `kit/tools/build.py`, `package.json`, `mgu-repo.json` 및 적용되는 AGENTS.md 확인.
3. 기존 TARO 앱을 우선 확인하고, 비슷한 앱이 BASE에 존재하는지 조사한다. 새 앱에 필요한 최소 기능과 target(CID, DKOMBI, HUD)을 먼저 정의한다.
4. 차량 신호가 필요하면 기존 decoder 및 INTERFACES.md에서 확인하고 대상 HU 카탈로그와 교차 검증한다. 미확인 신호를 실제 인터페이스로 선언하지 않는다.
5. 동일 앱 ID가 이미 존재하면 기존 앱을 확장한다. 임의로 `_new`, `_v2`, `_emu`, `_test` 사본을 만들지 않는다.
6. 기존 앱과 toolkit의 구조를 바꾸지 않고 신규 앱 범위의 변경만 구현한다.

## 2. 앱 디렉터리와 이름

### 2.1 고정 생성 위치

모든 TARO OAP 앱의 canonical source는 Git 저장소 루트 아래 `apps/<app-id>/`이다.

```text
repository-root/
├── AGENTS.md
├── apps/
│   ├── [기존 upstream 앱들]
│   ├── taro_drive_mode/       # 예시 앱 ID (현재 checkout 존재 여부 확인)
│   └── taro_<feature>/         # 신규 앱의 유일한 소스
│       ├── app.json            # 필수: 앱 선언
│       ├── main.js             # 필수: OAP entry/lifecycle
│       ├── README.md           # 필수(TARO): 기능, 신호, 검증, 실행법
│       ├── icon.png            # Store 등록용 자체 아이콘
│       ├── NOTICE              # 제3자 코드/asset을 쓸 때 필요
│       ├── signals.js          # 선택: 앱 전용 raw adapter/decoder
│       ├── state.js            # 선택: 앱 전용 도메인 상태
│       ├── render.js           # 선택: 화면/overlay 렌더
│       └── [추가 모듈/리소스]  # builder가 실제로 지원하는 경로만
├── kit/
│   ├── runtime/                # 공통 OAP runtime: BASE 유지
│   └── tools/                  # 공통 build.py, preview.js, emu.js
├── shared/                     # 기존 빌더가 지원할 때만 필요한 공유 모듈
├── test/                       # 기존 테스트 구조 우선, 앱별 fixture
├── docs/
│   ├── APP_DEVELOPMENT.md
│   └── INTERFACES.md
├── mgu-repo.json                # 현재 Store catalog/build 규칙
├── dist/                       # 생성물, 소스 아님
└── preview/                    # 로컬 검증 결과, 소스 아님
```

BASE의 기본 앱은 `app.json`과 `main.js`이다. TARO는 설명/검증 가능성을 위해 README를 추가 필수로 정한다. 모듈 분리는 필요한 경우에만 하며 예시의 선택 파일을 전부 자동 생성할 필요는 없다.

기존 `kit/tools/test_<name>.js` 등 다른 테스트 구조를 쓰고 있다면 그곳에 맞춰 등록한다. 프로젝트에 없는 디렉터리나 신규 package manager를 만들어 기존 구조를 중복시키지 않는다.

### 2.2 ID 규약

| 항목 | 규칙 |
|---|---|
| Folder / app.json.id | 동일한 `taro_<feature>` |
| Feature | 영문 소문자와 숫자, 단어 구분은 underscore. 예: drive_mode, shift_info |
| Title | 짧은 사용자용 기능명. 제목에 버전·개발 환경·TEST를 넣지 않는다 |
| Vendor | `taro`를 기본으로 하되 현재 builder/Store 계약과 기존 앱 값을 우선 확인 |
| loggingId | 고유한 네 글자. 예: `TR01` 등 미사용 값을 확인 후 배정 (제안 정책) |
| Version | x.y.z. 신규 앱은 별도 지정이 없으면 0.1.0부터 시작 |
| Screen names | 대문자 식별자, 기본 진입 화면 예: MAIN |
| Button names | 대문자, BTN_ 접두사. 예약 이름(예: BTN_SETTINGS)과 중복 금지 |
| Settings keys | 의미가 분명한 camelCase. 출시 후 기존 설정과 호환 유지 |

- 다른 TARO 앱, upstream 앱, Store source의 ID와 충돌하지 않게 확인한다. BMW 및 upstream의 loggingId 범위를 임의로 재사용하지 않는다.
- 이미 배포된 ID, loggingId, storage path를 이름 변경만을 위해 바꾸지 않는다.
- 설치 시 UID, 실제 HU 경로, manifest/package ID는 builder/installer가 결정한다. 임의 UID나 특정 `oap_#####` 경로, 다른 앱의 저장 경로를 하드코딩하지 않는다.
- `taro_<feature>_hud`와 `taro_<feature>_cluster`를 겉보기 target 차이만으로 별도 앱으로 분리하지 않는다. 하나의 기능은 가능한 한 한 앱에서 target별 view를 선택한다. 다른 앱으로 분리할 이유가 있으면 명시한다.

## 3. app.json — 앱 정의의 단일 진실원천

BASE의 실제 `app.json` schema를 그대로 쓴다. 아래 예제는 신규 CID 화면을 시작하는 TARO용 manifest 제안이며 아직 실제 checkout에서 빌드한 앱이 아니다. 필드/값은 현재 BASE revision과 다른 기존 TARO 앱을 확인하여 사용한다.

```json
{
  "id": "taro_example",
  "title": "TARO Example",
  "description": "Read-only companion display",
  "version": "0.1.0",
  "vendor": "taro",
  "loggingId": "TR01",
  "iconGlyph": "gauge",
  "signals": {},
  "screens": [
    {
      "name": "MAIN",
      "kind": "canvas",
      "title": "TARO Example",
      "buttons": [["BTN_SETTINGS", "Settings"]]
    }
  ],
  "settings": [
    {
      "key": "enabled",
      "label": "Display",
      "type": "bool",
      "default": false
    }
  ]
}
```

이 예제의 임시 ID/loggingId를 그대로 복제하지 않는다. Output 화면에 연결되지 않은 setting 또는 BTN_SETTINGS는 실제 앱에서 삭제하거나 연결한다. 예시는 차량 신호를 요청하지 않는 초기 skeleton이며 동작 여부를 빌드/emu에서 검증해야 한다.

| Field | 규칙 |
|---|---|
| id/title/description/version/vendor/loggingId | 앱 식별과 Store 정보. 유일한 ID와 의미 있는 짧은 설명 |
| iconGlyph/icon.png | BASE가 glyph fallback을 지원하지만 Store 사용 시 실제 앱 icon.png의 포함 여부 검증 |
| signals | 앱에서 실제로 필요한 verified interface/field/flag/instance만 선언 |
| screens | native menu 또는 canvas 중 목적에 맞는 타입. 현재 schema에서 지원하는 widget/identifier 사용 |
| settings | bool, choice, number 등 지원 타입. default와 choice 값, 실제 callback/read 연결 확인 |
| texts | 지원하는 BASE/Store revision에서만 지역화된 app title/description 추가 |
| config | BASE 또는 앱이 실제로 읽는 값만 정의. 임의 글로벌 schema를 추가하지 않는다 |
| startWidget | CID 홈 화면 위젯이 요구된 경우 BASE schema 확인 후 추가. 계기판/HUD overlay를 뜻하지 않음 |

### 3.1 신호/권한 선언

- 최초 skeleton은 빈 `signals`로 시작한다. 기능 구현 시에만 필요한 권한을 추가한다.
- BASE의 `r`(getter), `s`(notifier), `w`(setter)와 `_instances`, `_methods`, `_broadcasts`, `_optional`은 target catalog 및 checked-out runtime/installer의 schema와 일치해야 한다.
- writable/진단 제어 권한은 기본 금지. 단순 표시 기능은 read-only.
- `rs`를 기본 복사하지 않는다. getter 또는 notifier가 실제로 있는지 확인하고 지원되는 방식만 선언한다.
- optional capability가 미지원인 경우 상태를 정직하게 표현하거나 위젯을 생략한다. 설치를 통과시키기 위해 권한 검증을 생략하지 않는다.
- `app.json` → builder → generated manifest/ACL/SOME-IP config 흐름을 유지한다. 생성 파일을 직접 보정하거나 수작업으로 퍼미션을 넓히지 않는다.

## 4. main.js — OAP lifecycle

실제 앱의 진입점은 `main.js`로 유지한다. BASE build가 앱 staging에서 공통 toolkit을 `./kit/`으로 배치하는 패턴을 따른다.

```js
'use strict';

const mgu = require('./kit/mgu');

mgu.run({
    async start(ctx) {
        ctx.loop('MAIN', 1, () => {
            const theme = ctx.theme();
            const canvas = ctx.canvas(1600, 520).clear(theme.bg);
            const enabled = ctx.settings.get('enabled');
            canvas.text(enabled ? 'READY' : 'OFF', 800, 270, 44,
                theme.text, { align: 'center', font: 'bold' });
            return ctx.ui.image('MAIN_GFX', canvas);
        });
    },
});
```

이 코드와 위 manifest는 BASE 문서에 나온 API를 이용한 신규 독립 예제다. 실차 제어 또는 차량 신호 요청 없이 기본 화면을 시험하기 위한 것이며, 현재 TARO checkout에서 테스트하지 않았다. 실제 컴포넌트 이름, theme token, canvas 크기, settings, 지원 method는 checked-out kit의 구현을 확인한 후 확정한다.

- 실제 기능에서 `main.js`는 startup, signal 연결, state/renderer 연결, callback 등록을 조합하는 composition root다.
- raw decode, validation, stale/timeout 계산이나 state transition이 길어질 경우 앱 전용 `signals.js`, `state.js`로 분리한다.
- 화면/레이아웃 계산이 커지면 `render.js` 등으로 분리한다. 작은 앱에는 불필요한 계층을 생성하지 않는다.
- 실제 차량과 emulator에서 동일한 main.js를 사용한다. 테스트에서 교체할 부분은 clock/transport/fixtures/renderer adapter이며 화면·decoder는 교체하지 않는다.
- 기존 `ctx.signals`와 `kit/car.js`의 검증된 getter/decoder를 재사용한다. raw 값에 double-scaling 하지 않는다.
- 데모 데이터는 explicit opt-in으로 제공하고 실차 default off를 검증한다. unknown이면 가리거나 unavailable 상태로 표현한다.
- 공개 BASE의 `ctx.loop` 또는 해당 revision의 공식 lifecycle API를 따른다. cleanup hook 이름을 추측하지 않는다. 앱 OFF/종료/연결 해제 시 listener/timer/socket/layer가 남지 않도록 검증한다.
- 실차 Node.js 8.x에서 실행되는 모듈은 CommonJS 및 실제 target 문법을 사용한다. Node 22 개발 도구를 실차 앱에 포함하지 않는다.

## 5. 화면 유형별 생성 패턴

| 신규 앱 유형 | 사용할 BASE/BENCH 패턴 | 기본 동작 |
|---|---|---|
| CID-native | app.json screens/settings, RHMI menu, mgu.run | native 메뉴·설정·컨트롤러 우선 |
| CID-graphics | BASE canvas/ctx.loop + mgu-render | 필요한 계측 그래픽만 GPU로 그림 |
| CID home widget | BASE startWidget 및 ctx.widget API | 지원하는 native widget template에 보조 정보 표시 |
| DKOMBI overlay | CLUSTER client + BENCH 패턴, target 협상 | OEM 속도·기어·경고를 가리지 않는 투명 overlay |
| HUD overlay | 같은 cluster-render client 및 HUD target | 간결한 읽기 전용 위젯, safe zone과 overlay 해제 |
| Multi-target | 일반 OAP 앱 내부의 공통 state + target별 renderer | 앱 하나, source/decoder 하나, 환경별 code fork 없음 |

- BASE의 MGU App Kit/CID 렌더링과 CLUSTER의 계기판/HUD IPC를 혼동하지 않는다.
- BENCH의 `shared`/layout 및 `config.target`은 BENCH 파생 구조의 사용 사례다. TARO checkout에서 해당 packaging/runtime 확장이 있음을 확인한 경우에만 사용한다.
- `config.target = "hud"`만 app.json에 넣으면 HUD가 동작한다고 가정하지 않는다. 실제 CLUSTER client 초기화, handshake, target 협상, layer 구성/해제, 필요 dependency까지 확인한다.
- cluster-render의 현재 지원 target과 protocol/client version을 확인한다. renderer가 광고한 값에 맞추며 scene/slot 강제 사용 금지.
- 기본 설정과 목록은 RHMI native widget이 우선이다. 자체 M-inspired 디자인 토큰 및 독자 아이콘/레이아웃을 사용하고 안전 정보의 대체/가림을 금지한다.
- 사용자가 화면을 보지 않는 중에는 렌더 작업을 중단하고 필요하지 않은 구독을 정리한다. 저빈도 신호는 값 변경 중심으로 처리한다.
- 차량에서 쓰는 renderer와 fake renderer는 동일 프로토콜 및 최소 상태 모델을 사용하고 오류/timeout/지원하지 않는 target을 검출해야 한다.

## 6. App asset / 공통 코드 / 설정 저장

- Store 타일 아이콘은 BASE의 140×140 transparent PNG 규약을 참고해 앱 루트 `icon.png`에 둔다. 원본 아이콘 그림은 자체 디자인이고 해당 revision의 생성 도구를 쓸 수 있다.
- `kit/icons/<app>.svg` 등 upstream의 기존 아이콘 제작 방식을 재사용한다. 보호된 BMW 로고, 순정 이미지/폰트, 출처 미확인 asset을 복사하지 않는다.
- 새 asset 경로, 파일 확장자, bundle/data pack 및 상대 import를 `build.py`/기존 앱으로 검증한다. `assets/` 디렉터리나 npm asset import가 무조건 pack된다고 가정하지 않는다.
- asset 및 bundle 크기를 실제 결과로 확인하고 RAM/texture/layer 소비 최소화.
- 두 개 이상의 실제 앱이 공통 사용하고 공통 책임이 분명한 코드만 기존 공통 모듈에 둔다. BASE build.py는 현재 확인된 revision에서 BENCH의 app.json `shared` 자동 복사를 지원하지 않는다. app별 상대 경로와 기존 packaging 규칙을 우선하고, 공통 packaging 변경은 별도 검토한다. BENCH의 shared 전체를 BASE로 복사하지 않는다.
- `ctx.dataDir`/기존 설정 API를 사용한다. hardcoded HU uid, 다른 앱의 설정/스토리지, root filesystem 쓰기를 금지한다.
- 설정 schema 및 저장값은 version update와 호환되고 손상된 값은 검사한다. app OFF/overlay 비활성 상태를 신호 값과 혼동하지 않는다.

<a id="panel-icons"></a>
### DKOMBI 주행 모드 아이콘

[App Kit 빌더](../kit/tools/build.py)의 panelIcons 선언은 [Drive Mode](../apps/taro_drive_mode/app.json)에서 사용하는 51×49 무손실 이미지용이다. 개발 Mac에 libwebp의 dwebp가 필요하다. 앱에서 쓰는 WebP를 바꾸면 BASE 빌드를 먼저 실행한다.

1. 원본은 앱의 assets/에 보존한다. panelIcons에는 확장자를 뺀 파일명을 등록한다. 앱의 assets/.packignore로 WebP와 로컬 메타데이터를 일반 데이터 팩에서 제외한다.
2. build.py가 VP8L과 PAM의 크기·채널·비트 깊이를 검사하고 임시 디렉터리에 9,996바이트짜리 .rgba를 만든다. [pack_data.py](../kit/tools/pack_data.py)로 만든 panel_icons.pack만 앱의 기존 독립 팩 경로에 원자적으로 갱신한다. 변경이 없으면 교체하지 않아 에뮬레이터가 다시 빌드되지 않는다. .pack과 .rgba는 앱 단위 ignore에 둔다. 원본 5장과 manifest는 소스 관리 대상이다.
3. 제품 빌드, 미리보기 및 독립 BENCH는 javascript/panel_icons.pack을 사용한다. 새 checkout에서는 BASE를 먼저 빌드한다. BENCH는 생성된 팩을 복사하므로 원본 교체 때 BASE를 재빌드한 후 BENCH를 다시 실행한다. SDK와 생성된 app.js를 다른 저장소에 복사하지 않는다.
4. [Kit 팩](../kit/runtime/pack.js)의 기존 JSON 접근자는 바이너리를 반환하지 않는다. [panel.js](../apps/taro_drive_mode/panel.js)는 Kit MAGIC과 팩 인덱스를 사용해 .rgba 엔트리를 초기화 시 한 번씩 압축 해제한다. Node 8의 fs, Buffer, zlib으로 읽는다. 앱에 WebP 디코더가 필요 없다.
5. 개발용 CID의 위치 행은 기본 Kit 설정 목록과 Native RHMI number/dropDownMenu를 공유한다. [컴포넌트 가이드](NATIVE_UI.md#cluster-position)를 참고한다. X/Y와 HUD 두께는 대상별로 저장한다. [기본값과 조정 범위](../AGENTS.md#drive-mode-rendering)는 좌상단 원점 기준이다. 이미지 색상과 같은 Eco·Sport 수평선은 폭 128px의 단색 쿼드로 그린다. Comfort에는 HUD 레이어가 없다. 같은 아이콘에는 pixels를 생략하고 좌표만 바꾸면 set으로 옮긴다. 연결이 끊어지면 ref를 버리고 새 타깃 크기 확인 후 현재 타일 또는 유효한 수평선만 복구한다.
   - DKOMBI는 타깃 원점, HUD X/Y는 560×280 가시 창의 왼쪽 위 기준이다. 800×480 전체 타깃을 받는 서비스로 보낼 때 [HUD 접근자](../apps/taro_drive_mode/hud.js)만 (120,100)을 더한다. MGU와 BENCH 설정에는 상대 좌표를 사용한다. 기존 절대 좌표를 이관한 뒤 같은 주행 모드에서 변경 전후 캔버스의 실제 픽셀 경계를 비교한다.
6. 패키지 검사 시 업데이트용 아카이브와 소스 아카이브에서 해당 팩을 직접 찾는다. 알파 0 및 중간 알파를 포함한 모든 RGBA 바이트, 파일 크기, 레이어 메모리, 좌표 한계, 고정 모드 중복 및 무효값 해제, 설정 복구를 검증한다. BENCH의 가시성 검사와 실차 경고 우선권 확인은 별도 단계다.

### MAP 기어 이미지와 위치 설정

- [Drive Mode 리소스](../apps/taro_drive_mode/GEAR.md)는 PNG 원본을 보존한다. 로컬 BASE 빌드에서만 ImageMagick 7로 디코딩한 RGBA8을 [pack_data.py](../kit/tools/pack_data.py)에 전달한다. Kit 설정 및 다른 앱에는 신규 이미지 변환을 적용하지 않는다.
- 선택 항목이 많아 ID7 1024-문자열 한도를 초과하면 app.json에서 shareSettingLabels를 명시하여 동일한 Select 행 이름을 공유한다. number 항목의 stepRange는 정수 양끝 포함 범위이고 BASE가 기존 steps 배열로 전개한다. Kit 자체의 숫자 설정 저장·선택 콜백은 그대로 둔다. 드롭다운마다 독립적인 선택 행이 있어야 한다. Cluster Reset, Gear Reset, HUD Reset 범위를 따로 검증한다.

## 7. 앱 생성 도구

### 7.1 실제 checkout에 generator가 있는 경우

- 기존 `package.json`/scripts를 먼저 확인한다.
- IX(suhailpatel/id7-apps)는 `templates/basic/`과 `npm run new:app -- my_app "My App"`을 지원하는 실제 사례다.
- BASE가 또는 TARO가 이미 generator를 제공한다면 그대로 사용한다. 없으면 위의 canonical 경로에 최소 app.json/main.js/README를 직접 만든다.
- 실제 지원 여부를 확인하지 않은 `npm run new:app`, `make app` 등을 존재하는 명령처럼 실행/보고하지 않는다.

### 7.2 향후 TARO 표준 generator 계약 (아직 미구현 제안)

실제 사용자 요청에 따라 생성기를 만들 경우 기존 도구 위치와 CLI 패턴을 우선한다. 예를 들어 얇은 `new:app` wrapper가 다음을 처리하도록 설계할 수 있다.

```bash
# 목표 인터페이스(현재 존재 여부 확인 필요)
npm run new:app -- taro_shift_info "Shift Info"
```

생성기의 역할:

- repository root 및 `apps/` 확인
- app ID/prefix/format, loggingId 중복 검사
- 대상 경로가 존재할 경우 overwrite 금지
- 최소 app.json/main.js/README 생성
- 필요한 경우 자체 아이콘 및 테스트 skeleton 추가
- 생성 결과와 실제 build command 출력

생성기가 직접 별도 패키지 시스템, UI framework, fake OAP SDK, renderer, emulator를 만들거나 기존 kit를 복사하지 않는다. 생성/빌드와 설치는 별도 동작이다. 자동 commit/push, Store publish 및 실차 연결/설치를 실행하지 않는다.

## 8. 빌드, Preview, Store 등록

### 8.1 BASE build

실제 checkout의 명령/SDK 조건을 확인하고 사용한다.

```bash
# 실제 앱 ID로 대체
NODE_BIN="$(python3 kit/tools/node22.py)" || exit 1
export NODE_BIN
python3 kit/tools/build.py taro_example

# BASE가 staging한 앱의 오프라인 화면 확인
"$NODE_BIN" kit/tools/preview.js dist/taro_example preview/taro_example wait=8 render

# CID live emulator
"$NODE_BIN" kit/tools/emu.js taro_example
```

위 명령은 BASE의 기존 build/preview/emu 진입점 패턴이다. BASE builder가 실제 BMW SDK를 요구하는 경우에는 승인된 로컬 SDK를 쓰거나 현재 구현이 지원하는 SDK-free preview/stub path를 사용한다. Stub으로 설치 가능한 BMW 번들을 만들지 않는다. emu가 내부에서 실제 build를 수행하는지 및 flags는 해당 revision에서 확인한다.

- `build.py`에서 app.json을 읽어 staging, RHMI layout, manifest, locale resources, entry/runner, package를 생성한다.
- `dist/<app-id>/`는 preview/staging 대상으로 사용된 사례이며 `.mgu`와 `.tgz` 패키지 형식은 builder mode/version/Store 계약에서 확인한다.
- 번들된 `javascript/app.js`/생성 manifest/ACL을 소스로 사용하거나 직접 수정하지 않는다.
- 신규 앱 하나를 먼저 build한다. 그 뒤 공통 이슈가 있을 경우 기존 representative apps 또는 전체 빌드를 회귀 확인한다.
- 테스트/preview/빌드 출력은 `dist/`와 `preview/` 등 기존 경로에 분리하고 Git에 올리지 않는다.

### 8.2 DKOMBI/HUD bench — 독립 BENCH 저장소

BASE의 앱 소스와 빌드는 한 곳에서 유지한다. BENCH와 App Kit를 BASE로 이식하거나 합치지 않는다. 세 화면 동시 테스트는 요구사항이 아니다.

원본 환경에서 검증한 실행 명령:

```bash
cd ~/source/mgu/idrive7-apps
NODE_BIN="$(python3 kit/tools/node22.py)" || exit 1
export NODE_BIN BENCH_NODE="$NODE_BIN"
export PATH="${NODE_BIN%/*}:$PATH"
cd ../apps
"$NODE_BIN" bench/server.js                  # 원본 HUD Widgets, 8078
# Ctrl+C 후
"$NODE_BIN" bench/server.js cluster_themes   # 원본 Cluster Themes, 8078
```

TARO 앱의 BASE 빌드(실제 존재하는 앱만)를 먼저 검증한다.

```bash
cd ~/source/mgu/idrive7-apps
python3 kit/tools/build.py taro_drive_mode
```

이후 BENCH에서 동일 소스에 대한 로컬 링크를 사용할 수 있다. 다음은 **검증할 경로 연결 방법**이지 현재 신규 앱에서 통과한 테스트 결과가 아니다. 기존 파일·링크가 있는 경로를 덮어쓰지 않는다. .git/info/exclude에 테스트 링크를 제외하더라도 Store catalog의 wildcard discovery에서 자동 제외되는 것은 아니므로 BENCH checkout으로 publish하지 않는다.

```bash
cd ~/source/mgu/apps
APP_ID=taro_drive_mode
SOURCE="$HOME/source/mgu/idrive7-apps/apps/$APP_ID"

# 원본 앱과 대상 경로 확인, 기존 파일/링크는 그대로 보존
git status --short
if test -f "$SOURCE/app.json" && test ! -e "apps/$APP_ID" && test ! -L "apps/$APP_ID"; then
    EXCLUDE="$(git rev-parse --git-path info/exclude)"
    # 링크를 Git에 포함하지 않도록 로컬 제외 규칙부터 적용
    grep -Fxq "/apps/$APP_ID" "$EXCLUDE" || printf '/apps/%s\n' "$APP_ID" >> "$EXCLUDE"
    ln -s "$SOURCE" "apps/$APP_ID"
    git check-ignore "apps/$APP_ID"
    ls -ld "apps/$APP_ID"
else
    echo "Check the source app and existing link before continuing."
fi

# 위에서 정상 링크 확인 후, 별도 builder/runtime으로 테스트
NODE_BIN="$(python3 ../idrive7-apps/kit/tools/node22.py)" || exit 1
PATH="${NODE_BIN%/*}:$PATH" BENCH_NODE="$NODE_BIN" "$NODE_BIN" bench/server.js "$APP_ID"
```

- 위 명령은 BENCH checkout에서 한 번씩 확인하며 실행한다. 링크가 이미 있거나 원본 앱이 없으면 중단하여 경로를 해결한다. 링크 제거 시 실제 target 디렉터리를 삭제하지 않는다.
- BASE의 main.js/decoder/renderer source와 BENCH에서 사용하는 앱 소스는 동일해야 하지만, 현재 BENCH는 자기 kit/build.py와 hu-stub.js로 빌드·실행한다. BASE 패키징 PASS와 BENCH 표시 PASS를 분리한다.
- BENCH server의 원본 APP_ID는 앱 ID이며 APP_DIR=`ROOT/apps/APP_ID`, STAGE=`ROOT/dist/APP_ID`다. 절대 경로 인수를 그대로 지원한다고 가정하지 않는다.
- BENCH 설정 UI, settings schema, shader, IPC 파일 및 Runtime 버전이 다르면 먼저 정확한 오류 로그와 프로토콜을 조사한다. 필요하면 BENCH에 얇은 staging/path adapter 또는 test-only compatibility 처리를 별도 구현한다. 기존 제품 코드나 빌더를 에뮬레이터에 맞춰 변경하지 않는다.
- BENCH의 SDK stub 및 BASE의 실제 SDK를 절대로 혼용하지 않는다. BENCH에서 생성한 패키지는 실차에 설치하지 않는다.
- 앱이 표시하는 target별 normal/invalid/timeout/reconnect/OFF를 독립 검증한다. 동시 화면·공통 simulator·새 통합 Bench를 만들지 않는다.
- HUD/Cluster 포트는 기본 8078이며 다른 앱 실행 전 정상 종료한다. 필요 시 원본의 BENCH_PORT/BENCH_NODE 환경 옵션을 확인한다.
- BENCH의 .data, 로컬 심볼릭 링크, 테스트 출력은 commit/publish 금지. 신규 앱 및 실차 빌드는 BASE에서 진행한다.

### 8.3 Store 등록

- 현재 BASE `mgu-repo.json`의 공개 사례는 `apps/*` 아래 `app.json` 및 `icon.png`를 찾는 선언과 공통 builder를 사용한다. 이 패턴을 실제 TARO checkout에서 확인한다.
- wildcard가 적용되는 경우 신규 폴더로 앱이 discover되므로 별도 registry entry를 무조건 추가하지 않는다. 개발용/미검증 앱이 공개 Store source에 포함되지 않도록 기존 공개/제외 정책을 확인한다.
- 명시적 components/catalog 방식이면 기존 생성 규칙과 앱별 entry를 따른다. 허위 생성된 manifest를 수동으로 등록하지 않는다.
- CID GPU renderer, cluster-render 등 필요한 컴포넌트와 최소 버전을 `requires` 또는 현재 revision의 dependency 선언 방식으로 지정한다. 불필요한 도구를 앱 의존성에 추가하지 않는다.
- 앱 이름, app id, loggingId, version, package name, icon 및 target ID7/지원 firmware metadata가 일치해야 한다.
- BASE의 Store-source 빌드와 SDK가 포함되는 private car package를 명확히 구분한다. SDK/firmware/카탈로그/키/차량 원본 데이터가 Git 및 배포물에 없음을 확인한다.
- version bump는 shipped content가 변경되는 논리적 변경마다 한 번. 새 앱은 제안 초기 버전 0.1.0을 쓴다.
- 빌드 검증과 실제 Store 등록/publish/실차 설치는 별도 승인 작업이다.

## 9. 신규 앱 테스트 및 완료 계약

### 9.1 순서

1. 최소 skeleton + manifest schema 확인.
2. read-only signal adapter와 normalized state 단위 테스트 작성.
3. UI/renderer 구현 후 raw fixture를 주입하여 화면 확인.
4. `check_signals.py` 및 필요한 `sigdoc.py`로 실제 카탈로그 검증.
5. 기존 test runner에 test를 등록하고 실행.
6. 신규 앱 BASE build 및 기존 대표 앱 회귀.
7. CID는 BASE, DKOMBI/HUD는 별도 BENCH에서 필요한 화면만 각각 구동. 동일 data decoder/main.js를 사용하고 환경별 capability 및 빌더 차이를 확인.
8. 생성 패키지의 id/version/permissions/assets/dependencies와 private material 미포함 확인.
9. README의 실행 명령 및 실제 검증 결과 업데이트. 실차 설치는 별도 승인.

### 9.2 필수 확인 항목

- [ ] 폴더명과 app.json.id 일치, loggingId 충돌 없음.
- [ ] 실제 app source만 수정, 공통 빌더 유지, 빌드 산출물 수동 수정 없음.
- [ ] app.json의 screen/button/settings와 main.js 연결 일치.
- [ ] target firmware에 대한 신호/flags 확인, unknown field/enum 사용 없음.
- [ ] valid/missing/invalid/stale/disconnect/reconnect/duplicate/out-of-order fixture 처리.
- [ ] 명시적 Demo OFF, 실제 데이터와 fixture 분리.
- [ ] app OFF + renderer disconnect 후 보조 레이어 정리 및 OEM 표시 유지.
- [ ] 기존 native focus, touch, knob, Home/Back 유지.
- [ ] target Node.js 호환, 실제 테스트 runner 및 BASE build 통과.
- [ ] 영향 emulator의 정상 화면, 오류 상태 screenshot; 동작 변경이면 녹화.
- [ ] Store ID, version, icon, requires, generated package 검증.
- [ ] Git/배포 scope 및 개인정보/SDK/라이선스 검증.
- [ ] README에 PASS/FAIL/NOT RUN 및 실제 명령을 기록.

기대 신호를 받지 못하거나 target이 미지원인 경우 기능을 생략/비활성화하고 보고한다. 실차 검증을 실행하지 않았다면 절대로 car-tested로 표시하지 않는다.

## 10. 앱의 README.md 작성 규칙

사용자가 새 앱의 목적과 개발/검증 방법을 빠르게 이해할 수 있도록 간결하게 작성한다.

- Title / Summary
- Supported targets: CID, DKOMBI, HUD 중 실제 지원 항목
- Screens / Settings
- Vehicle inputs: interface/field 및 검증 증거. 상세 계약은 INTERFACES.md와 연동
- Build / Preview / Bench: 실제로 실행 가능한 경로와 명령
- Dependencies / Compatibility
- Test results: 로컬, 에뮬레이터, 승인 후 실제 HU 결과 구분
- Known limitations / Safety / Credits

## 11. 조사 근거 및 신규 기능의 reference 선택

- [BASE README §6: Writing your own app](https://github.com/cauliflowermossgrape/idrive7-apps) — 기본 두 파일, app.json, mgu.run, build/preview flow.
- [BASE mgu-repo.json](https://github.com/cauliflowermossgrape/idrive7-apps/blob/main/mgu-repo.json) — apps/* manifest/icon discovery, build path, requires, output 선언 사례.
- [BASE redline README](https://github.com/cauliflowermossgrape/idrive7-apps/blob/main/apps/redline/README.md) — 차량 계측 및 HUD 동작의 참고 사례.
- [BASE emulator](https://github.com/cauliflowermossgrape/idrive7-apps/blob/main/docs/emulator.md) — CID live emulator.
- [BENCH developing](https://github.com/bimmer-lab/apps/blob/main/docs/DEVELOPING.md) — app root/entry, shared renderer 및 config.target 사례, bench.
- [IX development guide](https://github.com/suhailpatel/id7-apps/blob/master/docs/DEVELOPMENT.md) — templates/basic, new:app, test 및 SDK-free preview workflow.
- [CLUSTER](https://github.com/robertnisipeanu/idrive-apps) — DKOMBI/HUD renderer client, protocol, dependency.
- [MGU Store](https://github.com/robertnisipeanu/mgu-store) — source/catalog, install/update/build dependency.

사용자 Mac에서 BASE Runtime 테스트, Redline 2.2.9 빌드·CID emulator, 별도 BENCH의 원본 HUD Widgets 및 Cluster Themes가 정상 실행된 것은 확인했다. 위 신규 앱 예제/생성기, TARO 앱 링크 테스트, 실차 적용은 아직 검증하지 않았다. 실제 checkout 및 target HU를 확인한 뒤 PASS를 기록한다.
