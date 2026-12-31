# TARO HUD TBT 벤치 연동 가이드 · 세션 인수인계

**지금 화면부터 다시 보려면** [앱에 저장된 preview.json](../apps/taro_drive_mode/tbt/preview.json)을 Draft 02에서 **JSON 불러오기**로 열고, 앱 HUD BENCH에서는 기어 P와 **Mock Preview (P)** 를 선택한다. 기존 화면을 보기만 할 때는 변환이나 폰트 생성이 필요 없다.

## 실시간 입력 재현 · 0.1.87

- HUD BENCH의 [H] Display Mode → ON, [H] TBT → TBT ON / OFF (Live) → ON. 경로가 없으면 방향이 없는 것이 정상이다. 강제 카메라·시프트 프리뷰가 안내보다 우선한다.
- [H] BMW Guidance input을 Left, Hard left, U-turn left, Right, Hard right, U-turn right, Follow route, End route로 변경한다. 거리 입력은 별도다. 이 셀렉터는 getter·notification 핸들러에 합성 신호를 넣는다. 순정 OEM TBT sample은 페이지가 자체적으로 그리는 비교용 안내다. 테스트가 끝나면 End route와 No injection을 순서대로 선택한다.
- 본인 차량 내비 정보와 무관한 P단 샘플은 Mock Preview (P)다. 정차 샘플·Box와 실시간 안내는 별개다. [H] TBT → [H] Display Options의 예시 값은 Live에 사용하지 않는다.
- 정차 중 안내가 Active이면 4초가 지나도 마지막 유효 Dart를 지우지 않는다. 이벤트 목록은 3초 후 만료한다. 응답이 먼저 오면 목록을 우선하며 getter/알림의 순서가 바뀌어도 안내 종료 이벤트 이후 이전 화살표를 되살리지 않아야 한다.
- 차선 1·2단 및 회전교차로 번호는 아직 Mock 검증 대상이다. Live에서는 실차로 확인되지 않은 방향을 유턴이나 직진으로 단정하지 않는다.
- 전체 회귀는 빌드 후 Node 22에서 kit/tools/test_taro_tbt.js, test_taro_startup.js 및 test_taro_camera.js를 실행한다. Redline 회귀 대조는 개발 저장소에 있는 apps/redline/nav.js를 참조하고 패키지에서 불러오지 않는다. 약 3초의 캐시 동작은 가상 시간, 실차 연결은 별도 관찰한다.

## 1. 환경과 연결 방식

| 확인 목적 | 실행 위치 | 표시되는 데이터 |
|---|---|---|
| 안내 이미지·도로명·차로 조합과 레이아웃 디자인 | 로컬 `../resource/tbt/draft_02/index.html` | 브라우저의 디자인 시안. 기어 P/D와 격자, 실차 배경은 배치 참고용이다. |
| 앱 RGBA 출력·타이머·레이어 확인 | BASE의 `./hud_run.sh` | 독립 HUD BENCH가 BASE 앱의 빌드 결과를 실행한다. |
| 설정 조작 | 차량 또는 별도 CID 에뮬레이터의 [H] Settings | 저장된 샘플을 P에서 확인한다. 실시간 현재 회전·거리·도로명은 Live에서 분리 검증한다. 다음 회전·차로는 Mock 전용이다. |

**웹 벤치와 앱의 연결 지점은 JSON 파일이다.** 웹의 localStorage, 내려받은 JSON, 앱의 저장 설정은 별개다. 웹에서 저장한 즉시 차량으로 전송되지 않는다. 세 환경의 렌더러 통합은 보류했다. 기존 Kit와 독립 BENCH를 유지한다.

기준은 **0.1.85 · feature/drive-mode · ab1491f**다. 다음 세션은 [AGENTS.md](../AGENTS.md)를 먼저 읽고 실제 checkout과 변경사항을 확인한다. 기본 경로는 `~/source/mgu/idrive7-apps`다. 아래 명령은 BASE 루트에서 실행한다.

```bash
pwd
git rev-parse --show-toplevel
git status --short
git branch --show-current
git log -1 --oneline
git remote -v
```

## 2. 저장한 화면 재현

### Draft 02 디자인 벤치

```bash
DRAFT="$(cd ../resource/tbt/draft_02 && pwd)"
open -a "Google Chrome" "$DRAFT/index.html"
```

