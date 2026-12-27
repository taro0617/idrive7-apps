# INTERFACES.md — TARO / BMW MGU

> AGENTS.md §7의 상세 신호 및 데이터 계약. BASE는 `~/source/mgu/idrive7-apps`, BENCH는 별도 `~/source/mgu/apps`. 실제 차량 검증 후 갱신한다.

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

Redline과 Live Data에서 동일한 신호 선언을 확인했다. BENCH는 같은 필드와 멤버를 모의 주입한다. 대상 G02 카탈로그와 원본 수신값을 대조하기 전까지 검증 단계는 **upstream_referenced**이다. 신호 사용 근거는 로컬 소스다. [권한 선언](../apps/live_data/app.json), [BENCH 원본 HUD 앱](../../apps/apps/idrive_hud_widgets/app.json)도 대조했다.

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
- G02 서비스 ID, 버전, 실제 인스턴스, getter ID, notifier ID, 이벤트 그룹, wire type, 전체 응답 구조, 유효·무효 enum, 갱신 주기, 원본 샘플은 UNKNOWN이다. 로컬 OAP tar의 인터페이스 파일 목록에서 FES 정의를 찾지 못했다. G02에서 기존 모드에 따른 HUD와 MAP 아이콘 출력은 사용자가 확인했다. 초기 조회 응답 및 전체 원본 enum 검증은 남아 있다. 대상 카탈로그 검증은 BLOCKED다.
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

- OAP 12204의 앱별 VehicleInformation 정의에서 DataPowerTrain2.statusGearSelectionDrive는 P/R/N/NP와 단수다. 차량 전체 카탈로그와 권한 범위는 미확인이다. 기어 표시 프로그램과 물리적 게이트를 구분한다.
- 외부 로컬 참고 checkout idrive7-apps 3ae40fb, apps/car_vitals/main.js의 modeOf와 kit/runtime/car.js의 stage·gear 해석을 읽기 전용으로 비교했다. program.js의 2초 S/M 완화는 패들 판정 근거로 쓰지 않는다. 참조 차량의 44쌍에는 패들 구간이 없다. [검증 근거](../report/2026-12-27_21-56-47/README.md) · [판정 및 GearTrace](../apps/taro_drive_mode/DETAIL.md#gear-source). 대상 HU 레버 enum은 UNKNOWN, 모의 입력은 fixture_verified다.
