# Drive Mode 0.1.1 개발 화면 검증

2026-12-26 KST · BASE feature/drive-mode 36b4033 작업 트리 · Node 22.24.0 · macOS

## CID

**PASS**. BASE emu.js를 포트 18077에서 실행했다. 로컬 Chrome의 실제 페이지에서 각 행을 클릭하고 화면과 저장값을 대조했다. 두 설정을 켠 다음 Home, 앱 재진입, Restart로 모두 ON임을 확인했다. 마지막에는 두 항목을 껐다.

[이전 화면](screens/before-cid.png) · [초기 화면](screens/cid-ready.png) · [HUD](screens/cid-hud.png) · [두 행](screens/cid-both.png) · [계기판](screens/cid-cluster.png) · [OFF](screens/cid-off-again.png) · [Home](screens/cid-home.png) · [재진입](screens/cid-reopen.png) · [재시작](screens/cid-restarted.png) · [종료 전](screens/cid-reset.png)

![두 체크박스](screens/cid-restarted.png)

기본 웹 신호 패널에는 FES가 없다. 화면 중앙의 대시는 미수신 또는 두 출력 OFF 상태다. 아래 CID 모드 이미지는 빌드된 앱에 Kit head unit stub으로 FES 콜백을 넣은 결과다. 같은 상태를 두 Widget과 메뉴가 공유한다. 실제 차량 입력은 미검증이다.

## HUD와 계기판

BENCH bfecc14에서 타깃을 바꾸며 18078을 한 번에 한 화면에만 사용했다. 기존 BASE 링크와 로컬 BENCH_TARGET 지원을 사용했다. CLUSTER 1c96bd5의 image 레이어 계약을 대조했다. 변경 전 [HUD](screens/before-hud.png) · [계기판](screens/before-cluster.png). [HUD 메타데이터](hud.json) · [계기판 메타데이터](panel.json).

| 모의 입력 | CID 소프트웨어 프레임 | HUD | 계기판 | HUD / 계기판 불투명도 0 초과 픽셀 |
|---|---|---|---|---|
| 4 | [CID](screens/fixture-4.png) | [HUD](screens/hud-mode-4.png) | [계기판](screens/panel-mode-4.png) | 1208 / 1607 |
| 1 | [CID](screens/fixture-1.png) | [HUD](screens/hud-mode-1.png) | [계기판](screens/panel-mode-1.png) | 766 / 1060 |
| 2 | [CID](screens/fixture-2.png) | [HUD](screens/hud-mode-2.png) | [계기판](screens/panel-mode-2.png) | 838 / 1139 |
| 3 | [CID](screens/fixture-3.png) | [HUD](screens/hud-mode-3.png) | [계기판](screens/panel-mode-3.png) | 2144 / 3468 |
| 7 | [CID](screens/fixture-7.png) | [HUD](screens/hud-mode-7.png) | [계기판](screens/panel-mode-7.png) | 1045 / 1353 |
| 9 | [CID](screens/fixture-9.png) | [HUD](screens/hud-mode-9.png) | [계기판](screens/panel-mode-9.png) | 1770 / 3072 |
| 10 | [CID](screens/fixture-10.png) | [HUD](screens/hud-mode-10.png) | [계기판](screens/panel-mode-10.png) | 1188 / 1600 |

[미지원 61의 CID](screens/fixture-61.png)는 대시로 복귀한다. HUD와 계기판은 레이어가 사라졌다.

| 조작 | HUD view | panel view | 장면에 남은 타깃 |
|---|---|---|---|
| 최초 미수신 | [HUD](screens/hud-no-input.png) | [계기판](screens/panel-no-input.png) | 없음 |
| 미지원 61 | [HUD](screens/hud-invalid.png) | [계기판](screens/panel-invalid.png) | 없음 |
| 양쪽 ON | [HUD](screens/hud-both.png) | [계기판](screens/panel-both.png) | hud, panel |
| 보이는 쪽 OFF | [HUD](screens/hud-off.png) | [계기판](screens/panel-off.png) | 각각 panel, hud |
| 양쪽 OFF | [HUD](screens/hud-clear.png) | [계기판](screens/panel-clear.png) | 없음 |

- **HUD PASS**. 800×480, (470,135), 196×38. car view에서 속도·Sport 예약 영역과 분리된다. [긴 문구](screens/hud-mode-3.png)
- **계기판 PASS**. 1920×720, (829,122), 262×46. 모의 카메라 영역 아래, 지도 영역 상단에 문구가 표시된다. 모의 속도·벨트·경고등과 겹치지 않았다. 지도 경로와 글자 충돌은 이 배경으로 판정할 수 없다. [긴 문구](screens/panel-mode-9.png)
- 두 타깃 모두 ambient, z −1000, opacity 1, 투명 RGBA 한 장이다. /events의 타깃과 크기, /px의 알파 채널을 확인했다. 화면의 점선, 주황색 주의 영역과 배경은 BENCH 보조 표시다.
- 마지막 빌드로 두 BENCH를 다시 순서대로 실행했다. 초기 무입력 → 입력 3에 두 레이어 → 반대편 OFF → 61에 빈 장면 → 9에 현재 타깃 복구 → OFF에 빈 장면을 확인했다. BENCH 두 타깃의 등록과 개별 픽셀을 확인했다. 동시 실차 출력과 경고·안내 우선순위는 미검증이다.

## 재현 및 범위

[실행 명령과 화면 조정](../../apps/taro_drive_mode/README.md) · [앱 테스트](../../kit/tools/test_taro_drive_mode.js)

| 명령 | 결과 |
|---|---|
| python3 kit/tools/build.py --preview-only taro_drive_mode | PASS. SDK 없는 미리보기 |
| python3 kit/tools/build.py taro_drive_mode | PASS. 0.1.1, ID7 MAIN 한 개, MAIN_GFX 한 개, 기존 읽기 전용 권한 |
| node kit/tools/test_taro_drive_mode.js | PASS. enum 20종, raw 보존, 잘못된 입력, Canvas target 2개, 설정 복원, 백그라운드, 투명도, atlas crop, 배율·위치 제한, 로컬 렌더러 소켓 재연결, 구독 소실, 종료와 늦은 응답 |
| node kit/tools/test_runtime.js | PASS. runtime all ok |
| node kit/tools/test_signals_poll.js | PASS |
| node kit/tools/test_live_data.js | PASS. 참조 카탈로그 부재로 신호 대조 생략 |
| node kit/tools/test_redline_hud.js | PASS. 1004 checks |
| git diff --check | PASS |

두 설정의 조합은 4종을 확인했다. 값 변경 알림이 없는 시간을 연결 종료로 추론하지 않는다. BENCH의 null은 새 알림만 멈추며 가용성 소실은 HU stub의 available 전환으로 시험했다. 단절 및 렌더러 재연결은 로컬 소켓 시험에서 확인했다.

Native RHMI와 실차 iDrive 노브·터치, 실제 경고·안내 우선순위, 차량 카탈로그와 실차 데이터, 실제 장비의 두 서비스 동시 표시, 설치 및 배포는 NOT RUN이다. 기존 guide는 유지했다. 로컬 PNG는 Git에서 제외한다.
