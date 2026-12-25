# INTERFACES.md — TARO / BMW MGU

> AGENTS.md §7의 상세 신호 및 데이터 계약. BASE는 `~/source/mgu/idrive7-apps`, BENCH는 별도 `~/source/mgu/apps`. 실제 차량 검증 후 갱신한다.

## SOME/IP 인터페이스와 데이터 계약

### 1. 데이터의 신뢰 순서

1. 자신의 HU 서비스 카탈로그(공개 app 개발 문서상 `/etc/oap/someip/someip-interfaces.json`)의 버전별 schema.
2. 자신의 기존 앱 환경에서 수집한 `someipInterfaces/*.json`과 실제 수신 raw 샘플. 사용자는 `~/source/bmw-mgu/oap_12204.tar`와 `x_call@4.25.3.tgz`를 로컬에 보유한다. 과거 `oap_12204`의 파일 44개 파싱 기록이 있지만 이 문서 작성 환경에서는 실제 원본 raw 및 schema를 열람하지 않았다. 원본은 Git 제외 및 외부 비공개.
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
| Driving mode / FES | `vehicle.FES.statusFESVehicleDynamicSwitchHMI` | 현재 주행 모드 notification. Comfort, Sport, Sport+, Eco Pro 등; 실제 enum/type/경로 검증 | BENCH DEVELOPING, BASE Redline, 기존 TARO 구현; 대상 raw 확인 필요 |
| RPM | `vehicle.CDS.statusEngineSpeed2` | 공개 decoder raw × 0.25 rpm | BASE README §7; target catalog 대조 |
| 차량 속도 | `vehicle.Vehicle2.statusCarSpeed2` | raw × 0.015625 km/h | BASE §7; target catalog 대조 |
| 수온/유온 | `vehicle.CDS.statusEngineTemperature` | `temperatureEngineDrive`, `temperatureEngineOilDrive`; raw - 48 °C | BASE §7; target catalog 대조 |
| 종/횡 가속 | `vehicle.CDS2`의 `statusLongitudinalAccelerationMassCenter`, `statusLateralAccelerationMassCenter` | raw × 0.002 - 65 m/s² | BASE §7; target catalog 대조 |
| 실제 기어 | `vehicle.VehicleInformation.statusGearboxDrive.statusActualGearDrive` | 공개 구현: R=1, N/P=2, 1단=3 … 10단=12; 이벤트 전용 | BASE §7; 기어와 변속 프로그램/DL 구별 |
| 엔진 토크 | `vehicle.FES.statusActualValueTorque2.actualValueTorqueCrankshaft` | 공개 구현 invalid raw=4095; 변환/타입은 car.js 검증 | BASE §7; target catalog 대조 |
| 엔진 종류 | `vehicle.Vehicle2.statusVehiclePartType.typeEngine` | 엔진 type enum. 확인 없이 차종을 변경하지 않음 | BASE §7 |
| M Setup 상태 | `MDrive.controlDisplayMSystems` | M 차량의 Engine Comfort/Sport/Sport+ 상태에 사용된 사례; 전체 payload/field 검증 필요 | BASE Redline; G02/F98 retrofit 지원 미확인 |
| DL / D1~D3, S1~S3 | UNKNOWN | 실차의 actual gear와 구분하는 독립 signal/enum 탐색. 추정해서 표시하지 않음 | TARO: 미확인. G02 8HP와 M Drivelogic 의미 차이 유의 |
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

### 4. 인터페이스 문서화 템플릿

신규 및 수정 signal마다 아래 정보를 실제 확인된 값으로 기록한다. 없는 값은 명시적으로 `unknown` 또는 `not_applicable`.

```yaml
logicalKey: drive.mode
interface: de.bmw.infotainment.vehicle.FES
field: statusFESVehicleDynamicSwitchHMI
# 예시는 문서화 schema이며 실제 app.json schema가 아니다.
instance: unknown
interfaceVersion: unknown
serviceId: unknown
getterId: unknown
setterId: not_applicable
notifierId: unknown
eventGroup: unknown
access: subscribe
requestSchema: not_applicable
responseSchema: unknown
rawType: unknown
rawSample: unknown
normalizedType: enum
enumMapping: unknown
invalidValues: unknown
unit: not_applicable
staleAfterMs: 6000   # 기존 TARO drive-mode 정책; 타 신호에는 독립 설정
source:
  repo: bimmer-lab/apps
  path: docs/DEVELOPING.md
  commit: unknown
  targetCatalog: unknown
verification:
  status: upstream_referenced
  device: G02-ID7
  evidence: unknown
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
- `taro_drive_mode`의 기존 6초 timeout 정책을 보존하되, 변화 시에만 발생하는 event는 timeout과 실제 subscription health를 별도 검토한다. 한동안 모드가 변경되지 않은 것을 바로 장애로 결론짓지 않는다.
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
