# M Drive 0.1.162

## 앱 구동 팝업 확인

App Logs에서 NORMAL로 기록한다. app.lifecycle의 snapshot은 현재 프로세스의 초기화 요약이다. 같은 run에서 다시 로그를 켜도 재시작으로 해석하지 않는다. rhmi.stack은 MGU 화면 스택 알림이고 repeated는 앞 알림과 ROOT_APP 포함 여부가 같은지 나타낸다. rhmi.report의 method와 phase는 표시 상태 전송 호출과 로컬 Promise 완료 여부다. rhmi.entry는 진입 요청, rhmi.open은 실제 화면 열기 API 호출이다. screen과 rhmi.focus는 화면 표시 및 포커스 변경이다. exhaust.auto의 begin/end는 실제 AUTO 조회 구간이다. 추적은 기존 앱 로그를 사용하며 진단 요청을 추가하지 않는다.

## M Drive · ID7 메뉴

Config에서 M Cluster와 M HUD를 전환한다. Function에는 Shift Light, Exhaust Flap, HUD Route Guidance, Speed Camera Warnings 순으로 하위 메뉴를 둔다. Settings에서 Cluster와 HUD 설정, Developer Mode를 연다. Back으로 첫 화면에 복귀한다. 배기 화면 진입 시 최신 상태를 읽고 클릭 시 선택 표시만 바꾼다. OPEN/AUTO 응답은 메뉴를 갱신하지 않는다. 진입 동작으로 진단 요청을 보내지 않는다.

RPM, 점멸 간격, 최대 차로 수 버튼을 누르면 다음 값이 저장되며 마지막 값 뒤에는 첫 값으로 돌아간다.

첫 화면에서 M Cluster와 M HUD를 전환한다. Shift Light, Exhaust Flap, Speed Camera Warnings, Cluster Settings와 HUD Settings는 기존 저장값을 공유한다. Route Guidance를 켜면 현재 턴과 현재 거리는 유효한 안내 데이터가 있을 때 항상 표시한다. Next Distance는 Next Turn을 켠 뒤 선택한다.

Developer Mode에서 기존 보정 화면을 열고 Settings → Debug UI / Logs로 진입한다. 로그 수집은 별도로 켠다. Developer 화면에서 물리 Back을 누르면 첫 메뉴로 돌아간다.

ID7 첫 화면의 오른쪽 설명은 assets/rhmi_right의 PNG를 사용한다. Cluster와 HUD는 각 전용 이미지, Function은 M Drive 이미지를 공유한다. Developer Mode와 하위 화면에는 미리보기를 연결하지 않는다.

## 기어 패널 버튼 수신 확인

