# TARO USB Debug

## 사용

DEBUG와 Files 상단에 USB 상태가 표시된다. 녹색 **USB / Writable**은 쓰기 가능한 USB로 인식했다는 뜻이다. Debug OFF에서도 마운트와 폴더 권한을 읽기 전용으로 점검하며 폴더가 아직 없으면 가장 가까운 기존 상위 폴더를 확인한다. 이때 시험용 파일과 폴더를 만들지 않는다. 실제 파일을 연 뒤 Logging과 Written 증가로 기록 성공을 확인한다.

Checking은 확인 중, No USB는 노출된 포트 없음, Not verified는 마운트 검증 실패, Read only는 읽기 전용, No access는 접근 불가, Full은 용량 부족, Unavailable은 장치 또는 쓰기 확인 실패다. 저장 경로와 상세 오류는 DEBUG에 표시된다.

CHECK의 모든 탭과 USB DEBUG에서 화면의 **Back**은 MAIN으로 돌아간다. DEBUG의 **CHECK**는 열었던 진단 탭으로 돌아간다. 화면을 떠나도 실행 중인 USB 기록을 유지한다. CHECK에 다시 진입하면 Summary 첫 페이지부터 표시한다.

1. 정차 중 Settings → Developer Mode ON → Debug UI / Logs → DEBUG를 연다. 기본은 OFF다. 앱을 새로 시작하면 OFF로 돌아간다. APP이 살아 있는 동안 페이지를 닫아도 ON은 유지된다.
2. Folder로 USB 안의 TARO/debug, TARO/debug/gear, TARO/debug/camera, TARO/debug/system 중 하나를 선택한다. Level과 폴더는 기존 Kit 설정에 저장된다. 임의 절대 경로·상위 폴더·링크는 사용할 수 없다.
3. Debug ON 후 USB 경로, Logging, 새 파일명과 Written 증가를 확인한다. ON은 기록을 요청한 상태다. Logging은 USB 파일 생성에 성공한 상태다. Queued는 아직 쓰기 대기 중인 건수다. Lost에는 버퍼 초과, 실패한 배치, 분리·OFF·설정 변경으로 버린 대기 행이 포함된다. 연결 확인 전 이벤트는 수집하지 않는다.
4. 정차한 뒤 Queued가 0이 되고 Written이 갱신되면 OFF로 전환하고 USB를 분리한다. OFF 시 대기열은 비우고 진행 중인 한 건의 비동기 쓰기는 완료될 수 있다. 갑작스러운 분리·종료 시 끝의 불완전한 JSON 행은 분석에서 제외한다. Lost는 누락 가능성을 표시하는 세션 누계로 실제 매체에 복구 가능한 행 수와 차이가 날 수 있다.

## Files

Settings → Developer Mode ON → Debug UI / Logs → DEBUG → Files에서 선택한 폴더의 TARO 로그 파일명과 크기(Bytes)를 확인한다. Debug OFF와 읽기 전용 USB에서도 조회할 수 있다. 파일명 UTC 시각의 내림차순으로 한 화면에 5개씩 표시한다. Prev / Next로 페이지를 이동하고 Refresh로 첫 페이지를 다시 읽는다. REC는 현재 쓰고 있는 파일이다. 이 행의 크기는 비동기 쓰기 완료에 따라 갱신된다. 로그 본문은 읽지 않는다.

Files의 DEBUG는 USB 설정으로, DEBUG의 CHECK는 이전 탭으로 돌아간다. Kit 설정 목록에서 Back은 설정으로 돌아가고 Done은 MAIN으로 돌아간다. 화면을 나가도 Debug ON은 유지된다.

## 기록 형식

- USB 루트 아래 기본 경로는 `TARO/debug/taro_debug_YYYYMMDD_HHmmss.jsonl`이다. UTC 기준으로 1행에 JSON 객체 하나를 기록한다. 예시는 `{"timestamp":"2026-12-29T00:01:02.345Z","session":1,"monotonicMs":76543,"topic":"gear.wait","level":"NORMAL","data":{"letter":"P","delay":500}}`이다. 순서 비교에는 같은 부팅 세션의 monotonicMs를 쓴다.
- NORMAL은 원시값 중 분석 대상 필드와 디코딩 결과를 기록한다. 같은 표본은 주제별로 합치며 RPM·속도는 단계 또는 안내 상태 중심이다. RAW는 기존 수신 콜백의 반복 표본과 getter/notification 구분, 제공된 이벤트 ID, 파싱 결과 및 허용 필드만 보존한다. ERROR는 오류·실패·유실 중심이다. 전체 패킷이나 SDK 객체 덤프를 기록하지 않는다.
- 기존 카탈로그의 인터페이스 이름과 필드가 우선이다. 서비스 약어는 현재 앱의 [신호 정의](vehicle.js), [변속기 정의](gearbox.js), [카메라 정의](camera.js)를 따른다. 필드·이벤트 번호가 SDK에서 제공되지 않으면 해당 값을 비워 둔다. 앱 시작 시각과 활성 구독은 접속 후 스냅샷에 포함하며 캐시 표본에는 cached가 붙는다.
- NORMAL에서 상태를 비교하고 반복 알림 시점을 볼 때만 RAW를 선택한다. 디버그 자체로 구독이나 명령을 추가하지 않는다. CHECK를 벗어나면 PT 등의 기존 화면 전용 구독이 종료될 수 있다. PT와 MD 비교에는 CHECK를 유지한다. 기존 CHECK의 GearTrace 원문은 USB로만 전달한다.
- 8 MiB마다 새 파일로 회전한다. 이미 존재하는 파일은 덮어쓰지 않는다. 같은 초에 파일명이 충돌하면 다음 재탐색에서 재시도한다. 이전 파일은 자동 삭제하지 않는다. 여유 공간이 없으면 쓰기를 중단한다. 큐는 최대 256 KiB·1,024행이며 한 행은 최대 16 KiB다. 500ms마다 최대 64 KiB씩 비동기로 기록하고 fdatasync 한다. 대기 중 USB 재탐색은 2초 간격이다. USB 오류가 있으면 다음 성공한 파일에 사유와 누적 누락 수를 기록한다.