- 사용자 작업본은 **draft_02**다. 날짜가 붙은 폴더나 복사본을 자동 선택하지 않는다. 이 폴더는 BASE Git 밖에 있어 다른 PC로 checkout하면 따라오지 않는다. 폴더 안의 README.md가 디자인 조작 설명서다.
- **JSON 불러오기**에서 `apps/taro_drive_mode/tbt/preview.json`을 선택한다. macOS 파일 선택 창의 ⌘⇧G로 경로를 넣을 수 있다. 기존 원본은 `$DRAFT/tmp/taro_hud_tbt_P_20261230T184951.json`이다. 둘은 작성 당시 바이트 단위로 동일하다.
- 기어 P, 현재 좌회전 350m, 다음 우회전 85m, 아래 1단 4차로·위 2단 3차로를 확인한다. 원본 1:1에서 비교한다. 사진은 상위 폴더 `../resource/tbt/bench_background.png`와 `bench_background_1.png`에 있다. 차량 사진은 앱에 포함하지 않는다.
- HUD 배치에서 블록별 XYWH·투명도를, 차선 탭에서 진행 방향·경로 외 방향·우선순위를 수정한다. **JSON 저장**을 눌러 다운로드된 파일을 확인한다. 임시로 보이는 화면과 마지막 내보내기 값은 다를 수 있다. 위치 문구가 포함되므로 공유 전 실제 주소 등 개인정보를 확인한다.

### 앱 HUD BENCH

아래 순서를 지킨다. 테스트는 BASE 빌드 스테이지의 코드를 읽는다. BENCH를 켜기 전에 테스트를 실행한다.

```bash
NODE_BIN="$(python3 kit/tools/node22.py)"
"$NODE_BIN" -v
./build.sh
"$NODE_BIN" kit/tools/test_taro_tbt.js
"$NODE_BIN" kit/tools/test_taro_startup.js
./hud_run.sh
```

기본 주소는 <http://localhost:8079/>다. 포트 충돌 시 마지막 줄을 `BENCH_PORT=18079 ./hud_run.sh`로 바꾼다. 스크립트는 이웃 `../apps`의 벤치를 사용한다. 스테이징 전에 본인이 시작한 BENCH를 해당 터미널에서 Ctrl+C로 종료한다. Kit와 BENCH 디렉터리를 서로 복사하지 않는다.

1. Gear Position을 **P**로, HUD Display Mode를 **ON**으로 둔다. 경로 안내는 끈다. 경고 표지를 보정할 때 켠 Force Preview나 Shift Light Preview도 끈다.
2. **Mock Preview (P)** 를 켠다. `OEM TBT sample`은 BENCH 브라우저가 그리는 별도 예시다. `HUD Box Preview (P)`는 위치 확인용 흰 테두리다. 세 옵션을 구분한다.
3. 앱 설정은 **[H] Settings → [H] TBT** 에 있다. 거리 굵기와 위치 글꼴은 [H] TBT 하위 메뉴에서 선택한다. BENCH가 숨김 보정 필드를 제공하지 않으면 앱의 Kit 설정 시트에서 조절한다. 별도 `./mgu_run.sh`로 확인하는 CID와 HUD BENCH는 각자 저장소를 사용한다.
4. P에서 경로를 활성화하거나 R로 전환해 Mock이 해제되는지 본다. 안내 종료·P 복귀·HUD 재활성화 후 Mock이 저절로 다시 뜨지 않아야 한다. HUD Display Mode를 OFF로 하면 TARO가 슬롯을 반환한다. BMW 순정 경로 카드가 실제로 다시 뜨는 시점은 실차 확인 대상이다.

## 3. 변경한 JSON 또는 PNG를 앱에 반영

`preview.json`의 스키마는 `taro.hud.tbt` v3다. [변환기](../kit/tools/prepare_taro_mock.py)는 첫 인자로 **preview.json이 있는 폴더**, 두 번째 인자로 **Draft 02 루트**를 받는다. 변환기는 BASE 앱 경로에 직접 쓰므로 먼저 백업한다.

기존 기준 재현은 아래 명령 그대로, 새 배치 전환은 `EXPORT` 한 줄을 새 파일의 절대 경로로 바꿔서 실행한다. 새 배치 적용 전에는 기존 Git 변경과 사용자 작업을 확인한다. 폰트 작업은 필요 없다.

```bash
DRAFT="$(cd ../resource/tbt/draft_02 && pwd)"
APP="$PWD/apps/taro_drive_mode"
EXPORT="$APP/tbt/preview.json"
WORK="$(mktemp -d)"
echo "$WORK"
mkdir -p "$WORK/input" "$WORK/before"
cp "$EXPORT" "$WORK/input/preview.json"
cp "$APP"/tbt/{preview,mock,lanes}.json "$WORK/before/"
```

