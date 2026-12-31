# 과속 카메라 수신 점검 · TARO 0.1.88

## 입력과 화면

| 읽기 소유자 | 카탈로그 계약 | 수신의 의미 |
|---|---|---|
| NAV | de.bmw.infotainment.navigation.guiding.Guidance / conclusiveDart · getter 28, notifier 32790, group 22 | 현재 안내 알림. 일반 회전도 포함한다. |
| List | de.bmw.infotainment.navigation.guiding.GuidanceEventList.queryContent · method 4 | 차량 위치 기준 CCP, 단속 필터 12. 차량이 보낸 빈 목록도 응답이다. |
| SPEED | de.bmw.infotainment.vehicle.Vehicle2.statusCarSpeed2 · getter 8, notifier 32776, group 1·3 | speedVehicleCentreOfGravity UInt16 / 64 km/h. 미수신이면 점멸 판정을 중지한다. |

G02의 카탈로그와 원본 필드·이벤트 그룹, 앱 선언, 생성 프록시를 대조했다. 구성은 로컬 Kit에서 검증했다. 이 차량의 실시간 수신 여부와 지원 지역은 UNVERIFIED다. 수신 횟수는 구독 성공이나 차량의 단속 DB 설치 여부로 대신할 수 없다.

### 정상 수신 확인

1. HUD 또는 계기판 마스터와 해당 Speed Camera를 켠 뒤 Force Preview를 끈다. 새 설치 시 카메라는 양쪽 모두 OFF다. USB가 없어도 CHECK의 Camera 행을 확인할 수 있다. Preview의 80 km/h와 600 m는 실차 입력 수치에 포함되지 않는다.
2. Camera RX List / Dart / speed는 이 세션에서 카메라 기능이 받은 목록 응답, 알림·초기 조회, 속도 표본 수다. 빈 응답과 서비스 성공, 단속 카메라 수신은 서로 다르다. 연결 시도·RPC 시간초과를 응답으로 세지 않는다. 오류 응답은 List 횟수에 포함하고 상태 행에 오류 코드를 남긴다.
3. Camera list / Dart는 출처별 종류 또는 거절 사유다. Last valid / age / hits는 마지막으로 해석한 종류·제한속도·거리, 수신 후 초, 유효 표본 수다. 횟수에는 중복 수신도 포함되며 고유 단속 지점 수를 의미하지 않는다. 앱 종료 또는 양쪽 실제 카메라 OFF 시 초기화한다.
4. Camera HUD / MAP / state는 출력 후보 상태다. DB 레코드와 화면 업로드, 실제 투사 성공을 구분한다. Warning/Shift와 순정 우선권을 계기판과 HUD에서 따로 확인한다. 정차 시 CHECK에서 경로 지정 전후와 안내 취소, 목록과 Dart 차이를 비교한다. 화면에서는 좌표·목적지·도로명 또는 차량 식별값을 수집할 필요가 없다.

### 수신값 거부 및 수명

- maneuver.speedCamera 및 speedSectionCamera만 디코딩한다. 학교구역과 제한속도 표지만으로 단속을 추정하지 않는다. 단속과 교차로가 동시에 있는 union, 불신 이벤트, nil 제한, 제한속도 단위 오류, 거리 단위 오류, 구간 내부 여부 누락은 제외한다. 구간 끝까지 거리를 전체 길이나 평균속도로 대체하지 않는다.
- 요청 범위는 뷰 1개, 이벤트 최대 8개다. 초과 응답은 버린다. 유효한 가장 가까운 이벤트를 선택하되 동일 거리의 상충하는 제한속도에서는 경고를 보류한다. 두 출처가 충돌해도 한쪽이 만료되거나 해소되면 남은 유효 표본을 재평가한다.
- 단속 목록과 현재 지시의 유효기간은 각 2250ms다. 1초를 초과한 목록 답신, 서비스 종료, 재연결 이전 응답, OFF→ON 전송 세대가 다른 답신은 막는다. 이전 유효값은 진단용 메모리 한 건만 남기며 출력으로 복구하지 않는다.
- 요청은 TBT 및 카메라가 동일 프록시를 쓴다. 조합 필터에 명시적인 오류 응답이 오면 다음 정규 조회에서 단속 전용 필터를 사용한다. 이 동안 TBT는 현재 지시와 기존 HUD 뷰에 의존한다. 새 경로·카메라 수요 전환·재접속 때 조합을 복구한다. 빈 성공 응답을 조합 거부로 간주하지 않는다. 카메라만 켜진 상태에서 빈 목록 뒤 정지 중의 무한 조회는 없다.
- 거리 ≤ 600 m 및 속도 차이 ≥ 4 km/h에서 500 ms 위상 전환을 시험했다. 차속은 1.5초까지 쓰고 이후 점멸을 중단한다. HUD는 5~160 km/h의 5단위 리소스만 노출하며 거리 0은 MAP 게이지만 처리한다. 복합 단속은 대상 차량에서 검증한 리소스 ID가 없어 검증용 입력에서만 시험했다.

## 근거

- [필드와 method 번호](INTERFACES.md#속도-카메라) 및 [세 앱의 접근 계약](REDLINE_SOMEIP.md). 한국형 vehicle-alerts.js와 nav-cam-log.js에서 같은 목록의 필터 선택과 원시 안내 분류를 확인했다.
- [원천과 파서](../apps/taro_drive_mode/camera.js), [공유 목록](../apps/taro_drive_mode/camera_query.js), [비교 테스트](../kit/tools/test_taro_camera.js). 비어 있는 Dart·부재 서비스와 오류 코드를 분리한다. 모의 제한속도 80 km/h, 거리 600 m는 실차에서 받은 수치로 사용하지 않는다.