## 분석할 이벤트

| 주제 | 설명 |
|---|---|
| signal | FES 원시 모드·변환, VI 실제/보조 기어, PT 표시, MD 변속 프로그램·DL·CTRL, 기존 RPM·차속, NAV 경로 상태와 카메라 허용 필드 |
| gear.decoded, gear.wait/cancel/stable, hud.letter | VI 수신 → 기어·레버·DL 해석 → 지연 예약과 취소 → 자체 HUD 표시 요청. 같은 기어도 반복 수신 시각이 필요하면 RAW를 쓴다. |
| panel.click, panel.touch, panel.action | MAIN/CHECK/DEBUG 버튼 키와 사각형, 동작 처리 결과. CHECK에서 Kit가 전달한 누름 좌표만 별도 기록한다. 컨트롤러와 터치 좌표는 구분한다. |
| exhaust.* | 기존 앱에서 이미 실행 중인 동작의 요청 종류·응답 유효성·거부 코드·지원 계열·기존 피드백·제어권 반환 결과. 물리적 플랩 위치와 제어권은 다르다. 진단 패킷·식별값·추가 명령 없음. |
| camera.list, camera.parse, camera.transition, camera.display | 기존 조회 및 알림에서 확인한 지점/구간, 제한속도·잔여 거리, 유효성, 수신·섹션 내부·만료·소실 및 화면별 표시 조건 |
| camera.frame, render, renderer.*, output.* | 경고/정상 이미지 선택, HUD·MAP 대상, 좌표, 표시 요청과 오류. submitted는 클라이언트에 전달한 결과다. 실제 투사 확인에는 화면 관측이 필요하다. |
| setting, settings.snapshot, screen, service.*, subscription, session, app.*, usb.*, system.loss | 앱 소유 설정과 변경 전후 값, 화면, 서비스 연결·해제, 구독 및 제한 재시도, 전원 상태, 재연결·유실·정상 종료 시도 |

## USB 진단 행

CHECK → DEBUG에서 USB 행에 앱에 보이는 포트 경로, 검사 단계, 결과 코드가 순서대로 표시된다. 파일명·크기·카운터는 이전과 같다. 창이 열리면 OFF에서도 접근을 검사한다. OFF 중에는 생성하거나 쓰지 않는다. Debug ON에서만 해당 USB의 TARO/debug 아래에 기록한다.

| 단계 | 확인할 내용 |
| --- | --- |
| mount table | 마운트 목록 접근 권한 및 런타임 API. EACCES, EPERM, MOUNT_TABLE 등을 구분 |
| scan | mounts / info는 앱이 읽은 마운트 행 수, disk는 추가 디스크 후보 수, media는 그중 외부 경로 후보 수다. disk 0이면 현재 앱에 보이는 후보가 없다. |
| USB check | 장치 번호와 커널 USB 계보 조회 결과. EACCES, ENOENT, no USB parent이면 비표준 볼륨의 쓰기를 차단한다. |
| path filter | need mountinfo는 대체 포트의 커널 정보가 없다. USB name hidden은 지원하지 않는 경로를 발견한 경우다. 볼륨 이름을 화면에 노출하지 않는다. |
| device | USB unconfirmed는 대체 포트의 USB 연결을 커널에서 확인할 수 없는 상태다. |
| mount filter, path | 장치 유형, 마운트 루트 검사, 경로 접근 오류 |
| mount | rw 또는 ro |
| access | 권한 검사 결과. 실제 파일 생성은 Debug ON일 때 확인 |
| create, write/sync | 파일 생성 또는 쓰기·동기화 결과. EROFS, EACCES, ENOSPC, MOUNT_CHANGED를 확인 |

## USB 전용 저장 경계

앱에서 /proc/mounts에 USB 포트가 보이지 않으면 /proc/self/mountinfo의 포트도 확인한다. 두 목록에 후보가 없으면 /proc/self/mounts를 추가로 확인한다. 표준 마운트는 /media/usb 또는 /media/usb0 등의 경로다. /mnt/usb0, /fs/usb0 등 대체 포트는 mountinfo의 마운트 루트, sysfs의 USB 연결 경로, 디렉터리 장치 번호를 모두 확인해야 허용한다. 마운트 해제나 장치 번호 변경 시 저장을 중단한다. /tmp는 쓰기 후보에서 제외한다.

