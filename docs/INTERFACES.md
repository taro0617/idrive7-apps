# INTERFACES.md — TARO / BMW MGU

> AGENTS.md §7의 상세 신호 및 데이터 계약. BASE는 `~/source/mgu/idrive7-apps`, BENCH는 별도 `~/source/mgu/apps`. 실제 차량 검증 후 갱신한다.

[Redline 글로벌·한국형·TARO의 전체 서비스 표](REDLINE_SOMEIP.md) · [속도 카메라 수신 점검](SPEED_CAMERA_CHECK.md)

## G02 ID7 실차 카탈로그

**CATALOG_CONFIRMED** · G02 iDrive 7 MGU 원본 `/etc/oap/someip/someip-interfaces.json`. 로컬 원본은 `~/source/bmw-mgu/local-ref/oap/someip-interfaces.json`, 인덱스는 같은 디렉터리의 `someip-index.json`이다. 원본 4,697,522 bytes, 최상위 version `0.1.0`, SHA256 `5d46658a133917c8ce3cbc5a486ead5a00fa12f65f6b56904169d56897f2c548`. 서비스 버전은 별도로 확인한다. 이 파일로 HU 소프트웨어 버전이나 실제 서비스 가용성을 확정할 수 없다.

### 로컬 조회

BASE 루트에서 실행한다. 표준 Python 3만 사용한다. 통신과 차량 호출은 없다.

```bash
ipdoc() { python3 kit/tools/taro_someip.py "$@"; }
ipdoc build
ipdoc check
ipdoc list
ipdoc find --service 46349
ipdoc find gearbox --kind field --access notify-only
ipdoc find --interface .FES --kind field --access write
ipdoc find --interface carplay --kind event --limit 0
ipdoc find configureScreen --kind method --exact
ipdoc type ActualValueModeDrivingExperience
ipdoc show de.bmw.infotainment.drivingexcitement.FES statusFESVehicleDynamicSwitchHMI
ipdoc show de.bmw.infotainment.drivingexcitementtypes.DrivingExcitementTypes.StatusFESVehicleDynamicSwitchHMIWrapper --depth 1
ipdoc show de.bmw.infotainment.drivingexcitementtypes.DrivingExcitementTypes.ActualValueModeDrivingExperience2
ipdoc refs de.bmw.infotainment.drivingexcitementtypes.DrivingExcitementTypes.ActualValueModeDrivingExperience2
ipdoc show de.bmw.infotainment.a4a.carplay.CarPlayManager configureScreen
python3 kit/tools/check_signals.py "$HOME/source/bmw-mgu/local-ref/oap/someip-interfaces.json"
```

첫 실행과 원본 교체 후에 build를 실행한다. build는 원본의 각 JSON 정의를 바이트 구간으로 다시 읽어 대조한 뒤 인덱스를 원자적으로 교체한다. check는 전체 SHA256과 구간 일치를 검사한다. 평상시에는 파일 크기·수정 시각·장치·inode를 비교하고 달라지면 조회를 중단한다. 시간과 크기까지 보존한 덮어쓰기에는 check가 필요하다. --source PATH는 별도 로컬 원본을 지정한다. 인덱스는 해당 파일 옆에 생성된다.

find는 대소문자를 무시하고 이름과 직접 타입 참조를 검색한다. --interface로 서비스 범위를 한정하고 --exact로 이름을 일치시킨다. --service는 십진 또는 0x 표기를 받는다. --access는 read, write, notify, readonly(Setter 없음), notify-only를 구분한다. list는 전체, 다른 조회는 기본 12행이다. --limit 0은 전체 결과를 출력하므로 로컬 파이프로 좁힌다. show는 정규 이름으로 원본을 읽고 --instances는 긴 인스턴스 목록도 표시한다. type은 타입 이름, refs는 직접 역참조, show TYPE --depth 1은 한 단계 참조까지 출력한다. 원시 타입처럼 정의가 없으면 definition=null로 둔다. 상속된 필드는 extends의 서비스에서 따로 조회한다.

kit/tools/sigdoc.py는 reference 경로의 필드·상속 구조와 enum 앞 8개를 요약한다. check_signals.py는 기존 앱의 r/s 및 메서드·이벤트 선언을 비교한다. setter 유무와 권한, HU의 실제 제공 여부는 별도 확인한다.

일반 조회는 2,061,684바이트의 인덱스를 읽는다. 타입은 이름·종류·직접 참조·바이트 위치만 저장하며 enum의 items, struct의 members, 전체 인스턴스 표는 로컬 원본에 남는다. query 결과는 한 줄에 JSON 객체 하나다.

show INTERFACE MEMBER --depth 1은 필드 타입 또는 요청·응답의 직접 타입을 함께 출력한다. 실차 카탈로그가 없는 환경에서는 python3 kit/tools/test_taro_someip.py로 합성 데이터만 검증할 수 있다.

### 파일 구조와 접근 계약

- interfaces는 정규 이름으로 667개, serviceId는 서로 다른 657개다. ID 하나로 서비스를 고르지 않는다. version.major/minor, extends(39), manages(16)를 함께 확인한다. instanceIDs는 인터페이스 651개의 이름→ID 매핑 14,748개다. 항목이 없는 서비스에 instance 1을 가정하지 않는다.
- fields 2,261개. r=getter.id, w=setter.id, s=notifier.id 및 eventgroups. rs 1,191, r 56, s 387, rws 347, rw 275, ws 5. Getter는 초기 조회, Notifier는 구독이다. 지원 시 구독 후 조회하고 최근 알림을 우선한다. s만 있으면 초기 알림을 보장할 수 없다.
- methods 2,083개. methodId, inputs→outputs, reliable, fireAndForget을 확인한다. 출력이 비어도 일방향으로 단정하지 않는다. events 652개는 eventId, eventgroups, outputs, selective와 선택적인 reliable을 확인한다. 필드 알림과 별도다. 모든 번호와 그룹은 show로 확인한다.
- datatypes 7,221개. struct 2,670, enum 3,355, typedef 660, array 359, map 63, union 114. members와 extends, dataRef, keyDataRef/valueDataRef를 따라간다. enumWidth, bitWidth, dimension, arrayMinLength/MaxLength, stringLength, 인코딩, 길이 필드 및 defaultValue는 정의가 있을 때만 적용한다. defaultValue는 현재 차량값이 아니다. 일괄 물리 범위 또는 무효 코드 규칙은 없다.

### 우선 조사 신호

아래는 **CATALOG_CONFIRMED** 항목을 서비스별로 발췌한 표다. 표에 따로 실차 수신 근거가 없는 기능은 **UNVERIFIED**다. 형식은 타입의 짧은 이름이다. 정확한 네임스페이스와 ID, 인스턴스는 show에서 확인한다.

#### `de.bmw.infotainment.KombiIF` · 46363 v1.0

| Field | 접근 | 타입 |
|---|---|---|
| `configurationHUD` | rs | ConfigurationHUDWrapper |
| `configurationHUD2` | rs | ConfigurationHUD2Wrapper |
| `statusHUDSelection` | rs | StatusHUDSelection2Wrapper |

#### `de.bmw.infotainment.a4a.carplay.CarPlayManager` · 64353 v0.5

| Field | 접근 | 타입 |
|---|---|---|
| `entryButtonSetup` | rs | UInt64 |
| `projectedGuidanceActive` | rs | Bool |
| `projectedGuidanceMetadataAvailable` | rs | Bool |
| `projectedSpeechActive` | rs | Bool |
| `projectedTelephonyActive` | rs | Bool |

- method `configureScreen` (5) · widthPixels:UInt16, heightPixels:UInt16 → ConfigureScreenUiError:ConfigureScreenUiError
- method `displayOnOffStateChanged` (9) · newState:Bool → ∅
- method `requestNativeScreen` (7) · screenType:NativeScreenType → ∅
- method `requestProjectedScreen` (6) · url:Utf8D → RequestProjectedScreenError:RequestProjectedScreenError
- method `setLimitedUi` (8) · limitedUi:Bool → ∅
- event `onScreenChange` (32773) · screenOwner:ScreenOwner
- event `requestDisplayOn` (32774) · ∅

#### `de.bmw.infotainment.am.carplay.CarPlay` · 63365 v2.0

- method `changeModesRejected` (6) · ∅ → ∅
- method `duckAudio` (1) · volume:Double, durationMs:Int32 → ∅
- method `modesChanged` (5) · appStates:CarPlayAppStateInfoArray, resources:CarPlayResourcesInfoArray → ∅
- method `setupStream` (2) · setupStream:CarPlayStreamData → ∅
- method `teardownStream` (3) · setupStreams:CarPlayStreamData → ∅
- method `unduckAudio` (4) · durationMs:Int32 → ∅
- event `changeModes` (32769) · reasonStr:Utf8D, appStates:CarPlayAppStateRequestArray, resources:CarPlayResourcesRequestArray

#### `de.bmw.infotainment.carplayproperties.CarPlayProperties` · 63557 v1.0

| Field | 접근 | 타입 |
|---|---|---|
| `carPlayProperties` | rs | CarPlayPropertyMap |


#### `de.bmw.infotainment.controlelements.MyCarButton` · 46406 v1.0

| Field | 접근 | 타입 |
|---|---|---|
| `operationModeButtons` | s | OperationModeButtonsWrapper |

#### `de.bmw.infotainment.displaydata.DisplayDataServer2` · 45222 v2.0

| Field | 접근 | 타입 |
|---|---|---|
| `functionalLibraryData` | rs | FunctionalLibraryData |

#### `de.bmw.infotainment.displaydataserver.DisplayDataServer` · 45164 v2.0

| Field | 접근 | 타입 |
|---|---|---|
| `functionalLibraryData` | rs | FunctionalLibraryData |

#### `de.bmw.infotainment.drivingexcitement.FES` · 46349 v1.3

| Field | 접근 | 타입 |
|---|---|---|
| `displaySportPowertrain` | s | DisplaySportPowertrainWrapper |
| `efficientModeConfiguration` | rw | EfficientModeConfigurationWrapper |
| `fesDisplay` | rw | ControlFESDisplayWrapper |
| `fesDriveDynamics` | rw | ControlFESDriveDynamicsWrapper |
| `fesDriveStrategy` | rw | ControlFESDriveStrategyWrapper |
| `fesInterior` | rw | ControlFESInteriorWrapper |
| `fesVehicleDynamicSwitchHMI` | rw | ControlFESVehicleDynamicSwitchHMIWrapper |
| `operationPaddleSwitch` | s | OperationPaddleSwitchWrapper |
| `statusActualValueTorque2` | rs | ActualValueTorque2Wrapper |
| `statusDSCSwitchHMI` | rs | DSCSwitchHMIWrapper |
| `statusEDriveEVSystemState` | rs | EDriveEVSystemStateWrapper |
| `statusElectricVehicleDriveSystemState` | rs | ElectricVehicleDriveSystemStateWrapper |
| `statusFESDisplay` | rs | StatusFESDisplayWrapper |
| `statusFESDriveDynamics` | rs | StatusFESDriveDynamicsWrapper |
| `statusFESDriveStrategy` | rs | StatusFESDriveStrategyWrapper |
| `statusFESInterior` | rs | StatusFESInteriorWrapper |
| `statusFESVehicleDynamicSwitchHMI` | rs | StatusFESVehicleDynamicSwitchHMIWrapper |
| `statusSwitchDriveDynamicSport2` | rs | DisplaySwitchDriveDynamicSport2Wrapper |
| `statusVehicleDynamicEngine` | rs | VehicleDynamicEngineWrapper |
| `statusVehicleDynamicEngineMaxValue` | rs | VehicleDynamicEngineMaxValueWrapper |
| `statusVehicleDynamicEngineScaling` | rs | VehicleDynamicEngineScalingWrapper |

