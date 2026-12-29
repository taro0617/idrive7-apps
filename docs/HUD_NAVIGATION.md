# TARO HUD 길안내 제작 사양 · 회전 안내와 추천 차로

**판정: 조건부 구현 가능.** 차가 전달하는 다음 동작과 차로 정보를 각각 해석해 하나의 TARO HUD 장면에 독자적으로 그린다. 화살표와 추천 차로는 별개 데이터다. 화살표가 온다고 차로 수나 선택 차로까지 알 수 있지는 않다. 두 정보가 서로 다른 순정 물리 슬롯에 배정된다는 증거도 없다.

[전체 제작표 CSV](HUD_NAVIGATION_ASSETS.csv) · [신호 근거](INTERFACES.md) · [현재 HUD](../apps/taro_drive_mode/hud.js) · [기존 카메라 읽기](../apps/taro_drive_mode/camera_query.js)

## 먼저 확인할 것

1. 정차 상태에서 순정 안내를 유지하고 TARO HUD를 완전히 닫은 채 데이터만 읽는 단계가 먼저다. 이 문서는 설계이며 새 신호 구독, 앱 화면, 차량 명령, 이미지 파일을 추가하지 않는다.
2. **안내 활성**, **유효한 다음 동작**, **현재 교차로의 차로 정보**를 따로 기록한다. 경로가 시작됐다는 Boolean만으로 화살표를 그릴 수 없다. 차로가 없으면 회전과 거리만 표시한다. 순정 경로 안내와 TARO 표시의 동시 노출은 차량별 별도 확인 사항이다.
3. 안내가 있는데 다음 동작을 신뢰할 수 없다면 TARO의 모든 HUD 출력을 반환하고 순정 안내를 우선하는 정책을 권한다. 앱 이미지 하나만 남아도 같은 타깃을 계속 사용할 수 있다. 해제 후 렌더러 대기 시간이 있을 수 있으므로 짧은 주기로 재점유하지 않는다. 계기판 자동 축소 및 속도 카메라 판정은 독립 유지한다.
4. **제작 범위**는 다음 동작, 해당 지점까지 거리, 차로별 화살표, 권장 차로와 보조 요소다. ADAS 카메라의 좌우 차선 인식선, 방향지시등, 지도 타일, 단속 경고는 구분한다. 순정 픽셀·글꼴·차량 아이콘 핸들은 재배포하지 않는다.

## 한국 환경 근거

