# Drive Mode 0.1.23

`taro_drive_mode`는 iDrive 7의 읽기 전용 주행 모드 앱이다. 최초 설정은 둘 다 OFF다.

| MAIN 체크박스 | 출력 |
|---|---|
| HUD 드라이브 모드 | Eco 파랑과 Sport 빨강의 수평선. Comfort는 숨김 |
| 계기판 드라이브 모드 | MAP 아이콘 또는 상세 위젯 |

Runtime이 체크박스 두 개를 저장한다. 앱을 다시 시작하면 설정만 복구하고 새 FES 입력을 기다린다. CID의 Back/Home은 설정을 바꾸지 않는다. MainApp의 자동 시작과 백그라운드 실행이 허용되어야 화면을 닫은 상태에서도 동작한다. 앱 종료 및 Stop all은 두 표시를 정리한다. 렌더러는 별도 서비스이며 이 앱은 설치·재시작·차량 제어를 수행하지 않는다.

## Gear Program

MAP BENCH에서 Vehicle signals → Manual → Gear Position D → Gear Program을 선택한다. Auto D의 작은 숫자는 50%, Auto D + Paddle Manual은 100%, Manual D는 큰 숫자만 표시한다. [입력 근거와 CHECK 수집법](DETAIL.md#gear-source) · [모의 검증](../../report/2026-12-27_21-56-47/README.md)

## 0.1.14 MAP BENCH

`./cluster_map_run.sh`는 실행 시 Gear Number X(-2), Drivelogic X(-4)를 포함한 22개 배치 항목을 app.json 기본값으로 시작한다. 실행 중 조정할 수 있으며 다음 MAP 실행에서 다시 기본값을 적용한다. 차량의 기존 저장값은 유지한다.

## 0.1.13 기본값

유효한 저장값은 자신이 선택한 값이 기본값과 같았더라도 유지한다. 새로 설치하거나 Cluster Settings와 HUD Settings에서 각각 Reset to Default를 실행하면 확정 기본값이 적용된다. 기존 계기판·HUD ON/OFF 상태는 그대로다. Panel X/Y는 기존 저장 형식 호환용이다. 현재 출력은 MAP 기준이며 축소 위치는 (309,411) 기준이다.

- Panel X/Y = 703/672. Gear Mode Y, Bottom Bar Y = +5. Gear Number Y, Drivelogic Y = -5. Auto Digit to D 12, Manual Digit to Drive Logic 4(이전 설정 전용), Drive Logic Segment Gap 2, Auto Digit Height 42, Drive Logic Width 48.
- 일반은 하단 바 아래 13px를 배치 기준으로 쓴다. 기존 대비 -4px를 한 번만 적용한다. 중심 X427/544/667, 아이콘과 문구는 원본 PNG 폭·높이 100%, Icon to Text 기본 16px다.
- 축소는 기존 아이콘 50×46, 가로 문구 100%, 블록 86×8 및 겹침 5px를 유지한다. Compact Text X/Y는 +2/-4다. 일반용 배율과 위치를 더하지 않는다.
- HUD 원점 보정 전 (62,200), 두께 3. 출력 좌상단 (182,300), 128×3이다. 색상·활성화 정책은 기존과 같다.

자동 D와 수동은 드라이브 로직의 기준점을 공유한다. 수동 숫자는 D를 대신한다. Gear Number X/Y는 자동 숫자에만 적용하며, Gear Mode X/Y가 D와 수동 숫자에 공통 적용된다. 이전 키 manualDriveLogicGap은 저장 호환용으로 두고 화면과 계산에서 제외한다. 공통 DL은 Auto D to Drive Logic 및 Drivelogic X/Y로 조정한다.

## 기어 간격

Cluster Settings → Gear Spacing에서 자동 슬롯–D 12px, D–DL 6px, DL 내부 피치 보정을 조정한다. [자동·수동 기준 및 단계별 설정](GEAR.md)을 참고한다. 기존 그룹·부품 좌표는 정렬 후 더한다.

[기어 배치](gear.js)는 단수에 따라 전체를 다시 정렬하지 않는다. 높이 42px에서 4단이 58px로 가장 넓다. 작은 숫자 레이어의 우측은 MAP X491이고 자동 D 문자는 공통 +2에서 4px 왼쪽으로 보정해 X503에 둔다. P/R/N은 문자만 표시한다. 수동 숫자는 공통 슬롯 중심에서 왼쪽 6px, 아래 4px로 보정한다. Gear Mode Y와 Bottom Bar Y는 두 표시 모두 +5다. 사용자별 위치·그룹 보정은 계속 사용할 수 있다.

## MAP 기어 이미지

[원본 교체·배치·Select 설정](GEAR.md) · [0.1.8 BENCH 화면과 결과](../../report/2026-12-27_15-16-05/README.md)

계기판 출력과 Cluster Settings의 MAP Detail Widget을 모두 켠다. Gear Position에서 그룹 또는 각 구성요소의 X/Y를 -50~+50px로 조정한다. Reset Gear Position은 위치만 초기화한다. 초기값은 모두 0이다. 기존 HUD 수치와 COMPACT 위치는 별도로 유지한다.

로컬 이미지 빌드에는 ImageMagick 7의 magick과 기존 WebP 도구가 필요하다. 원본 14장을 assets/cluster/main에 둔 채 BASE ./build.sh를 실행한다. 새 checkout에서 개인 PNG가 없으면 원본을 준비해야 한다. 공개 후보는 격리된 Kit 문자 리소스만 사용한다.

## CHECK · Gearbox / Drivelogic

정차 후 메인 오른쪽 아래 **CHECK**를 누른다. HUD와 계기판이 모두 꺼져 있어도 진단할 수 있다. [실차 촬영 순서, 화면 해석과 BENCH 입력](CHECK.md) · [검증 결과](VALIDATION.md)

## MAP 상세 위젯

사용자가 G02에서 기존 MAP 아이콘과 순정 우측 BC·미디어·안내 동시 표시 및 HUD 위치를 확인했다. 0.1.13는 계기판에서 MAP만 사용한다. [상세 표시·신호·BENCH](DETAIL.md)와 [검증 보고서](VALIDATION.md)를 참고한다.

계기판을 켜고 Cluster Settings에서 MAP Detail Widget을 켠다. BMW 및 두 스마트폰 안내의 비활성이 확인되면 상세가 표시된다. CHECK → Summary → Next에서 안내와 기어 상태를 확인한다. 기본값은 축소 Engine이다. MAP을 사용할 수 없으면 계기판 자체 표시를 해제한다.

## 계기판 하단 Drive Mode

[0.1.13 검증과 화면](../../report/2026-12-27_20-35-55/README.md) · [좌표와 스타일](drive_mode.js)

계기판을 켜고 Cluster Settings → MAP Detail Widget을 켠다. 안내가 없다고 확인되면 기어 하단 바 아래 Engine, Suspension, Steering을 차례로 표시한다. Suspension Sport와 Steering Comfort는 고정 시안이다. CHECK의 수신 상태와 구별한다. 안내 중에는 기존 자동 전환·표시 설정에 따라 Engine 가로형만 남긴다. FES 무효·단절·미지원이면 세 칸과 축소 그림을 모두 숨긴다.

Drive Mode Position은 그룹·Engine·Steering·Suspension·Compact Mode 각각 X/Y 1px 단위 ±50이다. 기본값은 0이며 Reset Drive Mode Position은 이 열 축만 복원한다. 먼저 기어와 하단 바를 정렬한 다음 그룹과 개별 보정을 적용한다. 여러 축을 최대로 옮기면 마스크나 MAP 경계를 넘을 수 있다. 축소 Y는 기본값에서 +23까지 전체 아이콘이 MAP 안에 들어간다.

| FES 코드 | 이미지 계열 | 축소 전용 활성 단계 |
|---|---|---|
| 4, 5, 6, 19 | Comfort | 빨강 1 |
| 1, 15 | Sport | 빨강 2 |
| 2, 23 | Sport Plus | 빨강 3 |
| 3, 16 | Sport Individual | 빨강 3 |
| 7, 8, 18 | Efficient | 파랑 1 |
| 9 | Efficient Individual | 파랑 2 |

기존 [FES 디코더](mode.js)와 [계열 분류](panel.js)를 사용한다. 로컬 assets/cluster/drive_mode 원본 18개는 [기어 팩](GEAR.md)에 함께 변환한다. 기존 51×49 리소스는 HUD 색상 참조용으로 유지한다.

## 모드별 HUD

[hud.js](hud.js)는 원본 eco와 sport에서 알파가 255인 픽셀의 최빈 RGB를 사용한다. Eco는 #00A6E8, Sport 세 종류는 #D51000이다. Comfort에는 소켓도 레이어도 만들지 않는다. Eco·Sport에서 Comfort로 가면 즉시 자체 ref를 drop하고 연결을 닫는다. 순정선은 차량이 소유한다.

cluster-render의 image 한 개에 최초 사용 시 생성하는 1×1 RGBA8 단색을 넣고 128×두께로 그린다. 새 파일이나 텍스트, 폰트, 아이콘을 HUD에 보내지 않는다. 색이 같으면 픽셀을 보내지 않고 높이와 위치의 변화는 같은 ref에 set으로 반영한다. 재연결 시 현재 유효한 상태만 복구한다.

## MGU 미세 조정

MAIN의 왼쪽은 각 표시의 독립 토글, 오른쪽은 대상별 설정이다. ON/OFF와 무관하게 미리 설정할 수 있다. [선택 범위](app.json)의 steps는 오름차순 정수다. 화면별 Reset to Default는 해당 화면 항목만 초기화한다.

| 대상 | 키 | 메뉴 | 기본 | 허용값 |
|---|---|---|---:|---|
| Cluster Settings | clusterDetail | MAP Detail Widget | OFF | ON/OFF |
| Cluster Settings | clusterAuto | Auto Compact on Guidance | ON | ON/OFF |
| Cluster Settings | clusterIcon | MAP Drive Mode Icon | ON | ON/OFF |
| HUD Settings | hudX | Line Position X (relative) | 62 | 30–80 |
| HUD Settings | hudY | Line Position Y (relative) | 200 | 200–250 |
| HUD Settings | hudThickness | Line Thickness | 3 | 2–5 |

[layout.js](layout.js)는 기존 저장값을 축별로 검증한다. 기존 키와 토글을 보존한다. 이전 0.1.2의 위쪽 배치와 새 범위가 겹치지 않아, 범위를 벗어나는 값만 해당 기본값으로 복구한다. HUD를 끈 사용자에게 새 HUD 렌더링을 자동으로 활성화하지 않는다. 좌표 저장·반영은 MGU settings와 앱의 설정 변경 콜백을 이용한다. 정수 직접 입력 위젯은 현재 Kit에서 지원하지 않으므로 기존 Numeric 선택 목록을 쓴다. [입력 경로](../../docs/NATIVE_UI.md#cluster-position)

- 이전 clusterMap과 panel 좌표는 저장 호환용 숨김 설정이다. Reset은 표시 중인 설정만 복구한다.
- HUD는 560×280 가시 창의 좌상단이 (0,0)이다. MGU와 저장 파일의 hudX, hudY, BENCH 설정 패널은 이 원점 기준이다. 조정 단위는 1px이다. 폭은 128px로 고정한다.
- 800×480 전체 타깃의 가시 창은 (120,100)에서 시작한다. [Hud.x/y](hud.js)에서 출력 명령을 만들 때만 (120,100)을 더한다. 기본값 (62,200)은 (182,300)에 나타난다. 상대 최솟값 (30,200)은 (150,300), 최댓값 (80,250)은 (200,350)이 된다. 두께와 계기판 좌표에는 오프셋을 적용하지 않는다.
- [layout.js](layout.js)는 0.1.3의 정수 X 150–200을 30–80으로, Y 300–350을 200–250으로 이관한다. 축마다 판정한 뒤 같은 키에 저장한다. 이미 이관한 값과 정상 두께·스위치·계기판 위치를 보존한다. 예전 값 (175,327)은 (55,227)로 저장되고 재기동 후에도 같은 곳에 보인다.
- HUD 조정 범위는 속도·Sport RPM 예약 구역과 겹친다. 순정선과 실제 겹치는지, 속도·경고를 가리지 않는지는 차종과 표시 레이어 순서에 따라 달라진다. 경고 우선권을 해제하지 않는다. 승인된 정차 확인 전에는 HUD를 OFF로 유지한다.

## 데이터

`de.bmw.infotainment.drivingexcitement.FES.statusFESVehicleDynamicSwitchHMI.actualValueModeDrivingExperience`

[신호 계약](../../docs/INTERFACES.md#sakura-drive-mode)과 [앱 권한](app.json)을 참조한다. FES 초기 조회와 변경 통지를 두 출력이 공유한다. 모드 판정에 기어, 패들, M Setup, M1/M2, 진단 조회, 모의 대체값을 사용하지 않는다.

- [mode.js](mode.js)는 BENCH shared/hud.js의 DRIVE_MODE_NAMES에 있는 20개 코드와 원문 이름, 정수 문자열 및 확인된 일반 표기를 처리한다. raw, code, name, 표시 문구, 품질을 구분한다. 예를 들어 1은 SPORT, 2는 SPORT+, 3은 SPORT INDIVIDUAL, 4는 COMFORT, 7은 ECO PRO, 9는 ECO PRO INDIVIDUAL, 10은 ADAPTIVE다. 미지원 값을 SPORT나 COMFORT로 추론하지 않는다.
- CHECK 또는 상세 위젯이 열려 있으면 필요한 구독을 공유한다. 마지막 소비자가 닫히면 프록시와 타이머를 정리한다. 변경형 알림은 연결 상태를 기준으로 유지한다.
- [위젯 수명](widget.js)과 [상세 레이어](detail.js)를 분리한다. HUD와 MAP 연결은 각각 독립적이다. 렌더러 재연결 시 가용 타깃과 크기를 점검한다.

### 렌더러 전제 조건

별도로 제공되는 cluster-render의 프로토콜 v1 및 타깃별 image 레이어 지원이 필요하다. 로컬 CLUSTER 참조 버전은 0.11.0이다. 해당 버전은 최소 지원 버전으로 확정되지 않았다. 차종별 실측과 Store 의존성 대조를 거쳐야 한다. 오류가 나면 자체 표시를 숨기고 다른 앱의 레이어를 직접 제어하지 않는다.

## 개발자 확인

BASE 루트에서 로컬로 실행한다. installable 로컬 빌드는 보유 SDK가 있어야 한다.

```sh
NODE_BIN="$(python3 kit/tools/node22.py)" || exit 1
export NODE_BIN
python3 kit/tools/build.py --preview-only taro_drive_mode
python3 kit/tools/build.py taro_drive_mode
"$NODE_BIN" kit/tools/test_taro_drive_mode.js
"$NODE_BIN" kit/tools/emu.js taro_drive_mode --port 18077
```

## 이미지 빌드

원본은 사용자가 제공한 assets/*.webp 5장이다. [빌드 절차](../../docs/APP_DEVELOPMENT.md#panel-icons)에 따라 libwebp의 dwebp가 PATH에 있는 Mac에서 BASE 빌드를 실행한다. 원본이 바뀌면 BASE를 다시 빌드해야 한다. 패키지는 panel_icons.pack의 .rgba 파일을 한 번 읽고 5개 버퍼 총 49,980바이트를 캐시한다. 같은 타일·같은 위치면 전송을 생략한다. HUD 자산과 설정은 분리되어 있다.

## 개발용 CID

[menu.js](menu.js)가 MAIN_GFX에 타깃별 스위치와 설정 진입 영역, 수신 모드를 그린다. 체크 표시는 Runtime의 설정값에서 다시 읽는다. Kit의 한글 글꼴이 없는 기본 환경에서는 두 문구에 필요한 한글만 직접 그린다. 설정 라벨을 바꾸면 기본 패키지의 글자 모양도 확인한다. 메뉴의 타깃 기호는 직접 그린다. 두 출력과 CHECK 모두 OFF이거나 정상 데이터가 없으면 가운데에 대시가 보인다.

BASE의 웹 에뮬레이터에서 실제 체크 영역을 누른다. 기본 신호 패널에는 FES 입력이 없다. 로컬 HU stub에 같은 필드를 넣어 CID 모드 전환을 확인하려면 빌드 후 아래처럼 실행한다. 각 프레임은 원본 1600×520 Canvas다.

```sh
mkdir -p /tmp/taro-cid
DRIVE_MODE_FRAMES=/tmp/taro-cid "$NODE_BIN" kit/tools/test_taro_drive_mode.js
```

최종 Native RHMI 전환은 [가이드](../../docs/NATIVE_UI.md)를 따라 app.json의 MAIN을 체크박스 두 개와 POSITION 진입 버튼이 있는 목록으로 바꾼다. menu.js의 reset 핸들러와 ui.open 경로를 Native 버튼에 연결한다. SET_HUD 및 SET_CLUSTER를 기존 설정 키에 연결하고 화면 테스트를 Native 이벤트 기준으로 교체한다. background의 신호 구독과 두 Widget은 그대로 쓴다.

## 화면 조정

드롭다운의 위치·두께를 변경하면 [Widget](widget.js)이 해당 대상의 좌표 또는 높이만 보낸다. 신호 선택과 화면 배치에 영향을 주는 설정은 분리해 유지한다. 실차가 다른 해상도를 광고하면 출력을 생략한다. [타깃 규약](../../AGENTS.md#drive-mode-rendering)을 따른다.

## 내비게이션 경로 안내 · MAP BENCH

프로젝트 루트에서 ./cluster_map_run.sh를 실행한다. 기본 http://127.0.0.1:8078/ 에서 Vehicle signals → Manual, 주행 모드, gear 1~8, Gear Program, Drive Logic을 선택한다. Center Screen에서 계기판, MAP Detail Widget, Auto Compact on Guidance, Compact Engine을 켠다. [모의 입력 계약](DETAIL.md) · [BENCH 화면](../../report/2026-12-27_20-35-55/README.md)

Navigation Route Guidance → OFF는 상세, ON은 축소다. OFF로 돌아오면 최신 기어·DL·FES가 보인다. MAP Grid는 20px 눈금, 녹색 테두리는 상세 배치 기준이다. OFF/ON은 경로 신호만 주입한다. 자동 전환 OFF나 계기판 OFF는 기존 표시 정책에 따른다. 설정은 BENCH에 저장되며 모의 제어는 앱 패키지에 들어가지 않는다.

Drive Mode Spacing의 Icon to Text는 알파 기준 0~16px, 기본 16이다. Compact Text X/Y와 Compact Block X/Y는 각각 ±24px로 기존 Compact Mode X/Y 이후 더한다. Block Width는 43~96px이고 높이는 원본 비율을 따라간다. Block Overlap은 원본 기준 0~5px다. 86×8에서 기본값 5는 X=0/81/162다. 축소할 때 각 원점에 폭/86을 곱한다. 순정 안내 가시성은 정차 후 최소 이동으로 확인한다.

## BENCH

map 자체 화면은 BASE에서 아래처럼 독립 실행하고 설정에서 cluster와 clusterIcon을 켠다. 종료 전 원래 설정으로 복원한다. BENCH 화면에는 순정 BC 슬롯 중재가 없다.

```sh
NODE_BIN="$(python3 kit/tools/node22.py)" || exit 1
cd ../apps
PATH="${NODE_BIN%/*}:$PATH" BENCH_NODE="$NODE_BIN" BENCH_TARGET=map BENCH_PORT=28080 "$NODE_BIN" bench/server.js taro_drive_mode
```

현재 로컬 BENCH에는 BASE 앱 링크와 BENCH_TARGET 선택 기능이 이미 있다. 이 환경에서 아래 명령을 각각 실행한다. 한 화면을 종료한 뒤 다음 화면을 시작한다. [독립 실행 지침](../../docs/APP_DEVELOPMENT.md)도 참조한다.

```sh
cd ~/source/mgu/idrive7-apps
BENCH_PORT=18078 ./hud_run.sh
# Ctrl+C
BENCH_PORT=18078 ./cluster_map_run.sh
```

브라우저에서 http://127.0.0.1:18078 을 열고 해당 설정을 켠다. 타깃 표시와 car view, 레이어 윤곽, 실제 픽셀을 대조한다. layout.js 저장 시 BENCH가 앱을 재시작한다. 재시작이 필요할 때 Restart app을 누른다. 아래 값은 개발용 모의 입력이다.

```sh
curl -X POST http://127.0.0.1:18078/drive -H 'Content-Type: application/json' -d '{"value":3}'
curl -X POST http://127.0.0.1:18078/drive -H 'Content-Type: application/json' -d '{"value":61}'
```

첫 요청은 SPORT INDIVIDUAL 아이콘을 표시하고 두 번째는 미지원 입력으로 출력을 해제한다. null은 BENCH에서 다음 알림을 멈춘다. 서비스 가용성 소실은 앱 전용 시험에서 따로 검증한다.

## 근거와 라이선스

- BASE 6b49cb3. kit/tools/build.py, Kit Runtime의 mgu.js·signals.js·canvas.js를 유지한다. 숫자 목록 문자열 공유와 스프라이트 준비는 이 앱에서만 명시적으로 선택한다. 기존 Kit가 제공하는 글꼴과 앱 직접 제작 아이콘을 사용한다.
- BENCH bfecc14. shared/hud.js의 enum과 shared/visible.js의 가시성 모의 기준을 참고했다. Redline 및 Live Data의 분류 차이는 [인터페이스 문서](../../docs/INTERFACES.md#sakura-drive-mode)에 기록했다.
- CLUSTER의 Node 8 클라이언트를 원본 그대로 포함한다. 출처·고정 SHA·권리자 표기는 [NOTICE](NOTICE), 클라이언트 라이선스는 [LICENSE](LICENSE)에 있다. 서비스와 차량 자료는 소스에 포함하지 않는다.

[로컬 검증 기록](VALIDATION.md)
