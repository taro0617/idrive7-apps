# Drive Mode 0.1.3 · 계기판과 HUD 위치 검증

2026-12-26 KST · BASE feature/drive-mode fd808a3 작업 트리 · BENCH bfecc14 · CLUSTER 1c96bd5

로컬 합성 입력 기준으로 위치·색상·아이콘·저장과 해제를 확인했다. **순정 흰 선을 덮는 동작은 미확인**이다. BENCH shared/visible.js와 bench/page.html은 흰 선의 실제 화면 버퍼를 제공하지 않는다. 차량의 속도·Sport RPM 표시가 커스텀 레이어 위에 그려지는 영역과 겹친다는 경고를 기록했다. 실제 출력에서 흰 선이 위에 남을 수 있다. 1920×720 계기판에 51×49 아이콘을 유지하면 Y=675는 하단 4px가 잘린다. 기본값 Y=650은 전부 보인다.

## MGU · 입력과 저장

[이전 메뉴](../2026-12-26_17-06-09/screens/cid-main.png) · [변경 후](screens/mgu-main.png) · [계기판 목록](screens/cid-cluster-settings.png) · [HUD 목록](screens/cid-hud-settings.png)

![초기값과 두 메뉴](screens/mgu-main.png)

- BASE의 emu.js를 포트 18077에서 실행하고 Chrome으로 실제 Canvas의 두 설정 영역을 클릭했다. Kit listSheet, 앱의 number/steps, 저장 경로를 사용했다. [클러스터 X](screens/cid-cluster-x.png), [Y](screens/cid-cluster-y.png), [HUD X](screens/cid-hud-x.png), [Y](screens/cid-hud-y.png), [두께](screens/cid-hud-thickness.png).
- [조정 직후](screens/cid-moved.png) 계기판 (724,649), HUD (175,327), 두께 5였다. [앱 재기동](screens/cid-persisted.png) 이후 선택값 다섯 개가 일치했다. [계기판만 초기화](screens/cid-cluster-reset.png) 후 HUD 값 175,327,5 유지, [HUD 초기화](screens/cid-hud-reset.png) 후 176,328,3 확인, [메인 복귀](screens/cid-default.png). 역방향 독립 초기화도 소켓 시험에서 확인했다.
- 생성된 ID7 XML과 UI JSON에서 숫자 선택 다섯 행의 옵션 개수와 두 초기화 버튼을 확인했다. 가로·세로는 각각 51개, 두께는 4개다. HU stub에서 행 인덱스 이벤트와 저장, 기존 좌표 (829,112) 및 손상된 숫자·문자열·범위 위반의 복구를 확인했다. 선택 가능한 기존 값은 보존하고 이전 좌표가 새 범위 밖이면 해당 축을 기본값으로 교체한다. 기존 두 스위치와 기타 사용자 설정값은 유지했다.
- 기본 웹 패널은 FES 입력을 지원하지 않는다. [Kit HU stub 신호 프레임](screens/fixture-3.png)은 별도 모의 입력이다. Native 스킨, 순정 컨트롤러와 HU 전원 순환은 NOT RUN이다.

## DKOMBI · panel

[이전 위치](../2026-12-26_17-06-09/screens/panel-mode-3.png) · [이동 후](screens/panel-mode-3.png) · [최솟값](screens/panel-min.png) · [전체가 보이는 마지막 위치](screens/panel-edge.png) · [최댓값](screens/panel-max.png) · [재시작](screens/panel-restart.png) · [기본 복원](screens/panel-default.png)

![계기판 Sport Individual](screens/panel-mode-3.png)

| 입력 | 화면 | 표시와 판정 |
|---|---|---|
| Comfort | [4](screens/panel-mode-4.png) · [5](screens/panel-mode-5.png) · [6](screens/panel-mode-6.png) | comfort 동일 |
| Eco | [7](screens/panel-mode-7.png) · [8](screens/panel-mode-8.png) · [9](screens/panel-mode-9.png) | eco 동일 |
| Sport | [1](screens/panel-mode-1.png) · [2](screens/panel-mode-2.png) · [3](screens/panel-mode-3.png) | sport, sport_plus, sport_individual |
| 가용성 | [미수신](screens/panel-idle.png) · [Adaptive](screens/panel-adaptive.png) · [무효값](screens/panel-invalid.png) · [OFF](screens/panel-off.png) · [복구](screens/panel-recovered.png) | 비표시 후 새 유효 모드에 복귀 |

타깃은 1920×720, 좌상단 기준이다. 첫 이미지가 (725,650)·51×49로 등록됐다. /drive 원시 코드 4,5,6,7,8,9,1,2,3과 /px 전체 RGBA를 비교했다. 9개 모두 기존 변환 파일과 일치했다. 설정 변경 후 같은 ref에서 (700,625), (750,671), (750,675)를 확인했다. 앱 재기동 후 이전 좌표 (750,675)를 복원했다. 가시 영역 밖의 이미지 원본을 보정하거나 잘라 저장하지 않는다. 픽셀 행 720–723은 1920×720 타깃에서 그릴 수 없다. [Y=675 확인](screens/panel-y675-red.png)

