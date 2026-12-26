# Drive Mode 0.1.2 · 계기판 아이콘 검증

2026-12-26 KST · BASE feature/drive-mode 36b4033 위의 작업 트리 · 기존 BENCH bfecc14 · CLUSTER 1c96bd5

**로컬 PASS**. 다섯 WebP의 전체 RGBA와 실제 BENCH 레이어의 바이트를 비교했다. CID에서 좌표 변경과 저장을 확인했다. 재시작 이후의 이동은 BENCH에서도 별도로 확인했다. 실제 차량의 경고·안내 우선권과 Native RHMI 스킨은 미검증이다.

## 1. MGU

[이전 메뉴](../2026-12-26_15-06-43/screens/cid-restarted.png) · [현재 메뉴](screens/cid-main.png) · [위치 목록](screens/cid-position.png) · [X 선택](screens/cid-x.png) · [X 변경](screens/cid-x-set.png) · [Y 선택](screens/cid-y.png) · [두 축 변경](screens/cid-xy.png) · [메인 반영](screens/cid-moved.png) · [재시작](screens/cid-restored.png) · [초기화](screens/cid-default.png) · [복귀](screens/cid-reset.png)

![위치 설정](screens/cid-position.png)

- node kit/tools/emu.js taro_drive_mode --port 18077. Chrome에서 실제 CID 행을 클릭해 (829,122) → (828,121)로 바꿨다. Restart 후 (828,121)을 유지했고 Reset Position에서 (829,122)로 복원됐다.
- Canvas의 진입 행은 기존 Kit listSheet를 연다. Native POSITION 진입은 renderer sheet를 지원하지 않는 환경에서 사용한다. RHMI XML/UI JSON의 dropDownMenu 두 개와 RESET_POSITION을 검사했다. HU stub의 두 드롭다운 action으로 (850,135)를 입력하고 앱 재시작 후 복원 및 native reset을 확인했다. OEM 스킨·실차 터치·노브는 NOT RUN이다.
- 웹 기본 신호 패널에는 FES 항목이 없다. [HU stub 모드 3](screens/fixture-3.png) · [미지원 61](screens/fixture-61.png)은 앱 테스트에서 저장한 CID 소프트웨어 프레임이다.

## 2. DKOMBI

[직전 텍스트](../2026-12-26_15-06-43/screens/panel-mode-4.png) · [최초 미수신](screens/panel-before-input.png) · [무효](screens/panel-invalid.png) · [OFF](screens/panel-off.png) · [재활성](screens/panel-on.png) · [두 타깃 등록](screens/panel-both.png) · [HUD만 유지](screens/panel-hud-only.png) · [전부 해제](screens/panel-clear.png)

| 주행 모드군 | BENCH 입력과 실제 화면 | 비교한 픽셀 |
|---|---|---|
| COMFORT | [4](screens/panel-mode-4.png) · [5](screens/panel-mode-5.png) · [6](screens/panel-mode-6.png) | comfort.rgba 동일 |
| ECO PRO | [7](screens/panel-mode-7.png) · [8](screens/panel-mode-8.png) · [9](screens/panel-mode-9.png) | eco.rgba 동일 |
| SPORT | [1](screens/panel-mode-1.png) | sport.rgba |
| SPORT+ | [2](screens/panel-mode-2.png) | sport_plus.rgba |
| SPORT INDIVIDUAL | [3](screens/panel-mode-3.png) | sport_individual.rgba |

![계기판 이미지](screens/panel-mode-3.png)

Node 8.17.0을 BENCH_NODE로 지정하고 BENCH_TARGET=panel, BENCH_PORT=18078로 bench/server.js taro_drive_mode를 실행했다. BENCH의 /drive 모의 입력으로 전환했다. /events의 장면을 읽고 /px에서 확인한 51×49 RGBA 원본을 BASE 패키지의 각 타일과 대조했다. 9개 모두 일치했다. 모든 화면에서 layer 한 개에 동일한 연결·ref 1:1을 사용했다. 활성 image는 ambient, z −1000, opacity 1, exclusive 0이다. [모드별 메타데이터](modes.json)

| 확인 | 입력과 관측 |
|---|---|
| 원점과 범위 | panel 1920×720 타깃 좌상단이 (0,0)이다. 자체 허용 영역은 x 720–1149와 y 110–151이다. 원본 51×49 전체를 기준으로 한다. |
| 이동 | [기본점](screens/panel-default.png) → [오른쪽](screens/panel-right.png) → [하단](screens/panel-bottom.png)에서 같은 ref를 유지했다. /setting은 Kit의 네이티브 action을 발생시킨다. |
| 복원 | BENCH에서 앱 재시작 후 [1149,151](screens/panel-restored.png)을 복구했다. [720,110](screens/panel-left.png)에서도 잘림 경고가 없었다. [위치 기록](position.json) |
| 중복 억제 | 실제 클라이언트의 로컬 소켓에서 COMFORT 반복과 4→5→6에 새 panel frame 0개, X/Y 변경에 set 2개와 frame 0개를 확인했다. 모드 변경 시 픽셀 갱신, 렌더러 소켓 재접속 후 같은 아이콘 한 번 재전송을 확인했다. |
| 유효성 | 미수신, 알 수 없는 모드, 무효 입력 및 가용성 소실은 자체 레이어를 정리한다. HU stub에서 timeout 오류를 설정해 해제하고 정상 입력 전까지 복구하지 않음을 검증했다. on-change 필드의 무수신 시간만으로 판정하는 TTL은 없다. BENCH의 null은 송신을 멈출 뿐이다. |

