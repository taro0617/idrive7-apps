# Drive Mode 0.1.8 · MAP 기어 이미지 검증

**로컬 PASS · 실차 확인 대기**. [설정과 배치](../../apps/taro_drive_mode/GEAR.md) · [전송·좌표 검사](validation.txt) · [회귀 출력](tests.txt) · [패키지 해시](SHA256SUMS)

| 0.1.7 텍스트 | 0.1.8 D4 · DL2 | 0.1.8 수동 4단 · DL3 |
|---|---|---|
| ![기존](../2026-12-27_05-04-00/map-0-D1.png) | ![자동](map-D4-dl2.png) | ![수동](map-M4.png) |

[전체 전환 영상](map-sequence.mp4) · [MGU 설정 화면 순서](settings.mp4) · [CHECK](check-detail-sync.png) · [레이어 JSON](bench-D4-dl2.json)

독립 BENCH의 /events에서 표시 중인 레이어의 원본 /px 응답을 받아 좌표·크기·opacity를 적용했다. PNG는 MAP 투명 레이어를 합성한 화면이다. 영상은 확인 순서로 묶은 프레임이며 실제 차량 수신 주기와 구분한다. 실차에서 사용자 확인을 받은 항목은 기존 텍스트 MAP과 순정 BC·미디어 공존, HUD 및 D/M 양쪽의 DL 단계다.

**근거 및 변경 파일**. BASE eb5229ff41a4의 기존 작업 디렉터리에서 진행했다. 0.1.7 소스 일부는 기존 로컬 변경이다. CLUSTER 1c96bd5ed9ee2f55806612e514f4111ed0dfbaf3의 native/cluster-render/PROTOCOL.md 및 앱 기존 클라이언트 계약을 대조했다.

- 앱 app.json·menu.js·layout.js·main.js에서 버전, 위치 Select와 저장·기본값 복원, 상태 반영을 연결했다. vehicle.js, gearbox.js, subscription.js가 기존 읽기 전용 FES, VI, MD를 공유한다. MD의 정상 변경형 상태는 CHECK의 수신 시각만으로 지우지 않는다.
- panel.js·detail.js·gear.js·binary.js에서 좌표·스프라이트와 기존 문자 레이어의 등록 수명을 분리했다. HUD와 외부 클라이언트 변경 없음.
- Kit의 build.py·pack_gear.py, build_release.py·release_icons.js, 검토 목록 및 test_taro_detail.js·test_taro_drive_mode.js에 빌드·입력·재연결 검사를 반영했다. 앱의 .gitignore와 assets/.packignore에서 로컬 소스와 생성 팩을 별도 관리한다.
- AGENTS.md와 docs/APP_DEVELOPMENT.md, 앱 README.md·DETAIL.md·GEAR.md·CHECK.md·VALIDATION.md를 정리했다.

## 출력 기록

