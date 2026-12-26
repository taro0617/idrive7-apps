# Drive Mode 0.1.4 · HUD 가시 창 상대 좌표

2026-12-26 KST · BASE feature/drive-mode fd808a3 작업 트리 · BENCH bfecc14 · CLUSTER 1c96bd5

**기본 위치는 그대로다.** MGU와 저장 파일에는 (56,228), 렌더러와 BENCH 장면에는 (176,328)이 나타난다. 실차 계약은 코드와 가짜 서비스에서 확인했고 실차 광학 정렬은 별도 확인이 필요하다. 차량에 연결하거나 설치하지 않았다.

## 1. 좌표 계약

- [BENCH visible.js](../../../apps/shared/visible.js#L25)의 HUD_WINDOW는 x=120, y=100, w=560, h=280이다. [page.html](../../../apps/bench/page.html#L332)은 이미지를 타깃 x,y에 직접 그린다. 창 바깥을 가리지만 안쪽 원점으로 옮기지 않는다.
- [프로토콜](../../../idrive-apps/native/cluster-render/PROTOCOL.md#L108)의 x,y는 타깃 좌상단 기준이다. [클라이언트](../../apps/taro_drive_mode/cluster_render_client.js#L512)는 set의 좌표를 그대로 전달한다. 전 버전 [검증 장면](../2026-12-26_21-03-19/hud-positions.json)에도 기본 타깃 x=176, y=328이 기록돼 있다.
- [저장 정책](../../apps/taro_drive_mode/layout.js)에서 기존 절대값을 상대값으로 바꾼다. [HUD](../../apps/taro_drive_mode/hud.js)의 x(), y()만 실제 출력에 창 원점을 더한다. [공통 출력](../../apps/taro_drive_mode/widget.js)에서 새 레이어 생성, 이동, 재연결 시 같은 접근자를 호출한다. BENCH 전용 좌표 보정이 없다.
- 지원 해상도는 800×480이다. BENCH의 이름 전용 hello를 제외하면 알 수 없는 뷰포트에는 그리지 않는다. 1920×720 계기판의 선언과 원점은 그대로다. 전체 창은 0 ≤ X < 560, 0 ≤ Y < 280이다. 최대로 옮겨도 수평선 오른쪽은 208, 아래쪽은 255 미만이다.

## 2. MGU

[이전 메뉴](../2026-12-26_21-03-19/screens/mgu-main.png) · [현재 메뉴](screens/mgu-relative.png) · [HUD Settings](screens/hud-settings.png) · [X 목록](screens/hud-position-x.png) · [Y 목록](screens/hud-position-y.png)

![상대 좌표 선택](screens/hud-settings.png)

Kit emu.js에서 브라우저 클릭으로 [56,228](screens/mgu-relative.png) → [55,227](screens/hud-tuned.png) → [메인 반영](screens/mgu-tuned.png) → [앱 재시작](screens/mgu-restart.png) → [독립 초기화](screens/hud-reset.png) → [56,228](screens/mgu-reset.png)을 확인했다. 양축 51행, 두께 4행을 확인했다. 계기판 (725,650)과 아이콘 좌표 선택 범위는 유지됐다. 폭 설정은 없다. Kit 목록과 생성된 ID7 dropDownMenu의 선택 행 수를 검사했다. 실제 순정 스킨과 노브 조작은 NOT RUN이다.

## 3. HUD BENCH와 이전 버전 비교

기존 테스트 데이터에 남아 있던 0.1.3의 절대 (176,300)이 시작 시 [상대 (56,200)](screens/bench-migrated.png)으로 저장됐다. 같은 지점에서 [타깃 (176,300)](screens/hud-migrated.png) 출력을 확인했다. Y만 228로 변경해 [기본 위치](screens/hud-relative-default.png)를 복구했다. [1px 미세 조정](screens/hud-fine.png)에서 (55,227)을 선택하면 타깃 (175,327)에 그렸다. [재시작](screens/hud-persisted.png) 후에도 (175,327)이다.

| 선택한 X,Y | 타깃 좌상단 | 크기 | 실제 색상 픽셀 양끝 포함 | 이전 버전과 대조 |
|---|---|---|---|---|
| [56,228](screens/hud-default.png) | 176,328 | 128×3 | (176,328)–(303,330) · 384 | [기본 Sport](../2026-12-26_21-03-19/screens/hud-default.png) 색·범위 동일 |
| [30,200](screens/hud-min.png) | 150,300 | 128×2 | (150,300)–(277,301) · 256 | [최소](../2026-12-26_21-03-19/screens/hud-min.png) 색·범위 동일 |
| [80,250](screens/hud-max.png) | 200,350 | 128×5 | (200,350)–(327,354) · 640 | [최대](../2026-12-26_21-03-19/screens/hud-max.png) 색·범위 동일 |
| [80,200](screens/hud-opposite.png) | 200,300 | 128×2 | (200,300)–(327,301) · 256 | [이전 X 이동](../2026-12-26_21-03-19/screens/hud-x.png)과 범위 동일. 이번 입력은 Eco, 이전은 Sport |
| [30,250](screens/hud-reappear.png) | 150,350 | 128×4 | (150,350)–(277,353) · 512 | [Comfort에서 변경](screens/hud-hidden.png) 후 새 유효 색으로 복귀 |

![기본 HUD 수평선](screens/hud-relative-default.png)

[픽셀 CSV](pixels.csv) · [이관과 재기동 장면](migration.json) · [경계 시험](hud.json) · [이전 절대 좌표 JSON](../2026-12-26_21-03-19/hud.json)

브라우저의 실제 HUD 캔버스에서 전체 픽셀을 검사했다. 색이 일치하는 픽셀 개수, minX, minY, maxX, maxY를 /events의 x,y,w,h와 대조했다. /px에서 가져온 RGBA8은 Eco 00A6E8FF, Sport D51000FF였다. [Eco 기본값](screens/hud-blue.png)과 [Sport](screens/hud-sport.png)는 같은 좌표다. [Comfort](screens/hud-comfort.png)와 [미지원](screens/hud-invalid.png)에서는 HUD ref가 없다. BENCH는 독립 실행했다. 기존 BENCH 설정 파일은 종료 후 백업과 대조해 테스트 전 바이트 그대로 복구했다.

## 4. 자동 시험과 실제 차량 검증 경계

- 앱 시험은 기존 모든 51×51 절대 쌍을 차례로 정규화하고 같은 상태를 한 번 더 읽어 2차 저장이 없음을 확인한다. 축별 부분 이관, 누락, 문자열, 소수, 유효하지 않은 숫자를 검사한다. Kit 실제 Settings와 HU stub을 사용한 임시 settings.json은 (175,327) → (55,227)을 디스크에서 두 번 확인했다. 두께·스위치·계기판 좌표는 보존됐다.
- 앱 전용 로컬 소켓은 벤치 backend와 다른 실제 서비스 형식의 hello를 사용한다. 800×480 타깃에 대한 layer·set 패킷의 x,y를 직접 검사했다. 좌표 변경에는 새 ref와 픽셀 재전송이 없었다. FES 가용성 소실, 잘못된 값, 소켓 재연결, 이전 세션 지연 응답, 독립 OFF, 재기동·초기화도 통과했다.
- **실차 확인 범위**. BENCH는 순정 속도·Sport RPM 예약 영역을 경고한다. 원점 변환 전후 실제 선의 타깃 위치는 같으며 예약 영역과 겹치는 조건도 같다. 주행 중 속도·경고 가시성, 차량별 광학 오프셋, 순정 흰 선과의 실제 합성과 같은 픽셀 위치는 정차 실차 확인 전까지 미검증이다. 실차·테스트 HU에 연결, 설치, 배포하지 않았다.

### 재현 명령

```sh
python3 kit/tools/build.py --preview-only taro_drive_mode
python3 kit/tools/build.py taro_drive_mode
DRIVE_MODE_FRAMES=report/2026-12-26_21-30-33/screens node kit/tools/test_taro_drive_mode.js
node kit/tools/emu.js taro_drive_mode --port 18077
# MGU 종료 후 별도 BENCH 디렉터리에서 실행
cd ../apps
BENCH_TARGET=hud BENCH_PORT=18078 BENCH_NODE="$(which node)" node bench/server.js taro_drive_mode
```

두 BASE 빌드와 앱 시험이 모두 통과했다. 테스트 패키지의 실제 BENCH 자식 프로세스는 Node 8.17.0이었다. BASE 테스트 도구에는 Node 22를 사용했다. test_runtime.js, test_signals_poll.js, test_live_data.js가 통과했고 로컬 차량 카탈로그 검사는 생략됐다. Node 8.17.0에서 staging의 HUD 기본 출력은 [176,328,128,3]이었다. git diff --check가 통과했다. 캡처 PNG는 report의 로컬 Git 제외 정책을 따른다.

[앱 설명](../../apps/taro_drive_mode/README.md) · [앱 시험](../../kit/tools/test_taro_drive_mode.js) · [규약](../../AGENTS.md#drive-mode-rendering)
