# Drive Mode 0.1.72 · HUD 기본 좌표

HUD Settings → Reset to Default와 새 설정에서 모드 (58,228), Drive Logic (-140,26), Speed Camera (2,253)을 확인한다. 모드 기준은 왼쪽 하단, DL은 중심점 오프셋, 카메라는 왼쪽 첫 칸을 X=1로 세고 Y는 중심이다. HUD 전체 픽셀에서 모드 좌상단 (178,324), DL 상단 이미지 좌상단 (287,290), 카메라 좌상단 (121,327)을 확인한다. 개별 저장값이 있으면 유지한다. HUD 메뉴 전체 복원은 다른 HUD 설정도 초기화한다.

# Drive Mode 0.1.71 · HUD 리소스와 불투명도

기본 X 62, Y 200에서 36×4px 이미지를 (182,296)에 표시한다. 원본 카메라 배경 두 장은 51×53px이다. 순정 안내와의 관계는 0.1.70을 따른다. [빌드와 HUD 회귀 보고서](../../report/20261229_195405/README.md). USB Debug OFF에서 COMFORT 제외 및 Preview, 두 Opacity, 단계별 밝기와 중복 업로드를 확인한다.

# Drive Mode 0.1.70 · 순정 HUD 우선과 로컬 CHECK

- 두 출력 스위치를 모두 끄고 완전 재시작한 경우와 실행 중 둘 다 끈 경우에 CHECK → Signals → TRACE의 HUD·MAP closed, Route off 및 Camera off를 확인한다. Debug OFF에서도 확인한다.
- 안전하게 정차한 상태에서 순정과 CarPlay 각각 경로 없음 → 안내 시작 → 취소를 대조한다. TRACE 첫 페이지와 Next의 HUD·NAV·MAP 시각, 순정 HUD 화살표와 잔여 거리, 안내 종료 후 레이아웃을 함께 기록한다. 실제 안내 없이 Active가 수신되면 수신원과 Getter/Notification을 보존한다. CarPlay가 BMW 경로 필드를 바꾸지 않는 경우는 별도 기록한다. Android Auto는 확인 대기다.
- DEBUG의 경로·단계·코드, Written 증가와 USB 재연결을 [USB 절차](USB_DEBUG.md)로 확인한다. 앱 시작 전 삽입과 실행 중 재삽입을 각각 기록한다.
- FLAP LOG는 기존 사용자 입력에 대한 결과만 읽는다. 링크·시동·서비스·첫 문제·응답·샘플과 OEM 응답을 대조한다. OFF나 제어 ACK로 실제 개도와 자동 복귀를 확정하지 않는다.
- 로컬 시험 결과와 정차 확인표는 [보고서](../../report/20261229_192030/README.md)에 기록한다.

# Drive Mode 0.1.69 · USB 마운트 인식

Live Data와 동일한 /media/usb 및 /media/usb0 등 마운트와 rw, 읽기 전용, sysfs 제한, 장치 교체, 폴더 접근 거절을 비교한다. 실제 차량에서는 Live Data의 Copy 성공 여부와 DEBUG의 상태·경로·기록 건수를 대조한다.

# Drive Mode 0.1.68 · HUD Drive Logic X

새 설정과 HUD 기본값 복원 시 X -130, Y 0. 상단 아이콘은 HUD 전체 좌표 (297, 264)에 표시된다. 저장된 X는 앱 재시작 후에도 유지한다.

# Drive Mode 0.1.67 · USB 쓰기 상태

Debug OFF에서 USB 없음, 읽기 전용, 권한 거부, 쓰기 가능 전환 시 상단 상태가 바뀌고 파일이 생성되지 않는지 확인한다. ON에서는 Logging과 Written 증가를 확인하고 Files에서도 같은 상태를 확인한다. [USB 검증 절차](USB_DEBUG.md).

# Drive Mode 0.1.66 · CHECK / Files

Kit CID에서 Summary, Signals의 각 하위 탭, Exhaust의 History와 Test, App Logs와 Files, USB를 열고 Back으로 복귀한다. 상세 신호는 Next → Freeze 후 화면이 유지되는지 확인한다. 기록 중 탭 이동 후에도 REC가 유지되고 닫으면 USB 감지 타이머가 정리돼야 한다. 기록 중지 후 Files에서 파일명과 크기를 확인하고 USB 탭에는 연결 상태만 표시되는지 확인한다.

# Drive Mode 0.1.65 · USB