좌표를 바꾼 뒤 즉시 바뀌는 경로는 하나의 HU stub에서 설정 action과 renderer 명령을 함께 관측했다. 실제 MGU 에뮬레이터와 BENCH는 별도의 settings.json과 IPC를 가진다. 설정을 연동하는 통합 서버를 추가하지 않았다. BENCH의 기존 설정 파일은 시험 전 내용으로 복구했다.

## 3. 제작 원본과 패키지

[작업 전 원본 해시](originals.sha256) · [아카이브 위치와 RGBA 해시](package.txt) · [매핑](../../apps/taro_drive_mode/panel.js) · [기술 안내](../../docs/APP_DEVELOPMENT.md#panel-icons)

- 사용자 제공 무손실 WebP 5종의 SHA-256이 작업 전후 동일했다. libwebp dwebp의 straight RGBA를 pack_data로 압축했다. libwebp의 WebPDecodeRGBA를 별도 호출해 추출한 독립 버퍼와 압축 해제한 각 엔트리를 바이트 단위로 비교했다. 모든 이미지의 투명·부분 투명·불투명 픽셀이 일치했다.
- [본문 빌더](../../kit/tools/build.py)의 기존 독립 .pack 복사를 사용한다. 각 .rgba는 9,996바이트, 5개 총 49,980바이트, panel_icons.pack은 5,265바이트다. 실제 .mgu와 .tgz에 모두 포함되고 .webp 원본은 제외됐다. BASE와 BENCH의 팩 SHA-256이 일치했다. 로컬 SDK 포함 빌드는 공유·Git 대상에서 제외했다.
- 기존 Runtime과 독립 서버를 유지했다. 앱이 Kit 팩 헤더·인덱스로 raw 엔트리를 읽는다. BASE의 앞선 JSON 로더는 직접 바이너리 반환 기능이 없다. 런타임 WebP 복호화와 외부 Node 패키지 추가는 없다. Node 8.17.0 VM에서 앱 최상위 JavaScript를 구문 검사하고 staging 팩 5개를 실제로 읽었다.

## 4. HUD 회귀와 범위

[기존 HUD 동작](screens/hud-regression.png) · [무효 입력](screens/hud-invalid.png). 별도 BENCH_TARGET=hud 실행에서 SPORT+ 텍스트의 좌표 (470,135), 196×38 및 무효값 해제를 확인했다. 두 타깃의 실제 동시 표시는 실차 미검증이다.

BENCH car view와 outlines에서 시야 가림, 안전벨트, 속도, 기어, 카메라 예약선에 대한 경고가 없었다. 상단 지도 영역에는 아이콘이 들어갈 수 있다. 실제 경고·팝업·내비게이션의 시야와 우선순위, 미디어 위젯 변화, G02 카탈로그와 FES raw·알림 주기, HU 재부팅 및 서비스 권한은 미검증이다. 차량에는 접속·설치·배포하지 않았다.

## 5. 실행 기록

| 명령 | 결과 |
|---|---|
| python3 kit/tools/build.py --preview-only taro_drive_mode | PASS. BASE 로컬 미리보기 |
| python3 kit/tools/build.py taro_drive_mode | PASS. 0.1.2, MAIN과 POSITION, 1,566 KiB |
| python3 kit/tools/build.py redline | PASS. 기존 앱 2.2.9 |
| node kit/tools/test_taro_drive_mode.js | PASS. 기존 enum 20개와 정수·문자열, 14개 표시 매핑, 무효 입력, 입력 좌표 제한·복원, 레이어 재사용, 신호 단절, 지연 콜백, 독립 ON/OFF, 재연결·종료 |
| node kit/tools/test_runtime.js, test_signals_poll.js | PASS |
| node kit/tools/test_live_data.js | PASS. 로컬 SOME/IP 카탈로그 대조 생략 |
| node kit/tools/test_redline_hud.js, test_redline_hud_nav.js, test_hud_claim.js | PASS. 1,004 + 509 + 28개 검사, 차종 카탈로그 검사 생략 |
| git diff --check | PASS |

[실행 방법](../../apps/taro_drive_mode/README.md) · [변경 전 기록](../2026-12-26_15-06-43/README.md) · [런타임 시험](../../kit/tools/test_taro_drive_mode.js). 화면은 로컬 전용 PNG다. 새로운 리소스와 무관한 기존 참고 프로젝트 변경 및 사용자 실행 스크립트는 보존했다.
