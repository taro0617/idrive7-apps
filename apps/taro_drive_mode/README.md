# Drive Mode 0.1.2

`taro_drive_mode`는 iDrive 7의 읽기 전용 주행 모드 앱이다. 최초 설정은 둘 다 OFF다.

| MAIN 체크박스 | 출력 |
|---|---|
| HUD 드라이브 모드 | `hud`에 현재 모드 한 줄 |
| 계기판 드라이브 모드 | `panel`에 51×49 모드 아이콘 |

Runtime이 체크박스 두 개를 저장한다. 앱을 다시 시작하면 설정만 복구하고 새 FES 입력을 기다린다. CID의 Back/Home은 설정을 바꾸지 않는다. MainApp의 자동 시작과 백그라운드 실행이 허용되어야 화면을 닫은 상태에서도 동작한다. 앱 종료 및 Stop all은 두 표시를 정리한다. 렌더러는 별도 서비스이며 이 앱은 설치·재시작·차량 제어를 수행하지 않는다.

## 계기판 아이콘

계기판 체크가 켜지면 다음 유효한 [FES 판정](mode.js)에 대응하는 원본을 표시한다. 전체 이름과 숫자는 기존 decoder가 결정한다. [표시 매핑](panel.js)은 그 결과만 사용한다.

| 표시 파일 | 기존 enum 코드 | 계열 |
|---|---|---|
| comfort.rgba | 4, 5, 6, 19 | COMFORT, PLUS, INDIVIDUAL, HYBRID COMFORT |
| eco.rgba | 7, 8, 9, 18 | ECO PRO, PLUS, INDIVIDUAL, HYBRID ECO |
| sport.rgba | 1, 15 | SPORT 및 PHEV SPORT STANDARD |
| sport_plus.rgba | 2, 23 | SPORT+ 및 PHEV SPORT PLUS |
| sport_individual.rgba | 3, 16 | SPORT INDIVIDUAL 및 PHEV SPORT INDIVIDUAL |

ADAPTIVE, 일반 HYBRID, ELECTRIC 계열, BATTERY CONTROL, BOOST는 대응 아이콘이 없어 계기판 출력을 정리한다. 예를 들어 10은 decoder에서 유효하므로 HUD는 기존대로 ADAPTIVE를 그린다. 숫자 61 등 미지원 값은 두 출력에서 숨긴다. 지원 근거는 로컬 소스이며 실차 raw는 미확인이다.

### Cluster Icon Position

첫 화면의 아래 행을 누른다. Cluster Icon Position X와 Y는 좌상단 원점의 정수 좌표이며 Reset Position은 (829, 122)로 되돌린다. 설정 키는 clusterX, clusterY다. ID7 panel 1920×720에서 기존 중앙 상단 제한 구역 720 ≤ x < 1200, 110 ≤ y < 200 안에 아이콘 전체가 들어가도록 X 720–1149, Y 110–151만 허용한다. 저장값이 범위를 벗어나면 해당 축에 기본값을 적용한다. 차종이나 해상도를 임의로 환산하지 않는다. 이 구역은 BENCH 모의 기준이고 지도 창과 일부 겹친다.

[menu.js](menu.js)의 Kit 목록과 Native POSITION의 SET_CLUSTERX, SET_CLUSTERY는 같은 Runtime 설정에 저장한다. [layout.js](layout.js)의 panel 기본점·제한선과 app.json의 default·steps를 함께 관리한다. 좌표 변경은 현재 image ref의 x,y만 갱신한다. 영구 저장한 좌표는 서비스 재접속에도 사용한다.

## 데이터

`de.bmw.infotainment.drivingexcitement.FES.statusFESVehicleDynamicSwitchHMI.actualValueModeDrivingExperience`