CHECK → DEBUG에서 OFF, 경로·레벨 전환, 쓰기 성공, 대기·유실 수를 확인한다. HUD Gear Preview를 끄고 정차 상태에서 D → P를 전환한다. RAW의 VI, gear.wait/cancel/stable, hud.letter를 monotonicMs 순으로 대조한다. 앱의 표시 요청 시각과 실차 화면 투사 시간은 다를 수 있다. [검증 절차 및 한계](USB_DEBUG.md).

# Drive Mode 0.1.64 · HUD P/R/N

정차 검증 시 HUD Gear Preview를 끄고 CHECK에서 D → P 전환을 확인한다. 0.1.64 당시 GearTrace의 VI 원시 수신과 cancel(취소), stable(500ms 확정), HUD hide(숨김 요청), show-request(표시 요청) 시각을 비교한다. 표시 요청 시각은 실제 투사 시각과 다를 수 있다. N을 유지한 경우에는 N도 표시되어야 한다. CHECK가 닫힌 동안 추가 추적은 꺼진다.

# Drive Mode 0.1.63 · MAP 기어 X 기본값

신규 설치 또는 Cluster Settings 초기화 후 Gear X Offset에서 Gear Number X -3, Gear Mode X -5, Drive Logic X 0을 확인한다. 기존에 선택한 값은 0을 포함해 유지한다. MAP 상세 D4·DL3에서 기본 X는 단수 462, D 504, DL 596이다. 아래 0.1.62의 비교 기준은 세 항목 모두 0인 경우다.

# Drive Mode 0.1.62 · HUD 좌측 범위와 MAP X 보정

- HUD BENCH에서 Drive Logic Preview를 켜고 X를 -120 → -200 → -307 → -120으로 옮긴다. 상단 타일 좌상단은 전체 HUD 원점에서 (307,264), (227,264), (120,264), (307,264)다. HUD Gear Display와 DL의 Y 보정은 독립적으로 유지한다. 실차 가시 영역과 경고 겹침은 정차 상태에서 별도 확인한다.
- MAP BENCH에서 Detail ON, 안내 OFF, D4 및 DL3을 선택한다. Gear Number X -12, Gear Mode X +3, Drive Logic X +11을 순서대로 적용한다. X만 각각 465→453, 509→512, 596→607로 바뀌며 구분선 X309와 각 Y는 고정이다. 세 값을 0으로 복원한다. [기어 배치](GEAR.md)

# Drive Mode 0.1.54 · HUD BENCH Preview

./hud_run.sh를 새로 시작한다. HUD 메인과 두 Enable이 모두 꺼져 있고 Gear Position이 No sample인 상태에서 HUD P/R/N Preview → P, HUD Drive Logic Preview → DL3가 보이는지 확인한다. 마지막에 고른 Preview만 유지한다. D에서도 설정이 풀리지 않아야 한다. R/N에서 글자를, D의 유효한 단계에서 DL 1/2/3을 확인한다. 두 Preview를 모두 끄면 샘플은 사라진다. 실제 차량용 모의 Kit에서는 N에서 두 Preview를 각각 켜도 해제되고 실제 N만 유지되는지 확인한다. BENCH 전용 표시는 실차 수신 증거가 아니다.

# Drive Mode 0.1.53 · HUD Small

기본 gear X -115, Y 25, DL X -120, Y 0에서 P/R/N 좌상단은 (238,274), DL 3·2·1의 좌상단은 (307,264), (307,274), (307,283)이다. 각 레이어는 34×16/13/7 원본 크기다. 1→2→3→1에서 아래 단계가 같은 위치에 있어야 한다. 위치와 단계만 바꾸면 기존 픽셀을 다시 올리지 않는다. 새 위치는 BENCH 순정 속도 예약 영역에 있어 실차 확인 전 임시 보정값으로 취급한다.

# Drive Mode 0.1.52 · HUD Drive Logic / P/R/N

./build.sh 실행 후 ./hud_run.sh를 시작한다. HUD 메인 출력과 HUD Drive Logic Enable / HUD Gear Display Enable을 켠다. Gear Position에서 P, R, N을 선택하면 글자 1개만 남아야 한다. D로 복귀한 뒤 Auto D, Sport S, Manual D와 DL 1~3을 조합한다. 1은 하단, 2는 하단과 중단, 3은 전체 점등이다. 기어 위치나 단계가 유효하지 않으면 해당 위젯이 사라져야 한다.

