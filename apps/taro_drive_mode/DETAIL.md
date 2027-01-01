# Exhaust Flap · 0.1.61

- [로컬 설치본의 OPEN/OEM](README.md#exhaust-flap--0161) · [참조 분석](../../docs/EXHAUST_FLAP_AND_GENTLEMAN.md). 기본 OFF. 저장된 ON을 복구하지 않는다. 상태는 화면에만 제공한다.
- 명시적인 MAIN ON 요청에서만 식별과 읽기 검증 후 제어한다. 단일 DME, 네이티브 프록시, 활성 점화 세션을 확인한다. CHECK 읽기는 기존 P 조건을 유지한다. Store와 BENCH는 차량 연결을 열지 않는다.
- DME8은 구동률과 지령값을 확인하며 DME9는 명령 응답과 위치 표본을 확인한다. 타임아웃·잘못된 형식은 다른 계열로 전환할 근거가 없다. 미지원 조회 응답에만 다른 계열을 읽는다. 같은 세션에서 개방 요청이 유지될 때만 2초 간격으로 피드백을 확인하고 15초 경과 시 제어 요청을 갱신한다.
- OFF·절전·세션 종료 시 갱신 예약을 지우고 소유한 제어권을 반납 시도한다. 통신 손실·다른 제어 응답은 소유권을 폐기하며 재접속만으로 재개하지 않는다. OEM은 반납 응답을 확인한 경우에만 사용한다. 계기판 UNKNOWN·OEM은 흰색 50%, OPEN은 100%다.

# 수신 및 표시 확인 · 0.1.56

- CHECK에서 VI 두 필드와 MD dataDisplayGearbox의 구독, 실제 표본 수, 마지막 수신 시각, 원시값과 MAP 레이아웃을 함께 확인한다. Preview는 수신 증거로 사용하지 않는다. HUD Gear Display와 HUD Drive Logic은 별도 스위치다.
- 실제 위치 D와 전진 단수가 같은 VI 본문에 있고 보조 위치보다 나중에 바뀌면 그 이전 보조 위치와의 충돌만 해제한다. 새로 충돌하거나 명시적인 D가 없으면 위치를 만들지 않는다. 이전 시동·세션은 참조하지 않는다.
- 명시적 D에서 프로그램 미수신 시 실단수와 유효한 DL 단계만 각각 표시할 수 있다. S의 명칭에는 단계를 붙이지 않고 별도 DL 단계 이미지만 유효값에 따라 켠다. 안내 중에는 compact, 안내 종료 후에는 캐시된 유효값을 즉시 사용한다.
- 0.1.59부터 주 VI 위치 필드가 생략된 경우 statusActualGearDrive의 G1~G8, 주 표본이 없을 경우 DataPowerTrain2.statusGearSelectionDrive의 전진 1~8단을 사용한다. MD의 DUNKELSCHALTUNG과 결합하면 D, M_MINUS_PROGRAMM은 M, S_MINUS_PROGRAMM은 S 프로그램으로 처리한다. DL은 유효한 MD 단계만 사용한다. 레버 위치와 프로그램은 별도로 유지한다. 주 VI 무효·충돌 및 MD 단독 수신 시 D를 만들지 않는다.
- MAP과 HUD는 마지막 P/R/N 전환 후 500ms를 기다리고 신호 처리 차례를 거친 뒤 같은 전환인지 재확인한다. HUD는 보류 중에도 이전 문자를 숨기고 공유 캐시에서 분리된 P/R/N 이미지를 준비한다. 재수신은 마감 시각을 밀지 않는다. 다른 위치·신호 손실·비활성·종료 시 예약을 취소한다. 전진 표시는 즉시 반영한다.

# HUD 기어 보정 · 0.1.52

[HUD 설정](README.md)과 [Kit 테스트](../../kit/tools/test_taro_startup.js). VI와 MD의 기존 상태 판정 및 세션 정리 정책을 사용한다. P/R/N에서 프로그램 잔여값이 있어도 HUD는 단계 표시를 숨긴다. 무효 위치, stage 또는 서비스 단절 시 해당 오버레이를 해제한다. 실제 D 위치에서 유효한 S 프로그램과 명시적 _1/_2/_3이 같이 들어올 때만 S 단계로 처리한다. G02의 D/M 수신 관찰과 S 모의 시험을 구분한다. MAP의 S 단계 표시 제한과 기어 위치 정의는 유지한다.

# MAP 상세 위젯 · 0.1.17

G02 사용자 관측에서 D와 M 모두 _1·_2·_3을 수신했다. 순정 BC·미디어·안내와 기존 MAP 아이콘, HUD 색상·위치도 사용자 확인 범위다. Powertrain은 No sample이었다. MDrive는 정상 연결 중 같은 값의 재통지가 없어도 마지막 표본을 사용한다. 단절·종료 시 유효성을 버리며 새 세션에서는 재수신이 필요하다.

## 화면 선택

계기판 메인 스위치가 전체 MAP 출력을 제어한다. 처음 설치하면 계기판과 HUD 모두 OFF다. Cluster Settings에서 기존 Native 설정 행을 사용한다.

| 항목 | 초기값 | 동작 |
|---|---|---|
| MAP Detail Widget | OFF | 켜면 안내가 없다고 확인된 동안만 DETAIL을 허용한다. |
| Auto Compact on Guidance | ON | 안내 중 COMPACT로 전환한다. 끄면 안내 중 계기판 앱 출력을 숨긴다. |
| Compact Engine | ON | COMPACT에서 유효한 FES에 대응하는 축소 Engine을 표시한다. 끄면 해당 레이어를 비운다. |

축소 Engine만 사용하는 경우에는 안내 여부와 무관하게 축소 설정을 따른다. 안내 상태 미수신·계산 중에는 유효한 표시 데이터가 도착하는 대로 상세 레이아웃을 사용한다. 상세 표시를 선택한 동안에는 COMPACT에서도 구독을 유지한다. HUD P/R/N은 VI를, HUD Drive Logic은 VI와 MD를 기존 MAP·Shift Light 구독과 공유한다. HUD 단독도 안내 양보를 위해 NAV를 공유한다. PT는 CHECK에서만 사용한다. 기존 clusterMap, clusterX/Y 저장값은 숨기고 panel은 열지 않는다.

**CHECK → Signals → Gearbox → Next**에서 BMW 순정 guidanceState만 확인한다. INACTIVE(0)는 Idle, ACTIVE(2)는 Active이며 미수신·계산 중·알 수 없는 값은 Unknown이다. 스마트폰 투영 경로가 순정 안내를 바꾸지 않는 경우 상세 표시가 유지될 수 있다.

## 읽기 전용 입력

[앱 선언](app.json), [소스 목록과 판정](vehicle.js), [구독 수명](subscription.js)을 대조한다. r은 getter, s는 알림이다. 아래 표는 요청 권한이다. 실제 HU의 생성 정의와 ACL이 따로 필요하다.

| ID | 인터페이스 | 인스턴스 | 필드 |
|---|---|---|---|
| FES | de.bmw.infotainment.drivingexcitement.FES | 1 | statusFESVehicleDynamicSwitchHMI (rs) |
| PT | de.bmw.powertrain.Powertrain | 1 | dataDisplayGearboxSecure (s) |
| MD | de.bmw.infotainment.misc.MDrive | 1 | dataDisplayGearbox (s), controlDisplayMSystems (rs) |
| VI | de.bmw.infrastructure.VehicleInformation | 1 | statusGearboxDrive (s), DataPowerTrain2 (s) |
| NAV | de.bmw.infotainment.navigation.guiding.Guidance | Main_Instance | guidanceState (rs) |

- FES는 초기 조회와 변경 알림을 공유한다. 연결과 수신 등록이 끝나면 지원 getter를 3초 timeout으로 읽는다. 사용 가능한 getter에서 빈 응답 또는 알 수 없는 FES를 받으면 재시도한다. 서비스 가용 통지의 첫 전환을 놓치는 경우에 대비해 등록 직후와 시작 구간에서만 로컬 프록시 상태를 확인한다. 실패 시 350ms, 1200ms 이후 두 번 더 시도한다. 구독 세션과 수신 순번으로 늦은 응답을 버린다. 통지 전용 필드는 초기 통지 보장이 확인되지 않아 첫 표본까지 비워 둔다. Getter 없는 필드는 2.5초 동안 첫 표본이 없고 개별 구독 ID와 해제 API가 확인되면 한 번만 구독을 갱신한다. 주기 조회는 없다. CHECK의 age는 계속 증가한다. 서비스 재연결 시 새로 읽는다. 알림 자체의 순서 역전이나 가용성 통지 없는 송신 정지는 판별할 수 없다.
- VI의 statusActualStageDrive 및 statusActualGearDrive를 kit/runtime/car.js의 기어 해석과 함께 쓴다. 보조 신호는 statusGearSelectionDrive다. P/R/N은 문자만 표시한다. MD 원본은 CHECK에서 확인한다. D 전진 위치가 있고 MD 프로그램이 DUNKELSCHALTUNG이면 D, M_MINUS_PROGRAMM이면 수동 프로그램이다. 패들과 기어봉 구분은 아래 계약을 따른다. S_MINUS_PROGRAMM은 참고 차량의 S다. 프로그램 문자열은 S로 유지하고 DL 이미지는 유효한 단계만 표시한다. _1, _2, _3만 각각 DL 1, 2, 3이다. SIGNAL_UNGUELTIG, 공백, 모르는 숫자는 단계를 숨긴다. CHECK 원본은 유지한다.
- controlDisplayEngineMode는 [기존 앱과 참고 코드](../../docs/INTERFACES.md)의 KOMFORT/SPORT/SPORT_PLUS를 사용한다. 개별 값이 없으면 제목을 FES로 바꿔 전체 모드를 명시한다. 둘 다 없으면 --다. STEERING과 SUSPENSION은 설치된 구조체에서 개별 제어 필드와 의미가 명확한 enum이 함께 확인될 때만 표시한다. 대상 차량의 두 필드와 지원 여부는 미확인이다. Sport Individual도 전체 FES로 채우지 않는다.
- 순정 Guidance의 초기 조회와 알림을 사용한다. 안내 시작과 종료 시 기존 기어 및 주행 모드 구독을 유지한다.

## 레이어

MAP 1088×480, 중심 (544,240), 상세 권장 영역 (286,72) 504×368. COMPACT는 MAP (309,411)에서 시작한다. 상단 모델명은 기존 문자열이며 기어 하단에는 [이미지 3열](drive_mode.js)을 사용한다. [기어 영역과 독립 ref](GEAR.md)는 PNG 스프라이트를 사용한다. 진단의 shift 문자열과 계기판의 배치 입력을 분리한다. 순정 안내가 시작되면 모든 상세 ref를 정리한다. 복귀 시 현재 표본으로 다시 등록한다.

## 모의 시험

BASE 루트에서 읽기 전용 신호를 로컬 독립 BENCH에 주입한다. 기존 BENCH 앱 링크, Node 22, BASE staging이 필요하다. 시험 종료 후 BENCH 스위치를 원래 값으로 돌린다.

```sh
./build.sh
NODE_BIN="$(python3 kit/tools/node22.py)"
"$NODE_BIN" kit/tools/test_taro_detail.js
BENCH_PORT=28127 ./cluster_map_run.sh
```

MAP 호스트는 이 앱의 로컬 페이지에만 [모의 입력](../../kit/tools/bench_taro_gearbox.js)을 붙인다. Navigation Route Guidance OFF/ON은 NAV guidanceState INACTIVE/ACTIVE를 기존 /signals에 보낸다. 실제 route()가 판정한다. Unknown에서는 표시할 데이터가 있으면 상세 모드를 유지한다. Manual에서 gear를 1~8로 고르고 Gear Program의 Auto D·Manual D와 Drive Logic 1~3을 함께 선택한다. 시뮬레이션 수치는 차량 enum 확정에 쓰지 않는다.

같은 샘플을 별도 터미널에서 다음 순서로 주입할 수도 있다. 실차 입력은 사용하지 않는다.

```sh
base=http://127.0.0.1:28127
post() {
  curl -fsS -X POST "$base/$1" -H 'Content-Type: application/json' -d "$2"
}
feed() {
  post signals "{\"mode\":\"manual\",\"values\":{\"gearbox\":$1}}"
}
post setting '{"key":"cluster","value":true}'
post setting '{"key":"clusterDetail","value":true}'
post setting '{"key":"clusterAuto","value":true}'
post setting '{"key":"clusterIcon","value":true}'
post drive '{"value":1}'
feed '{"VI":{"statusGearboxDrive":{"statusActualStageDrive":"D","statusActualGearDrive":"G4"}},"NAV":{"guidanceState":"INACTIVE"}}'
feed '{"MD":{"dataDisplayGearbox":{"displayProgramGearbox":"DUNKELSCHALTUNG","displayDriveLogicGearbox":"_1"}}}'
feed '{"MD":{"dataDisplayGearbox":{"displayProgramGearbox":"M_MINUS_PROGRAMM","displayDriveLogicGearbox":"_3"},"controlDisplayMSystems":{"controlDisplayEngineMode":"SPORT_PLUS"}}}'
feed '{"NAV":{"guidanceState":"ACTIVE"}}'
feed '{"NAV":{"guidanceState":"INACTIVE"}}'
```

독립 HUD 시험은 MAP 서버를 종료하고 ./hud_run.sh로 실행한다. [BENCH 결과](../../report/2026-12-27_15-16-05/README.md)를 비교한다. 정차 검증에서는 첫 FES 조작 전 CHECK의 동기화 상태, DL 변경 뒤 2초 이상 유지, 안내 시작·종료와 순정 안내 서비스 재연결, BC·경고·안내 보존을 각각 기록한다. 아이콘과 상세를 번갈아 켜서 마스크도 확인한다.

### MAP BENCH 조작

Vehicle signals에서 Reset Layout Defaults를 누르면 숫자 설정(계기판·HUD 위치, 크기, 간격)이 앱 기본값으로 저장된다. 출력 스위치와 신호 선택은 유지한다. 숨긴 설정 22개는 초기화 대상에서 제외한다. [목록과 복구 방법](README.md#parked-settings)을 참조한다. 하단 바와 일반 모드의 세 열은 고정 배치다. Compact Mode와 아이콘 간격 설정은 유지한다.

<a id="gear-source"></a>

## 패들 임시 수동과 기어봉 수동

VI의 D는 전진 가능 상태다. MD의 M은 표시 프로그램이다. 실제 기어봉의 D 게이트와 M/S 게이트를 구분하려면 독립적인 관측값이 필요하다. DL, 단수 변화, 패들 누름, 주행 모드, S→M 순서 또는 경과 시간으로 유지 시간을 정하지 않는다. 유효한 복귀 프로그램을 받으면 자동 숫자를 즉시 50%로 되돌린다.

| 전진 상황 | 독립 게이트 | MD 표시 프로그램 | 화면 |
|---|---|---|---|
| Auto D | D | 기존 자동 표기 | 작은 숫자 50%, D 100%, DL |
| Paddle | D | M | 작은 숫자 100%, D 100%, DL |
| Manual D | MS | M | 큰 숫자 100%, DL |
| Sport | MS | S | 기존 S 처리. 패들 표시 제외 |
| 위치 무효·충돌·지원 게이트 단절 | ? | M | M 출처 미확인, 해당 기어 그룹 숨김 |
| 전용 필드 정의 없음 | No field | M | 기존 큰 수동 숫자 유지. 기어봉 조작으로 확정할 수 없음 |

[vehicle.js](vehicle.js)의 leverGate는 VI 두 필드에서 독립 레버를 나타내는 명시적 Enum 정의가 있을 때만 이름과 값을 대조한다. D와 별도 스포츠 게이트 이름을 모두 요구하며, 일반 Stage·단수·버튼·이벤트·미확인 정수를 게이트로 쓰지 않는다. 이는 대상 HU에서 미검증인 후보 해석이다. 서비스 연결이 끊기면 표본을 비운다. 신호가 변경형이면 차량의 자동 복귀 통지를 기다린다. CHECK의 Lever gate / display는 원본 MD 프로그램과 별도다.

BENCH의 Gear Program → Auto D / Auto D + Paddle Manual / Manual D / Sport S. 후자의 M/S 위치와 패들 D 위치를 모의 Enum mockLever로만 구분한다. 두 수동 샘플은 같은 VI 전진 상태와 같은 MD M을 보낸다. 이 키와 값은 호스트 주입기 전용이다. 실제 SOME/IP 필드로 등록하지 않는다.

### 실차 비교용 기록

실차 비교 시 [CHECK → App Logs](USB_DEBUG.md)에서 RAW를 선택하고 Debug ON을 누른다. VI·MD·PT의 기존 구독에서 signal과 gear.decoded, gear.wait/cancel/stable, hud.letter를 동일한 monotonicMs 기준으로 비교한다. 시작 시 캐시된 표본은 cached로 구분한다. CHECK의 FREEZE는 기록을 멈추지 않는다. 상세 기어 기록은 USB로만 전달한다.

기존 수신 기록 중 자동 D → 패들 수동 → 자동 복귀, 패들로 직접 D 복귀, D → 기어봉 M/S → 수동 → D, S 중 수동 전환의 구간별 시각과 관련 행을 대조한다. 단수가 같은 구간도 포함한다. 기어봉과 프로그램을 분리할 수 없으면 대상 HU의 일부 필드 정의(이름·enum·getter/notifier·instance)부터 확인한다. 실차 지원 판정은 두 종류의 원본과 복귀 관측 후에만 한다.