[신호 계약](../../docs/INTERFACES.md#sakura-drive-mode)과 [앱 권한](app.json)을 참조한다. 인스턴스 1의 FES 필드 하나만 `rs`로 구독한다. Kit의 초기 조회와 변경 통지를 두 화면이 공유한다. 모드 판정에 기어, 패들, M Setup, M1/M2, 진단 조회, 모의 대체값을 사용하지 않는다.

- [mode.js](mode.js)는 BENCH shared/hud.js의 DRIVE_MODE_NAMES에 있는 20개 코드와 원문 이름, 정수 문자열 및 확인된 일반 표기를 처리한다. raw, code, name, 표시 문구, 품질을 구분한다. 예를 들어 1은 SPORT, 2는 SPORT+, 3은 SPORT INDIVIDUAL, 4는 COMFORT, 7은 ECO PRO, 9는 ECO PRO INDIVIDUAL, 10은 ADAPTIVE다. 미지원 값을 SPORT나 COMFORT로 추론하지 않는다.
- 두 출력이 꺼지면 구독과 자체 연결을 모두 해제한다. 한쪽만 켜도 같은 구독을 계속 사용하며, 나중에 켠 화면은 유효한 현재 값을 즉시 받는다. 같은 표시명이 반복되면 이미지 전송을 생략한다.
- 최초 미수신·형식 오류·미등록 값·서비스 단절은 빈 출력이다. Runtime이 제공하는 서비스 가용성만 250 ms마다 로컬에서 확인한다. 차량 폴링은 하지 않는다. 변경이 없으면 신호가 조용할 수 있어 경과 시간만으로 정상 모드를 지우지 않는다. 가용성 통지 없이 멈춘 송신자는 판별이 어렵다. 알림·초기 조회에 순번이 없으면 같은 구독 내의 수신 역전도 확정할 수 없다.
- 제조사 G02 카탈로그와 실차 원본 샘플은 미확보다. enum은 공개 코드와 로컬 fixture 근거다. 실제 노티파이어 조건, 무효 코드와 주기는 정차 검증 대상이다.

## 표시와 우선권

[widget.js](widget.js)는 두 target에 각각 연결하고 알려진 뷰포트에서만 HUD에 Kit 글꼴로 그린 투명 텍스트를 보낸다. 계기판은 [panel.js](panel.js)가 원본 크기의 투명 이미지를 보낸다. 전환 때 자체 image 한 개만 갱신한다. 무효값, OFF, 종료 시 자체 레이어 참조와 연결을 정리한다. 연결이 끊기면 기존 ref를 폐기하고 새 hello에서 크기를 다시 확인한다. FES 재연결은 새 신호를 기다린다.

- HUD의 800×480과 panel의 1920×720은 BENCH의 ID7 기준이다. BENCH의 hello는 타깃 이름만 제공한다. 실차에서는 예고된 크기와 일치해야 출력한다.
- 작은 ambient 레이어에 투명 배경을 유지한다. exclusive·contend·guide_hold를 요청하지 않고 yield를 켠다. 경고, 순정 팝업, 안내 및 OEM 표시와의 우선순위는 차량 서비스와 실제 레이아웃에 의존한다. 실차에서 가시 영역과 경고·내비게이션 겹침을 확인하기 전에는 사용 승인을 판단할 수 없다.
- [렌더러 계약](../../../idrive-apps/native/cluster-render/README.md#L142)에 따르면 ID7 panel을 표시하면 순정 미디어 위젯이 잠시 사라질 수 있다. [대체 scene ID](../../../idrive-apps/native/cluster-render/README.md#L189)가 HUD와 같으면 두 타깃을 동시에 표시할 수 없다. 설정은 각각 유지하며 별도 테마·순정 레이어를 숨기는 명령을 보내지 않는다.

### 렌더러 전제 조건

별도로 제공되는 cluster-render의 프로토콜 v1 및 타깃별 image 레이어 지원이 필요하다. 로컬 CLUSTER 참조 버전은 0.11.0이다. 해당 버전은 최소 지원 버전으로 확정되지 않았다. 차종별 실측과 Store 의존성 대조를 거쳐야 한다. 오류가 나면 자체 표시를 숨기고 다른 앱의 레이어를 직접 제어하지 않는다.

## 개발자 확인

BASE 루트에서 로컬로 실행한다. installable 로컬 빌드는 보유 SDK가 있어야 한다.

```sh
python3 kit/tools/build.py --preview-only taro_drive_mode
python3 kit/tools/build.py taro_drive_mode
node kit/tools/test_taro_drive_mode.js
node kit/tools/emu.js taro_drive_mode --port 18077
```

## 이미지 빌드

원본은 사용자가 제공한 assets/*.webp 5장이다. [빌드 절차](../../docs/APP_DEVELOPMENT.md#panel-icons)에 따라 libwebp의 dwebp가 PATH에 있는 Mac에서 BASE 빌드를 실행한다. 원본이 바뀌면 BASE를 다시 빌드해야 한다. 패키지는 panel_icons.pack의 .rgba 파일을 한 번 읽고 5개 버퍼 총 49,980바이트를 캐시한다. 같은 타일·같은 위치면 전송을 생략한다. HUD 자산과 설정은 분리되어 있다.

## 개발용 CID

[menu.js](menu.js)가 MAIN_GFX에 두 토글 행, 위치 설정 진입 행과 수신 모드를 그린다. 행 전체가 입력 대상이며 체크 표시는 Runtime의 설정값에서 다시 읽는다. Kit의 한글 글꼴이 없는 기본 환경에서는 두 문구에 필요한 한글만 직접 그린다. 설정 라벨을 바꾸면 기본 패키지의 글자 모양도 확인한다. 벡터 아이콘과 눈금은 앱에서 직접 그린다. 눈금에는 차량 수치나 모드 순서의 의미가 없다. 두 출력이 모두 OFF이거나 정상 데이터가 없으면 가운데에 대시가 보인다.

BASE의 웹 에뮬레이터에서 실제 체크 영역을 누른다. 기본 신호 패널에는 FES 입력이 없다. 로컬 HU stub에 같은 필드를 넣어 CID 모드 전환을 확인하려면 빌드 후 아래처럼 실행한다. 각 프레임은 원본 1600×520 Canvas다.

```sh
mkdir -p /tmp/taro-cid
DRIVE_MODE_FRAMES=/tmp/taro-cid node kit/tools/test_taro_drive_mode.js
```

최종 Native RHMI 전환은 [가이드](../../docs/NATIVE_UI.md)를 따라 app.json의 MAIN을 체크박스 두 개와 POSITION 진입 버튼이 있는 목록으로 바꾼다. menu.js의 reset 핸들러와 ui.open 경로를 Native 버튼에 연결한다. SET_HUD 및 SET_CLUSTER를 기존 설정 키에 연결하고 화면 테스트를 Native 이벤트 기준으로 교체한다. background의 신호 구독과 두 Widget은 그대로 쓴다.

## 화면 조정

[layout.js](layout.js)의 hud와 panel을 따로 조절한다. 앱 설정 cluster는 panel에 연결된다. 아래 배율, tile, atlas와 폰트 조정은 HUD 텍스트 전용이다. 계기판 이미지는 고정 51×49다.

- x, y는 타깃 좌상단 픽셀 기준이다. width, height에 scale을 곱하고 반올림해 그린다. 배율을 바꿔도 좌상단은 유지한다.
- tile의 width, height, font는 모드가 바뀔 때 만드는 투명 원본 한 장의 규격이다. atlas의 x, y, width, height는 이 타일 안에서 잘라 쓸 픽셀 범위다. 자른 범위만 전송하므로 글자까지 잘리지 않게 조절한다.
- opacity는 0 초과 1 이하, layer는 ambient 또는 content, z는 −1000부터 0, visible은 개발용 출력 허용 여부다. 기본은 ambient, −1000이다. 경고용 등급은 허용하지 않는다.
- visible과 사용자 설정이 모두 켜지고 유효한 모드와 지원 뷰포트가 있어야 표시된다. bounds는 [왼쪽, 위, 오른쪽, 아래]의 개발용 제한선이다. 소스나 목적 범위가 벗어나면 해당 레이어를 만들지 않는다. [widget.js](widget.js)가 연결과 레이어를 관리한다.

## BENCH

현재 로컬 BENCH에는 BASE 앱 링크와 BENCH_TARGET 선택 기능이 이미 있다. 이 환경에서 아래 명령을 각각 실행한다. 한 화면을 종료한 뒤 다음 화면을 시작한다. [독립 실행 지침](../../docs/APP_DEVELOPMENT.md)도 참조한다.

```sh
cd ~/source/mgu/apps
BENCH_NODE="$(which node)" BENCH_PORT=18078 BENCH_TARGET=hud node bench/server.js taro_drive_mode
# Ctrl+C
BENCH_NODE="$(which node)" BENCH_PORT=18078 BENCH_TARGET=panel node bench/server.js taro_drive_mode
```

브라우저에서 http://127.0.0.1:18078 을 열고 해당 설정을 켠다. 타깃 표시와 car view, 레이어 윤곽, 실제 픽셀을 대조한다. layout.js 저장 시 BENCH가 앱을 재시작한다. 재시작이 필요할 때 Restart app을 누른다. 아래 값은 개발용 모의 입력이다.

```sh
curl -X POST http://127.0.0.1:18078/drive -H 'Content-Type: application/json' -d '{"value":3}'
curl -X POST http://127.0.0.1:18078/drive -H 'Content-Type: application/json' -d '{"value":61}'
```

첫 요청은 SPORT INDIVIDUAL 아이콘을 표시하고 두 번째는 미지원 입력으로 출력을 해제한다. null은 BENCH에서 다음 알림을 멈춘다. 서비스 가용성 소실은 앱 전용 시험에서 따로 검증한다.

## 근거와 라이선스

- BASE 6b49cb3. kit/tools/build.py, kit/runtime/mgu.js·signals.js·canvas.js를 그대로 사용한다. 기존 Kit가 제공하는 글꼴과 앱 직접 제작 아이콘을 사용한다.
- BENCH bfecc14. shared/hud.js의 enum과 shared/visible.js의 가시성 모의 기준을 참고했다. Redline 및 Live Data의 분류 차이는 [인터페이스 문서](../../docs/INTERFACES.md#sakura-drive-mode)에 기록했다.
- CLUSTER의 Node 8 클라이언트를 원본 그대로 포함한다. 출처·고정 SHA·권리자 표기는 [NOTICE](NOTICE), 클라이언트 라이선스는 [LICENSE](LICENSE)에 있다. 서비스와 차량 자료는 소스에 포함하지 않는다.

[로컬 검증 기록](VALIDATION.md)