P에서 두 미리보기를 번갈아 켜고 음수·양수 오프셋을 적용한다. 재시작 후 X/Y 유지와 미리보기 해제를 확인한다. Speed Camera 및 Shift Light 미리보기와 동시에 확인한다. HUD에 표출할 때 실제 가시창, 중앙 기어 숫자의 위치, OEM 경고 침범 여부를 정차 상태에서 확인해야 한다. 신호 입력과 BENCH 검증은 실차 수신 검증과 구분한다.

# Drive Mode 0.1.51 · HUD Speed Camera

HUD Settings → Speed Camera → HUD Enable / HUD Force Preview에서 51×53 크기와 왼쪽 끝 X, 중심 Y를 확인한다. 기본값 X 1, Y 251의 좌상단은 (120,325)이다. X 0에서 (119,325), X -1에서 (118,325)이 된다. HUD Y -72/0/106/150/351에서 레이어 상단은 2/74/180/224/425이다. BENCH의 왼쪽 속도 영역은 절대 Y=235부터이며 새 기본값은 BENCH 순정 예약 영역과 겹친다. 정차 실차에서 순정 LIMIT과의 실제 간격, 주행 모드별 마스킹, 속도·기어·경고 가시성을 확인해야 한다.

HUD Force Preview를 끄고 BENCH에서 Limit 80, Speed 83→84→83, Distance 600→99→9→601을 입력한다. 경고 전환 주기는 500ms로 숫자와 거리는 같은 위치에 남아야 한다. HUD Shift Light Position Preview를 함께 켜고 카메라 OFF 후에도 Shift Light가 남는지 확인한다. 대상 차량의 실제 카메라 이벤트 수신은 미검증이다.

# Drive Mode 0.1.44 · MAP Speed Camera

BENCH에서 30/50/80/100/110/120을 고르고 거리 600/450/300/150/99/9/0과 속도 차이 +3/+4를 대조한다. 점·구간시작·구간종료를 동일하게 처리한다. OFF 시 Shift Light가 재개되는지, 숨은 동안 카메라 타이머가 정지하는지 확인한다. [테스트](../../kit/tools/test_taro_camera.js)는 생산 경로의 거리 단위와 사각형별 RGBA를 확인한다. G02의 실제 이벤트 제공 여부는 미확인이다.

# Drive Mode 0.1.41 · 순정 경로 안내 전환

BENCH에서 주행 모드 신호를 보내고 계기판 출력, MAP 상세, Auto Compact on Guidance, Compact Engine을 켠다. Navigation Route Guidance OFF → ON → OFF를 반복하여 상세 → 축소 → 상세와 기어 복원을 확인한다. CHECK에서 BMW 상태만 확인한다. 앱의 SOME/IP 권한과 구독에서 CarPlay 및 Android Auto를 제외했다. 실차 전환은 별도 확인한다.

# Drive Mode 0.1.40 · 실차 재확인

정차 상태에서 CHECK Summary의 두 번째 페이지부터 확인한다. RPM 원시값과 변환값, 기어 프로그램, 점등 차단 사유, 목록과 Dart 수신 상태, 제한속도·차속·거리 및 구독 상태를 비교한다. 65535 또는 미수신은 무효다. Auto Mode Enabled와 P Mode Enabled는 기본 OFF다. 설정을 확인한 뒤 각 화면의 Preview를 해제해야 실제 RPM 조건을 관찰할 수 있다.

HUD와 MAP의 메인 출력을 켠 뒤 Force Preview를 각각 확인한다. MAP 미리보기 두 가지를 함께 켜면 카메라 표지가 우선한다. 앱의 DriveInit 로그에서 target 대기·차단, 이미지 팩 오류, 전송 거부, 카메라 데이터 거부를 구분한다. queued는 전송 요청 단계다. 목적지 없음, 순정 안내 중, 안내 종료 직후에 실측이 필요하다.

내비 안내 전후에 같은 VI/MD/FES 구독을 유지한다. 화면만 복구할 수 있는 경우 현재 세션의 유효 데이터로 표시한다. 정상 필드는 재조회하지 않는다. 수신 누락 시 3초 간격 3회, 사이클 간 3분 대기, 최초 포함 최대 3사이클이다. getter는 최신 알림보다 우선할 수 없다. 알림 전용은 자신이 받은 정수 토큰으로만 구독을 교체한다. 지원이 없으면 기존 등록을 유지한다. 절전·연결 해제 시 복구를 취소한다. 엔진은 FES와 실제 개별 설정을 구분하고, 하단 고정 디자인은 수신 근거로 사용하지 않는다.