Pillow가 설치된 Python으로 실행한다. 별도 환경이 필요할 때만 아래 첫 세 줄로 임시 환경을 준비한다. 기존 환경이 있으면 `PY`를 그 Python 경로로 지정한다. 임시 경로는 재부팅 후 사라질 수 있다.

```bash
python3 -m venv "$WORK/env"
PY="$WORK/env/bin/python3"
"$PY" -m pip install 'Pillow==13.0.0'
"$PY" kit/tools/prepare_taro_mock.py "$WORK/input" "$DRAFT"
git diff --stat -- apps/taro_drive_mode/tbt/
```

| 생성물 | 역할 |
|---|---|
| `preview.json` | 내보낸 JSON의 사본. 배치·스타일·목업 데이터 |
| `mock.json` | 현재·다음 안내와 고가·지하·터널, 원본 프리셋의 내용 해시 |
| `lanes.json` | 프리셋에 사용된 차로 조합·추천·경로 외 방향과 구분선 마스크 |

**세 파일을 함께 갱신한다.** 변환에 실패하면 빌드 전에 같은 터미널에서 `cp "$WORK"/before/{preview,mock,lanes}.json "$APP/tbt/"`으로 이번 변환 직전 상태를 복원할 수 있다. 자동 초기화나 git reset은 사용하지 않는다.

변환 성공 후 **2절 빌드 → 테스트 → BENCH**를 다시 실행한다. Kit가 `dist/taro_drive_mode/source/javascript/tbt.pack`을 생성한다. ZIP이나 Atlas를 직접 편집하지 않는다. 앱 리소스를 변경할 때는 버전 정책을 확인한다. 신규 설치·기본값 복원까지 바꾸려면 [app.json](../apps/taro_drive_mode/app.json)의 해당 default를 대조한다. 저장된 유효한 설정이 JSON보다 우선한다. **Reset TBT Layout은 hudTbt 설정을 앱 기본값으로 돌린다.** 외부 JSON을 다시 읽거나 HUD 전체 보정값을 지우는 기능은 없다.
### 다음 세션에서 기준 파일과 비교

아래 명령은 BASE 루트에서 실행한다. 두 번째 줄은 로컬 원본이 있는 경우에만 사용한다. 같은 원본과 같은 생성 환경에서는 세 JSON까지 같아야 한다. 현재 앱 프리셋과 같은 입력으로 재생성했는데 차이가 생기면 차로 PNG·laneBounds·기본 화살표·도로 아이콘 변경을 먼저 확인한다.

```bash
shasum -a 256 apps/taro_drive_mode/tbt/preview.json
cmp apps/taro_drive_mode/tbt/preview.json ../resource/tbt/draft_02/tmp/taro_hud_tbt_P_20261230T184951.json
```

기준 프리셋 SHA-256은 **3b335b019b315eaa1dd61fcee2c0698b1bd10a473fe11640e3d2cc57a8dacc82**다. 새로운 디자인을 채택한 뒤에는 문서의 파일명과 체크섬, 화면 기준도 함께 갱신한다.

## 4. 작업별 수정 위치와 한계

| 작업 | 실제 반영 지점과 확인할 사항 |
|---|---|
| 현재턴·다음턴 | 현재 변환기의 기본 화살표는 `left`와 `right`만 지원한다. 좌우 화살표는 생성기에서 직접 그린다. 웹의 모든 PNG나 BMW 이벤트가 자동 연결되지는 않는다. |
| 도로 3종 | 아래 표의 PNG를 교체한 뒤 3절을 실행한다. **[H] TBT → [H] Display Options → Preview Road Icon**에서 선택한다. Bench JSON으로 기본 복원한다. 현재턴 블록만 교체하며 터널은 별도 도로 이벤트 시안이다. |
| 거리 | 거리 샘플을 Bench JSON으로 되돌리면 원래 거리다. 같은 표시값은 재전송하지 않는다. 변경 시 100m 이하는 200ms, 300m 이하는 300ms, 그 밖에는 400ms 간격을 적용한다. 첫 프레임은 즉시 표시한다. |
| 차로 | `lanes.js`의 laneBounds와 `lanes/Pnn_*.png`가 입력이다. 새 방향 조합은 변환기의 branches와 [tbt_lanes.js](../apps/taro_drive_mode/tbt_lanes.js)를 함께 확인한다. 2단이 실제 보일 때만 1단 윗선이 생긴다. Mock Lane Count 20, Max Lanes 13에서는 생략칸까지 합쳐 13칸이다. |
| 글꼴 | 거리 D-DIN PRO Light·Regular·Medium(현재 25px, 다음 18px, 단위 15/11px). 원본 글리프를 정수 좌표로 복사하며 폭이나 높이가 부족할 때만 작은 원본을 선택한다. 저장된 크기는 유지한다. 위치 Noto Sans KR Regular·Medium·Bold. 위치 문구는 20px 원본, 글자 사이 1px, 기본 높이 22px을 사용한다. 기존 설정은 Text Size 20을 선택하면 1:1로 출력한다. Korean Sample Text로 한글을 확인한다. 글자 크기는 선택한 굵기의 마스크를 재사용한다. 폰트 자체를 바꿀 때만 [글리프 준비 도구](../kit/tools/prepare_taro_text.py)와 라이선스를 확인한다. |