- **REFERENCE_CONFIRMED** [Cluster Redline 한국어 설명](https://github.com/jaimeen77-cmyk/apps/blob/main/apps/cluster_redline/README.ko.md)과 [앱 선언](https://github.com/jaimeen77-cmyk/apps/blob/main/apps/cluster_redline/app.json) 기준으로 한국 프로젝트는 독립된 길안내·차선·도로명 표시 경로가 있다. [검토한 main](https://github.com/jaimeen77-cmyk/apps/tree/main/apps/cluster_redline)의 앱 표기 1.7.41 (조회 시점). [개발자 포럼](https://g20.bimmerpost.com/forums/showthread/2260780/custom-native-idrive-7-apps/page/28)에는 티맵과 네이버지도 동작 보고가 있다. 이 글은 각 전화 OS·차선 추천·모든 교차로 유형까지 검증한 표본이 아니다.
- [native-navigation.js](https://github.com/jaimeen77-cmyk/apps/blob/main/apps/cluster_redline/native-navigation.js)는 유효하지 않은 시각, 모호한 이벤트, 신뢰 불가, 방향·거리 누락을 검사한다. 좌우 분기 이름을 유지한다. [hud-guidance.js](https://github.com/jaimeen77-cmyk/apps/blob/main/apps/cluster_redline/hud-guidance.js)는 기존 HUD 뷰의 이벤트를 읽고 서로 다른 후보가 충돌하면 보류한다. 렌더링된 BMW 이미지 추출은 필요 없다.
- [lane-guidance.js](https://github.com/jaimeen77-cmyk/apps/blob/main/apps/cluster_redline/lane-guidance.js)는 첫 행에서 1~8차로를 읽고, 첫 행이 비었을 때 뒤의 교차로로 대체하지 않는다. 복수 방향과 단일 방향, 기타 방향, 강조, 차단을 구분한다. [lane-draw.js](https://github.com/jaimeen77-cmyk/apps/blob/main/apps/cluster_redline/lane-draw.js)는 차로별 기호를 조합한다. [nav-text.js](https://github.com/jaimeen77-cmyk/apps/blob/main/apps/cluster_redline/nav-text.js)와 [crisp-text.js](https://github.com/jaimeen77-cmyk/apps/blob/main/apps/cluster_redline/crisp-text.js)는 한글 가독성과 문자열 폭을 처리한다. 설계 참고만 하고 해당 코드·아트·폰트를 가져오지 않는다.
- [Redline Directions](https://github.com/cauliflowermossgrape/idrive7-apps/blob/main/apps/redline/README.md#directions)와 BASE의 [데이터](../apps/redline/nav.js), [읽기](../apps/redline/navlog.js), [도형](../apps/redline/hud-nav.js)도 대조했다. 한국 프로젝트는 차로 전체를 보존하는 방향이고 BASE는 추천 주변 최대 6개를 잘라 양 끝에 생략을 표시한다. TARO는 전체 표시를 우선한다. [렌더러 계약](https://github.com/robertnisipeanu/idrive-apps/blob/main/native/cluster-render/README.md)에서 HUD 표시와 MAP 안내 상자 제어를 구분한다.
- **UNVERIFIED** 대상 G02에서 순정 BMW, CarPlay의 티맵·네이버지도·카카오내비·Apple 지도, Android Auto의 티맵·네이버지도·카카오내비·Google 지도를 각각 확인해야 한다. 경로가 떠도 앱이 차량에 회전·차로를 전달하지 않으면 해당 정보는 복구할 수 없다.

### 실제로 확인한 범위

Cluster Redline의 [화면 조합](https://github.com/jaimeen77-cmyk/apps/blob/main/apps/cluster_redline/hud-compose.js)은 주 안내·후속 안내·차로·목적지·텍스트를 구분한다. [lane-lines.js](https://github.com/jaimeen77-cmyk/apps/blob/main/apps/cluster_redline/lane-lines.js)의 전방 카메라 기반 도로 경계는 별개다. [lane-config.js](https://github.com/jaimeen77-cmyk/apps/blob/main/apps/cluster_redline/lane-config.js)의 투영 차로 서비스 확인도 참고했다. 앱이 직접 정의한 프로브 주기, 8차로 제한과 첫 행 규칙은 차량의 규격으로 간주하지 않는다. 분석 기준은 한국어 설명의 제목보다 app.json의 버전과 실제 동작 코드다.

## 데이터 계약과 읽기 순서

**CATALOG_CONFIRMED** 아래 서비스와 타입은 차량 카탈로그에 있는 정의다. 실제 getter 성공, 이벤트 발행, 권한, 전송 단위 및 공급자별 품질은 별도다. URL, 목적지 좌표, 도로명 원문이나 휴대폰 식별자는 진단 자료에 남기지 않는다.

| 서비스 (SID · 버전) | 읽을 항목 | 활용 및 한계 |
| --- | --- | --- |
| de.bmw.infotainment.navigation.guiding.Guidance · 64282 v7.8 | guidanceState · getter 2 / 32770 (notifier)<br>guidingProvider · getter 27 / 32789 (notifier)<br>conclusiveDart · getter 28 / 32790 (notifier)<br>currentLaneGuiding · getter 25 / 32787 (notifier) | 경로·공급자·BMW 동작과 실제 차로 후보 |
| de.bmw.infotainment.navigation.guiding.GuidanceEventList · 64283 v5.0 | queryContent · method 4 | TARO 기존 카메라와 공유 가능한 전방 목록 조회 |
| de.bmw.infotainment.navigation.projectedmodeguiding.ProjectedModeGuiding · 64309 v1.3 | currentLaneGuiding · getter 7 / 32772 (notifier) | 투영 차로 후보. 쓰기 권한 요청 금지 |
| de.bmw.infotainment.navigation.guiding.GuidanceRenderedContent · 64284 v3.2 | registeredViews · getter 1 / 32769 (notifier)<br>getViewConfig · method 5<br>getViewContent · method 3 | 차량에서 이미 생성한 안내 뷰와 대조할 보조 입력 |

읽기 필터 후보는 INCLUDE_LANE_GUIDINGS=0, INCLUDE_ACTIVE_MANEUVERS=1, INCLUDE_DESTINATIONS=2, INCLUDE_ALONG_MAIN_ROAD=18이다. event list의 진입점과 속도 카메라 필터는 [인터페이스 문서](INTERFACES.md)에서 함께 확인한다. 두 휴대폰의 projectedGuidanceActive와 어느 공급자가 실제로 안내를 제공하는지는 별개다.

| 데이터 구조 | 확인할 필드 |
|---|---|
| GuidanceEvent | **uid**, **distanceToDestination**, **unreliable**, **sourceId** |
| GuidancePanel | **formattedDistance**, **description**, **travelTime**, **travelTimeDelay**, **trafficSegmentsInfo**, **guidingStep**, **speedLimitAssistInfo**, **combinedManeuverType**, **maneuverRestriction** |
| FormattedDistance | **distance**, **unit**, **rawDistance** |
| DescriptionElement | **text**, **spacer**, **icon** |
| ConclusiveDart | **directionAbsolute**, **timeStamp**, **maneuver**, **bargraphProgress** |
| Intersection | **direction**, **roadlinks**, **detailedGeometry** |
| Branch | **branchType**, **roadlinks**, **detailedGeometry** |
| Roundabout | **exitAngle**, **exitNumber**, **driveDirection**, **roadlinks** |
| AlongMainRoad | **mainRoadDirection** |
| LaneChange | **changeSide** |
| DestinationManeuver | **position**, **isCheckeredFlag**, **stopOverNumber**, **roadlinks**, **chargingInfo**, **poi** |
| VehicleTransportation | **type** |
| CurrentLaneGuiding | **rows**, **carPositionLaneIndex** |
| LaneGuiding | **lanes**, **laneMarkers**, **recommendedCarPositionLaneIndex**, **bargraphProgress** |
| Lane | **directionToFollow**, **otherDirections**, **isHighlighted**, **additionalLaneInfo**, **directionsToFollow** |

주 동작은 GuidancePanel이 GuidanceEvent에서 상속한 신뢰도와 출처를 함께 확인한다. 현재 안내의 maneuver 또는 전방 목록 viewContent[].eventsInView[]에서 타입을 식별한다. 기본 경로 활성, 공급자, 투영 경로 활성, 실제 화살표, 실제 차선은 별개의 판정이다.

- 현재 TARO의 접근 범위는 [app.json](../apps/taro_drive_mode/app.json) 기준이다. BMW의 경로 상태·현재 안내·전방 목록과 두 휴대폰 안내 활성값을 재사용할 수 있다. 투영 내비 상세 경로 읽기는 별도 검증 후 선택적으로 연결한다. 속도 카메라의 기존 순정 전용 필터·수신 주기를 그대로 보존한다.
- 서비스 연결 후 리스너를 등록하고 초기 getter를 한 번 요청한다. 나중에 도착한 초기 응답이 새 이벤트를 덮지 못하도록 연결 세대와 이벤트 순번을 비교한다. 경로 활성과 공급자를 함께 확인한다. 두 전화가 동시에 활성이고 출처가 불명확하면 합성 금지. 휴대폰 안내 중 BMW가 비활성일 수 있다.
- BMW는 현재 안내 이벤트를 먼저 검토한다. 목록은 차량 위치 기준, 안내가 필요할 때만 읽는다. 투영 모드에서는 목록과 투영 차로 입력을 우선 대조한다. 뷰 목록·구성·내용 조회는 다른 소스와 실제 HUD 안내 일치 여부를 확인하는 읽기 전용 후보로 둔다. 보이는 뷰를 새로 등록하거나 차량의 경로를 쓰지 않는다.
- 기존 카메라 프록시를 공유하되 응답을 분리한다. 목록의 반환 순서와 뷰 인덱스를 지키고 첫 번째 유효한 진행 이벤트와 그 직후 동작을 구분한다. 카메라를 회전으로 오인하지 않는다. 목록은 동시 한 건, 활성 중에만 필요 시 약 1Hz로 시작하고 실패 시 간격을 늘린다. 안내 종료·출처 변경·절전·연결 단절 시 이전 요청 결과와 타이머 폐기. 폴링 주기 및 3초 신선도 기준은 Redline 참고값이며 차량 계약이 아니다.
- 순정 지도와 폰의 방향이 다르면 현재 공급자를 확인하기 전 어느 한쪽의 방향과 다른 쪽의 차로를 섞지 않는다. TBT와 차로 신선도는 분리한다. 이벤트 기반 장기 무변경을 단순 시간 경과로 무효화하지 않는다. 데이터 신선도를 증명할 수 없는 화면은 지운다. 종료 후 남은 오래된 패킷은 새 경로의 근거가 될 수 없다.

### 국내 내비에서 우선 대조할 입력

| 상황 | 확인 순서 | 합격 조건 |
|---|---|---|
| BMW 순정 | Guidance.conclusiveDart → GuidanceEventList.queryContent → Guidance.currentLaneGuiding | 첫 지점까지 거리와 분기 직후의 다음 동작이 일치. 차로 정보는 따로 확인 |
| 티맵·네이버지도 등 휴대폰 | projectedGuidanceActive → 공급자 대조 → 전방 목록과 ProjectedModeGuiding.currentLaneGuiding 병렬 확인 | BMW가 비활성이어도 실제 회전과 추천 차로를 각자 실측. 지도 앱은 사용자가 표기. CarPlay인지 여부만으로 지도 앱을 판정할 수 없음 |
| 순정 HUD 카드와 목록이 다름 | GuidanceRenderedContent.registeredViews → getViewConfig(viewId) → HUD인 경우 getViewContent(viewId) | 기존 뷰의 viewContent.associatedEvent를 해석해 방향·거리 대조. 뷰 없음·충돌·접근 거부 시 미확인 |

차량 정의에서 RenderedContentConfig.targetUI의 DisplayType.HUD는 3이다. 화면 종류이며 슬롯 ID와 다르다. RenderedContent.type.contentType은 NONE=0, HIGH_GUIDING=1, JUNCTION_VIEW=2, CITY_HIGHWAY_MAP=3, SIGN_POST_INFO=4, SAPA=5, TUNNEL=6, SCREENSHOT=7, NOTIFY=8이다. 뷰가 스크린샷이나 교차로 그림일 때 이미지는 추출하지 않는다. TARO HUD 해제와 표시 시점에 이미 등록된 뷰가 달라지는지도 확인한다. Cluster Redline은 투영 차로 필드를 선언한다. 순정 차로 필드는 BASE Redline과 카탈로그의 별도 근거다. 두 입력이 같다고 가정하지 않는다.

**처리 예시 · 모의 입력**

| 수신 | TARO 표시 |
|---|---|
| 우회전 450m, 4차로 중 오른쪽 두 차로 추천. 3차로는 직진·우회전 겸용 | 주 안내 우회전 + 450 m. 3차로의 우측 팔과 4차로의 우측 팔만 강조. 3차로 직진 팔은 약하게 |
| 회전은 유지되고 첫 차로 행이 사라짐 | 거리와 회전만 유지. 이전 차로를 지우고 도로명이 확인되면 그 자리에 표시 |
| 경로 활성만 수신 | MAP 자동 축소는 가능하다. TARO HUD에는 화살표를 만들지 않고 순정 안내에 양보 |
| 카메라만 수신, 경로 없음 | 기존 카메라 처리만 유지. 화살표와 차로 표시 없음 |

회전까지의 거리는 formattedDistance.distance와 unit에서 확인한다. distanceToDestination은 목적지까지다. 후속 거리 단위가 비어 있으면 둘을 서로 대체하지 않는다. 차로에서는 directionsToFollow, 단일 directionToFollow, otherDirections, isHighlighted, recommendedCarPositionLaneIndex와 carPositionLaneIndex를 구분한다. 추가 정보와 방향이 충돌하면 차단 표시를 우선한다.

## 디자이너에게 전달할 제작표

CSV의 파일명은 제안 경로다. 원본은 독자 디자인으로 제작한다. A는 1차 기본형 62개, B는 상세 분기·다음 동작·특수차로 등 57개로 총 **119개**다. 숫자 아틀라스는 한 파일로 센다. 이 숫자는 아래 구성 방식을 택한 경우의 제작 파일 수다. 차량 이벤트 개수나 레이어 수가 아니다.

제안 루트는 `apps/taro_drive_mode/assets/hud/navigation/`이다. 예를 들어 제작표의 직진 그림은 이 폴더의 `turn/straight_on.png`다. **PNG 상태는 현재 전부 계획 단계다.** 설계 순서는 먼저 직진·좌회전·우회전·유턴·분기·폐쇄·추천·숫자 한 세트로 가독성을 확인하고 그 기준점으로 전체를 확장하는 것이다. CSV에는 차량에 실제 제공되지 않을 수 있는 후보와 BENCH 전용 상태도 포함했다.

원본 PNG 한 벌을 전부 RGBA8로 펼친 이론치는 **1,208,464 bytes(약 1.15 MiB)**다. 카드 버퍼·한글 폰트·빌드 시 추가한 색상·렌더러 복사본은 제외했다. 필요할 때만 그룹별로 로드하고 캐시한다.

| 제작 그룹 | 파일 수 | 표현 방법 |
|---|---:|---|
| 주 동작 / 후속 동작 / 차로 화살표 | 9 + 9 + 9 | 같은 방향의 별도 크기. 직진, 좌우 완만·일반·급회전·유턴. 좌측 유턴과 우측 유턴을 구분 |
| 일반 분기 / 정밀 형상 | 15 + 31 | 일반은 진입·진출·갈림·고가·지하. 세부 형상이 유효하면 해당 경로 한 장으로 대체 |
| 본선 유지 / 차로 변경 / 차량 운송 | 2 + 2 + 2 | 좌우 구별, 카페리와 차량 수송열차 분리 |
| 도착·경유 / 회전교차로 | 4 + 3 | 깃발 2와 좌우 지시 2, 회전 방향 2와 출구 화살촉 1 |
| 차로 조각 | 1 + 9 + 2 + 4 | 공통 줄기, 부가 정보, 경계, 추천·현재·양쪽 생략 표시 |
| 거리·번호 | 5 + 3 | 단위와 숫자 아틀라스. 출구 및 경유지 번호 공용 |
| 상태 / 제한 | 7 + 2 | 후속·계산·재탐색·도착 등의 보조 표시. 신호가 없는 경우 도로 지시 금지 |

**납품 규격 제안** · 디자이너용 벡터 마스터 + 투명 RGBA PNG, sRGB, straight alpha, 크기는 CSV의 최종 픽셀 기준. 원본 100%, 자동 트림 금지. 키가 같은 파일은 기준점과 캔버스를 유지한다. 도형은 64×64 안에서 2px 이상 여백, 주 진행선 5~7px, 보조선 2~3px부터 벤치에서 확인한다. 차로 마스크는 24×32 안의 (12,30) 하단 기준, 줄기는 (12,30)→(12,19), 방향 팔은 (12,19)부터 제작한다. 여러 팔을 겹쳐도 중심 줄기가 굵어지지 않게 한다.

- 선택 경로는 밝게, 다른 경로는 약하게, 차단은 ×로 구분한다. 모양·명도 차이를 함께 사용한다. 색상만 다른 PNG를 방향마다 복제하지 않는다. 원본 알파를 보존하고 필요한 상태별 색상은 빌드 시 준비한다. 기존 gear.pack 경로에 편입하기 전 메모리와 용량을 확인한다.
- **코드 조합** · 회전교차로 출구 각도, 회전 호, 진출 번호, 목적지 방향, 복수 차로 화살표, 추천 강조, 거리와 단위, 다음 회전, 잔여 거리 바를 분리한다. 연속 각도·거리·차로 수의 모든 조합을 PNG로 만들지 않는다. 각도·회전 방향의 의미가 검증되지 않으면 잘못된 출구를 그리지 않는다. 진출 번호와 도로 출구 번호를 혼동하지 않는다.
- **문자** · 도로명·IC·JC·방면은 동적 문자열이다. Kit의 한글 지원·라이선스와 실제 빌드 내 글리프를 확인하고 미지원이면 문자 줄을 생략한다. 한글·영문·숫자·띄어쓰기·가운뎃점·괄호·하이픈·말줄임·분수·소수점·천 단위 구분을 시험한다. 도로 번호 배지는 원본 로고 없이 텍스트로만 처리한다. 차량이 전달한 거리 단위를 우선 사용하며 미수신을 0m로 만들지 않는다.
- **한국 특화 후보** · 하이패스 전용·일반·혼용은 전자결제/현금 구분으로 그린다. 차량 필드만으로 하이패스 브랜드나 실제 통행 자격을 판정하지 않는다. 좌측 유턴, 비보호 좌회전, P턴, 고속화도로 분리, 복층 분기, 버스전용, 가변·폐쇄 차로를 점검한다. 별도 근거 없는 비보호·P턴·도로방면 표지·나들목 번호를 도로명이나 좌표에서 만들어내지 않는다. 한국형 추가 이미지가 필요하면 확인된 이벤트와 함께 별도 확정한다.
## 합성 기준과 제작 시안

기존 레이아웃의 HUD 전체 좌표 800×480, 가시창 좌상단 (120,100), 크기 560×280을 기준으로 한다. 아래는 **슬롯을 추가로 점유하지 않는 BENCH 시안**이다. 실제로는 차량의 순정 속도·표지·경고·내비 영역과 기존 TARO 보정 박스를 대조한 뒤 배치한다.

~~~text
차선 있음                           차선 없음
┌─────────────────────────┐       ┌─────────────────────────┐
│  분기 그림   450 m  ↱    │       │  분기 그림   1.2 km    │
│              ↑ ↑ ↱ →    │       │              한강대로   │
└─────────────────────────┘       └─────────────────────────┘
  큰 기호      거리  후속 회전        두 번째 줄에 도로명
~~~

**카드 내부 기준 256×88px** · 좌상단 기준. 왼쪽 64×64는 (4,12), 오른쪽 첫 줄 거리 영역은 (76,4)부터 폭 148, 후속 아이콘은 (228,8) 24×24. 두 번째 줄은 (76,46) 176×36에 차로 또는 도로명 한 종류만 그린다. 6차로는 6×24+7×2=158px, 양끝 생략표까지 최대 170px. 7~8차로는 8×16+9×2=146px의 전용 소형 경로를 벡터로 다시 그리거나 넓은 별도 레이아웃을 검증한다. 비트맵을 찌그러뜨리지 않는다. 읽을 수 없는 경우 차로만 제거한다. 화면상의 좌표와 영역은 아직 확정하지 않는다.

- 실제 차량의 HUD에서 두 개가 떨어져 보이는 배치를 원하면 같은 상태 모델에서 회전·거리 영역과 차로 영역만 독립 배치한다. 두 영역은 각각 다른 X/Y 보정과 OFF를 갖고 HUD의 기존 연결을 공유한다. 새 HUD 타깃, 순정 표시 제어 또는 새로운 채널 요청은 없다.
- 경고, 속도, 제한속도, 기어, 시프트라이트, 카메라와 충돌하면 장식 요소부터 제외한다. 명료한 위치가 없으면 순정 안내를 우선한다. 기존 HUD 좌표와 COMFORT·PRN·DL 스위치는 독립적으로 보존한다.
- 한 카드로 그릴 경우 256×88×4 = 90,112 bytes(88 KiB), 더블 버퍼 176 KiB. 턴/거리와 차로를 자주 독립적으로 바꿔야 하면 두 소형 레이어를 검토한다. 프레임마다 HUD 전체를 합성하지 않는다. 변경 키는 출처·이벤트·방향·표시 거리·문구·차로 배열·강조·테마·위치다. 거리만 변경될 때 화살표를 다시 디코딩하지 않는다. 타이머는 유효기간과 필요한 목록 조회에만 쓴다.
- 일반 안내와 뒤이은 회전을 한 장으로 굳히지 않는다. 주 화살표는 왼쪽, 다음 안내는 작게 분리한다. 같은 경로의 다음 이벤트임이 확인돼야 한다. 연속 회전에서 다음 거리 단위가 없으면 거리를 생략하고, 목적지까지의 잔여 거리를 끼워 넣지 않는다. 후속 분기·회전교차로·차량 운송 등은 작은 별도 원본을 만들기 전까지 후속 표시를 생략한다.

## 신호에서 이미지로 매핑

아래 목록은 로컬 카탈로그의 직접 정의와 앱의 표시 정책을 구분한다. enum 이름은 원본 대소문자, 파일 이름은 제작표의 소문자를 사용한다. 숫자는 같은 타입 안에서만 해석한다. 표의 축약 경로는 CSV와 결합한다. 미지 enum, 빈 union, 복수 variant 동시 존재, 신뢰 불가 이벤트는 그리지 않는다.

#### 주 안내 및 차로에서 공유하는 방향

| ID | TurnDirection | 메인 | 작은 후속 | 차로 마스크 |
| --- | --- | --- | --- | --- |
| 0 | NONE | — | — | — |
| 1 | STRAIGHT_ON | turn/straight_on.png | then/straight_on.png | lane/straight_on.png |
| 2 | LEFT | turn/left.png | then/left.png | lane/left.png |
| 3 | SLIGHT_LEFT | turn/slight_left.png | then/slight_left.png | lane/slight_left.png |
| 4 | HARD_LEFT | turn/hard_left.png | then/hard_left.png | lane/hard_left.png |
| 5 | RIGHT | turn/right.png | then/right.png | lane/right.png |
| 6 | SLIGHT_RIGHT | turn/slight_right.png | then/slight_right.png | lane/slight_right.png |
| 7 | HARD_RIGHT | turn/hard_right.png | then/hard_right.png | lane/hard_right.png |
| 8 | UTURN_RIGHT | turn/uturn_right.png | then/uturn_right.png | lane/uturn_right.png |
| 9 | UTURN_LEFT | turn/uturn_left.png | then/uturn_left.png | lane/uturn_left.png |

#### 분기 기본형

| ID | BranchType | 제작 그림 | 파일 |
| --- | --- | --- | --- |
| 1 | BRANCH_LEFT | 좌측 갈림 | branch/branch_left.png |
| 2 | BRANCH_RIGHT | 우측 갈림 | branch/branch_right.png |
| 3 | HIGHWAY_IN_LEFT | 고속도로 진입 좌 | branch/highway_in_left.png |
| 4 | HIGHWAY_IN_RIGHT | 고속도로 진입 우 | branch/highway_in_right.png |
| 5 | HIGHWAY_IN_STRAIGHT | 고속도로 진입 직진 | branch/highway_in_straight.png |
| 6 | HIGHWAY_OUT_LEFT | 고속도로 진출 좌 | branch/highway_out_left.png |
| 7 | HIGHWAY_OUT_RIGHT | 고속도로 진출 우 | branch/highway_out_right.png |
| 8 | HIGHWAY_OUT_STRAIGHT | 고속도로 진출 직진 | branch/highway_out_straight.png |
| 9 | FORK_LEFT | 양갈래 좌 | branch/fork_left.png |
| 10 | FORK_RIGHT | 양갈래 우 | branch/fork_right.png |
| 11 | TRIPLE_FORK_LEFT | 세 갈래 좌 | branch/triple_fork_left.png |
| 12 | TRIPLE_FORK_RIGHT | 세 갈래 우 | branch/triple_fork_right.png |
| 13 | TRIPLE_FORK_STRAIGHT | 세 갈래 직진 | branch/triple_fork_straight.png |
| 14 | OVERPASS | 고가 | branch/overpass.png |
| 15 | UNDERPASS | 지하 | branch/underpass.png |

#### 31개 세부 도로 형상

왼쪽·오른쪽은 차량의 진행 방향 기준이다. 파일명에서 선택 전의 도로 형태와 선택 후의 경로를 별도로 읽는다. 6~9는 출구가 놓인 쪽과 실제 선택 쪽이 다를 수 있다. 10~13은 먼저 출구를 지난 뒤의 갈림을 보인다. 14~31은 상·하부 도로 위치와 선택을 각각 보존한다. 아래는 입력 축약 이름을 사용하고 최종 경로는 CSV에서 확인한다.

| ID | ManeuverGeometry | 디자이너 판독 | 파일 (geometry/) |
| --- | --- | --- | --- |
| 1 | TWO_WAY_FORK_TAKE_LEFT | 양갈래 → 좌 | two_way_fork_take_left.png |
| 2 | TWO_WAY_FORK_TAKE_RIGHT | 양갈래 → 우 | two_way_fork_take_right.png |
| 3 | THREE_WAY_FORK_TAKE_LEFT | 세 갈래 → 좌 | three_way_fork_take_left.png |
| 4 | THREE_WAY_FORK_TAKE_CENTER | 세 갈래 → 가운데 | three_way_fork_take_center.png |
| 5 | THREE_WAY_FORK_TAKE_RIGHT | 세 갈래 → 우 | three_way_fork_take_right.png |
| 6 | EXIT_LEFT_TAKE_LEFT | 좌측 출구 → 좌 | exit_left_take_left.png |
| 7 | EXIT_LEFT_TAKE_RIGHT | 좌측 출구 → 우 | exit_left_take_right.png |
| 8 | EXIT_RIGHT_TAKE_LEFT | 우측 출구 → 좌 | exit_right_take_left.png |
| 9 | EXIT_RIGHT_TAKE_RIGHT | 우측 출구 → 우 | exit_right_take_right.png |
| 10 | EXIT_LEFT_TWO_WAY_FORK_TAKE_LEFT_LEFT | 좌측 출구 후 분기 → 좌 | exit_left_two_way_fork_take_left_left.png |
| 11 | EXIT_LEFT_TWO_WAY_FORK_TAKE_LEFT_RIGHT | 좌측 출구 후 분기 → 우 | exit_left_two_way_fork_take_left_right.png |
| 12 | EXIT_RIGHT_TWO_WAY_FORK_TAKE_RIGHT_LEFT | 우측 출구 후 분기 → 좌 | exit_right_two_way_fork_take_right_left.png |
| 13 | EXIT_RIGHT_TWO_WAY_FORK_TAKE_RIGHT_RIGHT | 우측 출구 후 분기 → 우 | exit_right_two_way_fork_take_right_right.png |
| 14 | TWO_WAY_FORK_OVERPASS_LEFT_TAKE_LEFT | 왼쪽 고가 → 좌 | two_way_fork_overpass_left_take_left.png |
| 15 | TWO_WAY_FORK_OVERPASS_LEFT_TAKE_RIGHT | 왼쪽 고가 → 우 | two_way_fork_overpass_left_take_right.png |
| 16 | TWO_WAY_FORK_OVERPASS_RIGHT_TAKE_LEFT | 오른쪽 고가 → 좌 | two_way_fork_overpass_right_take_left.png |
| 17 | TWO_WAY_FORK_OVERPASS_RIGHT_TAKE_RIGHT | 오른쪽 고가 → 우 | two_way_fork_overpass_right_take_right.png |
| 18 | TWO_WAY_FORK_UNDERPASS_LEFT_TAKE_LEFT | 왼쪽 지하 → 좌 | two_way_fork_underpass_left_take_left.png |
| 19 | TWO_WAY_FORK_UNDERPASS_LEFT_TAKE_RIGHT | 왼쪽 지하 → 우 | two_way_fork_underpass_left_take_right.png |
| 20 | TWO_WAY_FORK_UNDERPASS_RIGHT_TAKE_LEFT | 오른쪽 지하 → 좌 | two_way_fork_underpass_right_take_left.png |
| 21 | TWO_WAY_FORK_UNDERPASS_RIGHT_TAKE_RIGHT | 오른쪽 지하 → 우 | two_way_fork_underpass_right_take_right.png |
| 22 | TWO_WAY_FORK_OVERPASS_LEFT_UNDERPASS_RIGHT_TAKE_LEFT | 왼쪽 고가·오른쪽 지하 → 좌 | two_way_fork_overpass_left_underpass_right_take_left.png |
| 23 | TWO_WAY_FORK_OVERPASS_LEFT_UNDERPASS_RIGHT_TAKE_RIGHT | 왼쪽 고가·오른쪽 지하 → 우 | two_way_fork_overpass_left_underpass_right_take_right.png |
| 24 | TWO_WAY_FORK_UNDERPASS_LEFT_OVERPASS_RIGHT_TAKE_LEFT | 왼쪽 지하·오른쪽 고가 → 좌 | two_way_fork_underpass_left_overpass_right_take_left.png |
| 25 | TWO_WAY_FORK_UNDERPASS_LEFT_OVERPASS_RIGHT_TAKE_RIGHT | 왼쪽 지하·오른쪽 고가 → 우 | two_way_fork_underpass_left_overpass_right_take_right.png |
| 26 | THREE_WAY_FORK_OVERPASS_CENTER_TAKE_LEFT | 세 갈래 중앙 고가 → 좌 | three_way_fork_overpass_center_take_left.png |
| 27 | THREE_WAY_FORK_OVERPASS_CENTER_TAKE_CENTER | 세 갈래 중앙 고가 → 가운데 | three_way_fork_overpass_center_take_center.png |
| 28 | THREE_WAY_FORK_OVERPASS_CENTER_TAKE_RIGHT | 세 갈래 중앙 고가 → 우 | three_way_fork_overpass_center_take_right.png |
| 29 | THREE_WAY_FORK_UNDERPASS_CENTER_TAKE_LEFT | 세 갈래 중앙 지하 → 좌 | three_way_fork_underpass_center_take_left.png |
| 30 | THREE_WAY_FORK_UNDERPASS_CENTER_TAKE_CENTER | 세 갈래 중앙 지하 → 가운데 | three_way_fork_underpass_center_take_center.png |
| 31 | THREE_WAY_FORK_UNDERPASS_CENTER_TAKE_RIGHT | 세 갈래 중앙 지하 → 우 | three_way_fork_underpass_center_take_right.png |

#### 차선별 추가 기호와 기타 열거값

| 타입 | 정의 | 표시 |
| --- | --- | --- |
| AdditionalLaneInfo | NONE=0, ELLIPSIS=1, BUS=2, HOV=3, SCOOTER=4, BIKE=5, TOLL_ETC=6, TOLL_CASH=7, TOLL_ETC_CASH=8, BLOCKED=9 | lane_info/ · 없음 제외 9개. 화살표가 여러 개여도 보조 기호는 차로당 한 개 |
| LaneMarker | SOLID=1, DASHED=2 | divider/ · 경계의 실선과 점선. 누락 시 가상 구분 여백 |
| MainRoadDirection | LEFT=0, RIGHT=1 | keep/ · 본선 유지 |
| Side | LEFT=1, RIGHT=2 | change/ · 차로 변경. 회전교차로의 통행 방향은 별도 |
| DestinationPosition | LEFT=1, CENTER=2, RIGHT=3, NOT_DIGITIZED=4 | arrival/ · 좌우만 포인터. 중앙·미도면은 포인터 없음 |
| VehicleTransportationType | FERRY=0, CAR_TRAIN=1 | transport/ · 배·열차 |
| DistanceUnit | NONE=0, KM=1, MILE_UK=2, MILE_US=3, METER=4, YARD=5, FEET=6 | unit/ · 두 마일 공용. 단위 없음은 거리 생략 |
| CombinedManeuverType | SINGLE=0, FIRST=1, MIDDLE=2, LAST=3 | 복합 순서. 임의로 두 번째 화살표를 확정하지 않음 |
| ManeuverRestriction | NONE=0, PEDESTRIAN_ZONE=1, RESTRICTED_AREA=2 | notice/ · 보행·제한 구역. 허용 여부로 단정 금지 |
| PassiveManeuverType | JUNCTION=0, INTERSECTION=1 | 수동적 도로 정보. 진행 지시로 승격 금지 |
| GuidanceState | INACTIVE=0, CALCULATING_ROUTE=1, ACTIVE=2 | 계산 중과 실제 경로 활성 분리 |
| ProjectedModeGuidingProvider | NONE=0, CAR_PLAY=1, ANDROID_AUTO=2, CAR_LIFE=3, OTHER=4 | 휴대폰 제공자 분리 |

#### 이벤트 전체 분류

GuidanceEventUnion의 모든 멤버를 한 번씩 분류한다. 정보성 이벤트의 별도 위젯 제작은 이 문서 범위 밖이다.

| 항목 | 처리 |
| --- | --- |
| pointOfInterest | 보조 · 주변 시설만 |
| intersection | 주 동작 · 교차로 방향·세부 형상 |
| tunnel | 보조 · 터널 정보 |
| branch | 주 동작 · 갈림·분기·진입·진출 |
| roundabout | 주 동작 · 회전교차로 |
| destinationManeuver | 주 동작 · 도착·경유 |
| placeholderElement | 보조 · 자리표시자, 이전 지시 재사용 금지 |
| laneGuiding | 보조 · 별도 차로 띠 |
| trafficEvent | 보조 · 교통 상황 |
| trafficFlowItem | 보조 · 교통 흐름 |
| routeSegmentItem | 보조 · 경로 구간 |
| laneChange | 주 동작 · 차로 변경 |
| tollgate | 보조 · 톨게이트 별도. 차로 결제 정보와 구별 |
| border | 보조 · 국경 통과 정보 |
| vehicleTransportation | 주 동작 · 차량 운송 |
| passiveManeuver | 보조 · 비활성 교차로/분기 정보 |
| speedLimitAssist | 보조 · 속도 제한 보조 |
| speedCamera | 보조 · 기존 단속 카메라 |
| speedSectionCamera | 보조 · 기존 구간 단속 |
| dangerousCurve | 보조 · 위험 커브 경고 |
| schoolZone | 보조 · 보호구역 경고 |
| alongMainRoad | 주 동작 · 본선 유지 |

알 수 없는 주 동작은 화살표 미표시, 확인된 보조 이벤트는 별도 채널로 넘긴다. 첫 이벤트가 카메라라면 뒤의 유효 회전을 검색한다. 해독이 안 되는 첫 회전을 그 다음 회전으로 건너뛰지 않는다.

### 조합 규칙과 빈 상태

- **교차로**: 면적이 큰 진행 방향은 굵고 명확하게, 비교 경로는 가늘고 낮은 밝기로 그린다. 상세 형상이 일반 방향과 모순되면 상세 형상을 배제하고 확인된 일반 방향만 쓴다. 모순이 중대하면 숨긴다. 본선 유지, 차로 변경, 단순 좌회전은 별개다. 고가·지하는 통과 도로가 서로 연결된 것으로 보이지 않게 교차부를 끊는다.
- **회전교차로**: 회전 방향을 확인한 뒤 별도 원판·진출 방향·중앙 번호를 합성한다. 숫자만 오면 번호만, 각도만 검증되면 해당 화살표만 쓴다. 진출 번호로 도로 각도를 균등 분할하지 않는다. 각도 기준축, 좌우 통행, 0·360 경계, 결측값은 순정 장면과 대조 전 고정하지 않는다.
- **차로**: 방향 배열이 유효하면 먼저 쓰고 단일 필드는 보충한다. 같은 방향이 중복되면 한 번만 그린다. 선택 방향에 포함된 항목을 기타 방향으로 덮지 않는다. 차단이 강조보다 우선한다. 하나의 차로에 직진+우회전, 직진+좌회전, 좌회전+유턴, 좌+직+우 등이 가능하다. 경계·추천·현 위치는 서로 다른 상태다. 차로 행 순서, 좌우 배열 순서, 인덱스 시작 및 미지정값은 수신 대조 후 확정한다. 잘못된 첫 행을 다음 행으로 대체하지 않는다. 추천 인덱스 단독으로 표시할 수 없는 경우 명시된 강조만 남긴다.
- **차로 수**: 명확하게 확인된 차로를 임의 합치거나 좌우 반전하지 않는다. 승인된 범위를 넘으면 추천 묶음이 전부 들어갈 때만 양 끝 생략 표시를 사용하고, 그 외는 차로 띠를 생략한다. 단순 교차로 화살표를 여러 차로에 복사하지 않는다. 한 행이 사라지면 남은 거리와 방향은 독립적으로 유지한다.
- **경유지와 종료**: 경유지에서 경로가 계속되면 경유 깃발과 제공된 번호만 표시한다. 최종 도착은 별도의 깃발이다. 좌우 위치가 없는 경우 방향 포인터를 만들지 않는다. 재탐색·취소·제공자 전환 때 예전 화살표와 차선을 즉시 지운다. 차로가 없다는 것과 경로가 없다는 것을 구분한다.

### 제작 때 빠트리기 쉬운 변형

| 항목 | 필요한 상태 | 제작·조합 방법 |
|---|---|---|
| 본선·출구 | 좌측 출구에서 우측 본선 유지, 그 반대, 램프 직후 재분기 | 선택 경로만 강조. 두 도로가 만나는 교차로와 고가·지하의 단순 교차를 구분 |
| 한 차로 | 직진, 단일 회전, 복수 추천, 선택·기타 혼합, 방향 미상, 폐쇄 | 줄기 한 번에 방향 팔을 조합. 진입 금지는 별도 기호. NONE은 무표시 |
| 차로 경계 | 우선 추천, 가능한 차로, 기타, 현재 위치, 봉쇄, 좌우 생략, 실선·점선 | badge와 divider를 조합. 추천 표시를 현재 차량 위치로 해석하지 않음 |
| 회전교차로 | 양측 통행, 첫 출구·중간·직진·마지막·되돌림, 두 자리 번호 | roundabout 원판 2개 중 하나 + 화살촉 + glyph/ordinal. 진행 원호는 도형으로 처리 |
| 후속 안내 | 첫째·중간·마지막 및 재탐색 | then/ 9개는 단순 동작 전용. 상세 도형을 축소해 방향을 오인하게 만들지 않음 |
| 문자열 | 한글 도로, 방면명, 거리·단위, 번호, 진행도 | 문자와 도형으로 조합. 도로명별 PNG, 각 거리별 PNG 및 진행률 100장은 필요 없음 |
| 배경 | 가로줄, 여백, 구분점, 칸 강조, 진행 바, 동작 연결선 | 투명 배경에 기본 도형을 합성. 값이 없으면 비움 |
| 별도 위젯 | IC·JC·휴게소 상세 표지, 터널, 단속·경고, 지도, 요금소, 교통 상황 | 방향 도형과 구별. 앞의 이벤트 표에서 보조로 분류한 이벤트는 확장 시에만 추가 검토 |

**검수 방법** · CSV의 마지막 열은 계획 → 원본 완료 → 빌드 확인 → BENCH → 차량 확인 순으로 갱신한다. A 단계만 제작한 경우 B 신호는 의미가 일치하는 일반형이 있을 때만 대체한다. 소형 차로와 회전 호는 코드 합성 대상이다. 메모리는 디코딩 이후의 픽셀 크기와 실제 레이어 수로 점검한다.

## 실차 검증 및 BENCH 인수 기준

| 시나리오 | 확인할 것 |
|---|---|
| 순정 → 목적지 설정 → 첫 회전 → 취소 | 경로 상태, 최초 유효 동작, 거리 감소와 회전 후 새 이벤트, 종료 시 HUD 해제 및 MAP 복귀 |
| 한국 앱별 CarPlay / Android Auto | 연결만 / 모의 경로 / 경로 시작 / 취소 / 앱 변경 / 휴대폰 분리. 활성·화살표·거리·차로·한글·후속 회전 각각 별도 PASS |
| 국내 교차로·도시고속도로 | 지하차도 옆 진출, 좌우 램프, 직진 진출, 진출 직후 재분기, 2·3지, 좌측 유턴, 버스·하이패스·통행불가, 회전교차로, 목적지 좌·중·우 |
| 추천 차로 | 1·2·3·4·5·6·7·8 및 초과, 복합 방향, 추천 복수, 현재 차로와 추천 불일치, 경계선 미수신, 첫 행 빈 배열, 잘못된 인덱스, 누락 후 복원 |
| 거리·언어 | 0/9/99/100/999m, 1.0·1.2km, 마일·야드·피트·분수, 한글 장문·IC/JC·숫자, 없는 단위, 미지원 글리프, 동일 거리 반복 |
| 경합·실패 | 재탐색, 같은 거리 다른 갈림, 요청 역전, 미지원 앱, 차로만 소실, HUD 재연결, 시동·복귀, 순정 안내 우선, HUD 전체 OFF, 켜진 다른 HUD 기능, 길안내와 카메라·Shift Light 동시 |
| 이미지 전수 | A/B 파일별 원본 해상도·알파·방향·좌우 대칭 검사. 31개 세부 형상은 선택 도로와 위·아래 관계를 각기 검수. 정상·저휘도·경고 상태, 1:1 문자와 한글 누락, 반복 프레임 전송 0 확인 |

**검증 순서** · 차량 데이터 관측 → 이벤트·차로 디코더 fixture → 독립 HUD BENCH → 정차 실차에서 순정 인계·간섭 확인. 시험 중 실제 경로와 다른 화살표나 추천 차로가 한 번이라도 남으면 해당 표시를 중단한다. 로그에는 공급자, 상대 시간, 방향 코드, 거리의 단위·유효성, 행/차로 수, 추천 비트와 삭제 사유만 보관한다.

**이번 검토 결과** · BASE의 Redline 참조 테스트 세 종류는 로컬 모의 환경에서 통과했다. 해당 테스트가 차량 카탈로그 자동 대조를 건너뛰므로 인덱스 기반 원본 타입 대조와 CSV 누락 검사는 별도로 수행했다. TARO에 새 HUD 길안내를 그리는 동작과 실차 동작은 아직 시험 전이다.

참조 프로젝트 모의 테스트는 Node 22로 실행했다. node kit/tools/test_redline_nav.js, node kit/tools/test_redline_hud_nav.js, node kit/tools/test_redline_navlog.js. 차선 추천과 표시 확인에는 별도 실차 표본이 필요하다.