# Drive Mode 0.1.13 · 자동 D 기준 고정 배치

[1~8단, 프로그램 전환 6회 왕복 및 6개 안내 레이아웃 대조](../../report/2026-12-27_20-35-55/README.md)

# Drive Mode 0.1.12 · 자동 슬롯과 기본값 복원

[독립 MAP BENCH, HUD 및 Kit](../../report/2026-12-27_20-06-03/README.md)

# Drive Mode 0.1.12 · 고정 슬롯과 주 이미지 기준

[화면·검증·기본값](../../report/2026-12-27_20-06-03/README.md)

# Drive Mode 0.1.11 · DL 및 안내 전환

[레이어 측정과 브라우저 BENCH](../../report/2026-12-27_18-58-24/README.md)

# Drive Mode 0.1.10 · Gear Spacing

[자동·수동 16개 상태 및 DL·일반·축소 실측](../../report/2026-12-27_18-09-01/README.md)

# Drive Mode 0.1.9 · Drive Mode Position

[일반·축소 및 CID 검증](../../report/2026-12-27_17-25-54/README.md)

# Drive Mode 0.1.8 · Gear Position

[이미지와 계기판 전환 검증](../../report/2026-12-27_15-16-05/README.md) · [스프라이트와 배치](GEAR.md)

# Drive Mode 0.1.7 · MAP DETAIL / COMPACT

[검증 결과와 화면](../../report/2026-12-27_05-04-00/README.md) · [신호와 BENCH](DETAIL.md)

# Drive Mode 0.1.6 · CHECK

[진단 UI 및 모의 입력 검증 기록](../../report/2026-12-27_03-39-49/README.md) · [대상 차량 시험지](CHECK.md)

# Drive Mode 0.1.5 검증 기록

[panel 및 map 비교 보고서](../../report/2026-12-27_00-39-51/README.md) · [MGU Map Test 화면](../../report/2026-12-27_00-39-51/fixture-map.png)

