# Drive Mode 0.1.0 화면 검증

저장 시각은 2026-12-26 03:56:47 KST다. [전체 검증 보고서](VALIDATION.md)에 빌드·회귀·신호 처리와 미검증 항목을 기록했다. 아래 이미지는 기존 로컬 시험에서 캡처했다.

## CID · Native RHMI 메뉴

체크박스 두 개의 초기값은 OFF다. 순서대로 HUD ON → 계기판 ON → HUD OFF → 계기판 OFF 동작과 Back·Home 후 재진입을 확인했다. 아래 이미지는 MAIN 상태와 에뮬레이터의 보조 설정 패널이다. 차량의 순정 목록 배치, 한글 표시, 터치와 노브는 미검증이다.

![CID 에뮬레이터의 MAIN과 체크박스 조작 이력](screens/cid.png)

## HUD · SPORT+

BENCH의 hud 가시 영역에서 텍스트를 확인했다. 7종 모드 전환, 무효값 해제, 복귀와 OFF 후 레이어 0개를 확인했다. 테두리와 점선은 BENCH가 보여 주는 가시 영역 안내다.

![BENCH HUD에 표시한 SPORT+](screens/hud.png)

## 계기판 · SPORT+

BENCH의 panel에 같은 모드를 출력했다. 한쪽을 OFF로 바꿀 때 다른 쪽의 픽셀 값이 유지됐다. 두 레이어 동시 등록은 모의 렌더러에서 확인했다. 실제 차량의 동시 표시와 순정 경고·내비게이션 간섭 여부는 미검증이다.

![BENCH 계기판에 표시한 SPORT+](screens/cluster.png)

## 모의 입력과 기대 표시

| FES 입력 | 표시 |
|---|---|
| 4 | COMFORT |
| 1 | SPORT |
| 2 | SPORT+ |
| 3 | SPORT INDIVIDUAL |
| 7 | ECO PRO |
| 9 | ECO PRO INDIVIDUAL |
| 10 | ADAPTIVE |

HUD와 계기판 각각에서 7가지 모드를 확인했다. 위 캡처는 SPORT+ 사례다. 실제 차량 신호 수신 및 정차 검증은 실행하지 않았다.