#### `de.bmw.infotainment.misc.MDrive` · 46367 v1.3

| Field | 접근 | 타입 |
|---|---|---|
| `controlDisplayMSystems` | rs | ControlDisplayMSystemsWrapper |
| `controlDisplayMSystemsMDrive` | rs | ControlDisplayMSystemsMDriveWrapper |
| `controlSetting1MDrive` | rs | ControlSetting1MDriveWrapper |
| `controlSetting2MDrive` | rs | ControlSetting2MDriveWrapper |
| `controlShiftligts` | s | ControlShiftligtsWrapper |
| `dataDisplayGearbox` | s | DataDisplayGearboxWrapper |
| `mDriveThree` | rw | ControlMDriveThreeWrapper |
| `mDriveTwo` | rw | ControlMDriveTwoWrapper |
| `mSystem` | rw | ControlMSystemWrapper |
| `operationMConfigurationMDrive` | rw | OperationMConfigurationMDriveWrapper |
| `operationMSystemsMDrive` | rw | OperationMSystemsMDriveWrapper |
| `operationModeButtons` | s | OperationModeButtonsWrapper |
| `statusActivationMIKO` | rs | StatusActivationMIKOWrapper |
| `statusMConfigurationMDrive` | rs | StatusMConfigurationMDriveWrapper |
| `statusMDriveThree` | rs | StatusMDriveThreeWrapper |
| `statusMDriveTwo` | rs | StatusMDriveTwoWrapper |
| `statusMSystem` | rs | StatusMSystemWrapper |