| 시험 | 결과 | 화면 |
|---|---|---|
| 선택 위치 | P는 유효한 DL만 병기, R/N은 문자만 | [P](map-P.png) · [P 공백](map-P-blank.png) · [R](map-R.png) · [N](map-N.png) |
| 자동 | 작은 숫자 0.5, D 1.0 | [1](map-D1.png) · [2](map-D2.png) · [3](map-D3.png) · [4](map-D4.png) · [5](map-D5.png) · [6](map-D6.png) · [7](map-D7.png) · [8](map-D8.png) |
| 수동 | 큰 숫자 1.0. 모드 문자 숨김 | [1](map-M1.png) · [2](map-M2.png) · [3](map-M3.png) · [4](map-M4.png) · [5](map-M5.png) · [6](map-M6.png) · [7](map-M7.png) · [8](map-M8.png) |
| DL | 1→2→3→2→1, 같은 ref와 해시, 바뀐 막대 한 장에만 투명도 명령 | [1](map-D4-dl1.png) · [2](map-D4-dl2.png) · [3](map-D4-dl3.png) |
| 누락 입력 | 단계 무효 시 DL 전체 해제. 단수 미수신 시 해당 숫자만 숨김 | [무효 DL](map-missing-dl.png) · [단수 없음](map-D-missing.png) |
| MDrive | 2.4초 무변경 유지, 서비스 해제 시 프로그램과 DL 해제. 재연결 첫 표본까지 대기 | [유지](map-held.png) · [단절](map-md-down.png) · [대기](map-md-wait.png) · [복귀](map-md-fresh.png) |
| 위치 | 그룹·부품별 이동 후 원래 레이어 해시와 좌표 복원 | [개별](map-individual.png) · [전체와 선](map-offset.png) · [복원](map-reset.png) |
| 경로 | 첫 상태 미확인과 안내 중 아이콘 (309,411) 51×49만 표시. 종료 시 최신 표본 복귀 | [대기](map-unknown.png) · [순정 시작](map-bmw-start.png) · [종료](map-bmw-end.png) · [CarPlay 시작](map-cp-start.png) · [종료](map-cp-end.png) |
| OFF | 앱 자신의 MAP 레이어 0개 | [목록](bench-off.json) |
| HUD 단독 | BENCH 저장값 (182,300) 128×2. Comfort 앱 출력 0 | [Sport](hud-only-sport.png) · [Eco](hud-only-eco.png) · [Comfort](hud-only-comfort.png) |
| MGU | Cluster Settings → Gear Position의 10개 Select, 각 101개 값. ±50, 재시작, Reset Gear Position, 별도 HUD·Cluster 초기화 | [진입](settings-cluster.png) · [상단](settings-gear.png) · [하단](settings-gear-bottom.png) · [값 선택](settings-group-x.png) |

MGU emu에서 앱 실행과 10개 숫자 설정, 렌더러 패킷 10개를 확인했다. 설정 화면은 Kit listSheet와 소프트웨어 HU stub으로 재현했다. native ID7 드롭다운은 생성물과 모의 action을 검사했다. 실차 스크롤·Controller 포커스·가독성은 정차 확인이 필요하다.

ID7용 클러스터 신호와 개별 설정 키는 [읽기 계약](../../apps/taro_drive_mode/DETAIL.md)에 있다. Android Auto 경로 연동은 디코더 시험에서 활성 신호를 확인했고 연동 화면은 미확인이다.

## 자산과 전송량

- [PNG 해시·유효 범위](sprites.json). 14개 원본 모두 독립 FFmpeg 디코딩과 빌드 RGBA 일치. 2개 시트를 분리한 뒤 원래 순서로 합쳐 전체 바이트와 알파를 대조했다. 98×78 및 86×64 셀 경계를 사용한다. 원본 시트 배경은 알파 255로 실차 배경에 따라 검은 사각형이 보일 수 있다.
- 27개 스프라이트의 RGBA 캐시는 467,336바이트, 로컬 gear.pack은 10,341바이트다. 원본 PNG는 설치 패키지에서 제외한다. 최초 D4+DL은 MAP 10장, 282,956바이트, M4+DL은 9장, 264,248바이트다. 기존 텍스트 4장을 포함한 RGBA 크기다.
- 1~8단 자동·수동과 P/R/N을 모두 거친 후 최대 28개 MAP ref를 재사용한다. HUD 한 장과 함께 BENCH에 29개가 등록됐다. 숨겨진 ref 포함 전체 MAP 소스 614,288바이트, 렌더러 두 버퍼 계산 1,228,576바이트다. 앱 전체 RSS, GPU 메모리 및 차량 프레임 처리 시간은 별도 실측이 필요하다.
- [IPC 호출 기록](updates.json). 동일 입력 1,000번에 추가 전송 0회. DL 한 단계 전환 시 set(opacity) 한 건만 발생했다. 처음 쓰는 이미지만 한 번 업로드한다. 예열 뒤 모든 단수 반복과 좌표 조정에서 추가 픽셀 0건이다. 내비 전환과 연결 해제 시 자신의 ref를 정리하고 새 세션에서 현재 상태를 재구성한다.
- [D4·DL2](bench-D4-dl2.json) 실측값. 작은 숫자 (442,182) 45×33, D (498,152) 95×76, DL은 X604, Y183/202/217에서 42×18/14/8, 바 (309,236) 470×9다. 그룹 중심 (544,190), 바 중심 (544,240). 그룹 (+15,+12) 및 바 X 추가 -12도 검증했다. 36개 상세 장면 모두 MAP 기준 영역 안에 들어갔다. 극단적 조정의 조합은 마스킹 또는 겹침 가능성이 있다.
- 모의 신호 프록시에서 첫 알림 지연, 가용 전환 누락, 빈 초기 FES, 한정 재시도, 더 최신 통지가 먼저 온 경우, 단절·재접속, 늦은 응답과 종료를 검사했다. 진단 가상 시계 10분 뒤에도 MD 유효 단계가 보존됐다. 마지막 수신 시각과 Age를 별도로 표시한다.