Settings → Developer Mode ON → Gearbox Signal Capture ON → Debug UI / Logs → App Logs에서 RAW를 선택하고 Debug ON을 누른다. [9번 버튼과 Adaptive·Setup 비교 절차](USB_DEBUG.md#button-probe)를 참고한다. 신호 확인은 읽기 전용이다.


<a id="parked-settings"></a>

## 0.1.117 · MGU와 BENCH 메뉴 숨김 및 복구

이후 안정화된 항목도 같은 규칙으로 관리한다. MGU와 BENCH의 메뉴·초기화 대상에서만 빼고 설정 정의, 기본값, 기존 저장값과 동작 코드를 보존한다. 숨기는 항목과 복원에 필요한 예외를 아래 목록에 기록하고 BENCH 문자열 수를 다시 확인한다.

표시 목록에서만 설정 22개와 전용 초기화 버튼 1개를 제외했다. 아래 항목의 이전 버전 조정 설명은 복구 시 참고한다. 앱은 기존 설정 키·범위·기본값·저장값과 렌더링 코드를 계속 사용한다. 패널별 Reset to Default와 BENCH Reset Layout Defaults는 이 항목을 덮어쓰지 않는다. HUD Gear Display의 기존 ON/OFF 값도 그대로 적용된다.

| 대상 | 숨긴 설정 | 개수 |
|---|---|---:|
| [C] Drive Mode Spacing | Icon to Text, Compact Text X/Y, Compact Block X/Y, Block Overlap, Block Width | 7 |
| [C] Gear X Offset | Gear Number X, Gear Mode X, Drive Logic X | 3 |
| [C] Drive Mode Position | Compact Mode X/Y | 2 |
| [H] Gear Display | P/R/N Enable, Preview, X/Y | 4 |
| [C] / [H] Shift Light | 각 화면의 Position X, Position Y, Scale (%) | 3 + 3 |

### 복구 순서

1. [app.json](app.json)에서 원하는 그룹이나 키의 `hidden: true`를 해제한다. Shift Light는 `clusterShiftX/Y/Scale`과 `hudShiftX/Y/Scale`만 해당한다. Gear Display를 복구할 때는 `hudGearEnabled`, `hudGearPreview`만 해제한다. `hudGearX/Y`는 기존대로 hidden과 sheetSteps를 유지한다. Enable 행을 복구하면 두 좌표도 설정 목록에 함께 나타난다.
2. Drive Mode Spacing을 복구할 때만 POSITION 화면의 items 맨 앞에 `["button", "RESET_MODE_SPACING", "Reset Drive Mode Spacing"]`을 복원한다. 전용 초기화 처리는 [menu.js](menu.js)에 남아 있다.
3. 앱 버전을 올리고 저장소 루트에서 `./build.sh`를 실행한다. MGU, `./cluster_map_run.sh`, `./hud_run.sh`에서 각각 메뉴와 기존 저장값을 확인한다. [공통 메뉴](menu_sections.js)에서 두 화면의 항목을 구성한다. 노출 범위를 의도적으로 바꾸면 설정 숨김 회귀 테스트의 대상 목록도 맞춘다.

기존 BENCH Kit는 hidden 행에도 RHMI 문자열을 만든다. TARO 전용 [BENCH 어댑터](../../kit/tools/bench_taro_gearbox.js)와 [화면 필터](../../kit/tools/bench_taro_ui.py)는 메뉴 생성 시에만 hidden 행을 제외하고 실행용 설정 스키마 전체를 보존한다. 계기판 패널은 `./cluster_run.sh`, MAP과 HUD는 위의 실행 스크립트를 사용한다. 1,024개 한도는 유지한다.

## BMW HUD 자동 전환

Settings → [H] Settings → M View Only (기본 OFF). HUD Display Mode를 ON으로 설정한 뒤 사용한다.
메인 HUD 버튼은 저장된 OFF / ON을 표시한다. M View Only에 따른 실제 출력 상태는 별도로 판정한다.
ON이면 확인된 M 보기에서만 선택한 TARO HUD 기능을 표시한다. 일반 보기, 신호 미확인, 연결 단절 시 자체 HUD 연결을 해제한다.
기능 OFF는 기존 수동 모드로 복귀한다. Display Mode OFF는 항상 우선한다. MAP과 순정 HUD 설정은 독립적이다.
CHECK → Signals → TRACE에서 BMW HUD / TARO를 확인한다. [실차 확인 절차](USB_DEBUG.md#hud-view).


[TBT 벤치 실행 · JSON 반영 · 다음 세션 인수인계](../../docs/TBT_BENCH.md)

## HUD 실시간 TBT · 0.1.89

[Draft 02 차내 이미지 준비](../../docs/TBT_BENCH.md#draft-02-local). 현재 회전과 다음 회전은 각각 current와 next 폴더의 개인용 자산을 우선하고 빠진 기호는 TARO의 코드 도형으로 표시한다. OFF/종료 시 검토 캐시를 지운다.

메인 → **[H] Settings → [H] Display Mode → ON** 후 **[H] TBT → TBT ON / OFF (Live)** 를 켠다. 기본 OFF이며 설정을 저장한다. Box는 위치만 확인하는 기능이다. 정차 Mock과 Live는 별도로 조작한다.

- BMW 순정, CarPlay, Android Auto 중 실제 경로 안내가 활성이고 유효한 회전이 있어야 출력한다. 연결만으로 사용 중인 경로를 만들지 않는다. 순정 안내와 휴대폰 안내에서 실제 제공되는 회전과 차선은 차량별 확인이 필요하다.
- 설정 → Developer Mode → Debug UI / Logs → Signals → TRACE의 **TBT Live / last RX**를 확인한다. List는 안내 목록, Dart는 BMW 현재 안내다. 마지막 RX는 카메라와 공유하는 Dart 수신 시각이다. 순정 안내 활성 중 정차하면 같은 Dart가 다시 오지 않아도 보존한다. 종료, 앱·HUD·Live OFF, 서비스 단절 시 이전 방향을 지운다.
- 연속 회전은 두 지점 사이가 150m 이내이고 이전 회전의 재전송이 아닐 때 표시한다. 반올림된 안내 거리만 있으면 다음 방향만 표시한다. 정확한 간격을 확인할 수 있어야 다음 거리도 표시한다. 현재 편집기의 날짜·거리·도로명 샘플은 Live와 공유하지 않는다.
- HUD BENCH의 BMW Guidance 입력은 두 줄 차로도 주입한다. TRACE의 **TBT lanes / RX**는 활성 출처, 제공자, 가용성, 동기화, 수신 시각과 행별 차선 수를 표시한다. 순정 복귀는 HUD 전체 OFF로 비교한다. 실제 회전교차로·추천 차선·투영 경로·순정 화면과의 공존은 미검증이다.

[Redline 비교 및 SOME/IP 계약](../../docs/REDLINE_SOMEIP.md) · [카메라 수신 확인](../../docs/SPEED_CAMERA_CHECK.md) · [USB 확인](USB_DEBUG.md)

## HUD TBT 정차 Preview

- **Preview Template**에서 Existing Sample은 기존 거리와 한글 샘플 설정을 따른다. 1번은 현재·다음 거리 모두 999.9km, 2번은 둘 다 999m이며 두 템플릿의 위치 문구는 “우회전 좌회전 유턴 초월이편한세상 뽀록이”다. 기존 블록 표시 설정, 글자 수 제한 및 레이아웃을 적용한다. 실시간 경로에서는 템플릿을 사용하지 않는다.

- 메인 → **[H] Settings → [H] Display Mode → ON**. 경로 안내를 종료하고 시동 ON, P 정차 상태에서 **[H] TBT → Mock Preview (P)** 를 켠다. 이 항목은 저장된 예시 화면 전용이다. HUD ON은 출력 허용이며 실시간 경로를 생성하지 않는다.
- Mock 행에서 HUD OFF, Park in P, Guidance active, Shift Light, Speed Camera, 연결 및 합성 상태를 확인한다. 정차 미리보기는 안내 시작, P 해제, HUD OFF 시 취소된다. Box (P)는 별도 위치 확인용 테두리다. 두 미리보기는 서로 배타적이다.
- [H] Display Options → Preview Road Icon에서 고가·지하·터널을 선택한다. 각 블록에서 좌표·크기·불투명도를 조절한다. Reset TBT Layout은 미리보기를 끄고 저장된 샘플의 기본 배치로 복원한다. [C]는 계기판 설정이다.

[모듈별 의존 관계, 메모리 한도와 실차 확인 범위](../../docs/TBT_ARCHITECTURE.md)

## HUD 위치 확인

정차 후 P에서 [H] Settings → [H] Display Mode를 ON으로 설정하고 [H] Box (P) → Box Preview (P)를 켠다. 흰색 1px 테두리 안쪽은 투명하다. X/Y는 HUD 가시 영역(560×280)의 좌상단 기준이다. 초기 X 230, Y 80, Width 330, Height 157이며 각 값은 1px 단위로 조절한다. 상자가 화면 밖으로 나가면 크기를 유지하도록 표시 좌표를 안쪽으로 제한한다.

위치와 크기는 저장되며 Preview는 앱 시작과 절전 복귀 시 꺼진다. P 해제 시 상자가 사라진다. HUD BENCH에서는 모의 데이터로 조절할 수 있다. HUD 슬롯 사용 중 순정 방향 안내 카드가 가려질 수 있으므로 위치 확인 후 Preview를 끈다.

## 로그 확인

앱 메인 오른쪽 아래 Settings → Developer Mode를 켠 뒤 같은 목록의 Debug UI / Logs를 선택한다. MAIN 위에서 Kit 설정 목록을 열어 터치와 iDrive 입력을 유지한다. 별도 렌더러를 사용할 수 없으면 GENERAL을 사용한다.

Debug UI / Logs 진입 시 Summary가 열린다. 상단 탭에서 기록 상태와 USB 연결 상태를 확인할 수 있다.

| 탭 | 기능 |
|---|---|
| Summary | 주행 모드, 기어, HUD, MAP, 배기 및 앱 로그 요약. 항목 선택 시 상세 화면 이동. 기록 시작·중지 |
| Signals | Gearbox, Powertrain, MDrive, History의 Freeze·Clear와 TRACE의 내비·렌더러 상태 확인 |
| Exhaust | Status, History, Test. READ DME는 Test에서 직접 선택한다. |
| App Logs | 기록 레벨, 파일 수·크기, Files 목록, 기록 중지 후 QR 공유와 삭제 |
| USB | 연결 상태만 표시. 읽기 전용 장치도 표시한다. |

화면을 이동해도 사용자가 켠 기록과 Gearbox Signal Capture는 각자 유지된다. App Logs를 떠나면 공유를 종료한다. Back은 진단에서 설정으로 돌아가며 Done은 메인으로 복귀한다.

## 순정 안내와 CHECK 진단

Settings는 MAIN과 같은 Kit canvas에서 열리고 Back으로 돌아간다. Developer Mode를 켜면 Debug UI가 나타난다. 일반 설정 진입만으로 신호 캡처를 시작하지 않는다.

Speed Camera는 BMW Guidance의 카메라 알림과 GuidanceEventList의 차량 기준 전방 목록을 사용한다. 경로가 없어도 설정이 켜진 화면에 데이터를 공급한다. 이동 중 빈 목록 이후에도 차속 알림으로 재조회한다. 연속 요청 실패 세 번 후에는 30초가 지난 뒤 다음 양수 차속 표본에서 재연결한다. 거리·제한속도가 유효하지 않으면 실차값을 만들지 않는다. 모의 Preview는 실차 수신 확인에서 제외한다.


앱은 저장된 HUD·계기판 스위치를 읽고 백그라운드에서 필요한 출력만 시작한다. CHECK → Signals → TRACE는 USB 없이도 열린다. TARO의 HUD 연결·레이어·해제 요청, MAP 배치와 경로 이벤트는 Next로 확인한다. TRACE는 TARO가 기록한 상태만 보여 준다. 순정 HUD의 화살표와 남은 거리는 실제 HUD에서 확인한다.

### 실차 비교용 NAV RX A/B

1. 정차 상태에서 순정 안내가 보이는 목적지로 경로를 유지한다. MAIN의 HUD를 ON으로 선택하고 순정 안내와 TARO가 함께 보이는지 먼저 본다. 조수석 동승자가 촬영하거나 P에서 확인한다.
2. Settings → Developer Mode ON → Debug UI / Logs → Signals → TRACE 첫 쪽에서 A HUD ON과 HUD / MAP을 확인한다. A가 no route feeds / no local handles면 이미 모든 TARO 내비 읽기가 해제된 상태다. 비교를 위해 새 서비스를 켜지 않는다.
3. Cut NAV RX를 누른다. B NAV CUT / no route feeds / no local handles가 될 때까지 기다린다. handles 또는 pending이 남거나 RELEASE ERROR이면 해제 성공으로 보지 않는다. 이 버튼은 TARO가 쓰는 경로와 카메라 소스만 끈다. 안내 자체와 ECU에는 명령을 보내지 않는다. 미수신 정책상 MAP은 안내 전 배치로 돌아가고 카메라 실시간 경고는 중지된다. TEST 전에 카메라 Preview는 꺼 둔다.
4. 동일 화면에서 Restore NAV로 원래 기능 수요를 복구한다. 기존 HUD 연결과 모드·단계, 카메라 스위치 및 저장값은 건드리지 않는다. CID 화면을 나가도 비교 상태는 유지된다. HUD 모드를 바꾸거나 개발자 모드를 끄거나 앱을 재시작·절전하면 해제가 풀린다. USB 기록이 필요 없다.
5. 실제 경로 유지 상태에서 순정 안내와 TRACE를 A→B→A 순서로 비교한다. 마지막으로 HUD OFF 결과를 본다. TEST의 local handles는 Kit 호출의 종료 결과까지만 의미하며, 순정 화면의 물리적 표시·다른 앱의 소유 상태는 판정하지 않는다.

### HUD Display Mode

메인 화면의 HUD 행을 누르면 OFF → ON → OFF 순서로 바뀐다. HUD Settings 첫 행에서 동일한 값을 직접 선택할 수도 있다. 기존 Normal 저장값은 ON으로 읽는다.

| HUD | 평소 | 경로 안내 수신 중 |
|---|---|---|
| OFF | TARO HUD 전체 해제 | 순정 표시만 사용 |
| ON | 활성화한 TARO 기능 표시 | 경로 수신과 무관하게 같은 출력 유지 |

ON은 이미지의 유효성, 위치, 투명도와 기존 기능별 스위치를 유지한다. 순정 안내 표시와 경고를 강제로 제어하지 않는다. 실차에서 순정 화살표와 남은 거리가 보이지 않으면 HUD를 OFF로 전환한다. 앱 재시작 후에도 선택은 유지된다.

MAP 상세 화면에서 Auto Compact on Guidance와 Compact Engine이 모두 켜져 있으면 BMW 경로 상태, CarPlay와 Android Auto의 실제 안내 활성 필드를 함께 읽는다. 어느 하나라도 활성인 동안 컴팩트 엔진을 유지한다. 휴대폰 연결만으로는 전환하지 않는다. HUD ON은 내비 신호와 독립적이며 순정 안내의 동시 표시는 실차 검증이 필요하다.

MAIN → Settings에서 순정 RHMI 메뉴를 연다. Cluster Settings와 HUD Settings의 첫 항목은 해당 출력 스위치다. 최초 이관 때 각 보정 좌표를 중심으로 1픽셀씩 ±50을 제공한다. 저장 후 재시작해도 중심은 유지된다. Reset은 설치 시 확보한 기준으로 돌아간다. 저장 위치가 화면 가장자리에 있으면 실제 출력은 기존 대상의 안전 범위에서 제한된다.

Developer Mode를 켜면 Debug UI로 CHECK에 진입한다. Gearbox Signal Capture는 별도의 수집 스위치다. 켠 채로 페이지를 나가면 수집이 유지된다. 필요할 때만 켜고 수집을 마치면 끈다. 앱 로그 기록은 App Logs에서 별도로 켜며 시작 시 기본 OFF다.

CHECK → Exhaust → History는 기존 동작 시점과 오류, 제어 응답, 피드백을 보여 준다. 페이지를 열어도 진단 요청이 발생하지 않는다. OEM ACK는 ECU의 제어권 반환 응답이다. 실제 이동량은 미확인이다. [검증 절차](VALIDATION.md)

## App Logs · USB 연결 상태

앱에 기록하려면 App Logs에서 Debug ON을 선택한다. 1MB씩 최대 10개를 유지한다. Debug OFF 후 Redline QR → Start sharing으로 별도 설치한 redline-lead의 ZIP 공유를 사용한다. 기존 Share QR → 휴대폰 Download logs로 gzip 파일을 받고 Delete로 지운다. [저장 경로와 다운로드 절차](USB_DEBUG.md)를 참고한다.

MAIN → Settings → Developer Mode ON → Debug UI / Logs → App Logs로 들어가 기록 상태와 USB 연결을 확인한다. 로그 기록은 실행 시 OFF이며 USB와 독립적이다. [기록·QR 공유 및 USB 메뉴 복구](USB_DEBUG.md).

`taro_drive_mode`는 iDrive 7의 읽기 전용 주행 모드 앱이다. 최초 설정은 둘 다 OFF다.

| MAIN 체크박스 | 출력 |
|---|---|
| HUD 드라이브 모드 | COMFORT(흰색 사선), ECO, SPORT, SPORT PLUS, SPORT INDIVIDUAL 전용 PNG |
| Cluster Drive Mode | MAP 아이콘 또는 상세 위젯 |

Runtime이 체크박스 두 개를 저장한다. 앱을 다시 시작하면 설정만 복구하고 새 FES 입력을 기다린다. CID의 Back/Home은 설정을 바꾸지 않는다. MainApp의 자동 시작과 백그라운드 실행이 허용되어야 화면을 닫은 상태에서도 동작한다. 앱 종료 및 Stop all은 두 표시를 정리한다. 렌더러는 별도 서비스이며 이 앱은 설치·재시작·차량 제어를 수행하지 않는다.

## HUD 기능별 해제와 순정 안내 비교

HUD Settings에서 HUD Display Mode는 OFF / ON을 유지한다. Gear Display → HUD P/R/N Enable, HUD Drive Mode Enable, HUD Drive Logic Enable, HUD Speed Camera Enable 및 HUD Shift Light는 각자 독립적이다. Drive Mode는 기존 사용자 표시를 유지하기 위해 기본 ON이다. COMFORT는 그 안의 별도 옵션이다.

기능 OFF는 해당 Preview를 종료하고 숨겨 둔 레이어까지 drop한다. 다른 출력은 같은 연결을 계속 쓰고 마지막 출력이 사라지면 HUD 연결도 닫는다. CHECK → Signals → TRACE의 HUD 행에는 요청 중인 기능과 등록된 이미지 수(refs)가 표시된다. 이는 차량의 실제 슬롯 수와 다르다.

정차 상태에서 순정 안내를 유지하고 Shift Light까지 모두 끄고 Preview를 해제한다. TRACE의 closed / empty를 확인한 뒤 한 번에 한 기능만 켰다가 끈다. 각 전환에서 렌더러의 해제 지연을 고려해 5초 이상 기다린다. 켰을 때 실제 이미지가 있어야 비교할 수 있다. P/R/N과 DL은 확인된 P에서 각 Preview를 사용하고 카메라는 Force Preview로 확인한다. 순정 안내가 사라지면 마스터를 끈다.

## HUD Drive Logic · Gear Display

HUD Settings에서 HUD COMFORT Enable을 끄면 실제 COMFORT 계열의 드라이브 모드만 숨긴다. 기본 ON이다. HUD Drive Mode Preview는 별도로 선택한 보정 이미지를 보여준다.

HUD Drive Mode Opacity (%)와 Drive Logic → HUD Drive Logic Opacity (%)는 각각 0~100%, 5% 단위이며 기본값은 100%다. 100%는 원본 알파를 유지하고 0%에서는 해당 이미지를 숨긴다. DL의 꺼진 단계는 선택한 값의 절반이다. 순정 표시와 P/R/N, 카메라, Shift Light에는 배율을 적용하지 않는다.


HUD 메인 스위치를 켠 뒤 HUD Settings에서 두 기능을 각각 사용한다. 처음 설치하면 각 Enable과 Preview는 OFF다.

| 메뉴 | 주행 중 표시 | 정차 위치 확인 |
|---|---|---|
| Drive Logic | HUD Drive Logic Enable · 유효한 전진 프로그램과 수신 단계 1~3 | HUD Drive Logic Preview · 3단계 견본 |
| Gear Display | HUD P/R/N Enable · 명시적으로 확인한 P/R/N 한 글자 | HUD P/R/N Preview · P 견본 |

HUD BENCH(./hud_run.sh)는 Gear Position 미선택 또는 D에서도 Preview를 켜면 P 또는 DL3를 표시한다. Gear Position에서 R/N을 선택하거나 D에서 Drive Logic 단계를 바꿔 보정한다. BENCH와 차량 모두 HUD와 해당 기능의 Enable을 먼저 켠다. 모의 수신 상태를 점검할 때는 Preview를 끄고 HUD 메인과 각 Enable을 켠다.

두 Preview는 차량에서 P가 확인됐을 때 해당 Enable이 켜져 있으면 작동한다. 서로 전환하면 앞의 견본은 꺼진다. P 이탈, 위치 유효성 상실, 재시작, 절전 시 해제한다. 실제 P/R/N에서는 일반 DL 단계를 지운다. D/S/수동에서는 전진 단수와 프로그램 문자를 그리지 않는다. 차량의 순정 기어 레이어는 계속 차량이 관리한다.

HUD Settings → Drive Logic → HUD Drive Logic X는 -307~+120px까지 1px씩 조정한다. 기본값은 -140px이고 Y는 +26px이다. -307에서 아이콘 왼쪽 끝이 가시창 X=0에 맞는다. Drive Logic Y와 Gear Display X/Y는 기존 ±120px 범위다. 음수는 왼쪽·위쪽이며 0은 원래 위치다. MGU 목록과 BENCH에서 변경하면 즉시 적용되며 저장된다. HUD Settings의 기본값 복원은 HUD 전체에 적용된다. 기어 X/Y 기본값은 -115/+25, Drive Logic은 -120/0이다. HUD와 MAP은 P/R/N이 500ms 지속된 뒤 문자를 표시하고 전진·미확인·해제 시 즉시 숨긴다. 저장값은 업그레이드할 때 유지한다.

| 대상 | 가시창 기준 중심 | 800×480 기준 중심 | 레이어 |
|---|---|---|---|
| P/R/N | 180,170 | 300,270 | 53×42, 원본 98×78 |
| Drive Logic | 184,203 | 304,303 | 34×26, 원본 상단부터 Y 0/10/19 |

위치는 BENCH 예약 영역 오른쪽에서 시작하는 보정 후보이다. 정차 중 실제 순정 표시·미디어·경고·안내 영역을 확인하고 맞춘다. 카메라, RPM, 색상 바와 겹치는 새 기어 표시만 보류한다. 순정 레이어의 정확한 범위 및 지점별 마스킹은 실차에서 확인해야 한다.

HUD Drive Logic은 assets/hud/drive_logic/drive_logic_{1,2,3}_hud.png를 1:1로 사용한다. 투명 캔버스를 유지하고 아래부터 1~3칸을 점등한다. 기본 위치는 BENCH의 순정 속도·RPM 예약 범위 안이다. 정차 중 점검 후 보정한다.

HUD와 MAP은 같은 [VI/MD 스냅샷](vehicle.js), [P/R/N 타일 및 단계 밝기](gear.js)를 사용한다. 실제 프로그램 S의 명시적 DL 기호도 HUD에서만 허용한다. 단계가 없는 S나 단수 숫자로 단계를 합성하지 않는다. [확인 범위](DETAIL.md)와 [모의 검사](../../kit/tools/test_taro_startup.js)를 참고한다.

## Speed Camera

- BENCH → Speed Camera → Speed + Signal로 신호·과속 복합 단속 표지를 확인한다. MAP과 HUD에서 각각 카메라를 활성화하고 두 Force Preview는 끈다. 경고 점멸은 기존 +4km/h와 500ms 주기를 공유한다. MAP은 원본 배경 기준 X 246, Y 25에 28×12 표시를 두 색상에 한 번씩 합성한다. HUD는 51×53 전용 배경을 사용한다.
- 실차에서는 Settings → Developer Mode → Debug UI / Logs → Signals → Gearbox에서 Last camera icon ID를 확인한다. 현재 세션의 마지막 유효한 카메라 이벤트에서 확인한 리소스 ID다. 일반 단속과 복합 단속을 각각 대조하기 전에는 실차 복합 단속 ID 목록을 비워 둔다. 같은 ID가 두 유형에 사용되면 추가 신호 확인이 필요하다. 경로, URL, 아이콘 픽셀이나 지도 타일을 수집하지 않는다.

- 출력할 계기판 또는 HUD의 메인 스위치를 켠 뒤 각 Settings → Speed Camera에서 해당 화면을 활성화한다. Speed Camera 기본값은 계기판 ON, HUD OFF다. MAP은 600m 이내에서 제한속도 +4km/h부터 정상(흰색)과 경고(빨간색)를 500ms 간격으로 전환한다. HUD는 51×53 원본 크기로 1~600m에서 표시하고 +4km/h부터 500ms마다 기본/경고 색상을 교대한다. 5~160km/h의 5단위 셀만 사용한다.
- Cluster Settings → Speed Camera → MAP Scale (%)의 기본값 100은 전체 표지와 거리, 아이콘, 진행 바를 300×62 원본 좌표에 1:1로 합성한다. 이전에 저장한 배율은 이 항목에서 100으로 맞춘다.
- HUD의 제한속도는 (4,5)에 42×42 원본 셀을 배치한다. 거리와 m은 1px 간격으로 묶고 X=floor((51−전체 폭)/2)로 중앙 정렬한다. 거리 숫자 Y=40, m Y=43으로 하단을 Y=50에 맞춘다.
- MAP X/Y에서 0은 Shift Light를 따른다. HUD Settings → Speed Camera에서 X(왼쪽 끝, -119~504)와 Y(중심)를 저장한다. X 1은 가시창의 첫 픽셀이며 1칸은 1px이다. X 0은 왼쪽 1px, X -1은 왼쪽 2px다. 기본 X 2, Y 253은 전체 타깃의 좌상단 (121,327)에 해당한다. 구버전의 오른쪽 끝 X 57 이상은 56을 빼면 같은 위치다. Y -72~351은 480px 전체 타깃에서 53px 레이어가 잘리지 않는 범위다. BENCH 가시창 안에 완전히 들어오는 Y는 26~253이다. 왼쪽에서 Y 109 이상은 순정 속도 영역과 겹칠 수 있어 정차 상태에서 Force Preview로 확인한다. MAP은 오른쪽 X 690 기준으로 기본 100%에서 300×62 전체를 배치하며 좌표·숫자 보정과 미리보기를 유지한다. BENCH의 MAP X/Y는 현재 표시 좌표에서 방향키로 1px씩 조정하며, 0을 입력하면 Shift Light 위치를 다시 따른다. MAP Force Preview에서 Preview Distance (m)를 0~600으로 지정한다. 0m는 최대 길이, 600m는 최소 길이다. BENCH에서는 숫자를 입력하고 Enter로 적용한다. MAP Scale은 50~150%이며 레이어 크기로 조정한다. MAP 기본 X는 695, Distance Y는 -1, m 보정은 Y +3, 간격 4px이다. 기존 MAP 높이 설정은 보존만 한다. HUD는 assets/speedlimit/hud의 PNG 또는 WebP 및 JSON cell을 빌드 시 패킹한다. 기본/경고 53px 레이어를 캐시하고 점멸 시 가시성만 바꾼다.
- MAP [렌더러](map_camera.js)는 assets/cluster/speed_limit의 13개 원본을 [빌드](../../kit/tools/pack_gear.py) 시 RGBA8로 패킹한다. sample.png는 빌드 대상에서 제외한다. 1234567890 순서의 제한속도 148×22, 거리 100×17 시트를 각각 통째로 보존한다. 기본 배치는 배경 좌상단에서 바 (57,13), 아이콘 (70,21), 거리 (106,25), m (140,27), 제한속도 중심 (31,31)이다. 거리 600/450/300/150/0m의 너비는 119/149/179/209/239px다. 0m 명시 수신 시에만 마지막 단계를 표시하며 종료·만료 시 감춘다.
- 렌더러에 각 색상별로 바, 전경, 표지 숫자 레이어를 한 번씩 등록한다. 거리 갱신은 바 끝과 숫자 영역만 전송한다. 점멸은 가시성만 변경한다. 1:1 출력 기준이며 런타임에 비트맵 크기를 바꾸거나 폰트를 사용하지 않는다.
- Force Preview는 해당 화면의 보정용 예시(80, 600m)다. 예시 표시를 끄면 수신된 데이터로 복귀한다. 시동 시 예시는 복구하지 않는다. MAP은 Speed Camera를 우선하며 HUD에서는 Shift Light와 카메라가 독립적으로 동작한다.
- BENCH에서 Speed Camera → Point / Section Start / Section End / OFF를 선택한다. Limit 80, Speed 83→84, Distance 601→600→99→0으로 확인한다. Shift Light ON/OFF, MAP Route Guidance OFF/ON로 화면 전환을 확인한다. 고정 표본은 BENCH 전용 어댑터가 전달한다.
- 신호와 실차 확인 범위는 [읽기 계약](../../docs/INTERFACES.md#speed-camera)을 참고한다. BASE 빌드 후 node kit/tools/test_taro_camera.js로 검증한다.

## Shift Light

Cluster Settings / HUD Settings → Shift Light. 각 화면의 기존 출력 스위치를 먼저 켠다. MAP은 경로 안내가 비활성인 상세 화면에서만 사용한다. HUD ON에서는 안내 중에도 유지하며 주행 모드 색상 바와 별도 레이어를 쓴다. 공유 모드와 RPM 설정은 어느 쪽에서 변경해도 양쪽에 반영한다.

| 항목 | 기본값 | 동작 |
|---|---|---|
| MAP Shift Light / HUD Shift Light | ON / ON | 화면별 독립 스위치 |
| Auto Mode Enabled | OFF | 확인된 D 또는 자동 S |
| Manual Mode Enabled | ON | 기존 M 및 Paddle 판정 |
| P Mode Enabled | ON | 실제 P 신호에서만 독립 적용 |
| Test Mode | OFF | MAP·HUD 공통. 실제 RPM에 따라 500부터 점등, 1000부터 적색, 1200부터 점멸한다. 끄면 기존 RPM 설정이 즉시 적용된다. |
| Position Preview | 화면별 OFF | 해당 화면에만 0번 테두리를 고정. RPM·프로그램·점멸 및 개별 Shift Light 스위치보다 우선. 해제 즉시 현재 단계로 복귀 |

Test Mode에서도 기어별 활성화 조건과 점멸 간격을 유지한다. 정차 P에서 확인하려면 P Mode Enabled를 켜고 Position Preview를 끈다. 테스트 후 Test Mode를 해제한다.

R/N, 판정 불가, RPM 무효, 서비스 연결 해제 시 정상 점등을 해제한다. 동일 차량 RPM 시료로 단계를 한 번 계산한다. 점멸 중인 활성 표면만 하나의 타이머를 공유한다. MAP은 바깥에서 중앙으로, HUD는 왼쪽에서 오른쪽으로 점등한다. 0단계도 실제 이미지다.

- HUD는 402×35 원본 10장(assets/hud/shift_light/shift_light_hud_{0..8,red}.png)을 사용한다. HUD 가시창의 로컬 중심 기준 기본 설정은 X 370, Y 7, Scale 100%. 기본 배율에서 가시창 경계 보정 후 중심은 (359,18), 800×480 기준 좌상단은 (278,100), 아래쪽 경계는 Y 135이다. 조정 범위 X 81~480, Y 7~263. 전체 이미지가 가시창 안에 들어오도록 보정하며, 왼쪽 경계가 절대 X 350 미만이면 하단을 Y 235로 제한한다. 100% 실효 중심 범위는 X 201~359, Y 18~118이다. 더 아래로 옮기려면 Scale 40%, X 480으로 우측에 둔다. 이때 Y 263까지 사용 가능하다. BENCH 속도·Sport 예약 영역을 비우며 기존 선의 좌표와 FES 색상을 독립적으로 유지한다. 차량별 마스킹과 안내 가시성은 실차 미검증.
- MAP/HUD 모두 동시 출력 시 두 창의 시뮬레이션 프로세스는 독립적이다. 타이머 위상 일치는 같은 앱 프로세스에서 검증한다. 워밍된 점멸은 레이어 가시성만 바꾼다. HUD RPM 표시용 두 번째 CDS 구독은 없다.
- ./hud_run.sh 또는 ./cluster_map_run.sh에서 Manual (RPM slider), Gear Position D, Gear Program Manual D 혹은 Paddle, RPM 2499/2500/4999/5000/5199/5200을 확인한다. 자동, 수동, P별 토글과 화면별 Preview 및 위치·크기 조정을 확인한다. 미리보기는 보정 후 끈다.

- Start 2500 이상 Red 5000 미만에서 floor(9 × (RPM − Start) / (Red − Start))로 0~8단계를 선택한다. Red 이상은 적색, Flash 5200 이상은 red ↔ 0을 100ms씩 표시한다. Start < Red < Flash 순서가 잘못되면 숨긴다.
- MAP Shift Light의 기본 배율은 100%, 조정 범위는 40~200%다. 저장한 수치가 있으면 유지한다. Cluster Settings → Shift Light에서 Shift Light Scale (%)을 100으로 선택하면 다른 설정을 바꾸지 않고 새 기준을 확인할 수 있다.
- BENCH는 100%에서 454×56px, 200%에서 908×112px이다. 실차에서 100%가 약 65%로 보인다는 관찰을 기준으로 렌더러 hello의 backend가 id7 또는 id8일 때만 MAP에 100/65 보정을 적용한다. 100%는 698×86px, 130%는 908×112px이다. 화면 좌우로 잘리지 않도록 비율을 유지하며 가로 최대 1088px로 제한한다. 160~200%에서 실차 요청 크기는 같은 상한에 도달한다. 실차 보정량은 정차 상태에서 확인해야 한다.
- MAP X 544, Y 80은 지정한 중심점이다. Position Y는 0~156px 범위에서 1px 단위로 조절한다. 기어와 겹치지 않도록 이미지 하단은 156px, 상단은 0px로 제한한다. 이 때문에 배율에 따라 끝값이 같은 위치로 보일 수 있다. 상단 모델명과 겹치는 동안에만 모델명을 숨긴다. HUD는 별도 hudShift 설정과 원래의 위치·비율을 사용한다.
- Kit Car와 같은 de.bmw.infotainment.vehicle.CDS.statusEngineSpeed2.actualValueRPMEngineCrankshaft(raw UInt16 × 0.25, 65535 제외). Getter 25, notifier 32793, group 1. 로컬 카탈로그·Kit Car·Redline 기준, 대상 차량 수신 미검증.
- 로컬 assets/cluster/shift_light/shift_light_{0..8,red}.png 454×56 10장을 gear.pack에 RGBA8로 포함한다. 공개 패키지에서 제외한다. 사용한 단계만 올리고 세션별로 재사용한다.
- ./cluster_map_run.sh → Cluster + MAP Detail ON → Manual (RPM slider) → MAP Route Guidance OFF → Gear Position D → Gear Program Manual D 또는 Auto D + Paddle Manual. RPM 슬라이더로 단계를 바꾼다. Auto D로 복귀 시 숨김을 확인한다. Reset Layout Defaults는 활성 스위치 및 배치와 임계값도 복원한다.

Shift Light 설정은 Bench 재시작 시에도 유지된다. 전용 기본값은 Reset Layout Defaults에서 복원한다.

## MAP Background

M Drive → Settings → Cluster → Background Image 버튼을 누르면 V1과 V2가 전환된다. 기본값은 V2이다. Background ON/OFF는 공통이며 Center Widget 활성 시 경로 안내가 꺼져 있는 MAP 상세 화면 최하단(z -1000)에 배경을 표시한다. 운전 모드·기어 등 전경의 위치는 두 이미지에 공통이다.

Developer Mode의 Cluster → Background와 MAP BENCH에는 선택한 프로필의 5개 값만 나온다. X/Y는 MAP 좌상단 기준이며, 원본 비율을 유지하고 Width/Height 상자에 맞춰 표시한다. Opacity 100%는 PNG 원본의 알파를 유지한다.

| Background Image | 로컬 PNG (assets/cluster/main) | X / Y | Width × Height | Opacity |
|---|---|---|---|---|
| V1 | cluster_background.png | 60 / 10 | 1020 × 460 | 35% |
| V2 | cluster_background_v3.png | 354 / 249 | 380 × 62 | 90% |

V2의 Y는 MGU와 MAP BENCH에서 200~300px 범위를 1px씩 조정하며 기본값은 249px이다.

V1은 기존 clusterBackgroundX/Y/Width/Height/Opacity를 사용한다. V2는 clusterBackgroundV2X/Y/Width/Height/Opacity에 독립적으로 저장한다. Cluster 설정 전체 초기화 또는 BENCH Reset Layout Defaults를 누르면 두 배경이 모두 기본값으로 돌아간다.

로컬 gear.pack에 두 PNG와 계기판 배기 아이콘 exhaust.png를 RGBA8로 포함한다. 소유자 제공 원본은 Git 제외 대상이며 Store 스테이징은 기존 정책대로 배경을 포함하지 않는다. ./cluster_map_run.sh에서 Background Image를 바꾼 뒤 MAP Route Guidance 전환으로 숨김과 복원을 확인한다.

## Exhaust Flap · 0.1.61

Settings → Exhaust Flap Enabled는 기능 전체 스위치다. 기존 사용 방식 유지를 위해 기본 ON이며, ON 자체는 개방 요청이 아니다. OFF 시 MAIN 조작과 진단 읽기·아이콘 테스트를 차단하고 계기판 아이콘을 숨기며 예약 조회를 취소한다. 진행 중인 읽기의 늦은 결과는 무시한다. 개방 제어 중이면 기존 순정 반환 절차만 수행한다. 다시 켜도 강제 개방은 자동 재개되지 않는다. 아래는 기능 ON 기준이다.


로컬 설치본의 MAIN → Exhaust Flap에서 ON으로 개방 제어를 요청하고 OFF로 이 앱의 제어권을 순정 DME에 반환한다. OEM에서는 순정 주행 조건이 플랩 위치를 결정한다. AUTO 옆에 마지막 개방/닫힘 구동 결과나 UNKNOWN을 표시한다. 기계적 각도와 제어권은 구분하며 저장된 ON을 자동 적용하지 않는다. 차량 제어용 OPEN과 OEM만 사용하고 자동 시동/정지 설정은 건드리지 않는다. 배기 관련 파일 로그는 생성하지 않는다.

CHECK → Exhaust → Test → READ DME는 기어 위치와 무관하게 읽기만 수행한다. 테스트 화면 활성, 세션 연결, 시동 확인 및 제어 OFF가 필요하다. TEST 100%와 TEST 50%는 기어 신호와 무관하게 계기판 모의 아이콘만 10초간 표시하며 차량에 명령을 보내지 않는다. 인덱스/계열/피드백을 표시한다. READ DME와 수동 OPEN은 식별값과 플랩 피드백으로 계열을 확인한다. SW 버전은 조회하지 않는다. READ DME만으로 제어권을 얻지 않는다. DME8의 %는 구동 출력률이며 기계적인 개방률은 미확인이다. 실차에서 확인한 기능은 [참조 패키지](../../docs/EXHAUST_FLAP_AND_GENTLEMAN.md)이며 이 앱의 실차 적용 결과는 미검증이다. 점화 상태가 불명확하거나 진단 응답이 없으면 제어를 중단한다. 통신이 끊기거나 앱이 강제 종료되면 OEM 반납 응답을 확인할 수 없다. 확인되지 않은 상태는 UNKNOWN으로 처리한다.

### 배기 플랩 조회 주기와 계기판 아이콘

AUTO 체크는 요청 모드다. 전환 중이거나 실패·무응답인 경우에도 메뉴명은 AUTO로 고정한다.

AUTO와 수동 조회, OPEN 전 확인은 같은 시동·진단 연결에서 유효 응답으로 확인한 DME 식별자와 피드백 형식만 공유한다. 피드백 수치는 매번 다시 읽는다. 시동 변경, 관측 중단, 연결 유실 또는 관측 오류 후에는 재식별한다. OPEN의 현재 요청값·제어 가능 여부 확인과 OEM 반환 절차는 별도다.

| 동작 | 읽는 시점 | 계기판 반영 |
|---|---|---|
| 순정 제어(AUTO/OEM) | 시동 및 계기판 활성 확인 후 최초 조회. 이후 2초마다 조회 시도. 진행 중인 회차는 건너뜀 | 회색 유지. 구동 표본은 MGU에서 확인 |
| 강제 OPEN | 요청 응답 후 검증. 이후 검증 완료 약 2초 뒤 재확인 | 요청·제어권·개방 검증이 모두 유효할 때만 흰색 |
| OPEN 유지 | 개방 요청 갱신 후 재검증 | 유지 중 흰색, 검증 실패 시 회색 |
| OFF → OEM | 제어권 반환 응답 확인 후 조건이 맞으면 2초 뒤 다시 관찰 | OFF를 누른 즉시 회색. 반환 실패는 별도 오류로 표시 |
| CHECK → Exhaust → Test → READ DME | 수동 읽기 한 번 | 진단 표본만 갱신 |

**시간 예시** — 통신 지연을 생략하면 OPEN은 0초에 개방과 검증, 2·4·6·8·10·12·14초에 검증, 16초에 개방 갱신과 검증을 수행한다. 15초는 갱신 가능한 최소 경과 시간이다. 마지막 성공 후 7.5초 동안 다음 검증이 끝나지 않으면 OPEN 유지를 중단하고 제어권 반환을 요청한다. 반환이 확인되지 않으면 UNKNOWN으로 처리한다.

**아이콘 의미** — MAP 상세·축소 화면 모두 TARO 강제 개방 유지가 확인되면 흰색 100%, 그 외에는 회색 50%다. 냉간 시동으로 순정 DME가 열어도 회색이다. 회색만으로 기계적 닫힘이나 OEM 반환 성공을 확정할 수 없다. DME8 구동값은 MGU와 로그에서 별도 확인한다. DME9의 OPEN ACK만으로는 흰색이 되지 않는다. Test의 모의 아이콘은 예외다.

근거 코드 — [OEM 조회 및 계기판 갱신](main.js), [OPEN 검증·갱신 및 반환](flap_controller.js), [피드백 판정](exhaust.js), [아이콘 투명도](detail.js). 로컬 모의 검증은 `node kit/tools/test_taro_startup.js`와 `node kit/tools/test_taro_exhaust.js`를 사용한다. 실차 냉간 종료 후 아이콘 전환 시간은 미검증이다.

### 표시와 위치

Cluster Settings → Exhaust Icon에서 X 600–769, Y 360–442, Width 21–84를 1px씩 조절한다. 계기판 MAP 로컬 좌상단 기본값은 (690,395), 표시 크기는 84×72이다. 폭만 선택하면 높이는 원본 비율로 계산한다. Compact 엔진 영역과 충돌하거나 가시 범위를 벗어나는 조합은 숨긴다. Reset to Default로 복원한다.

### 진단 동작과 모의 검증

[Engine Config](../live_adjustments/README.md)의 강제 유지, 주행 모드 자동화, 스티어링 휠 단축키가 동시에 동작하면 서로의 제어를 덮어쓸 수 있다. 앱 창을 닫아도 자동 유지가 계속될 수 있다. 두 앱 사이에는 공유 잠금이 없다. 예상과 다른 제어 응답이 감지되면 세션을 폐기하고 재요청을 멈춘다. 동일한 시점과 동일한 응답을 완전히 구분할 수 없어 동시 사용은 지원하지 않는다.

- 로컬 BASE 빌드 후 Node 22에서 `node kit/tools/test_taro_exhaust.js`로 메모리 대역을 시험한다. 차량에는 연결하지 않는다.
- `./cluster_map_run.sh` → 계기판과 Compact Engine 활성화 → MAP Route Guidance ON → Exhaust Flap (preview)에서 UNKNOWN / OPEN / OEM 선택. OFF에서 일반 레이아웃을 다시 확인한다. 이 선택은 호스트에서만 표시 상태를 주입하며 진단을 호출하지 않는다.
- 사용자 제공 84×72 RGBA PNG는 로컬 assets/cluster/main/exhaust.png에 두고 gear.pack에 포함한다. Store 검토 후보는 독립 EX 글리프를 쓰고 진단 프록시 요청을 제외한다. 기존 승인 해시 검증은 그대로 적용한다.

## 시동 및 절전 복귀

저장 설정을 먼저 읽고 켜진 출력만 연결한다. Redline의 차량 종료 구간 처리와 Kit의 전원 감시를 사용한다. 절전과 차량 종료 시 출력과 세션 값을 비우고 복귀하면 다시 구독한다. 렌더러만 재연결되면 현재 세션에서 수신한 유효값을 재사용한다. [DriveInit]의 ready, first=getter 또는 first=notification, first frame queued로 두 경로의 순서를 구분한다. 전송 기록만으로 실제 화면 표시를 확정할 수 없다.

기어 위치는 VehicleInformation의 명시적인 statusActualStageDrive를 사용한다. 보조 statusGearSelectionDrive의 P/R/N은 위치를 제공한다. 위치 필드가 생략된 경우 실단수, 주 표본 미수신 시 보조 전진 1~8단을 MD 표시 프로그램과 함께 사용해 단수·프로그램·DL을 복원한다. 기어 레버 위치는 별도로 관리한다. CHECK의 VI stage / gear / selection과 MD 원문을 함께 확인한다. [표시 조건](DETAIL.md)

## Gear Program

MAP BENCH에서 Vehicle signals → Manual → Gear Position D → Gear Program을 선택한다. Auto D의 작은 숫자는 50%, Auto D + Paddle Manual은 100%, Manual D는 큰 숫자만 표시한다. [입력 근거와 CHECK 수집법](DETAIL.md#gear-source) · [모의 검증](../../report/2026-12-27_21-56-47/README.md)

## MAP 설정

Cluster Settings → [Gear X Offset](GEAR.md)에서 Gear Number X(자동·패들 단수), Gear Mode X(D·수동 큰 숫자·P/R/N), Drive Logic X(3단 묶음)를 독립 조절한다. 기본값은 순서대로 -3, -5, 0이며 범위는 -50~+50px, 왼쪽은 음수, 오른쪽은 양수다. 이전에 제거한 기어 보정 키는 읽지 않는다. 일반 모드의 엔진, 서스펜션, 스티어링은 하단 바 기준으로 고정된다. 내비 축소 모드의 Compact Mode X/Y, 아이콘과 문구 간격 및 블록 조정은 유지한다.

## 기본 배치

유효한 저장값은 자신이 선택한 값이 기본값과 같았더라도 유지한다. 새로 설치하거나 Cluster Settings와 HUD Settings에서 각각 Reset to Default를 실행하면 확정 기본값이 적용된다. 기존 계기판·HUD ON/OFF 상태는 그대로다. Panel X/Y는 기존 저장 형식 호환용이다. 현재 출력은 MAP 기준이며 축소 위치는 (309,411) 기준이다.

- P/R/N과 D의 위치, 자동 단수 슬롯, 수동 숫자와 DL 및 구분선은 [gear.js](gear.js)에 고정한다.
- 일반은 하단 바 아래 13px를 배치 기준으로 쓴다. 기존 대비 -4px를 한 번만 적용한다. 중심 X427/544/667, 아이콘과 문구는 원본 PNG 폭·높이 100%, Icon to Text 기본 16px다.
- 경로 안내 중에는 엔진 아이콘 62×57과 가로 문구 6종을 원본 100%로 표시한다. 아이콘의 가시 오른쪽 끝에서 문구와 블록을 정렬하며, 블록 86×8 및 겹침 5px를 유지한다. Compact Text X/Y는 +2/-4다. 일반용 배율과 위치를 더하지 않는다.
- HUD 기준점 (58,228)에서 이미지 좌상단은 (178,324)이며 크기는 36×4px이다.

[기어 배치](gear.js)는 자동 1~8단 공용 슬롯과 D의 기준점을 사용한다. 수동 숫자는 D를 대신하며 DL은 같은 자리에 남는다. [리소스와 신호](GEAR.md)를 참고한다.

## CHECK · Gearbox / Drivelogic

정차 후 메인 오른쪽 아래 **Settings**에서 Developer Mode를 켜고 Debug UI를 누른다. HUD와 계기판이 모두 꺼져 있어도 진단할 수 있다. [실차 촬영 순서, 화면 해석과 BENCH 입력](CHECK.md) · [검증 결과](VALIDATION.md)

## MAP 상세 위젯

사용자가 G02에서 기존 MAP 아이콘과 순정 우측 BC·미디어·안내 동시 표시 및 HUD 위치를 확인했다. 0.1.13는 계기판에서 MAP만 사용한다. [상세 표시·신호·BENCH](DETAIL.md)와 [검증 보고서](VALIDATION.md)를 참고한다.

계기판을 켜고 Cluster Settings에서 MAP Detail Widget을 켠다. BMW 및 두 스마트폰 안내의 비활성이 확인되면 상세가 표시된다. CHECK → Signals → Gearbox → Next에서 안내와 기어 상태를 확인한다. MAP Detail Widget은 기본 ON이다. MAP을 사용할 수 없으면 계기판 자체 표시를 해제한다.

## 계기판 하단 Drive Mode

[0.1.13 검증과 화면](../../report/2026-12-27_20-35-55/README.md) · [좌표와 스타일](drive_mode.js)

계기판을 켜고 Cluster Settings → MAP Detail Widget을 켠다. 안내가 없다고 확인되면 기어 하단 바 아래 Engine, Suspension, Steering을 차례로 표시한다. Suspension Sport와 Steering Comfort는 고정 시안이다. CHECK의 수신 상태와 구별한다. 안내 중에는 기존 자동 전환·표시 설정에 따라 Engine 가로형만 남긴다. FES 무효·단절·미지원이면 세 칸과 축소 그림을 모두 숨긴다.

Drive Mode Position에서는 축소 모드의 Compact Mode X/Y만 1px 단위 ±50으로 조절한다. Reset Drive Mode Position도 이 두 축에 적용한다.

| FES 코드 | 이미지 계열 | 축소 전용 활성 단계 |
|---|---|---|
| 4, 5, 6, 19 | Comfort | 빨강 1 |
| 1, 15 | Sport | 빨강 2 |
| 2, 23 | Sport Plus | 빨강 3 |
| 3, 16 | Sport Individual | 빨강 3 |
| 7, 8, 18 | Efficient | 파랑 1 |
| 9 | Efficient Individual | 파랑 2 |

기존 [FES 디코더](mode.js)와 [계열 분류](panel.js)를 사용한다. 로컬 assets/cluster/drive_mode 원본 18개는 [기어 팩](GEAR.md)에 함께 변환한다.

## 모드별 HUD

[hud.js](hud.js)는 [panel.js](panel.js)의 분류를 공유한다. assets/hud/drive_mode/drive_mode_<mode>_hud.png의 comfort, eco, sport, sport_plus, sport_individual 다섯 장을 로컬 빌드에서 gear.pack에 담는다. 일반 SPORT는 sport를 쓴다. COMFORT는 흰색 사선을 쓴다. 미확인 또는 신호 무효 시 모드 이미지를 숨긴다.

최초 표시 때 RGBA8 다섯 장을 캐시한다. 각 이미지의 36×4px 크기와 알파를 그대로 유지하고 모드가 달라지면 같은 레이어의 픽셀을 교체한다. HUD Settings → HUD Drive Mode Preview에서 모드를 선택하고 OFF로 돌리면 최신 FES 상태가 적용된다. 시작 및 절전 복귀 시 Preview는 OFF다.

## MGU 미세 조정

MAIN의 왼쪽은 각 표시의 독립 토글, 오른쪽은 대상별 설정이다. ON/OFF와 무관하게 미리 설정할 수 있다. [선택 범위](app.json)의 steps는 오름차순 정수다. 화면별 Reset to Default는 해당 화면 항목만 초기화한다.

| 대상 | 키 | 메뉴 | 기본 | 허용값 |
|---|---|---|---:|---|
| Cluster Settings | clusterDetail | MAP Detail Widget | ON | ON/OFF |
| Cluster Settings | clusterAuto | Auto Compact on Guidance | ON | ON/OFF |
| Cluster Settings | clusterIcon | MAP Drive Mode Icon | ON | ON/OFF |
| HUD Settings | hudX | Drive Mode Position X | 58 | -120–149 |
| HUD Settings | hudY | Drive Mode Position Y | 228 | -97–280 |
| HUD Settings | hudModeEnabled | HUD Drive Mode Enable | ON | ON / OFF |
| HUD Settings | hudComfortEnabled | HUD COMFORT Enable | ON | ON / OFF |
| HUD Settings | hudModeOpacity | HUD Drive Mode Opacity (%) | 100 | 0~100, 5% |
| HUD Settings → Drive Logic | hudDriveLogicOpacity | HUD Drive Logic Opacity (%) | 100 | 0~100, 5% |
| HUD Settings | hudModePreview | HUD Drive Mode Preview | OFF | ECO / SPORT / SPORT PLUS / SPORT INDIVIDUAL / COMFORT |

재설치 후 저장값이 남아 있으면 해당 좌표를 우선한다. 세 항목만 조정할 때는 각각 X/Y를 수정한다. HUD Settings → Reset to Default는 HUD 설정 전체를 초기화한다. 좌표 변경은 레이어 이동으로 처리한다.

- 이전 clusterMap과 panel 좌표는 저장 호환용 숨김 설정이다. Reset은 표시 중인 설정만 복구한다.
- HUD 가시 창의 왼쪽 위를 원점으로 흰 선 왼쪽 끝을 지정한다. 음수는 가시 창 바깥을 향하므로 실차에서 잘릴 수 있다.
- [Hud.x/y](hud.js)에서 (120+X, 100+Y−4)으로 변환해 기준선 바로 위에 배치한다. 1px 단위로 조정한다.
- [layout.js](layout.js)는 0.1.3 절대 X 150–200, Y 300–350을 축별 상대 좌표로 이관한다.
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

[menu.js](menu.js)가 MAIN_GFX에 타깃별 스위치와 설정 진입 영역, 수신 모드를 그린다. 체크 표시는 Runtime의 설정값에서 다시 읽는다. 메인과 설정 목록은 같은 영문 라벨을 사용한다. 메뉴의 타깃 기호는 직접 그린다. 두 출력과 CHECK 모두 OFF이거나 정상 데이터가 없으면 가운데에 대시가 보인다.

BASE의 웹 에뮬레이터에서 실제 체크 영역을 누른다. 기본 신호 패널에는 FES 입력이 없다. 로컬 HU stub에 같은 필드를 넣어 CID 모드 전환을 확인하려면 빌드 후 아래처럼 실행한다. 각 프레임은 원본 1600×520 Canvas다.

```sh
mkdir -p /tmp/taro-cid
DRIVE_MODE_FRAMES=/tmp/taro-cid "$NODE_BIN" kit/tools/test_taro_drive_mode.js
```

최종 Native RHMI 전환은 [가이드](../../docs/NATIVE_UI.md)를 따라 app.json의 MAIN을 체크박스 두 개와 POSITION 진입 버튼이 있는 목록으로 바꾼다. menu.js의 reset 핸들러와 ui.open 경로를 Native 버튼에 연결한다. SET_HUD 및 SET_CLUSTER를 기존 설정 키에 연결하고 화면 테스트를 Native 이벤트 기준으로 교체한다. background의 신호 구독과 두 Widget은 그대로 쓴다.

## 화면 조정

위치를 변경하면 [Widget](widget.js)이 해당 대상의 좌표만 보낸다. 신호 선택과 화면 배치에 영향을 주는 설정은 분리해 유지한다. 실차가 다른 해상도를 광고하면 출력을 생략한다. [타깃 규약](../../AGENTS.md#drive-mode-rendering)을 따른다.

## 내비게이션 경로 안내 · MAP BENCH

Center Screen에서 확정된 레이아웃의 14개 항목은 숨긴다. 목록과 초기화 대상은 kit/tools/bench_taro_gearbox.js의 hiddenPositions에서 함께 관리한다. 앱 좌표와 설정 키는 그대로 보존한다.

TRACE 첫 쪽에서 BMW 값, CarPlay / Android Auto, MAP route / layout을 본다. 신호가 모두 미수신이면 상세 배치로 시작한다. 아이콘에는 유효한 주행 모드가 필요하다. 안내 중이면 축소하고, 활성 신호가 모두 사라지면 상세 배치로 돌아간다. 계기판 화살표 자체를 판독하지 않는다. BENCH에서 BMW ON, CarPlay ON, Android Auto ON과 OFF를 선택해 확인한다.

프로젝트 루트에서 ./cluster_map_run.sh를 실행한다. 기본 http://127.0.0.1:8078/ 에서 Vehicle signals → Manual, 주행 모드, gear 1~8, Gear Program, Drive Logic을 선택한다. Center Screen에서 계기판, MAP Detail Widget, Auto Compact on Guidance, Compact Engine을 켠다. [모의 입력 계약](DETAIL.md) · [BENCH 화면](../../report/2026-12-27_20-35-55/README.md)

MAP Route Guidance → OFF는 상세, ON은 축소다. OFF로 돌아오면 최신 기어·DL·FES가 보인다. MAP Grid는 20px 눈금, 녹색 테두리는 상세 배치 기준이다. OFF/ON은 경로 신호만 주입한다. 자동 전환 OFF나 계기판 OFF는 기존 표시 정책에 따른다. 설정은 BENCH에 저장되며 모의 제어는 앱 패키지에 들어가지 않는다.

Drive Mode Spacing의 Icon to Text는 알파 기준 0~16px, 기본 16이다. Compact Text X/Y와 Compact Block X/Y는 각각 ±24px로 기존 Compact Mode X/Y 이후 더한다. Block Width는 43~96px이고 높이는 원본 비율을 따라간다. Block Overlap은 원본 기준 0~5px다. 86×8에서 기본값 5는 X=0/81/162다. 축소할 때 각 원점에 폭/86을 곱한다. 순정 안내 가시성은 정차 후 최소 이동으로 확인한다.

## BENCH

- MAP · Vehicle Signals → MAP Route Guidance는 BMW ON, CarPlay ON, Android Auto ON을 제공한다. 마지막 두 모의 입력에서 BMW는 INACTIVE다. 안내 종료나 미수신을 확인한 뒤 자동 축소를 해제하면 두 휴대폰 읽기 경로도 해제된다.
- HUD · Vehicle Signals → OEM TBT sample을 ON으로 한 채 HUD Display Mode만 바꾼다. 화살표와 200 m는 브라우저가 따로 그리는 모의 안내다. 드라이브로직을 켜고 유효한 프로그램 단계를 공급하면 ON에서 주행 모드와 함께 표시된다.
- 두 서버에는 서로 다른 화면용 입력만 나타난다. HUD에서 기어·RPM·주행 모드 변경은 MAP 안내를 전송하지 않는다.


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

### HUD TBT 글자 크기

Current Distance와 Next Distance의 Text Height는 각각 10~30px, Location의 Text Size는 8~36px에서 1px씩 조절한다. 기본값은 순서대로 25px, 18px, 21px이다. [글꼴 이미지 재생성 및 검증](../../docs/TBT_BENCH.md#tbt-font-build)을 참고한다. 거리 숫자와 단위는 함께 조절하고, 위치 문구는 우측 정렬과 긴 이름 말줄임을 유지한다. 표시 영역이 작으면 글자가 들어가도록 축소하므로 더 크게 보려면 W/H도 늘린다.