Live Data의 usbStick()처럼 /proc/mounts에서 /media/usb 또는 /media/usb 뒤에 숫자가 붙는 경로와 rw 옵션을 찾는다. USB 이름은 검사하지 않는다. /proc/self/mountinfo가 제공되면 양쪽 쓰기 옵션과 마운트 ID도 대조한다. 장치 이름이 /dev/sd 계열이어야 한다는 조건은 없다. sysfs를 읽을 수 없는 경우에도 지정된 USB 마운트만 대상으로 하며 내부 장치가 확인되면 제외한다. mnt_id를 확인할 수 없으면 열린 디렉터리·파일의 장치 번호를 대조한다. /proc/mounts만 보일 때는 USB 경로가 루트나 /media와 다른 장치인지 추가 확인한다. 확인 후 분리된 경로에 폴더를 만들지 않도록 디렉터리 FD 기준으로 접근한다. USB 자체가 보이지 않을 경우 No USB, 마운트 정보를 읽을 수 없는 경우 MOUNT_TABLE을 확인한다.

경로가 보이지 않거나 읽기 전용인 경우, Linux API를 사용할 수 없거나 권한이 거부된 경우 기록을 멈춘다. 기존 설정 인프라에는 레벨·폴더만 저장하고 앱 내부 경로에 JSONL을 만들지 않는다. 종료 이벤트는 정상 종료 시 비동기로 전송을 시도한다. 강제 종료나 USB 분리 순간의 기록은 유실될 수 있다.

## 수집 경계와 실차 확인

현재 수신하는 BMW Guidance의 guidanceState, conclusiveDart 및 GuidanceEventList.queryContent에서 카메라 구조만 추출한다. SDK가 제공한 필드와 기존 앱의 파싱 결과를 나란히 남긴다. RAW에서도 각 뷰의 카메라 관련 행만 최대 8개로 제한한다. 주행 경로·출발지·목적지·GPS·기기/계정·인증·진단 원문·화면 픽셀은 저장 대상에서 제외한다. USB 파일은 평문이며 시간, 변속, 차량 속도 같은 주행 정보가 남는다.

CarPlay 연결 상태와 네이버 내비 원천 이벤트, 카메라 고유 ID, 지점의 실제 통과 시각은 현재 구독으로 확인할 수 없다. 카메라가 사라지면 종료·만료 등 관측한 사유만 기록한다. 구간 이벤트의 isInsideEvent는 수신한 값만 사용한다. 신호의 eventId는 통신 이벤트 번호다. 지도 객체 식별자로 사용할 수 없다.

실차 HU의 /proc, /sys, 실제 포트 경로 및 앱 권한은 미검증이다. 정차 상태에서 USB 없음 → 쓰기 가능한 USB → RAW → 창 닫기 → CHECK 복귀 → OFF를 확인한다. 기어 분석에는 위의 signal, gear.*, hud.letter를 시간순으로 대조한다. 접근 제한 시 UI의 오류 코드와 USB 마운트 상태를 확인한다. USB 평가에는 기존 배기 제어를 켤 필요가 없다.

로컬 검증은 저장소 루트에서 ./build.sh 후 Node 22로 kit/tools/test_taro_usb.js와 kit/tools/test_taro_gearbox.js를 실행한다. 두 테스트 모두 메모리 전용 USB를 사용한다.

일반 포트가 없을 때만 /media, /mnt, /fs, /run/media 아래 이름 기반 볼륨을 확인한다. mountinfo의 전체 파일시스템, USB 상위 장치, 마운트 장치 번호가 모두 일치해야 한다. Debug OFF에서 장착과 접근 가능 여부를 확인할 수 있다. 실차에서 인식 실패 시 DEBUG의 USB path / stage / code와 Logging을 함께 촬영한다.

## 마운트 목록이 비어 있는 경우

기본 마운트 표에서 후보가 없으면 LocalSend 방식의 /media 디렉터리 검사로 넘어간다. /media/usb와 숫자 포트, 볼륨 이름이 있는 디렉터리를 검사하되 장치 번호가 /와 /media와 다르고 /sys/dev/block에 USB 부모가 확인되어야 한다. 이미 내부 마운트에 쓰는 같은 장치 번호, 링크, 분리 중 바뀐 장치는 거부한다. Debug OFF에서는 새 파일 및 폴더를 만들지 않는다.

DEBUG의 ports는 항목 수와 포트 수, device는 장치 경계, USB check는 USB 연결 증거, media access는 접근 오류다. 접근 권한이나 장치 경로가 차단되면 해당 단계에 EACCES 또는 ENOENT가 표시된다. 로그 폴더는 USB 루트에서 TARO/debug이며 볼륨 라벨을 TARO로 지정할 필요는 없다. 실차에서 마운트 가시성 및 파일 증가는 미확인이다.