계기판 출력 타깃 전환과 HUD 독립 동작을 시험했다. 차량의 순정 BC와 아이콘 동시 표시는 정차 검증 전이다. [시험 순서](README.md#정차-비교용-map-test)

# Drive Mode 0.1.4 검증 기록

[HUD 상대 좌표 보고서](../../report/2026-12-26_21-30-33/README.md) · [비교한 픽셀](../../report/2026-12-26_21-30-33/pixels.csv)

앱 설정의 2,601개 조합을 이관한 뒤 재적용해 중복 변환이 없음을 확인했다. MGU에는 상대 좌표가 나타나고 BENCH의 기존 기본값·최솟값·최댓값 픽셀 위치가 유지된다. 800×480 계약을 사용하는 실제 렌더러의 IPC 입력까지 로컬 검증했다. 정차 차량에서의 실측과 순정 UI 합성은 미검증이다.

## 0.1.3 검증 기록

[0.1.3 검증 보고서](../../report/2026-12-26_21-03-19/README.md) · [레이어 전송 시험](../../kit/tools/test_taro_drive_mode.js)

MGU Kit 목록·모의 Native action, BASE 빌드, Node 8.17.0 계기판과 HUD 독립 BENCH를 검증했다. 계기판 Y=675에서 아래 4px가 타깃 밖이다. HUD 요청 범위는 OEM 속도·RPM 예약 구역이다. 순정선 위 합성과 경고 우선권은 미검증이다. 이전 0.1.2의 텍스트 HUD 결과는 당시 버전에만 해당한다.

## 0.1.2 이력

[계기판 아이콘과 위치 검증](../../report/2026-12-26_17-06-09/README.md) · [앱 시험](../../kit/tools/test_taro_drive_mode.js)

원본 5장의 전체 RGBA 대조, 두 배포 아카이브, 설정 저장과 초기화, 좌표 전용 명령, 중복 픽셀 억제, 패널 단독·HUD 회귀 BENCH 및 Node 8.17.0 확인을 통과했다. 실제 차량과 Native RHMI의 물리 컨트롤러, 경고 우선권은 미검증이다.

## 0.1.1

[검증 보고서](../../report/2026-12-26_15-06-43/README.md) · [앱 테스트](../../kit/tools/test_taro_drive_mode.js)

기본 빌드와 개발용 Canvas 입력, 저장·복구, 소프트웨어 FES 모의 프레임, HUD와 panel의 개별 BENCH 출력, 렌더러 재연결 및 해제 검사를 통과했다. 실차 우선순위와 순정 경고·안내 시야는 미검증이다. Native RHMI는 개발 화면 확인 후 전환할 예정이다.

## 0.1.0 이력

대상은 BASE feature/drive-mode 6b49cb3 위의 신규 소스다. 신규 앱으로 전환 전 화면은 N/A다. 사람의 코드 리뷰와 실제 차량 검증은 미완료다.

| 확인 | 실행과 결과 |
|---|---|
| BASE 빌더 | `python3 kit/tools/build.py --preview-only taro_drive_mode`와 `python3 kit/tools/build.py taro_drive_mode` PASS. MAIN 1개, 체크박스 2개, 설정의 두 초기값 false, 자동 시작, 데이터 읽기 한 필드. 영문 기본 번들의 한글 두 줄 확인 |
| 회귀 | `python3 kit/tools/build.py redline`, `node kit/tools/test_runtime.js`, `node kit/tools/test_signals_poll.js`, `node kit/tools/test_live_data.js`, `node kit/tools/test_redline_hud.js`, `node kit/tools/test_redline_hud_nav.js`, `node kit/tools/test_hud_claim.js` PASS |
| [앱 전용 시험](../../kit/tools/test_taro_drive_mode.js) | `node kit/tools/test_taro_drive_mode.js` PASS. BASE 빌드의 JavaScript, HU stub, 제어 가능한 watch, 로컬 소켓으로 확인. 숫자·숫자 문자열·enum 이름 20종, 미지원·누락·비정상 값, 체크박스 action, 설정 저장·재시작, 중복 프레임 억제, 비가시 상태, 구독 한 개, 출력 독립성, 신호 공급자 단절·회복, 소켓 소실·재접속, 이전 세션 콜백 무시, shutdown 및 마지막 OFF 정리 |
| CID | `node kit/tools/emu.js taro_drive_mode --port 18077` PASS 범위는 초기화, MAIN 스택, SET_HUD·SET_CLUSTER action 4회와 OFF/OFF → ON/OFF → ON/ON → OFF/ON → OFF/OFF, Back·Home 후 MAIN 재진입이다. Native 체크박스 자체의 순정 스킨·터치·노브·한글 출력은 미검증이다 |
| HUD | BENCH bfecc14에서 `BENCH_PORT=18078 node bench/server.js taro_drive_mode`와 config.target=hud. 모드 4·1·2·3·7·9·10의 투명 픽셀 출력과 뷰포트 경고 없음, 코드 61에서 해제, 4에서 복귀, OFF 후 레이어 0개를 확인했다 |
| 계기판 | HUD 서버 종료 후 같은 BENCH에서 config.target=panel로 실행했다. 같은 7개 입력의 이미지가 서로 다르고 네 변의 알파가 0이었다. 코드 0, 복귀 및 OFF를 확인했다. 최종 소스의 두 target 동시 등록, 4 → 2 전환, 한쪽 OFF 때 반대편 RGBA 유지와 모두 OFF 시 레이어 0개도 확인했다 |
| 서비스 및 차량 | 두 레이어의 동시 등록은 로컬 fake renderer 결과다. 두 실제 화면 동시 표시, G02의 서비스/노티파이어·수신 타이밍, 순정 경고·팝업·내비게이션 우선권, 실제 가시 영역, HU 백그라운드·절전·복귀, 실차 Node 8은 NOT RUN이다. 정차 실차 작업·설치·공개 배포 없음 |
| 패키지 | ID·업체·버전·loggingId 중복 여부, FES 권한, autostart, 아이콘, MPL 클라이언트 원본 일치와 LICENSE·NOTICE 포함을 대조했다. 로컬 기본 빌드의 두 아카이브는 SDK 포함으로 비공개다. Store 배포 후보와 분리하고 Git·외부 전달에서 제외한다 |

BENCH는 별도 앱 폴더에 BASE 파일을 임시 링크하고 대상 선택용 manifest에만 config.target을 지정했다. 독립 빌더·Runtime·에뮬레이터 소스를 변경하지 않았다. CID 캡처는 에뮬레이터의 MAIN 상태와 보조 조작 패널이다. BENCH 캡처에는 가시 영역과 레이어 경계를 표시하는 테스트용 선이 포함된다. 최종 실차 검증 전에는 보조 화면의 실제 차폐 여부를 확정할 수 없다.

검증 범위에 포함되지 않은 항목은 실차와 사용자 검토에서 확인한다. 앱의 HUD·panel 레이어가 mock 영역을 통과해도 서비스 자체의 media slot과 scene ID 제약은 그대로 적용된다.
