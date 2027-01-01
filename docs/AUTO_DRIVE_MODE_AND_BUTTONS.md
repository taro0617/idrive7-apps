# Auto Drive Mode · iDrive Buttons 분석

TARO 주행 모드 자동화와 물리 버튼 기능을 검토할 때 사용하는 참고 문서다. 로컬 소스와 실차 카탈로그를 읽기 전용으로 대조했다. 이 분석으로 TARO에 주행 모드 변경이나 버튼 재매핑 기능이 추가되지는 않는다.

## 앱별 기능과 설치 의존성

| 앱 · 배포 선언 | 앱 ID | 버전 | 기능 | 별도 버튼 서비스 |
|---|---|---|---|---|
| [Auto Drive Mode](https://github.com/taro0617/shakhid-idrive7-apps/blob/84e916a041980b3acdd48bbc93367dc61dba54cd/release/extra_components.json#L190) | `auto_drive_mode_basic` | 0.5.3 | 시동 시 모드 선택, 속도에 따른 자동 전환 | 없음 |
| [Auto Drive Mode X](https://github.com/taro0617/shakhid-idrive7-apps/blob/84e916a041980b3acdd48bbc93367dc61dba54cd/release/extra_components.json#L206) | `auto_drive_mode` | 0.5.3 | 기본판의 모드 전환 + iDrive 버튼 매핑 | `nav-buttongate` 0.2.5 |
| [iDrive Buttons](https://github.com/taro0617/shakhid-idrive7-apps/blob/84e916a041980b3acdd48bbc93367dc61dba54cd/release/extra_components.json#L225) | `idrive_buttons` | 0.2.6 | 짧게 누르기·길게 누르기, 화면 열기, 미디어 조작 | `nav-buttongate` 0.2.5 |

0.5.2부터 기존 ID가 통합판 X에 남았고 모드 전용 기본판이 분리됐다. 두 앱의 요청이 서로 수동 선택으로 해석될 수 있으므로 동일 기능을 중복 실행하지 않는다. 앱 이름보다 패키지 ID와 Store의 requires를 함께 본다. 세 앱에서 redline-lead 의존성은 확인되지 않았다. [분리 이력](https://github.com/taro0617/shakhid-idrive7-apps/blob/84e916a041980b3acdd48bbc93367dc61dba54cd/docs/MAINTAINING.md#L66) · [원본 기능·시험 안내](https://github.com/taro0617/shakhid-idrive7-apps/blob/84e916a041980b3acdd48bbc93367dc61dba54cd/README.md#L18)

## 모드 변경 경로

- **REFERENCE_CONFIRMED** — [기본판](https://github.com/taro0617/shakhid-idrive7-apps/blob/84e916a041980b3acdd48bbc93367dc61dba54cd/apps/auto_drive_mode_basic/main.js#L43)과 [통합판](https://github.com/taro0617/shakhid-idrive7-apps/blob/84e916a041980b3acdd48bbc93367dc61dba54cd/apps/auto_drive_mode/main.js#L68)은 같은 Kit의 신호 API로 FES에 변경을 요청한다. 버튼 서비스는 이 요청 경로에 관여하지 않는다. 기본판은 시동 시 모드를 정하고 저속·고속 전환 기준과 지연을 구분한다. 운전자의 수동 선택을 우선한다. 요청 완료와 차량이 실제 모드를 보고한 시점을 구분한다. [차량 보고값 대조](https://github.com/taro0617/shakhid-idrive7-apps/blob/84e916a041980b3acdd48bbc93367dc61dba54cd/apps/auto_drive_mode_basic/logic.js#L226)
- **CATALOG_CONFIRMED** — [G02 실차 카탈로그](INTERFACES.md)에서 `de.bmw.infotainment.drivingexcitement.FES`의 `fesVehicleDynamicSwitchHMI`는 읽기·쓰기가 정의돼 있다. `statusFESVehicleDynamicSwitchHMI`는 조회·변경 통지를 지원한다. [TARO의 선언](../apps/taro_drive_mode/app.json)은 현재 상태 수신용이다.
- **UNVERIFIED** — 참고 문서상 530e 시험 사례가 있다. 사용자 차량에서 변경 요청이 허용되는지, 어떤 모드가 수락되는지와 수동 선택 충돌 여부는 별도 검증 대상이다. SPORT를 누르면 SPORT INDIVIDUAL로 바꾸는 규칙은 기존 수동 우선 정책과 달라 사용자 승인 없이 추가하지 않는다. SPORT INDIVIDUAL 선택과 개별 엔진·서스펜션·스티어링 값 변경도 분리한다.

## 버튼 감지와 순정 동작 대체

- **REFERENCE_CONFIRMED** — [버튼 구독](https://github.com/taro0617/shakhid-idrive7-apps/blob/84e916a041980b3acdd48bbc93367dc61dba54cd/apps/idrive_buttons/main.js#L66)에서 `FrontCCU.statusPushButtonsState`와 `statusRotaryEncoderState`를 구독한다. 앱에서 MENU, COM, MEDIA, NAV, MAP과 노브 방향·누름을 구분하고 짧은 입력과 길게 누르기에 화면 열기·미디어 등 동작을 연결한다. 참고 차량에서의 번호 매핑은 [입력 분류](https://github.com/taro0617/shakhid-idrive7-apps/blob/84e916a041980b3acdd48bbc93367dc61dba54cd/apps/idrive_buttons/holds.js#L16)에 있다.
- `nav-buttongate`는 버튼을 눌렀을 때 순정 동작과 앱 동작이 겹치지 않도록 보조한다. 구독으로 버튼 이벤트를 관찰하는 것과 순정 HMI가 받는 입력을 대체하는 것은 별개다. 모든 버튼에 같은 서비스가 적용된다고 볼 근거는 없다. [앱과 서비스의 역할](https://github.com/taro0617/shakhid-idrive7-apps/blob/84e916a041980b3acdd48bbc93367dc61dba54cd/apps/idrive_buttons/gate.js#L3) · [도구 선언](https://github.com/taro0617/shakhid-idrive7-apps/blob/84e916a041980b3acdd48bbc93367dc61dba54cd/tools/nav-buttongate/component.json#L1)
- **UNVERIFIED** — 세 앱에 iDrive 버튼과 드라이브 모드 변경을 직접 연결한 예시는 확인하지 못했다. X는 두 기능을 한 앱에서 제공하며 버튼 기능은 설정으로 활성화한다.

## 기어 패널 버튼 후보

| 카탈로그 정의 | 확인 범위 | 미확인 범위 |
|---|---|---|
| `MyCarButton.operationModeButtons`, `MDrive.operationModeButtons` | 서로 다른 서비스가 동일 Wrapper를 사용한다. 버튼 1~3, 비상등 필드를 구별한다. | 실제 기어 패널의 SPORT·COMFORT·ECO PRO 버튼별 매핑, G02 실수신 |
| `Efficiencytainment.operationPushButtonDSC` | DSC 입력 알림 정의가 있다. | 해당 차량의 이벤트 수신 및 물리 버튼 동작 |
| `FES.statusFESVehicleDynamicSwitchHMI` | 현재 적용된 모드와 표시 요청 상태 | 같은 모드에서 발생한 물리 버튼 재입력 |
| 주차 보조·카메라·AUTO H | 이 조사에서 직접 대응하는 물리 버튼 입력을 확정하지 못했다. | 입력 경로 및 매핑 전체 |

버튼 1·2의 enum에서 2는 누름, 3은 길게 누름이다. 이 값만으로 특정 물리 버튼, M1/M2 활성화 또는 주행 모드 변경을 확정하지 않는다. [신호 계약과 검증 상태](INTERFACES.md)를 먼저 확인한다.

향후에는 승인 후 정차 상태에서 읽기 전용으로 SPORT → SPORT 재입력 → COMFORT → ECO PRO 순서의 이벤트를 비교한다. 서비스별 수신 시각, 필드, 원시값, FES 변경 시각을 대조한다. 버튼 원본 이벤트가 없는 경우 모드 변화를 누름 이벤트로 기록하지 않는다. 신호 관측과 제어 검증을 분리한다.

## 참고본

- [로컬 참고본의 원격 저장소](https://github.com/taro0617/shakhid-idrive7-apps/tree/84e916a041980b3acdd48bbc93367dc61dba54cd) · 커밋 `84e916a041980b3acdd48bbc93367dc61dba54cd`
- 로컬 경로 `~/source/bmw-mgu/other/shakhid/shakhid-idrive7-apps`
- 참고 범위는 README, docs/MAINTAINING.md, release/extra_components.json, 세 앱의 선언·상태 처리 및 버튼 서비스 계약이다. 코드나 패키지를 복제하지 않았다. 재사용 시 해당 파일의 라이선스와 고지를 먼저 확인한다.