| Draft 02 안의 상대 경로 | 앱 키 | 126×126px 안의 보이는 영역과 좌상단 | 선택값 |
|---|---|---|---|
| `current/17_over.png` | `over` | 112×89, (7,18) | Overpass |
| `current/18_under.png` | `under` | 108×89, (9,18) | Underpass |
| `extra/tunnel.png` | `tunnel` | 78×78, (24,24) | Tunnel |

세 파일은 알파가 있는 영역의 픽셀을 보존해 캔버스 가운데 둔다. 앱에서 선택한 표시 영역에 맞춰 출력한다. `next/`와 `extra/` 아래의 다른 PNG까지 자동으로 가져오지는 않는다. 아이콘을 더 추가할 때는 변환기 → [표시 정책](../apps/taro_drive_mode/tbt_policy.js) → [앱 Preview](../apps/taro_drive_mode/tbt_preview.js) → 설정 → 캐시 검증 순으로 확인한다. 현재 고가·지하·터널 전환은 현재턴 한 블록만 다시 그리는 테스트가 있다.

## 5. 기준 좌표와 보정

`taro_hud_tbt_P_20261230T184951.json`의 좌표다. 스키마 원점은 `box-top-left`, 단위는 px이다. 배경 사진을 회전·보정한 후 남는 사진 여백은 전송 좌표에 포함하지 않는다.

- HUD 가시창 560×280의 시작 (120,100)에 내부 박스 (230,80,330,170)를 한 번 더한다. HUD 전송 시작점은 **(350,180)** 이다. 이 프리셋은 HUD Box Preview의 별도 높이 설정과 독립적이다.
- 아래 블록은 박스 내부 기준이다. 위치 문구 X는 **오른쪽 끝**이다. 가운데 정렬을 켠 차로의 X는 가운데 기준 이동량이다. 1단은 Y 149 + H 23이므로 170px 높이 밖의 2px이 잘린다. 기준 비교 후 필요하면 1단 Y를 147로 보정한다.

| JSON 블록 | X | Y | W | H | 불투명도 |
|---|---:|---:|---:|---:|---:|
| turnNow | 160 | 36 | 68 | 68 | 75% |
| distanceNow | 251 | 62 | 69 | 28 | 80% |
| turnNext | 238 | 97 | 28 | 30 | 80% |
| distanceNext | 253 | 96 | 67 | 34 | 80% |
| roadOne | 0 | 149 | 330 | 23 | 85% |
| roadTwo | 0 | 132 | 330 | 19 | 80% |
| street | 330 | 0 | 319 | 22 | 80% |

## 6. 문제 발생 시

| 증상 | 첫 확인 지점 |
|---|---|
| 새 세션에 Draft 02가 없음 | 앱의 저장 프리셋과 기존 Kit 빌드로 먼저 재현한다. 웹 편집에는 별도의 Draft 원본이 필요하다. 사용자 원본 확인 전 다른 시안 폴더를 덮어쓰지 않는다. |
| 웹은 바뀌고 앱은 그대로 | 다운로드 파일 위치 → 버전 3 → 3종 JSON 동시 갱신 → BASE 빌드 → BENCH 재기동 → 저장된 메뉴값 순서로 확인한다. |
| 거리나 턴이 JSON과 다름 | 거리 샘플, Preview Road Icon, Mock Lane Count를 Bench JSON으로 되돌린다. 다음턴 이미지 전용 설정과 한글 예시 토글도 확인한다. |
| 차로 PNG가 안 보임 | 필요한 P 번호의 누락·중복, laneBounds의 선언 형식, 샘플 방향 조합을 점검한다. PNG를 바꾸면 브라우저 강력 새로고침과 앱 마스크 재생성이 각각 필요하다. |
| 상자가 사라짐 | P 수신, 경로 활성, HUD ON, 표시 스위치, 불투명도, 카메라와 변속 경고부터 확인한다. 카메라나 변속 경고가 우선하면 Mock이 숨는다. |
| 순정 안내가 가려짐 | TARO HUD Display Mode OFF로 반환하고 순정 표시를 먼저 확인한다. 순정과의 실차 동시 표시는 미검증이다. 기존 HUD 슬롯 우선순위를 임의로 바꾸지 않는다. |