[모드별 장면](panel.json) · [좌표·복원](panel-positions.json) · [최종 재시험](cluster-smoke.json). BENCH 가시 영역 점검은 상단 커버와 안전띠, 카메라 등에 대해 경고하지 않았다. 실제 순정 하단 위젯, 내비게이션과 실차 경고에 대한 충돌은 미확인이다.

## HUD · 단색 직사각형

[이전 텍스트](../2026-12-26_17-06-09/screens/hud-regression.png) · [준비](screens/hud-comfort.png) · [Eco](screens/hud-eco-default.png) · [Sport](screens/hud-default.png) · [Comfort 복귀](screens/hud-released.png) · [무효](screens/hud-invalid.png)

![HUD Sport 기본 표시](screens/hud-default.png)

| 시험 | 결과 |
|---|---|
| 기본 좌표와 단색 | (176,328)부터 (303,330)까지 정확히 384픽셀. 1×1 RGBA image를 128×3으로 그린다. 800×480 BENCH의 2D Canvas에서 색상이 일치하는 모든 픽셀을 세어 직사각형의 범위와 대조했다. |
| Eco | 아이콘 불투명 픽셀의 최빈색 #00A6E8. [7](screens/hud-blue.png) · [8](screens/hud-mode-8.png) · [9](screens/hud-mode-9.png)에서 같은 ref와 색을 유지한다. |
| Sport | 최빈색 #D51000. [1](screens/hud-mode-1.png) · [2](screens/hud-mode-2.png) · [3](screens/hud-mode-3.png)에서 같은 빨간색이다. 계기판만 다른 이미지를 사용한다. |
| Comfort | [4](screens/hud-mode-4.png) · [5](screens/hud-mode-5.png) · [6](screens/hud-mode-6.png)과 [숨긴 상태의 설정](screens/hud-hidden-settings.png) 모두 HUD 레이어 0개다. [Adaptive](screens/hud-mode-10.png)와 미지원 값도 제거한다. |
| 좌표·높이 즉시 반영 | [150,300,2](screens/hud-min.png) → [X](screens/hud-x.png) → [Y](screens/hud-y.png) → [200,350,5](screens/hud-max.png). 256px, 384px, 640px 면적과 색을 확인했다. [재기동 후 (200,350), 5px](screens/hud-restart.png)를 복구했다. |
| 독립 출력 | [두 타깃](screens/hud-both.png) → [HUD OFF](screens/hud-off.png) → [다시 ON](screens/hud-on.png) → [무효](screens/hud-invalid.png). BENCH는 한 번에 한 뷰를 표시한다. /events로 두 레이어의 등록·독립 해제를 확인했다. |

[픽셀·가림 경고](hud.json) · [이동·연결](hud-positions.json) · [최종 재시험](hud-smoke.json)

### 순정 흰 선 가림 판정