**MIKO / 주행 모드 버튼 · CATALOG_CONFIRMED** · 인스턴스 1. MDrive의 `statusActivationMIKO`는 Getter 8, Notifier 32776, 그룹 1이며 `statusFunctionButton{2,3,4,5,9}MIKO`를 포함한다. `operationModeButtons`는 MDrive 32783, MyCarButton 32770, 각각 그룹 1, notifier 전용이다. MIKO와 Mode 버튼은 누름 enum이 다르다. Adaptive는 FES 주행 모드로 별도 비교한다. G02 물리 키별 대응과 실수신은 UNVERIFIED. [버튼 수신 로그 및 매핑 검증](../apps/taro_drive_mode/USB_DEBUG.md#button-probe).

#### `de.bmw.infotainment.navigation.guiding.Guidance` · 64282 v7.8

| Field | 접근 | 타입 |
|---|---|---|
| `guidanceState` | rs | GuidanceState |

#### `de.bmw.infotainment.systemfunctions.diagnostics.job.Connectivity.DiagConnectivityCarPlay` · 65191 v0.1

- method `StatusCarplayActivation` (1) · handleIn:HandleType → AppErrorType:AppErrorType, handleOut:HandleType, STAT_CARPLAY_ACTIVATION:진단 enum
- method `SteuernCarplayActivation` (2) · handleIn:HandleType, CARPLAY_ACTIVATION:진단 enum → AppErrorType:AppErrorType, handleOut:HandleType

#### `de.bmw.infotainment.vehicle.CDS` · 46355 v1.0

| Field | 접근 | 타입 |
|---|---|---|
| `statusEngineSpeed2` | rs | StatusEngineSpeed2Wrapper |
| `statusGearIndicator` | rs | StatusGearIndicatorWrapper |

#### `de.bmw.infrastructure.VehicleInformation` · 5430 v1.0

| Field | 접근 | 타입 |
|---|---|---|
| `DataPowerTrain2` | s | DataPowerTrain2Wrapper |
| `DataPowerTrain2CRC` | s | DataPowerTrain2CRCWrapper |
| `statusGearboxDrive` | s | StatusGearboxDriveWrapper |

#### `de.bmw.powertrain.Powertrain` · 38192 v1.0

| Field | 접근 | 타입 |
|---|---|---|
| `dataDisplayGearboxSecure` | s | DataDisplayGearboxSecureWrapper |

#### `de.bmw.powertrain.enginesound.EngineSoundConfiguration` · 38145 v1.0

| Field | 접근 | 타입 |
|---|---|---|
| `operationIndividualizationEngineSound` | rw | OperationIndividualizationEngineSoundWrapper |

### 우선 조회 ID와 초기 수신

| 서비스.필드 | Getter ID | Notifier ID | Event Group |
|---|---:|---:|---|
| KombiIF.statusHUDSelection | 26 | 32794 | 1 |
| CarPlayManager.projectedGuidanceActive | 2 | 32770 | 2 |
| FES.statusFESVehicleDynamicSwitchHMI | 37 | 32805 | 1 |
| MDrive.controlDisplayMSystems | 7 | 32775 | 1 |
| MDrive.controlShiftligts | 없음 | 32784 | 1 |
| MDrive.dataDisplayGearbox | 없음 | 32785 | 1 |
| Guidance.guidanceState | 2 | 32770 | 2 |
| AndroidAutoProjectedManager.projectedGuidanceActive | 2 | 32770 | 2 |
| CDS.statusEngineSpeed2 | 25 | 32793 | 1 |
| VehicleCondition.VehicleCondition | 없음 | 32769 | 1 |
| VehicleCondition.vehicleConditionNoCrc | 없음 | 32770 | 2 |
| VehicleInformation.DataPowerTrain2 | 없음 | 32772 | 4, 5 |
| VehicleInformation.statusGearboxDrive | 없음 | 32776 | 8 |
| Powertrain.dataDisplayGearboxSecure | 없음 | 32775 | 3 |

VI·PT·MD 기어 필드에서는 수신 직후 값의 유효성을 검사한다. 통지 ID를 일반 eventId 또는 조회 ID로 사용하지 않는다. 전원 상태와 기어 위치를 연결해 추정하지 않는다.

예를 들어 FES의 서비스 46349 v1.3, instance 1에서 주행 모드 Getter는 37, Notifier는 32805(group 1)이다. Guidance는 Main_Instance=128을 사용한다. CarPlayManager는 별도 서비스이므로 같은 ID 32770도 서로 구별한다.

### 적용 판단 및 선별 매핑

- `FES.statusFESDriveDynamics.statusSportClusterGroupVerticalDynamicsDrivingExperience` (SportClusterGroupVerticalDynamicsDrivingExperience, 발췌) · NORMAL=1, STRAFF=2, RACE=3, RESERVIERT_NICHT_VERFUEGBAR=13, RESERVIERT_FEHLER=14, SIGNAL_UNGUELTIG=15
- `FES.statusFESDriveDynamics.statusSportClusterGroupHandlingDrivingExperience` (SportClusterGroupHandlingDrivingExperience, 발췌) · NORMAL=1, DIREKT=2, RACE=3, RESERVIERT_NICHT_VERFUEGBAR=13, RESERVIERT_FEHLER=14, SIGNAL_UNGUELTIG=15
- `FES.statusFESDriveStrategy.statusSportClusterGroupEngineDrivingExperience` (SportClusterDrivingExperience, 발췌) · NORMAL__B=1, SPORT__S=2, RACE__SE=3, SIGNAL_UNGUELTIG=15
- `FES.statusFESVehicleDynamicSwitchHMI.actualValueModeDrivingExperience` (ActualValueModeDrivingExperience2, 발췌) · INITIALISIERUNG=0, SPORT_DYNAMIC=1, SPORT_EXPERT=2, SPORT_INDIVIDUAL=3, COMFORT=4, COMFORT_PLUS=5, COMFORT_INDIVIDUAL=6, ECO_PRO_EFFICIENT=7, ECO_PRO_PLUS=8, ECO_PRO_INDIVIDUAL=9, ADAPTIVE=10, OFFROAD_SMOOTH=12, OFFROAD_GRIP=13, OFFROAD_ROUGH=14, PHEV_SPORT_STANDARD=15, SIGNAL_UNBEFUELLT=63
- `VehicleInformation.DataPowerTrain2.statusGearSelectionDrive` (StatusGearSelectionDrive, 발췌) · INITIALISIERUNG=0, N=1, R=2, P=3, NP=4, _1=5, _2=6, _3=7, _4=8, _5=9, _6=10, _8=12, _9=13, SIGNAL_UNGUELTIG=15
- `VehicleInformation.statusGearboxDrive.statusActualStageDrive` (StatusStageDrive, 발췌) · INITIALISIERUNG=0, P=1, R=2, N=3, D=4, FUNKTIONSSCHNITTSTELLE_IST_NICHT_VERFUEGBAR=5, FUNKTION_MELDET_FEHLER=6, SIGNAL_UNBEFUELLT=7
- `VehicleInformation.statusGearboxDrive.statusActualGearDrive` (StatusActualGearDrive, 발췌) · INITIALISIERUNG=0, R=1, N_OR_P=2, G1=3, G2=4, G3=5, G4=6, G5=7, G6=8, G7=9, G8=10, G10=12, FUNKTIONSSCHNITTSTELLE_IST_NICHT_VERFUEGBAR=13, FUNKTION_MELDET_FEHLER=14, SIGNAL_UNBEFUELLT=15
- `MDrive.controlShiftligts.controlDisplayShiftlightsSegment` (ControlMDrive2ShiftlightsSegment, 발췌) · ALLE_SEGMENTE_AUS=0, _1_SEGMENT__AN=1, _2_SEGMENTE_AN=2, _3_SEGMENTE_AN=3, _4_SEGMENTE_AN=4, _5_SEGMENTE_AN=5, _6_SEGMENTE_AN=6, _7_SEGMENTE_AN=7, _8_SEGMENTE_AN=8, SIGNAL_UNGUELTIG=15
- `MDrive.controlShiftligts.controlDisplayShiftlightsFlashing` (ControlMDrive2ShiftlightsFlashing, 발췌) · FREI=0, SHIFTLIGHTS_BLINKEN=1, SHIFTLIGHTS_NICHT_BLINKEN=2, SIGNAL_UNGUELTIG=3
- `MDrive.dataDisplayGearbox.displayProgramGearbox` (DisplayProgramGearbox, 발췌) · DUNKELSCHALTUNG=0, S_MINUS_PROGRAMM=1, M_MINUS_PROGRAMM=2, L_MINUS_PROGRAMM=3, C_MINUS_PROGRAMM=4, B_PROGRAMM=5, SIGNAL_UNGUELTIG=7
- `MDrive.dataDisplayGearbox.displayDriveLogicGearbox` (DisplayDriveLogicGearbox, 발췌) · DUNKELSCHALTUNG=0, _1=1, _2=2, _3=3, DUENENMODUS=10, SIGNAL_UNGUELTIG=15
- `MDrive.operationModeButtons.operationModeButton1` (OperationModeButton, 발췌) · KEINE_AKTION=0, TASTER_BERUEHRT=1, TASTER_GEDRUECKT=2, TASTER_LANGDRUCK=3, SIGNAL_UNBEFUELLT=15
- `MDrive.statusMDriveTwo.statusMDrive2StageGearbox` (MDriveStageGearbox, 발췌) · KEINE_AENDERUNG=0, STUFE_1=1, STUFE_2=2, STUFE_3=3, STUFE_4=4, STUFE_5=5, STUFE_6=6, SIGNAL_UNGUELTIG=15
- `MDrive.statusMDriveTwo.statusMDrive2ModeGearbox` (MDriveModeGearbox, 발췌) · KEINE_AENDERUNG=0, AUTOMATIC=1, SEQUENTIELL=2, SIGNAL_UNGUELTIG=7

#### FES와 개별 설정

개별 모드 설정은 statusFESVehicleDynamicSwitchHMI의 `statusSetupStartUpModusDrivingExperience`, `displayAvailibilityModeDrivingExperience`와 구분한다. statusFESDriveDynamics의 `statusECOClusterGroupVerticalDynamicsDrivingExperience`, `statusECOClusterGroupHandlingDrivingExperience`가 ECO 개별 설정 비교 대상이다.

Sport 엔진 그룹은 NORMAL__B=1, SPORT__S=2, RACE__SE=3이다. Handling 2는 DIREKT, VerticalDynamics 2는 STRAFF다. statusFESInterior에는 ECO 조명·공조·시트와 Sport 등받이 설정이 있다. efficientModeConfiguration은 조명·시야 설정이므로 변속 설정으로 쓰지 않는다.

현재 모드는 actualValueModeDrivingExperience다. SPORT_DYNAMIC=1 / SPORT_EXPERT=2의 화면 명칭은 아래 앱 근거와 대조한다. SPORT_INDIVIDUAL=3, ECO_PRO_INDIVIDUAL=9와 저장된 개별 항목을 분리한다. statusFESDriveStrategy는 Sport 엔진과 변속 보조, ECO 타력주행·MSA를 다룬다. statusFESDriveDynamics는 수직 동역학과 핸들링의 Sport/ECO 설정 후보다. 전자는 엔진의 실제 순간 출력, 후자는 물리 댐퍼 위치를 보장하지 않는다. 독립 변속기 프로그램이나 EPS 실제값은 이 두 구조만으로 확정할 수 없다. statusFESDisplay와 statusFESInterior도 구분한다. 대응 fesDriveStrategy, fesDriveDynamics 등은 rw로 정의돼 있다. 차량의 저장 지속성·개별 장비 적용·쓰기 권한은 미검증이다.

#### 변속과 M 설정

현재 표시와 설정 후보를 다음 순서로 분리한다.

- 현재 표시인 controlDisplayMSystems에서 `controlDisplayEPASMode`, `controlDisplayElectronicDamperControlMode`, `controlDisplayEngineMode`를 각각 읽는다.
- statusMConfigurationMDrive의 `statusMConfigurationGRBMDrive`, `statusMConfigurationENGMDrive`, `statusMConfigurationEPSMDrive`, `statusMConfigurationVDCMDrive`는 설정 후보이다. operationMConfigurationMDrive는 rw다. 상태 수신만 우선한다.
- statusMDriveTwo는 `statusMDrive2StageGearbox`, `statusMDrive2Engine`, `statusMDrive2ElectronicDamperControl`, `statusMDrive2EPAS`, `statusMDrive2ModeGearbox`를 포함한다. 현재 DL은 dataDisplayGearbox에서만 확인한다.
- VehicleInformation.DataPowerTrain2CRC는 별도 필드다. DisplayDataServer.functionalLibraryData.currentGear와 DisplayDataServer2.functionalLibraryData.gear는 UInt16이며 G02 위치 계약은 확인되지 않았다. CDS.statusGearIndicator.displayGearShiftIndicatorDrive는 변속 권고 신호다.

MDrive.controlDisplayMSystems에서 controlDisplayEngineMode, controlDisplayEPASMode, controlDisplayElectronicDamperControlMode는 동일한 ControlDisplayMode를 참조한다. KOMFORT=1, SPORT=2, SPORT_PLUS=3이다. FREI=0, DUNKELSCHALTUNG=4, SIGNAL_UNGUELTIG=7은 정상 모드에서 제외한다. G02의 개별 EPAS·댐퍼 수신은 미확인이다.

실제 위치는 statusActualStageDrive이고 목표 위치 및 실제 단수와 분리한다. 보조 선택 신호 NP는 모호하며 전진 단수만으로 D를 만들지 않는다. qualifierStatusActualStageDrive의 UInt8 판정 기준은 미확인이다. DataPowerTrain2CRC와 Powertrain의 보안 표시 구조는 별개다. 기능 라이브러리의 단수 및 CDS의 변속 권고로 위치를 대체하지 않는다. 패들 조작은 순간 입력이다. D 게이트 일시 수동과 기어봉 지속 수동을 가르는 독립 근거가 필요하다.

MDrive.operationModeButtons의 operationModeButton1/2와 MyCarButton의 동명 필드를 구별한다. 2는 누름, 3은 길게 누름이다. 버튼과 실제 M1/M2 활성화의 일치는 UNVERIFIED다. statusMDriveTwo 및 statusMDriveThree, statusMConfigurationMDrive, controlSetting1MDrive와 controlSetting2MDrive는 구성·프리셋 후보이다. 프리셋 변속 단계와 현재 DL은 분리한다. 저장·복원은 별도 검증한다. 일반 G02는 FES와 VehicleInformation을 우선 조회하며, M 서비스 제공 여부는 별도로 기록한다.

#### 배기와 사운드

MDrive.statusMDriveThree.statusMDrive3Sound의 LEISE_AUS=1, LEISE_AN=2는 음향 관련 후보이며 플랩 위치는 UNKNOWN이다.

Exhaust, Auspuff, Abgas, Muffler, Silencer 및 Flap 관련 서비스·필드·메서드·타입·멤버 이름에서 배기 밸브 실제 각도나 OEM/OPEN을 확정할 계약은 찾지 못했다. statusFESDriveStrategy.statusAdjustEngineSoundVehicle은 사운드 설정이다. MOTORSOUND_FES_ABHAENGIG=0, MOTORSOUND_SPORTLICH=1, SILENT=5, MAXIMAL=10을 개폐로 변환하지 않는다. EngineSoundConfiguration의 조작도 물리 위치 피드백으로 쓰지 않는다. **UNVERIFIED**.

#### HUD, Cluster와 안내

CDS의 actualValueRPMEngineCrankshaft는 UInt16이다. 물리 배율은 기존 Redline 디코더와 raw를 대조한다. MDrive.controlShiftligts는 원문 철자 그대로 검색한다. 세그먼트 0~8과 점멸을 구별하고 RPM으로 상태를 대신 만들지 않는다. HUD의 statusHUDSelection은 높이·회전·밝기·Sport 표시 등 설정이다. 주행 경고 가림 및 합성 레이어 사용권은 별도 확인한다. Guidance.guidanceState는 INACTIVE=0, CALCULATING_ROUTE=1, ACTIVE=2다. 스마트폰 projectedGuidanceActive도 독립 수신한다. 하나라도 미확인이면 차량 안내를 우선한다.

**CATALOG_CONFIRMED / VEHICLE_UNVERIFIED** — `de.bmw.infotainment.KombiIF.statusHUDSelection.statusSelectionRadiobuttonHUD` (instance 1, getter 26, notifier 32794, group 1). 3 = `BEDIENUNG_RADIOBUTTON_M_ANSICHT`, 0/1/2는 각각 축소·전체·개별 보기. 6은 기존 세션의 선택 유지, 7은 미확인. TARO는 rs만 사용한다. G02에서 실제 MGU 선택과 대조할 때 일반 → M → 일반 전환과 재시작 직후 getter를 모두 확인한다. [로깅](../apps/taro_drive_mode/USB_DEBUG.md#hud-view).

#### CarPlay 전 범위

실제 확인 순서는 de.bmw.infotainment.a4a.carplay.CarPlayManager의 CarPlayManagerInst1(128)에서 projectedGuidanceActive의 구독과 초기 조회, 이후 projectedGuidanceMetadataAvailable, projectedSpeechActive, projectedTelephonyActive의 독립 비교다. projectedGuidanceActive는 Baidu와 Android Auto에도 있으므로 서비스 이름을 생략하지 않는다. 메타데이터 제공 가능 플래그만으로 실제 안내 내용을 얻었다고 판정하지 않는다.

위 네 서비스에서 CarPlay 이름으로 확인한 필드 6개, 메서드 13개, 이벤트 3개를 모두 표기했다. 서비스 선언은 화면 제어 권한이나 오디오 접근 권한을 보장하지 않는다.

- CarPlayManager의 화면 소유권 ScreenOwner는 PROJECTED=0, NATIVE=1이다. 화면 점유와 안내·메타데이터·음성·통화 여부는 독립적이다. onScreenChange는 변경 이벤트다. 화면 소유권의 초기 상태를 projectedGuidanceActive로 대체하지 않는다. NativeScreenType의 MAIN=0과 알림 유형, 요청 오류 NO_ERROR=0 / INVALID_ARGUMENT=1을 구분한다.
- am.carplay.CarPlay는 오디오 감쇠, 스트림 및 자원 전환을 기술한다. CarPlayStreamData는 audioFormat, audioLatencyMs, audioLoopback, audioType, input, type을 포함한다. SID_MAIN_AUDIO=100, SID_ALT_AUDIO=101, SID_MAIN_HIGH_AUDIO=102, SID_SCREEN=110. CarPlayAudioFormats는 24/48 계열 16비트 mono/stereo 네 가지다.
- 앱 상태 ID는 AS_SPEECH=1, AS_PHONE_CALL=2, AS_TURN_BY_TURN=3이다. CarPlaySpeechMode는 SM_NONE=-1, SM_SPEAKING=1, SM_RECOGNISING=2다. 자원 ID는 RS_MAIN_DISPLAY=1, RS_MAIN_AUDIO=2다. TAKE/UNTAKE/BORROW/UNBORROW 순으로 1~4, 우선순위는 미설정 0, 선택적 100, 사용자 시작 500이다. changeModes 이벤트의 요청과 modesChanged의 상태를 구별한다.
- CarPlayProperties는 Utf8D→Utf8D 맵이다. 키 목록과 값의 의미는 실차 미확인이다. 활성화 진단 서비스는 일반 상태 구독과 분리한다. 화면 전환, 세션, 스트림, 활성화 호출은 수행하지 않았다. CarPlay 정의만으로 순정 지도 좌표나 전체 경로 데이터 제공을 단정하지 않는다.

### 검증 장부

| 상태 | 근거와 적용 범위 |
|---|---|
| CATALOG_CONFIRMED | 이 절의 원본 해시, 서비스·접근 플래그와 타입. 설치 SDK 및 앱 허용 범위를 별도 대조한다. |
| REFERENCE_CONFIRMED | [Redline 선언](../apps/redline/app.json)과 [Drive Mode 선언](../apps/taro_drive_mode/app.json)의 FES·VI·CarPlay, [기어 디코더](../kit/runtime/car.js), 아래 Sakura 사례. 모의 주입은 실차 근거에서 제외한다. |
| VEHICLE_CONFIRMED | [G02 사용자의 수신 기록](../apps/taro_drive_mode/DETAIL.md) 범위에서 MDrive DL _1/_2/_3 수신을 확인했다. 자동과 수동 양쪽에서 관측했다. |
| UNVERIFIED | 동일 G02에서 PT 첫 표본, 패들 지속 여부, 개별 설정과 프리셋, 배기 플랩, 시프트 라이트, CarPlay별 최초 통지·실제 지원 및 모든 쓰기 동작. |

기존 분류의 catalog_verified와 upstream_referenced는 각각 CATALOG_CONFIRMED와 REFERENCE_CONFIRMED로 기록한다. fixture_verified는 로컬 시험 근거다. car_observed 및 car_validated는 직접 확인한 범위를 명시한 경우만 VEHICLE_CONFIRMED로 올린다.

신규 관측은 일시, 차량·HU 버전, 원본 해시, instance, 앱 버전, 조회 또는 알림, 비식별 raw와 당시 조작, 결과 및 미확인 범위를 추가한다. 제어는 권한·지원·별도 승인 확인 전까지 구현하지 않는다. 아래 초기 목록의 후보와 과거 백업 분석은 이 카탈로그 및 실차 관측과 구별한다.

## SOME/IP 인터페이스와 데이터 계약

### 1. 데이터의 신뢰 순서

1. 자신의 HU 서비스 카탈로그(공개 app 개발 문서상 `/etc/oap/someip/someip-interfaces.json`)의 버전별 schema.
2. 자신의 기존 앱 환경에서 수집한 `someipInterfaces/*.json`과 실제 수신 raw 샘플. 사용자는 `~/source/bmw-mgu/oap_12204.tar`와 `x_call@4.25.3.tgz`를 로컬에 보유한다. 과거 `oap_12204`의 파일 44개 파싱 기록이 있지만 로컬 tar의 파일 목록은 §3.1에서 대조했다. 대상 차량의 원본 raw 및 FES schema는 미확인이다. 원본은 Git 제외 및 외부 비공개.
3. BASE `kit/runtime/signals.js`, `car.js`, 앱의 `app.json` 및 decoder.
4. BENCH/IX/CLUSTER/ITERIO/HUD-SIGNALS 등 구현과 코드.
5. 일반 SOME/IP 문서 또는 추정은 발견 단계까지만 사용한다.

**차량 카탈로그에 필드가 존재하는 것과 실제 G02에서 올바른 값이 수신되는 것은 별개다.** 카탈로그 전체와 donor 앱의 허용 인터페이스 목록도 서로 다르다.

### 2. API 종류와 처리 방식

| 종류 | 데이터 방향 | 구현 계약 |
|---|---|---|
| Field getter | App -> service 요청 -> response | getter ID 존재 및 read 권한 확인, 초기값/timeout 처리 |
| Notifier / broadcast | service -> 구독 app notification | 구독/해제, event/method 구분, 변경/연속 수신 처리 |
| Read method (RPC) | App -> method(args) -> response | metadata의 request/response schema, 인스턴스, 반환 error 검증 |
| Write / setter | App -> 차량 service -> 응답/별도 상태 | 현재 프로젝트 기본 금지. 명시 요청이 있더라도 별도 안전성 검토/승인 |
| UDS read-only (TASU) | App -> 진단 gateway -> query response/event | OAP SOME/IP field stream과 분리. 필요성·차량별 의미·폴링 정책을 별도 검증 |
| Renderer protocol | App -> 로컬 renderer -> renderer event/ack | 차량 신호와 별개. IPC adapter, target 협상 및 리소스 관리 |

- `app.json.signals`에서 필요한 인터페이스/필드만 선언한다. 권한을 얻기 위해 무조건 모든 인터페이스를 추가하거나 ACL을 수동으로 풀지 않는다.
- BASE 기준 flags: `r`은 getter로 시작 시 읽기, `s`는 notifier 구독, `w`는 쓰기 권한. getter/notifier ID가 없거나 0인 기능을 선언하지 않는다.
- `_instances`는 실제로 사용 가능한 인스턴스에 맞춘다. default 1로 단정하지 않는다.
- `_methods`, `_broadcasts`, `_optional`은 BASE 버전의 정확한 schema/installer를 확인해 사용한다. 선택 기능만 optional 처리하며 missing 이유를 기록한다.
- `ctx.signals.watch` 등 실제 런타임에서 제공하는 메서드 서명을 확인한다. 예제만 보고 인수 구조를 새로 발명하지 않는다.
- method 응답과 notifier는 동기 완료로 혼동하지 않는다. 요청 승인이나 ACK는 실제 상태 변경을 증명하지 않는다.
- 연결 해제/timeout 발생 시 구독 객체와 callback을 정리하고 backoff를 적용한다. 재접속과 종료가 idempotent 해야 한다.
- 단위 변환, enum mapping, invalid 판정은 decoder 한 곳에서 담당하고 UI는 정규화된 상태만 사용한다.
- 권한 검증을 `check_signals.py`로 실행한다. 카탈로그 부재 시 BLOCKED로 보고한다(가짜 카탈로그로 실차 검증 통과 금지).

### 3. 인터페이스 영역: 공개 구현 기반 초기 목록

아래 이름/값은 공개 코드/문서의 후보 또는 확인 사례다. prefix 생략된 이름은 실제 카탈로그에서 full qualified name 확인. G02 실차 동작 보장은 아니며, 원본/측정값 검증 후에만 앱에서 활성화한다.

| 영역 / 논리 값 | Interface · field / 서비스 | 데이터 및 처리 | 근거/상태 |
|---|---|---|---|
| Driving mode / FES | `de.bmw.infotainment.drivingexcitement.FES.statusFESVehicleDynamicSwitchHMI` | `actualValueModeDrivingExperience` | §3.1 코드·모의 입력, G02 미확인 |
| RPM | `vehicle.CDS.statusEngineSpeed2` | 공개 decoder raw × 0.25 rpm | BASE README §7; target catalog 대조 |
| 차량 속도 | `vehicle.Vehicle2.statusCarSpeed2` | raw × 0.015625 km/h | BASE §7; target catalog 대조 |
| 수온/유온 | `vehicle.CDS.statusEngineTemperature` | `temperatureEngineDrive`, `temperatureEngineOilDrive`; raw - 48 °C | BASE §7; target catalog 대조 |
| 종/횡 가속 | `vehicle.CDS2`의 `statusLongitudinalAccelerationMassCenter`, `statusLateralAccelerationMassCenter` | raw × 0.002 - 65 m/s² | BASE §7; target catalog 대조 |
| 실제 기어 | `vehicle.VehicleInformation.statusGearboxDrive.statusActualGearDrive` | 공개 구현: R=1, N/P=2, 1단=3 … 10단=12; 이벤트 전용 | BASE §7; 기어와 변속 프로그램/DL 구별 |
| 엔진 토크 | `vehicle.FES.statusActualValueTorque2.actualValueTorqueCrankshaft` | 공개 구현 invalid raw=4095; 변환/타입은 car.js 검증 | BASE §7; target catalog 대조 |
| 엔진 종류 | `vehicle.Vehicle2.statusVehiclePartType.typeEngine` | 엔진 type enum. 확인 없이 차종을 변경하지 않음 | BASE §7 |
| M Setup 상태 | `MDrive.controlDisplayMSystems` | M 차량의 Engine Comfort/Sport/Sport+ 상태에 사용된 사례; 전체 payload/field 검증 필요 | BASE Redline; G02/F98 retrofit 지원 미확인 |
| DL / D1~D3, M1~M3 | MDrive.dataDisplayGearbox.displayDriveLogicGearbox | _1, _2, _3 → 1, 2, 3. 기어·프로그램과 구분 | G02 사용자 수신 관측, [판정과 미확인 항목](../apps/taro_drive_mode/DETAIL.md) |
| M1/M2 활성 상태 | UNKNOWN | 버튼 event, 활성 preset 상태 및 각 세부 설정은 독립 데이터. 현재 활성 상태 수신 확인 필요 | TARO: 미확인. M-Link 등의 신호를 동일시하지 않음 |
| 배기 플랩 / 아이콘 | UNKNOWN | command, reported flap state, 운전자가 선택한 모드를 구분 | ITERIO Live Adjustments 및 기존 BASE 참고 후보; ID7/G02 대상 검증 필요 |
| iDrive knob | `controlelements.FrontCCU.statusRotaryEncoderState` | rotary count, push, deflection; wraparound/invalid 고려 | BASE §7; HMI의 자체 동작 유지 |
| iDrive 버튼 | `controlelements.FrontCCU.statusPushButtonsState` | `frontOperationButton1..8` payload | BASE §7; 실제 버튼 매핑 확인 |
| Steering wheel input | `controlelements.SteeringWheelPushButton` 관련 `statusSpecialFunctionButton`, `statusRotarySteps`, `statusRotaryPress` | 공개 BASE wheel 지원 사례. M1/M2 이벤트 존재를 의미하지 않음 | BASE runtime docs; 독점 grab 기본 금지 |
| 방향지시등 | `Light.StatusFunctionsIndicators` | field 이름/enum을 현 차량에서 확인 | BASE Redline, HUD-SIGNALS 후보 |
| Auto Hold | `VehicleStabilizationManagement.StandStillFunction.statusAutoH` | 값/실제 수신 여부 검증 전 비활성화 | BASE Redline 참고, 공개 문서도 car validation 제한 |
| Navigation / TBT | `navigation.guiding.Guidance` | route/next manoeuvre/distance 제공 사례. 지도 공급자/현재 OEM 표시와 중복 확인 | BASE Redline / CLUSTER map tool |
| CBS 정비 | `KombiInterface_2.cbsDataServiceList` | CBS list를 읽기 전용으로 처리 | BASE §7 |
| 진단/추가 계측 | `com.harman.infotainment.systemfunctions.tasu.tasu.InternalTasu` | 비실시간 진단 query/reply 이벤트; read-only adapter 별도 | BASE architecture; 차종/ECU/응답 검증 필요 |
| Cluster/HUD 렌더 상태 | cluster-render socket handshake/events | 화면 capability, layer 수명 및 오류. 차량 주행 상태의 출처가 아님 | CLUSTER/BENCH |

기어, 실제 주행 모드, M Setup, M preset, 변속 프로그램, Drivelogic, 가상 앱 선택값을 서로 치환하지 않는다. 예를 들어 Sport+나 패들 변속만으로 S3라고 판단하지 않는다. 추후 응답 분석으로 신호를 발견하면 `docs/INTERFACES.md`에 근거를 추가한다.

### 3.1 주행 모드 FES 읽기 근거

| 구분 | Interface | Field | 응답 멤버 | Instance / Access |
|---|---|---|---|---|
| BASE 선언과 BENCH 모의 입력 | `de.bmw.infotainment.drivingexcitement.FES` | `statusFESVehicleDynamicSwitchHMI` | `actualValueModeDrivingExperience` | BASE `'1'` / `rs` |

Redline과 Live Data에서 동일한 신호 선언을 확인했다. BENCH는 같은 필드와 멤버를 모의 주입한다. 현행 G02 카탈로그 정의와 앱의 명칭을 대조했다. 화면 레이블과 실제 수신 범위는 상단 검증 장부를 따른다. 신호 사용 근거는 로컬 소스다. [권한 선언](../apps/live_data/app.json), [BENCH 원본 HUD 앱](../../apps/apps/idrive_hud_widgets/app.json)도 대조했다.

- BASE `7790b96` [Redline 권한](../apps/redline/app.json#L27), [수신부](../apps/redline/main.js#L201), [Car](../kit/runtime/car.js#L243), [Live Data](../apps/live_data/signals.js#L142). [빌더](../kit/tools/build.py#L379)는 기본 인스턴스 문자열 1을 지정하며 r은 getter, s는 notifier다. [watch](../kit/runtime/signals.js#L75)는 가용 시 getter가 있으면 조회하고 알림도 같은 핸들러로 전달한다. 이 필드의 쓰기 요청은 없다. [카탈로그 대조](../kit/tools/build.py#L476)에서 지원하지 않는 플래그가 제거될 수 있으므로 생성 manifest도 확인한다.
- BENCH `bfecc14`의 [입력 버튼](../../apps/bench/page.html)과 [주입부](../../apps/bench/run-app.js#L89)는 4 Comfort, 1 Sport, 2 Sport+, 7 Eco Pro를 숫자로 매초 주입한다. 미전송 선택은 주입 중단이다. Live Data의 문자열 fixture와 함께 콜백 객체 형태를 재현하는 근거다. 예시 `{"actualValueModeDrivingExperience":"SPORT_DYNAMIC"}`은 모의 입력이다. 숫자 예시는 `{"actualValueModeDrivingExperience":4}`이다. 이 예시는 코드가 접근하는 멤버만 보여 준다.

읽기 선언은 아래처럼 해당 필드만 요청한다. 인스턴스는 빌더 기본값으로 지정된다. 기존 앱의 _optional 사유나 무관한 토크·부스트 필드는 제외한다.

```json
{
  "signals": {
    "de.bmw.infotainment.drivingexcitement.FES": {
      "statusFESVehicleDynamicSwitchHMI": "rs"
    }
  }
}
```

구독 결과의 available, error, shutdown()을 확인한다. 조회 실패와 무응답을 구분한다. 최초 조회와 알림의 순서가 바뀌는 사례를 fixture에 포함한다. 차종별 enum은 코드에서 식별한 값과 실차에서 관측한 값을 각각 기록한다.

#### 코드별 enum 해석

아래 문자열 이름은 [BENCH shared/hud.js](../../apps/shared/hud.js#L423)의 이름표다. 숫자와 문자열이 대상 차량에서 모두 전송되는지는 UNKNOWN이다.

| 숫자 | BENCH 문자열 | Live Data 표시 |
|---|---|---|
| 1 | `SPORT_DYNAMIC` | Sport |
| 2 | `SPORT_EXPERT` | Sport plus |
| 3 | `SPORT_INDIVIDUAL` | Sport individual |
| 4 | `COMFORT` | Comfort |
| 5 | `COMFORT_PLUS` | Comfort plus |
| 6 | `COMFORT_INDIVIDUAL` | Comfort individual |
| 7 | `ECO_PRO_EFFICIENT` | Eco pro |
| 8 | `ECO_PRO_PLUS` | Eco pro plus |
| 9 | `ECO_PRO_INDIVIDUAL` | Eco pro individual |
| 10 | `ADAPTIVE` | Adaptive |
| 15 | `PHEV_SPORT_STANDARD` | 해당 표에 없음 |
| 16 | `PHEV_SPORT_INDIVIDUAL` | 해당 표에 없음 |
| 17 | `PHEV_HYBRID_STANDARD` | 해당 표에 없음 |
| 18 | `PHEV_HYBRID_ECO` | 해당 표에 없음 |
| 19 | `PHEV_HYBRID_COMFORT` | 해당 표에 없음 |
| 20 | `PHEV_ELECTRIC_STANDARD` | 해당 표에 없음 |
| 21 | `PHEV_ELECTRIC_INDIVIDUAL` | 해당 표에 없음 |
| 22 | `PHEV_BATTERYCONTROL` | 해당 표에 없음 |
| 23 | `PHEV_SPORT_PLUS` | 해당 표에 없음 |
| 28 | `BOOST` | 해당 표에 없음 |

- Live Data는 문자열 SPORT_DYNAMIC, SPORT_EXPERT, ECO_PRO_EFFICIENT도 직접 매핑한다. 0, 61, 62, 63은 해당 앱에서 null 처리한다. G02의 무효 코드 확정은 보류한다.
- [Redline driveModeOf](../apps/redline/hud.js#L499)는 1~3·15·16·23·28을 sport, 4~6·10을 comfort, 7~9를 eco, 17~22를 hybrid로 묶는다. 문자열은 대문자 변환 후 SPORT/BOOST, HYBRID/ELECTRIC/BATTERY, ADAPTIV, ECO, COMFORT/TRAFFIC 순으로 검색한다. HUD 레이아웃 선택용 분류라서 세부 모드 표시에는 원시 구분을 보존한다.
- CATALOG_CONFIRMED · FES serviceId 46349, v1.3, instance 이름 1 → 1, Getter 37, Notifier 32805, 그룹 1, reliable=false. Wrapper 내부 ActualValueModeDrivingExperience2의 enumWidth는 1이다. VEHICLE_CONFIRMED · 사용자 보고 범위에서 G02 주행 모드 변경과 HUD·MAP 표시가 일치했다. UNVERIFIED · 모든 enum의 raw, 첫 응답 시각과 갱신 주기.
- 최초 미수신·미등록 enum은 `unknown`, 연결 소실은 `disconnected`로 관리한다. 변경 알림만 있는 경우 동일 모드 유지 시간을 장애로 판정하지 않는다. 실제 만료 기준은 미정이다.

<a id="sakura-drive-mode"></a>

#### Sakura Cluster Drive Mode 0.1.1과 BASE 비교

[참조 목록](../AGENTS.md)의 Sakura Cluster checkout `769fa09870f6951dafca00703d9f18a0f75d67ec` 기준이다. 앱 진입점은 [main.js](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/apps/drive_mode/main.js#L83), 실제 FES 처리부는 앱 밖의 [shared/hud.js](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/shared/hud.js#L870)다. 근거는 로컬 소스와 메모리에서 실행한 표시 함수다. Sakura의 [변경 기록](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/CHANGELOG.md#L8)은 745e에서 복합 문자열이 문제가 된 배경을 설명한다. 해당 기록에는 대상 G02의 원본 응답이 없다.

**구독 경로.** 세 앱은 §3.1의 동일한 FES 인터페이스, 상태 필드, 응답 멤버를 읽는다. 인스턴스는 문자열 `'1'`이고 선언은 `rs`다. Sakura의 모드 필드에 별도 pollMs나 메서드 호출은 없다.

| 앱 | manifest에서 콜백까지 | 추가 필드의 역할 |
|---|---|---|
| Sakura | [app.json](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/apps/drive_mode/app.json#L50) → HudApp의 extra → [Car](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/kit/runtime/car.js#L158) → signals.watch. HMI 콜백에서 멤버 하나를 꺼낸다 | Car의 torque 그룹은 statusActualValueTorque2, extra는 statusSwitchDriveDynamicSport2와 statusVehicleDynamicEngine도 감시한다. Sport2의 부스트와 Engine의 출력·토크 비율은 진단 및 계측용이다. modeCheck가 원본 후보를 수집한다 |
| Redline | [main.js](../apps/redline/main.js#L201)에서 추가 핸들러를 병합해 Car로 전달한다. Hud.driveModeOf는 HUD 구성을 선택한다 | 같은 FES의 토크와 부스트는 별도 핸들러다. 모드 전환을 판정하는 값은 HMI 멤버다 |
| Live Data | [signals.js의 mode](../apps/live_data/signals.js#L142) → fields → [sigWatch](../apps/live_data/main.js#L552) → sigFeed → pick/value. 인터페이스 단위로 묶어 수신한다 | FES의 파워·토크·부스트·최댓값도 독립 항목이다. POLL 표에 FES가 없다 |

**별도 M 엔진 설정 신호.** Sakura와 Redline은 `de.bmw.infotainment.misc.MDrive`의 `controlDisplayMSystems.controlDisplayEngineMode`도 읽는다. [Sakura의 해석](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/shared/hud.js#L458)은 1/KOMFORT → comfort 계열, 2/SPORT → sport, 3/SPORT_PLUS → SPORT+다. **FES의 2는 SPORT+, MDrive의 2는 SPORT**다. 이 값들은 소스별로 디코딩한다.

- [Sakura 선택 조건](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/shared/hud.js#L830)은 FES에서 comfort 이외의 분류가 한 번이라도 나오면 FES를 우선한다. 그 전까지 MDrive가 유효하면 comfort 계열 FES를 건너뛴다. 숫자 10도 이 분류에 든다. 세션 중 유지되는 추정 규칙이며 FES 고장 판정이나 G02 기능의 증거로 사용할 수 없다.
- [Redline](../apps/redline/main.js#L185)은 M Setup과 FES의 **그룹 변경 시각**을 비교한다. [latestMode](../apps/redline/hud.js#L492)는 동률에서 M Setup을 고른다. SPORT → SPORT+는 같은 그룹이므로 FES 시각이 갱신되지 않는다. TARO는 FES만 사용하고 두 선택 규칙은 적용하지 않는다.

**숫자·문자열별 표시 차이.** [Sakura의 분류와 변형](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/shared/hud.js#L469), [표시 토큰](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/shared/hud.js#L1914), [Redline 분류](../apps/redline/hud.js#L499), [Live Data 디코더](../apps/live_data/signals.js#L212)를 Node 22의 합성 입력으로 대조했다. Sakura의 CID와 계기판 모두 modeName을 사용한다. Redline 열은 HUD 테마 그룹이다. 아래 표는 입력 순서대로 읽는다. 마지막 행은 숫자 2 다음에 모드 멤버가 없는 객체가 온 경우다. 세부 표시는 MDrive가 개입하지 않은 조건이다.

| 모의 입력 | Sakura modeName / eDrive | Redline | Live Data |
|---|---|---|---|
| `1` | SPORT | sport | Sport |
| `2` | SPORT PLUS | sport | Sport plus |
| `"2"` | SPORT PLUS | sport | Sport plus |
| `3` | SPORT INDIVIDUAL | sport | Sport individual |
| `4` | COMFORT | comfort | Comfort |
| `7` | ECO PRO | eco | Eco pro |
| `10` | COMFORT | comfort | Adaptive |
| `"ADAPTIVE"` | ADAPTIVE | comfort | Adaptive |
| `"SPORT_DYNAMIC"` | SPORT DYNAMIC | sport | Sport |
| `"SPORT_EXPERT"` | SPORT EXPERT | sport | Sport plus |
| `"SPORT_PLUS"` | SPORT PLUS | sport | Sport plus |
| `"SPORT+"` | SPORT | sport | Sport+ |
| `"ECO_PRO_EFFICIENT"` | ECO PRO EFFICIENT | eco | Eco pro |
| `"PHEV_SPORT_STANDARD"` | SPORT | sport | Phev sport standard |
| `"HYBRID_COMFORT"` | COMFORT / HYBRID | hybrid | Hybrid comfort |
| `"ELECTRIC_ECO_PRO"` | ECO PRO / ELECTRIC | hybrid | Electric eco pro |
| `"ELECTRIC"` | ELECTRIC | hybrid | Electric |
| `15` | MODE 15 | sport | 15 |
| `61` | MODE 61 | 미분류 | no data |
| `"OTHER_MODE"` | OTHER MODE | 미분류 | Other mode |
| `2` | SPORT PLUS | sport | Sport plus |
| `undefined` | SPORT PLUS | 미분류 | no data |

- Sakura는 숫자 문자열을 숫자로 읽고 1~3, 4~6, 7~9를 계열별로 나눈다. 2·5·8은 PLUS, 3·6·9는 INDIVIDUAL이다. 문자열의 PLUS/EXPERT, INDIVID는 변형 판정에 쓰인다. modeName은 영숫자·공백·밑줄로 된 이름을 먼저 분해하므로 분류와 실제 문구가 달라진다. 숫자 10과 문자열 ADAPTIVE도 별도로 시험한다.
- 문자열을 대문자로 바꾼 뒤 공백과 밑줄로 나누고 PHEV, HEV, STANDARD를 제거한다. HYBRID·ELECTRIC·EDRIVE·BATTERY 등의 단어는 보조 문구로 분리한다. Drive Mode의 eDrive 표기는 수신 문자열의 분해 결과다. 문자열 단서만으로 G02의 엔진이나 배터리 상태를 만들지 않는다.
- 이름을 모르는 숫자는 MODE와 값, 허용된 형태의 미등록 이름은 가공한 문구로 보일 수 있다. 유효한 SPORT+ 직후 멤버가 빠지면 이전 분류가 남는다. TARO는 등록된 값만 정상 상태로 표시한다. 진단 목적으로만 타입과 길이를 제한한 raw를 보존한다.

**화면 정책.** live_data의 숫자 표와 명시적 문자열 별칭은 테스트 후보로 사용한다. 1 → SPORT, 2 → SPORT+, 4 → COMFORT, 7 → ECO PRO를 각각 독립 enum으로 둔다. 문자열 SPORT+의 기호를 제거하거나 SPORT_EXPERT를 임의로 축약하지 않는다. 타입 검사 후 명시적으로 대응한 값만 정규화한다. 소수, 부울, 배열, 빈 문자열, 누락된 멤버, 미등록 이름은 표시값 null이며 품질은 unknown이다. 실제 enum은 실차 대조가 끝난 항목만 확정한다.

**이벤트 순서 시험.** Sakura의 실제 FES·MDrive 핸들러와 상태 갱신·토큰 함수를 메모리로 분리하고 로그·진단·렌더링을 대역으로 두었다. 4 → 1 → 2 → 2 → 7 → 2 → 멤버 누락 → 61 → 10 → SPORT_EXPERT의 표시 10개를 확인했다. 진단 이력이 8개로 제한되는 것도 확인했다. MDrive 선택은 FES sport 확인 이후 엔진 입력 무시, 새 상태에서 MDrive 2 뒤 FES 4 수신 시 sport 유지, FES 7 뒤 MDrive 3 수신 시 eco 유지의 세 조건을 확인했다. 카탈로그·실차·소켓은 이 시험의 범위 밖이다.

**수신과 상태 수명.**

| 상황 | Sakura Drive Mode | BASE Redline | BASE Live Data |
|---|---|---|---|
| 초기화와 갱신 | 최초 null, CID 미수신 안내. mode·variant·raw 세 값이 같으면 갱신 생략. 중복 삽입을 생략하는 raw 표현 최대 8개를 진단용으로 보존 | 유효 그룹이 달라질 때만 값과 시각을 갱신. 서로 다른 raw 표현 최대 16개 기록 | 인터페이스·필드별 마지막 객체와 시각 저장. [pick](../apps/live_data/signals.js#L200)으로 소스를 고른다 |
| 무효·끊김 | raw와 표시 캐시를 바꾸고 이전 그룹 유지. 모드 만료 시각과 FES 단절 시 초기화는 확인되지 않았다 | 종료 중 레이아웃이 바뀌지 않도록 마지막 유효 그룹 유지. 전용 만료 검사 없음 | 미수신과 bad는 no data. 등록되지 않은 일부 숫자·문자열은 진단용으로 노출. pick은 수신 시각을 비교하며 모드 만료를 계산하지 않는다 |
| 구독 종료 | HudApp.stop에서 차량 구독 전체의 shutdown은 확인되지 않았다 | Car 구독과 HUD 연결 수명이 다르다. HUD Off는 FES 구독 종료를 보장하지 않는다 | [추가 신호 해제](../apps/live_data/main.js#L541)는 화면·위젯 수요가 사라진 뒤 60초 유예한다. 해당 구독의 캐시를 지우고 뒤늦게 완료된 watch도 shutdown한다. 같은 인터페이스에 trip 필드가 있으면 묶어서 유지한다 |

[BASE signals.watch](../kit/runtime/signals.js#L75)와 [Sakura signals.watch](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/kit/runtime/signals.js#L53)의 getter 제한은 3000 ms다. 지원 시 서비스 가용 알림을 받고 가용해지면 getter가 있는 필드를 조회한다. 조회 실패는 내부에서 무시될 수 있다. field별 subscribe 실패도 로그 경고만 남길 수 있어 구독 객체가 반환된 시점과 데이터가 처음 유효해진 시점을 따로 기록한다. BASE 구독 결과의 `available` 초기 false만으로 단절이나 미지원을 확정할 수 없다. 3초는 조회 제한, 60초는 Live Data의 구독 유지 시간이다. 두 값 모두 모드의 유효기간 근거에서 제외한다. [개발 계획](NATIVE_UI.md#drive-mode-plan)에 검증 순서를 둔다.

### 4. 인터페이스 문서화 템플릿

신규 및 수정 signal마다 아래 정보를 실제 확인된 값으로 기록한다. 없는 값은 명시적으로 `unknown` 또는 `not_applicable`.

```yaml
logicalKey: drive.mode
interface: de.bmw.infotainment.drivingexcitement.FES
field: statusFESVehicleDynamicSwitchHMI
responseMember: actualValueModeDrivingExperience
instance: '1'  # checkout 구독값
access: 'rs'
interfaceVersion: unknown
serviceId: unknown
getterId: unknown
setterId: not_applicable
notifierId: unknown
eventGroup: unknown
requestSchema: unknown
responseSchema: unknown
rawType: unknown
rawSample: unknown
normalizedType: enum
enumMapping: see_section_3_1
invalidValues: unknown
unit: not_applicable
staleAfterMs: unknown
source:
  commit: 7790b96
  path: apps/redline/main.js
  targetCatalog: unknown
verification:
  status: upstream_referenced
  device: G02-ID7
  evidence: code_only
```

검증 상태는 `unknown` / `upstream_referenced` / `catalog_verified` / `fixture_verified` / `car_observed` / `car_validated`를 구분한다. fixture 통과를 car_validated로 승격하지 않는다. 수신 raw를 보존하되 VIN/계정/개인 위치 등 식별 가능 데이터는 제거한다.

### 5. 도메인 상태와 데이터 흐름

```text
SOME/IP service / event / method response
  -> OAP SDK proxy & ctx.signals
  -> raw payload validation + actual instance/source check
  -> decoder (enum, unit, invalid sentinel)
  -> timestamped state store (quality, freshness, provenance)
  -> view model (label, visibility, safe fallback)
  -> CID / DKOMBI / HUD renderers

Independent CID emu OR Cluster/HUD bench fixture
  -> same raw adapter contract -> same decoder / store / view model
```

각 emu는 독립 실행한다. 같은 raw fixture와 기대 normalized state로 교차 검증하되 동시 실행 또는 하나의 공통 에뮬레이션 서버를 요구하지 않는다. BENCH 자체 Runtime의 mock 수신 성공은 대상 HU의 실제 통신을 증명하지 않는다.

정규화 상태의 필수 의미: value(유효하지 않으면 null), raw, source, quality(valid/unknown/stale/disconnected/unsupported), updatedAt, unit.

- Demo 상태는 실제 데이터 store/history와 분리하고 UI에 DEMO를 명시한다. 실차에서는 demo 기본 OFF; 신호가 끊겼다고 demo로 자동 전환하지 않는다.
- 유효하지 않은 값은 0, Comfort, D1 같은 정상 상태로 바꾸지 않는다. 숨김/대시/Unavailable 중 기능에 맞게 처리한다.
- 주행 모드의 6초 정책은 후보로만 두고 변경 알림과 구독 상태를 별도로 검증한다.
- 처음 수신 전, 중복 이벤트, 순서 역전, 잘못된 raw type/enum, disconnect, 재구독, stale, recovery를 테스트한다.
- 실차 조회는 필요할 때만 하고 폴링/로그/타이머가 차량의 sleep을 방해하지 않도록 종료 시 정리한다.
- 배포 가능 코드는 신호/서비스에 최소 접근만 한다. 진단 write/clear, 코딩, security session, 제동/조향/구동 토크 관련 제어 등을 자동 실행하지 않는다.

## 근거 링크

- BASE app/build 및 vehicle signals: https://github.com/cauliflowermossgrape/idrive7-apps
- BASE live emulator: https://github.com/cauliflowermossgrape/idrive7-apps/blob/main/docs/emulator.md
- BASE Redline (FES, MDrive, HUD 신호 사례): https://github.com/cauliflowermossgrape/idrive7-apps/blob/main/apps/redline/README.md
- CLUSTER renderer repo: https://github.com/robertnisipeanu/idrive-apps
- BENCH 개발 문서: https://github.com/bimmer-lab/apps/blob/main/docs/DEVELOPING.md
- IX 개발 가이드: https://github.com/suhailpatel/id7-apps/blob/master/docs/DEVELOPMENT.md
- IX 에이전트 규약 참고: https://github.com/suhailpatel/id7-apps/blob/master/AGENTS.md
- ITERIO 기능 및 ID7/ID8 지원 범위: https://github.com/IterioDev/car-apps
- HUD signals 후보: https://github.com/mlurker/bmw-idrive7-apps (공개 도구 소개를 확인했으며 상세 구현/신호는 추후 checkout 필요)
- Renderer 아키텍처 교차검증: https://github.com/ALMSTRA/idv7lol/blob/main/docs/architecture/RENDERER.md
- SOME/IP 서비스/요청/응답 기본 개념: https://github.com/COVESA/vsomeip
- MGU Store: https://github.com/robertnisipeanu/mgu-store

### Gear Program / Selector 검증 범위

- OAP 12204의 앱별 VehicleInformation 정의에서 DataPowerTrain2.statusGearSelectionDrive는 P/R/N/NP와 단수다. 현재 전체 카탈로그에서도 필드를 확인했다. 앱별 권한은 별도 검증한다. 기어 표시 프로그램과 물리적 게이트를 구분한다.
- 외부 로컬 참고 checkout idrive7-apps 3ae40fb, apps/car_vitals/main.js의 modeOf와 kit/runtime/car.js의 stage·gear 해석을 읽기 전용으로 비교했다. program.js의 2초 S/M 완화는 패들 판정 근거로 쓰지 않는다. 참조 차량의 44쌍에는 패들 구간이 없다. [검증 근거](../report/2026-12-27_21-56-47/README.md) · [판정 및 GearTrace](../apps/taro_drive_mode/DETAIL.md#gear-source). 대상 HU 레버 enum은 UNKNOWN, 모의 입력은 fixture_verified다.

## Speed Camera

### 신호·과속 복합 단속

- **CATALOG_CONFIRMED** · Guidance의 단일 지점 이벤트와 전방 목록에서 같은 speedCamera → speedCameraInfo → cameraIcon 구조를 읽는다. ResourceID는 valid, id, url, cache, variant를 갖는다. 구간 단속 speedSectionCamera 및 신호등 지점 TrafficLightPoint_Korea(64)는 독립된 개념이다. 지도 링크 Warning의 SPEED_CAMERA(85) 및 TRAFFIC_ENFORCEMENT_CAMERA(86)는 이 이벤트의 ResourceID 값으로 쓰지 않는다.
- **FIXTURE_CONFIRMED** · kit/tools/bench_taro_gearbox.js에서만 BENCH_COMBINED를 등록한다. 수신 경로 두 곳을 같은 디코더로 검증한다. 동일 속도·거리에서도 종류가 바뀌면 MAP과 HUD가 이미지를 교체한다.
- **UNVERIFIED** · 대상 차량의 복합 단속 ID. 일반과 복합 단속에서 서로 다른 유효한 ID가 반복 확인되어야 camera.js의 combinedIds에 등록한다. 미확인, 무효 또는 구간 단속의 아이콘은 복합으로 간주하지 않는다. Summary의 Last camera icon ID는 최근 확인된 유효한 단속 이벤트의 식별자다. RAW의 camera.list 및 기존 안내 알림 기록은 단순 ID만 보존한다. 좌표·주소와 리소스 URL은 제외한다.

MAP은 명시적으로 수신된 0m를 바의 최대 길이로 표시한다. 안내 해제, 빈 이벤트, 수신 만료는 0m로 추정하지 않는다. HUD는 기존 양수 거리 조건을 유지한다. 두 출력은 동일한 읽기 경로와 속도 표본을 사용한다.

**CATALOG_CONFIRMED** · G02 원본 카탈로그 기준. 단속 안내에는 필드 구독과 읽기 전용 조회만 사용한다.
구독과 조회의 코드 경로는 [main.js](../apps/taro_drive_mode/main.js)와 [camera.js](../apps/taro_drive_mode/camera.js)에 있다.

| 기능 | 서비스와 인스턴스 | 읽기 계약 |
|---|---|---|
| 현재 안내 | `de.bmw.infotainment.navigation.guiding.Guidance` · 64282 v7.8 · Main_Instance=128 | `conclusiveDart` rs, getter 28, notifier 32790, event group 22. 안내 상태와 프록시를 공유한다. |
| 전방 목록 | `de.bmw.infotainment.navigation.guiding.GuidanceEventList` · 64283 v5.0 · Main_Instance=128 | `queryContent` method 4, `viewConfigs` 1개, 차 위치 기준, 필터 `INCLUDE_SPEED_CAMERA`=12, 최대 8개. |
| 속도 | `de.bmw.infotainment.vehicle.Vehicle2` · 46361 v1.3 · 1 | `statusCarSpeed2.speedVehicleCentreOfGravity` rs, getter 8, notifier 32776, groups 1/3. [Kit Car](../kit/runtime/car.js)의 raw/64 km/h, invalid 65535를 따른다. |

- `conclusiveDart.maneuver` 또는 `viewContent[].eventsInView[]`에서 동일한 union을 읽는다. `speedCamera`는 점 단속, `speedSectionCamera`은 구간 단속이다. 두 타입은 공통 안내 패널을 상속한다. 아이콘과 종료 아이콘만 들어 있는 SpeedCameraInfo에는 제한속도가 없다.
- `speedLimitAssistInfo.value.reason.speedLimitInfo.speedLimit` UInt32와 speedUnit=KM_P_H(1)이 같은 이벤트에 있을 때만 km/h로 표시한다. 표지판만 전달될 때, 구간 평균속도, 일반 도로 제한속도, 값 없음 또는 신뢰 불가 표시는 사용하지 않는다.
- `formattedDistance.distance`와 unit=METER(4) 또는 KM(1)을 쌍으로 읽는다. 단위를 알 수 없는 rawDistance, 목적지까지 거리, 길이 하나만으로 종료 거리를 만들지 않는다. 구간의 `isInsideEvent`가 false이면 시작, true이면 종료 후보이다. 구간 안에서 이 거리가 실제로 종점까지의 잔여 거리인지는 **UNVERIFIED**다. 유효한 전체 길이 `formattedLength`보다 크거나 0인 카운트다운은 숨긴다.
- 목록과 Dart는 독립적으로 2.25초 유효하다. 빈 목록은 목록만 해제한다. 차량 속도는 1.5초 후 점멸 판정에서 제외한다. 조회 결과의 상속된 성공 코드는 NO_ERROR(0)이다. 단위와 일치하는 m/km 접미사도 허용한다. 호출은 활성 출력에서 첫 조회 후 움직임이 수신되거나 카메라를 추적할 때만 초당 최대 한 건이다. 연속 전송 실패 세 번이면 조회를 중지하고 30초 뒤부터 차량 속도 양수 표본이 들어오면 다시 시도한다. 카메라 알림은 독립적으로 수신한다. 조회 경로와 구독 경로의 오류는 CHECK에서 구별한다.
- `WarningSignType`의 SpeedCamera_Korea(23), SpeedRangeCameraStart_Korea(27), SpeedRangeCameraEnd_Korea(28)는 경고 표지 코드다. RIC의 `ric_setNaviInfoEventData`(13), `ric_transNaviInfoEventData`(20)은 전송 메서드이므로 호출하지 않는다. `de.bmw.infotainment.navigation.foresight.MapApiLinksSD` (service 45189, v1.0)의 `linksFrame`(32774), `sdMapMatchedPositionAndMPP`(32776)은 지도 링크 및 경고 표지 참조 후보이며 이벤트와 대응하는 제한속도·잔여거리 계약은 미확인이다.
- **REFERENCE_CONFIRMED** · [Redline nav](../apps/redline/nav.js), [navlog](../apps/redline/navlog.js)는 기본 안내와 차량 위치 기준 뷰를 처리한다. CarPlay 안내에서 다른 차량의 회전 데이터가 들어온 사례가 있다. 카메라 제공 증거는 별도로 필요하다.
- **FIXTURE_CONFIRMED** · [BENCH 표본](../kit/tools/bench_taro_gearbox.js)과 [회귀](../kit/tools/test_taro_camera.js)는 모의 입력이다. 앱은 순정 안내, 휴대폰 투영 여부를 조회 조건으로 쓰지 않는다.
- **UNVERIFIED** · G02의 목적지 없음, 순정 안내, CarPlay 및 Android Auto 각각에서 서비스 권한, 카메라 이벤트 제공, 제한속도 연관, 통과·구간 경계 및 formattedDistance의 단위와 반올림을 확인해야 한다. 이 차량의 실측으로 기록할 때는 비식별 표본과 수신 시각·유효성을 함께 대조한다. 별도 GPS DB 또는 좌표 수집은 없다.


### TARO 0.1.79 MAP 경로 안내와 계기판 표시

- CATALOG_CONFIRMED · BMW Guidance.guidanceState (Main_Instance, rs, getter 2, notifier 32770, group 2). 초기 조회와 변경 통지를 사용한다. ACTIVE(2)는 활성이다. INACTIVE(0)는 BMW 경로의 종료만 뜻한다. 계산 중(1)과 미확정 값은 활성으로 간주하지 않는다.
- 속도 카메라는 위 서비스의 conclusiveDart 알림과 GuidanceEventList의 차량 기준 전방 목록을 독립적으로 사용한다. 목적지 설정과 안내 활성 여부로 카메라 입력을 제한하지 않는다. HUD와 MAP이 동일한 데이터를 공유한다.
- CATALOG_CONFIRMED · 0.1.25 원본과 차량 카탈로그를 대조했다. CarPlayManager와 AndroidAutoProjectedManager의 projectedGuidanceActive만 Boolean rs로 사용한다. 두 필드 모두 getter 2, notifier 32770, group 2이고 실제 서비스명·인스턴스는 앱 선언과 services.js에서 확인한다. 투영 세션이나 화면 소유권, 전화 연결 자체를 읽지 않는다.
- 계기판의 상세·자동 전환·컴팩트 아이콘이 모두 활성일 때만 두 옵셔널 소스를 사용한다. 명시적인 true 한 건이나 BMW ACTIVE이면 축소한다. 세 서비스가 모두 비활성이면 Idle이다. 나머지는 Unknown이다. Unknown은 시동 시 상세 화면을 유지한다. 경로는 HUD 소유권이나 카메라 입력을 변경하지 않는다.
- 카탈로그의 Dcsm2.slotStatusChange는 화면 콘텐츠 배치를 관측하는 후보이며 TARO 구독 대상에 새로 넣지 않았다. 로컬 cluster-render에서 status는 기존 테이블을 보고한다. 해당 서비스나 콘텐츠 ID를 실차 검증된 신호로 승격하지 않는다.
- UNVERIFIED · 계기판의 콘텐츠 선택은 경로 시작 이벤트를 증명하지 않는다. 순정 및 외부 안내 각각에서 기기 중앙 안내와 Guidance 값의 일치, 경로 미설정 시 카메라 제공, HUD 안내 동시 노출을 정차 상태에서 TRACE와 비교한다.

[HUD 턴바이턴·추천 차로 설계](HUD_NAVIGATION.md) · [이미지 제작표](HUD_NAVIGATION_ASSETS.csv) — 카탈로그 후보와 국내 앱별 실차 검증 범위를 구분한다.

### TARO HUD Live · BMW 현행 지시

- CATALOG_CONFIRMED — 기존 Guidance 서비스, guidanceState 및 카메라가 읽는 동일한 현재 안내 필드. getter 28, notification 32790, group 22. 조회 도구로 확인한 전체 이름과 union은 아래 검증 보고서의 명령으로 재조회한다. 읽기 전용이며 서비스와 앱 권한은 기존 정의를 재사용한다.
- REFERENCE_CONFIRMED — apps/redline/nav.js의 방향·거리·설명 계약과 hud-nav.js의 기본 심볼. 자체 구현은 apps/taro_drive_mode/tbt_guidance.js. 유효한 한국어 문자열과 미터·km만 사용한다. 포맷 없는 raw 거리로 대체하지 않는다.
- UNVERIFIED — G02 BMW 경로 활성 시 첫 응답 순서, 신호 간격, 거리의 실제 단위 및 도로명 구성, 방향별 enum과 슬롯 동작. CP/AA의 안내 활성은 BMW 현재 회전의 유효성 근거로 쓰지 않는다.

### BMW Live TBT의 목록 조회와 현재 안내

- CATALOG_CONFIRMED · 위 GuidanceEventList.queryContent 계약의 CCP 뷰에서 INCLUDE_ACTIVE_MANEUVERS, INCLUDE_ALONG_MAIN_ROAD, INCLUDE_DESTINATIONS를 사용한다. 과속 카메라 수요가 있을 때만 INCLUDE_SPEED_CAMERA를 같은 뷰에 포함한다. 카메라 단독의 필터와 속도 구독 조건은 그대로다.
- REFERENCE_CONFIRMED · Redline navlog.js, nav.js, hud-nav.js. 현재 경로의 첫 회전을 eventsInView에서 읽고 원시 union과 maneuver 래퍼를 판별한다. 따라가기 표시는 원·점이다. TurnDirection 4,7은 급좌·급우, 8,9는 우유턴·좌유턴이다. 급유턴 강도별 새 enum은 카탈로그에서 발견되지 않았다.
- FIXTURE_CONFIRMED · 서비스 재연결, 활성 중 신호 정지, 목록 우선→Dart 복귀, 취소·만료, 단일 프록시, 방향·분기 숫자 대조. UNVERIFIED · G02 실수신, 활성 상태와 BMW 이벤트 목록의 공급자, 동시 필터의 HU 반환 및 실거리.


## TARO QR 공유 연결 확인

- **CATALOG_CONFIRMED** — `de.bmw.infotainment.DataCommunication.openPortList`의 getter와 배열 형식은 G02 로컬 카탈로그에서 확인했다. 앱은 선택적 읽기만 선언한다. 공유 시작 시 1회 검사하고 같은 TCP 수신 포트의 일치 여부만 표시한다. 타 앱 주소·포트 목록은 기록하거나 휴대폰으로 보내지 않는다.
- **UNVERIFIED** — 대상 HU에서의 서비스 제공·접근 권한, SDK의 union 표현, 차량 Wi-Fi 정책과의 관계. 일치 여부만으로 실제 접근 허용·거부를 판정하지 않는다. 포트 변경·방화벽 제어 요청은 구현하지 않는다.
- [앱 동작과 정차 확인 순서](../apps/taro_drive_mode/USB_DEBUG.md#휴대폰-연결-진단). [한국형 Redline 공개 공유 구조](https://github.com/jaimeen77-cmyk/apps/blob/9145804e4a97351371476cf649f80fdce4128f98/native/redline-lead/share.js)에서 QR 공유와 다운로드를 분리하는 흐름만 참고했다. TARO 서버·페이지는 독립 구현이다.

### TARO 0.1.126 · RAW 모드 변경 관찰

CATALOG_CONFIRMED · 로컬 HU 정의와 앱의 읽기 권한 대조. 차량에서의 알림 지원과 버튼 매핑은 UNVERIFIED. 이벤트 ID와 실제 연결 결과는 설치된 Kit 설정에서 probe.status로 기록한다. rs는 초기 조회 및 알림, s는 알림 전용이다. 원본 구조체 중 drive_probe.js 허용 목록의 필드만 보관한다. 무응답 및 미채움 값은 조작을 의미하지 않는다.

| 소스 | Interface | Instance | 필드와 권한 |
|---|---|---|---|
| FES | de.bmw.infotainment.drivingexcitement.FES | 1 | statusFESDisplay (rs), statusFESDriveDynamics (rs), statusFESDriveStrategy (rs), statusFESInterior (rs) |
| MD | de.bmw.infotainment.misc.MDrive | 1 | controlDisplayMSystemsMDrive (rs), statusMConfigurationMDrive (rs), statusMSystem (rs) |
| MYCAR | de.bmw.infotainment.controlelements.MyCarButton | 1 | operationMyCarButton (s) |
| FRONT | de.bmw.infotainment.controlelements.FrontCCU | 1 | statusPushButtonsState (rs) |
| ECO | de.bmw.infotainment.drivingexcitement.Efficiencytainment | 1 | backchannelDrivingmodeDxp (s), operationPushButtonDSC (s) |
| MSA | de.bmw.infotainment.vehicle.CDS2 | 1 | statusPushButtonMSA2 (rs) |
| MODES | de.bmw.infotainment.fesmodeavailability.FesModeAvailability | 1 | fesModeAvailabilities (rs) |
| CID | de.bmw.infotainment.hmi.hmicontext.HMIContext | HMI_CID | currentActiveApplication (rs), currentGraphicalContext (rs) |
| CID2 | de.bmw.infotainment.hmi.hmicontext2.HMIContext2 | 1 | currentGraphicalContext (rs) |

[참고 앱의 호출 경로](AUTO_DRIVE_MODE_AND_BUTTONS.md) · [실차 수집 절차](../apps/taro_drive_mode/USB_DEBUG.md#button-probe)

## TARO Passenger Seat · 0.1.0 (최초 구현)

[앱 선언](../apps/taro_passenger_seat/app.json) · [요청/응답](../apps/taro_passenger_seat/seat.js) · [Gentleman 2.1.0 분석](EXHAUST_FLAP_AND_GENTLEMAN.md)

- CATALOG_CONFIRMED · 로컬 someip-interfaces.json: Vehicle2 46361 v1.3 인스턴스 1, statusCarSpeed2 getter 8 / notifier 32776 (group 1, 3), Kit parked.watch 사용. 유효 raw × 0.015625 km/h, 65535 무효.
- CATALOG_CONFIRMED · InternalTasu 63654 v1.2 인스턴스 SystemFunctionsInternalTasuInst1 (128), sendTasuRequest method 1, sendTasuResponse event 32769 (group 1). Kit Diag의 응답 ECU·서비스·에코 검사 사용.
- REFERENCE_CONFIRMED · 조수석 ECU 동작·카운트·세션 해석은 위 분석 §G와 같은 패키지 경로에 근거한다. 실측 거리로 환산하지 않는다. 상태 조회와 구동·정지 응답은 구분한다.
- UNVERIFIED · TARO 빌드의 실제 HU 권한, 축별 방향·정지, 메모리 재현성과 종료 시 동작. 원본 조수석 앱의 사용자 실차 확인과 별도로 관리한다.

### taro_passenger_seat 0.1.1 · 순정 조수석 버튼

- 로컬 someip-interfaces.json 카탈로그 기준 de.bmw.infotainment.misc.ComfortFunctionIuK, 46354 v1.1 인스턴스 1. 버튼별로 statusMemoryModePS getter 16을 읽는다. statusModeMemoryStoreupPS가 NICHT_AKTIV(0)일 때만 진행하며 AKTIV(1)·유효하지 않음(3)·미수신·거부는 중단한다.
- seatAdjustmentPS setter 29, ControlSeatAdjustmentPSWrapper. 앞 조수석 BFS와 HMI 요청자를 지정한다. operationFunctionMemoryButtonPSS의 1 또는 2 누름 뒤 동작 없음으로 해제한다. storeEventMemoryPSS와 나머지 조절·리셋·수면 항목 모두 KEINE_AKTION. 세션별 proxy를 공유한다. 전송 실패 시 번호 누름 재시도 없이 해제만 시도한다.
- MOCK_CONFIRMED: 동일 번호 재입력, 전송 직렬화, 저장 대기/미수신 차단, 쓰기 실패 후 해제, 로컬 좌석 메모리 파일 미사용. getter와 setter 간 물리 버튼 상태 변경은 원자적으로 막을 수 없다.
- UNVERIFIED: 대상 HU의 권한·서비스 가용성, 버튼 처리 주기, 이동 개시·정지 및 원래 저장 위치 보존. MemoryStatus.ABBRUCH_MEMORY는 상태값이고 별도 서비스의 stopSeatOperation은 요청 ID가 필요하다. 이 경로에는 해당 요청 ID가 없다.

### taro_passenger_seat 0.1.4 · 앱 위치 복원

순정 메모리 버튼 인터페이스를 제거했다. 기존 조수석 위치 조회 및 수동 조정·정지를 재사용한다. 복원 조건은 VehicleInformation 인스턴스 1 statusGearboxDrive.statusActualStageDrive P(1) 이벤트와 Vehicle2 인스턴스 1 statusCarSpeed2.speedVehicleCentreOfGravity 원시값 0(4초 미만)이다. 두 서비스가 모두 사용 가능해야 한다. P는 변경 알림 전용이며 시작 후 미수신 시 복원을 차단한다. 모의 위치 저장·복원 확인, 실차 수신과 기계 동작 미검증.

### taro_passenger_seat 0.1.5 · 조수석 메모리

VehicleInformation 구독과 별도 P·속도 0 조건을 제거했다. 수동 조절과 메모리 모두 Kit parked.watch의 moving()을 공유한다. 속도 미수신 시에도 입력이 가능하다.

## taro_m_drive_setup

대상 HU 카탈로그 대조(CATALOG_CONFIRMED). 아래 서비스는 인스턴스 1이다. 요청 응답과 실차 상태 통지는 별도다.

| 서비스 | 상태 필드 · getter / notifier (그룹) | 변경 필드 · setter |
|---|---|---|
| de.bmw.infotainment.drivingexcitement.FES · 46349 v1.3 | statusFESVehicleDynamicSwitchHMI · 37 / 32805 (1) | fesVehicleDynamicSwitchHMI · 293 |
| FES | statusFESDriveStrategy · 35 / 32803 (1) | fesDriveStrategy · 291 |
| FES | statusFESDriveDynamics · 34 / 32802 (1) | fesDriveDynamics · 290 |
| de.bmw.infotainment.misc.MDrive · 46367 v1.3 | controlDisplayMSystemsMDrive · 20 / 32791 (1) | operationMSystemsMDrive · 19 |
| MDrive | dataDisplayGearbox · 알림 전용 32785 (1) | 없음 |
| de.bmw.infrastructure.VehicleInformation · 5430 v1.0 | statusGearboxDrive · 알림 전용 32776 (8) | 없음 |

- REFERENCE_CONFIRMED · Auto Drive Mode 기본판의 수동 모드 요청과 동일한 HMI 구조체. operationTargetModeDrivingExperience에 ECO PRO/Individual 7·9, Comfort 4, Sport/Plus/Individual 1·2·3에 해당하는 기호를 보낸다. actualValueModeDrivingExperience를 확인한다. 초기화 0과 미설정 63은 선택값으로 쓰지 않는다.
- CATALOG_CONFIRMED · Sport Individual 상태 statusSportClusterGroupEngineDrivingExperience 1/2/3, statusSportClusterGroupHandlingDrivingExperience 1/2, statusSportClusterGroupVerticalDynamicsDrivingExperience 1/2. 각각 operationSportClusterGroupEngineDrivingExperience, operationSportClusterGroupHandlingDrivingExperience, operationSportClusterGroupVerticalDynamicsDrivingExperience만 바꾼다. 다른 FES 멤버는 카탈로그 초기값(미채움/무효)을 사용한다. 이 값의 실제 HU 무시 여부는 UNVERIFIED다.
- CATALOG_CONFIRMED · operationMSystemsDLMDrive 단계 1/2/3의 전송값은 1/2/4다. 나머지 멤버는 무조작·무변경 또는 주행 프로그램 미채움이다. displayDriveLogicGearbox 1/2/3은 계기판 표시값이다. controlDisplayMSystemsDLMDrive는 1/2/4 및 비활성 9/10/12로 따로 해석한다. statusActualStageDrive=D(4)와 displayProgramGearbox=0/1/2의 조합으로 D/S/M을 구분한다. 단독 0은 D의 증거가 아니다. 프리셋 쓰기 권한은 선언하지 않는다.
- MOCK_CONFIRMED · 모드 6건의 요청 구조가 기본판과 일치한다. 서비스별 프록시 하나, 조회 3초, 변경 4초. 기동·재연결과 수동 Refresh로만 조회한다. 서비스 연결 종료 시 표본을 폐기하고 지연된 조회 응답보다 최신 알림을 우선한다.
- UNVERIFIED · 실제 권한, 옵션별 지원 여부, 나머지 필드 보존, D/S 단계 반영과 변속 특성. 이벤트 전용 필드는 구독 성공 후에도 알림이 올 때까지 미수신이다.