## 7. 다음 작업을 시작할 때

- 모듈별 의존성과 해제 조건은 [아키텍처](TBT_ARCHITECTURE.md), 조작은 [앱 README](../apps/taro_drive_mode/README.md), 그림 규격은 [제작 사양](HUD_NAVIGATION.md)과 [자산 목록](HUD_NAVIGATION_ASSETS.csv)을 본다.
- 실차 연결 전에는 [신호 계약](INTERFACES.md)과 차량 카탈로그를 대조한다. [현재 입력](../apps/taro_drive_mode/tbt_source.js)은 로컬 파일이다. 경로 변경·종료 시 세대 번호와 대기 콜백을 무효화하고, HUD 소유권은 기존 hud.js에 맡긴다. BMW 원시값과 TARO 이미지 ID는 별개다. 미확인 신호는 숨긴다.
- 비교용 로컬 캡처는 `report/tbt_02/184951/`의 기본·한글 화면과 `report/camera_tbt_20261231_1405/`의 고가·지하·터널 화면이다. report는 Git 제외 경로라 새 checkout에서는 빠질 수 있다.

### 세션 종료 전에 남길 것

- 이번에 사용한 JSON 파일명과 SHA-256, Draft 02 폴더 경로, Git HEAD와 작업 중인 변경 파일.
- 화면에서 직접 변경한 보정값. 앱에서 변경한 값은 웹 벤치로 자동 역변환되지 않는다.
- Mock/P/실차 중 어디에서 확인했는지, 현재턴·다음턴·차로별 정상 또는 미확인 상태, 다음 한 가지 작업.
- 글꼴·차로·아이콘 교체 전후 이미지는 검증 보고서에서 비교한다. 개인 사진과 원본 리소스를 다른 저장소나 공개 패키지로 옮기지 않는다.

### 새 세션에 붙여 넣을 요청

> AGENTS.md, docs/TBT_BENCH.md, docs/TBT_ARCHITECTURE.md와 apps/taro_drive_mode/README.md를 먼저 읽고 현재 Git 상태와 앱 버전을 확인해. Draft 02와 앱 P단 Preview는 JSON으로 연결된 별도 환경이야. 먼저 저장 프리셋으로 현재 화면을 재현하고 이번 요청에 필요한 블록만 수정해. 기존 Kit, 사용자 원본과 저장값을 보존해. Mock은 실차 신호에 사용하지 말고 빌드·테스트 결과와 화면을 report에 기록해.

<a id="draft-02-local"></a>
## Draft 02 개인 이미지와 Live 연결

개인용 작업 폴더에서 current/02_left.png를 교체하면 현재 좌회전, next/02_left.png를 교체하면 다음 좌회전이 바뀐다. 좌·우회전, 가벼운 회전, 급회전, 유턴은 01~09 접두어 순서를 유지한다. 추가 경로에서는 명시된 extra 파일명으로 읽는다. 차선 배치는 도로 그림에 미리 고정하지 않는다. 정지 예시와 실제 주행에서 별도의 차량 신호 입력으로 조합한다.

~~~sh
DRAFT="../resource/tbt/draft_02"
python3 kit/tools/prepare_taro_draft.py "$DRAFT"
./build.sh
node kit/tools/test_taro_tbt.js
~~~

Pillow가 있는 개발용 Python을 사용한다. 숫자 및 한글은 기존 faces.json 경로를 사용한다. 투명 PNG가 없는 역할이나 매핑 키는 기본 코드 기호로 대체한다. 요청한 경로에 lane 부품을 교체하면 기존 prepare_taro_mock.py의 prepare_lanes도 다시 실행한다. 일반 이동 이미지는 제조사 카탈로그, 레퍼런스 웹 페이지 및 실차 사진을 읽지 않는다. 새 폴더에서 다시 빌드할 때 Draft 원본과 전처리 단계를 먼저 확인한다. 로컬 아트는 개인 검토용이며 공개 패키지와 Git에서 제외한다. 초기에 차량 경로가 보일 때 실시간 사용자 아이콘 비교는 정차 상태에서 진행한다.
