# Drive Mode 0.1.7 · MAP / HUD / CHECK

**로컬 판정 PASS** · feature/drive-mode 작업 트리, BASE Kit, 독립 BENCH, 합성 알림과 로컬 getter 대역. 계기판 그림은 BENCH /px에서 읽은 투명 레이어를 원본 크기로 합성했다. 순정 차량 배경·경고·BC 합성은 실차에서 별도로 확인해야 한다. [테스트 출력](tests.txt) · [전송 기록](updates.json) · [패키지 해시](SHA256SUMS) · [재현 절차](../../apps/taro_drive_mode/DETAIL.md)

## 화면

| 조건 | 관측 | 화면과 원본 정보 |
|---|---|---|
| 첫 안내 상태 미확인 | 유효 FES의 기존 좌표 아이콘 한 장 | [COMPACT](map-unknown.png) · [레이어](bench-unknown.json) |
| D1 → D2 → D3 | 프로그램과 단계 부분만 바뀜 | [D1](map-0-D1.png) · [D2](map-1-D2.png) · [D3](map-2-D3.png) |
| M3 → M2 → M1 → D1 | 실제 단수 4와 별도 단계 | [M3](map-3-M3.png) · [M2](map-4-M2.png) · [M1](map-5-M1.png) · [D 복귀](map-6-D1.png) |
| 개별 항목 및 유지 | 개별 ENGINE, 현재 단수 5. 2.1초 경과 뒤 이미지 해시 유지 | [설정](map-engine.png) · [기어](map-gear5.png) · [시간 경과](map-held.png) |
| 위치와 MD 품질 | DL 무효, MD 해제 시 단계 제거 | [P](map-P.png) · [R](map-R.png) · [N](map-N.png) · [무효](map-invalid-dl.png) · [단절](map-md-down.png) |
| BMW 안내 | 상세 7 → 아이콘 1 → 상세 7, 그동안 수신한 M3 반영 | [시작](map-bmw-start.png) · [종료](map-bmw-end.png) |
| CarPlay | 순정 INACTIVE 유지 중 투영 상태만 변경 | [시작](map-cp-start.png) · [종료](map-cp-end.png) |
| CarPlay 세션 교체 | 재연결 후 새 표본까지 COMPACT | [단절](map-cp-down.png) · [대기](map-cp-wait.png) · [복귀](map-cp-fresh.png) |
| 계기판 OFF | MAP 0, 별도 HUD 1 | [레이어](bench-off.json) |
| HUD 단독 | 기존 BENCH 저장 설정을 이용했다. 128×2, (182,300). Comfort 자체 출력 0 | [Sport](hud-only-sport.png) · [Eco](hud-only-eco.png) · [Comfort](hud-only-comfort.png) |
| BASE Kit HU 대역 | CID 소프트웨어 렌더링 및 입력, Back·Freeze·Clear·재진입 | [메인](check-entry.png) · [원본](check-detail-summary.png) · [안내·기어](check-detail-sync.png) · [연결](check-detail-route.png) |

bench-*.json은 독립 BENCH의 /events와 각 /px 응답의 SHA-256을 기록한다. HUD의 1×1 단색 텍스처는 요청 크기만큼 펼쳤다. MAP OFF와 HUD Comfort는 투명 화면이다. 영상을 촬영한 차량이나 실차 주행 로그는 포함하지 않는다.

## 실행

BASE의 ./build.sh, Node 22에서 kit/tools/test_runtime.js, test_car_gear.js, test_signals_poll.js, test_taro_drive_mode.js, test_taro_gearbox.js, test_taro_detail.js, Python 3에서 check_taro_gearbox.py와 test_release.py를 실행했다. Node 8.17.0에서도 test_taro_detail.js를 실행했다. MAP과 HUD는 각각 기존 bench/server.js를 사용했다. 시험 어댑터로 온라인·오프라인과 원본 구조체를 전달했다. 앱 패키지에서 호스트 시험 도구를 제외했다.

- 첫 DETAIL은 7장, RGBA 369,080바이트다. 모의 renderer에서 동일 상태 1,000회 추가 전송 0회, DL만 변경 시 1회, 기어만 변경 시 1회다. 모의 재연결 시 7장을 복구하고 종료 시 ref와 캐시를 해제했다. 독립 BENCH에서도 단계별로 바뀐 텍스처 해시가 하나였다.
- getter 초기값, 먼저 도착한 통지, 지연 응답, 실패 재시도, 구독 종료와 서비스 재연결을 검증했다. 모의 알림 전용 BENCH의 getter 경로는 별도 단위 시험에서 다뤘다.
- HUD 기본 좌표와 이전 저장값 이관, MAP 외 타깃 광고, 새 연결, 아이콘 픽셀 재사용, FES 손실과 출력 독립성을 Kit 회귀 시험으로 확인했다. 기존 WebP·HUD·런타임·외부 renderer와 독립 BENCH 코드는 변경 대상에서 제외했다.
- 로컬 두 패키지에서 manifest 7개 proxy와 instance 및 읽기 권한, 상세 모듈과 staging 일치를 검사했다. release 검사는 격리된 임시 디렉터리에서 진행했다. 실차 설치 및 외부 게시 작업은 실행하지 않았다.

## 실차 후속 확인

기존 MAP과 순정 BC·미디어·안내 동시 표시, HUD 및 D/M 양쪽 DL은 사용자 제공 근거다. 0.1.7의 시동 직후 첫 getter 결과, 이벤트 전용 초기 표본, 차량 ACL, 세 안내 서비스의 제공 여부와 값, 새 7장 동시 표시 가능 여부, 운전자 시점의 마스킹, 경고 우선권과 개별 설정 신호는 정차 검증 전이다. 안내 서비스가 하나라도 미확인이라면 CHECK Summary 다음 두 페이지를 함께 촬영한다.