## 재현

BASE 루트에서 로컬 PNG·SDK와 ImageMagick 7, 기존 WebP 도구가 필요하다. 독립 검증 스크립트는 FFmpeg도 이용한다. BASE의 기존 ./build.sh로 단일 로컬 빌드를 만든다. 기어 팩과 공유 숫자 행은 opt-in이고 기존 Runtime은 그대로 사용한다.

```sh
export NODE_BIN="$(python3 kit/tools/node22.py)"
export PATH="${NODE_BIN%/*}:$PATH"
export DRIVE_MODE_FRAMES="$(mktemp -d)"
./build.sh
node kit/tools/test_taro_detail.js
node kit/tools/test_taro_drive_mode.js
node kit/tools/test_taro_gearbox.js
python3 kit/tools/check_taro_gearbox.py
node kit/tools/test_car_gear.js
node kit/tools/test_signals_poll.js
python3 kit/tools/test_id8_ui.py
python3 kit/tools/test_release.py
python3 report/2026-12-27_15-16-05/verify.py
```

[verify.py](verify.py)는 이 폴더의 레이어 기록과 로컬 패키지에 대한 사후 검사다. [replay-map.sh](replay-map.sh)는 기존 서버만 별도로 띄우고 호스트용 알림 어댑터와 로컬 HTTP를 사용한다. 이전의 HUD 좌표와 두께를 사용하는 시험 환경에서, 위 임시 폴더로 DRIVE_MODE_FRAMES를 설정한 후 bash report/2026-12-27_15-16-05/replay-map.sh로 재생한다. HUD 단독은 MAP 종료 후 기존 hud_run.sh, CID는 node kit/tools/emu.js taro_drive_mode --port 28136으로 확인했다. 기존 Kit Runtime·참고 클라이언트·독립 BENCH 서버 코드는 수정하지 않았다.

- 두 설치 아카이브와 stage의 버전, 권한 7개, 신호 필드 및 코드·바이너리 팩 일치. SDK 포함 개인 패키지는 dist에만 보존한다. 공개 후보 테스트는 임시 디렉터리에서만 실행했다. 119개 검토 파일, SDK 외부화, 사용자 PNG 제외와 변조 차단 PASS. 업로드·차량 설치·시스템 변경을 실행하지 않았다.
- Node 22 개발 시험, Node 8.17.0 앱 JS 15개 구문 검사 및 상세 시험, ID7 101개 숫자 공유와 자체 선택 상태, ID8 UI 571건, 기존 차량 기어 처리와 신호 시험 통과. Redline 오프라인 빌드도 확인했다.

## 정차 차량에서 확인할 내용

시동 직후 버튼을 누르기 전의 첫 FES 응답, 실제 getter 지원·권한, 알림 전용 VI·MD의 첫 표본과 서비스 복귀 시점을 CHECK에서 확인한다. 차량별 SOME/IP 주기와 HU의 실제 ACL은 미확인이다. 계기판 경고·순정 BC·미디어·안내 우선권, DL 밝기와 가독성, 새 이미지 마스크, 장치에서 허용하는 실제 레이어 수를 별도로 검증해야 한다. BENCH의 HUD 예약 영역 경고는 MAP 좌표와 분리해 검사했다. 앱이 소유한 표시를 OFF로 전환했을 때 순정 화면의 복귀를 비교한다. 차량 장치 설치나 외부 공개는 별도 승인 대상이다.