요청 범위의 HUD 선 전체가 가시 창 안에 있다. BENCH에서는 기본 위치부터 전 구간까지 순정 속도·Sport 회전계 구역 x [120,350), y [235,380)에 겹친다고 보고한다. [BENCH 계산](../../../apps/shared/visible.js)과 [브라우저 표시](../../../apps/bench/page.html)는 이 구역을 경고용 윤곽으로만 그린다. [렌더러 계약](../../../idrive-apps/native/cluster-render/PROTOCOL.md#L115)의 yield와 하위 ambient 설정을 사용한다. 순정 레이어를 숨기거나 우선권을 빼앗지 않는다.

따라서 **커스텀 색상 선의 픽셀 및 Comfort 해제 PASS, 순정 흰 선을 실제로 덮는 합성 순서 UNKNOWN**이다. 실제 차량에서 같은 선으로 보이는지, 강제 우선권 없이 색이 보이는지, 속도·RPM·팝업·안내를 가리지 않는지 정차 사진 비교가 필요하다. 가시성 및 경고 우선권 확인 전 HUD는 OFF로 두는 것이 안전하다. 앱의 첫 설치는 두 표시 모두 OFF다.

## 전송·회복

[시험 코드](../../kit/tools/test_taro_drive_mode.js)의 인메모리 HU와 로컬 렌더러 소켓에서 확인한 항목이다.

- Comfort 4/5/6/19 반복, Eco 7/8/9/18 반복, 동일 신호에는 추가 frame이 0개다. Sport 1→2→3은 계기판 프레임만 두 번 더 보낸다. 한 가지 색상과 이미지가 유지될 때 모드별 재연결이 없다.
- HUD가 켜져 있어도 첫 Comfort에 캐시·소켓·레이어가 없다. 모드 변경 전 HUD 설정을 바꾸면 값만 저장한다. 5장 캐시는 초기 한 번, HUD는 처음 필요한 단색만 최대 두 개다. 좌표와 두께 입력은 set 외에 새 픽셀과 새 ref를 만들지 않는다.
- 두 출력은 FES의 필드 한 개를 공유한다. 두 소켓을 각각 끊고 정상 재연결, 반대쪽 ref 유지, 유효한 최종 모드와 좌표 복구를 확인했다. 무효 입력, 누락 멤버, timeout 오류, 서비스 가용성 소실, OFF, 종료 및 예전 세션의 늦은 응답을 시험했다. 변경 통지가 조용한 시간에 임의의 TTL을 추가하지 않았다. 무수신 시간만으로 단절 상태를 확정할 수 없다.
- 요청 좌표는 사용자 제공 추정치다. 신호 계약과 실차 캡처는 [인터페이스 문서](../../docs/INTERFACES.md)에 기록된 로컬 근거 수준이다. 동일 차량의 실제 enum, 신호 타이밍, Native 행 수와 차량 서비스의 동시 출력은 NOT RUN이다. 차량 접속·설치·Store 배포는 실행하지 않았다.

## 빌드와 재현

- 제품 taro_drive_mode 0.1.3. 기존 libwebp → pack_data 방식을 유지했다. .mgu와 .tgz에서 panel_icons.pack을 직접 읽었다. BENCH 팩의 SHA-256과 일치했다. 원본 WebP가 HEAD와 일치했다. [팩 및 원본 검사](package.txt). dist의 SDK 포함 사설 패키지는 보관·공유하지 않는다.
- [실행 명령](../../apps/taro_drive_mode/README.md). Node 22에서 Kit 도구를 구동하고 독립 BENCH의 BENCH_NODE에 Node 8.17.0 바이너리를 지정했다. 브라우저로 18077과 18078을 각 타깃별로 열어 확인했다. 연결은 기존 로컬 앱 링크와 BENCH_TARGET을 사용했다. BENCH 설정 파일은 테스트 전 내용으로 복구했다. 기존 bench/server.js 차이와 앱 링크는 보존했다.
- 클러스터 및 HUD emitter는 실제 신호 대신 BENCH의 /drive 모의 입력을 사용했다. 별개의 저장소 사이에서 MGU와 BENCH를 연동하지 않는다. CID 즉시 변경은 HU stub에서 설정 입력부터 실제 IPC set까지, BENCH에서는 /setting에서 라이브 좌표까지 검증했다.
- 검증 화면은 로컬 전용이며 PNG는 기존 report/.gitignore를 따른다. [기존 0.1.2 기록](../2026-12-26_17-06-09/README.md)

### 자동화 시험 결과

| 확인 | 결과 |
|---|---|
| preview-only, BASE 설치형 로컬 빌드, BASE redline 빌드 | PASS. 기본 0.1.3은 기존 SDK 기반이고 BENCH 생성물은 별도 스텁이다. |
| kit/tools/test_taro_drive_mode.js | PASS. 20개 enum, 14개 표시 매핑, 컬러·OFF, 패킷 개수, 범위·기본값, 이전 파일 호환, 이벤트·소켓·재시도·종료 |
| kit/tools/test_runtime.js, test_signals_poll.js, test_live_data.js | PASS. 실제 인터페이스 카탈로그 대조 생략 |
| kit/tools/test_redline_hud.js, test_redline_hud_nav.js, test_hud_claim.js | PASS. 1,004 + 509 + 28건. 차량 전용 카탈로그 대조 제외 |
| Node 8.17.0 | staged JS 구문 검사 및 5개 타일·HUD 모듈 로드 PASS. 독립 BENCH의 실제 앱 자식도 해당 버전으로 실행했다. |
| git diff --check | PASS |

### 실행한 명령

```sh
python3 kit/tools/build.py --preview-only taro_drive_mode
python3 kit/tools/build.py taro_drive_mode
DRIVE_MODE_FRAMES=report/2026-12-26_21-03-19/screens node kit/tools/test_taro_drive_mode.js
node kit/tools/emu.js taro_drive_mode --port 18077
cd ../apps
BENCH_NODE="$(which node)" BENCH_PORT=18078 BENCH_TARGET=panel node bench/server.js taro_drive_mode
# 첫 타깃 종료 후
BENCH_NODE="$(which node)" BENCH_PORT=18078 BENCH_TARGET=hud node bench/server.js taro_drive_mode
```

재현용 명령은 PATH의 node를 사용한다. 실제 시험의 BENCH_NODE는 임시 디렉터리의 Node 8.17.0이었다. MGU는 Kit의 렌더러와 소프트웨어 출력 두 경로를 사용했다.
