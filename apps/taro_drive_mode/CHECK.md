# CHECK · Gearbox / Drivelogic

G02의 D/M 양쪽에서 MD의 _1, _2, _3이 확인됐다. PT는 No sample이었다. [0.1.8 표시 조건과 동기화](DETAIL.md)를 함께 본다. Gearbox 2–3페이지에서 안내 원본과 초기 읽기 상태를 점검한다.

## 정차 촬영

1. 평지에 정차하고 주차 브레이크를 적용한다. 사진 담당자가 있을 때만 조작한다. 정차 시 차량이 거부하는 모드는 건너뛴다. 출발이나 안전장치 해제로 신호를 유도하지 않는다.
2. **Drive Mode → Settings → Developer Mode ON → Debug UI / Logs → Signals → Gearbox**. 계기판/HUD 스위치는 그대로 둔다. 두 출력이 모두 OFF여도 CHECK에서는 FES를 읽는다. Powertrain과 MDrive 첫 페이지에서 Online·Subscribed·수신 횟수를 먼저 확인한다. `ID ?`는 이 환경의 생성 파일에서 해당 이벤트 번호를 읽지 못했다는 의미다.
3. P에서 **CLEAR**로 이력과 카운터를 리셋한다. 마지막 원본과 연결 상태는 유지된다. 각 조작 뒤 Gearbox의 PT/MD 수신 횟수·시각이 갱신되는지 확인하고, **FREEZE**로 해당 순간을 고정한다. 차량에서 선택한 표시 단계가 사진에 들어오도록 함께 기록한다.
4. Gearbox, Powertrain, MDrive, History의 모든 페이지를 **Next / Prev**로 넘겨 사진을 찍는다. **RESUME**으로 복귀한 뒤 다음 조작을 한다. 고정 중에도 신호 수신과 20건 기록은 계속된다. 오래 대기하면 가장 오래된 변경부터 밀려난다.
5. 안전하게 P로 복귀한 뒤 마지막 사진을 찍고 Back으로 나온다. CHECK를 닫으면 다른 소비자가 없는 구독만 정리된다. 마지막 원본은 재진입 시 새 수신 전까지 과거값이다. 종료하면 메모리 기록은 사라진다. 차량에 파일을 쓰거나 외부로 전송하는 진단 기능은 없다.

| 순서 | 실제 선택 | 시각 / # | PT dummy2 / 4 | MD program | DL 원본과 타입 | 판정·다른 표시 |
|---|---|---|---|---|---|---|
| 1 | P | | | | | |
| 2 | D1 | | | | | |
| 3 | D2 | | | | | |
| 4 | D3 | | | | | |
| 5 | M3 | | | | | |
| 6 | M2 | | | | | |
| 7 | M1 | | | | | |
| 8 | D 복귀 | | | | | |
| 9 | P 복귀 | | | | | |

D1…M3는 운전자가 확인한 모드와 DL 단계에 붙이는 시험표 라벨이다. MDrive 프로그램 1/2와 DL 원본은 서로 다른 필드다. FES가 같아도 두 알림을 독립적으로 비교한다. 프로그램 전환 전후 DL 유지·초기화와 최종 P의 잔존값을 확인한다.

## 화면 해석

| 페이지 | 표시 |
|---|---|
| Gearbox | 기존 FES 판정, PT 위치와 프로그램, MD 프로그램, DL 원본과 품질, 최근 변경 시각 및 출처, 수신 시각과 나이 |
| Powertrain | instance 1, 서비스 가용성·알림 등록·생성된 event.id, 수신 수와 변경 수, 수신·변경 시각, dummy1…8 |
| MDrive | MD·CTRL 독립 등록 상태와 이벤트 번호·카운터·시각. 프로그램·DL 및 controlDisplayMSystems 전체 값. 구조체 필드는 이름 순으로 표시한다. |
| History | 최신순 20건. 일련번호·로컬 시각·변경 출처와 당시 FES / PT 프로그램 / 위치 / MD 프로그램 / DL. 별표는 해당 출처의 누락·연결 해제·오래된 값 표시다. 같은 행의 값도 별개 통지의 최근 표본이다. |

- `Subscribed`는 Kit의 subscribe 호출이 성공한 상태다. `Online`과 실제 Events 증가를 별도로 확인한다. No sample은 아직 알림이 없다는 뜻이다. Unsupported는 생성 정의나 해당 이벤트 부재, Failed는 프록시·구독 실패, Offline은 공급자 비가용이다. 모듈이 없거나 호출이 실패하면 다른 필드는 계속 구독한다. 기존 소켓과 차량 연결을 수동으로 복구할 필요가 없다.
- PT는 진단용 1.5초 비교 기준을 사용한다. MD는 변경 통지라서 나이가 증가해도 계속 유효하다. 연결을 잃으면 사진용 원본과 시각은 보존하고 현재 표시에서는 제외한다.
- DL _1/_2/_3은 단계 1/2/3이다. 숫자만 받으면 원본을 보존하며 단계로 변환하지 않는다. 무효값과 공백은 숨긴다. 현재 위치와 프로그램은 [판정 코드](vehicle.js)를 따른다.
- 이벤트마다 카운트와 마지막 수신 시각을 갱신한다. 비교는 PT dummy1…8, MD 두 필드와 CTRL 원본 구조, FES 모드만 사용한다. CRC·Alive가 바뀌어도 같은 진단값이면 변경 이력은 증가하지 않는다. 각 필드의 첫 표본은 변경 1회로 기록한다. CLEAR 후 같은 값이 다시 오면 수신 수만 증가한다. FREEZE 중 CLEAR는 고정 상태로 초기화한 스냅샷을 보여 준다.
- Drive Mode 메인과 같은 Kit의 1600×520 화면에서 2 Hz까지 표시한다. 사진 고정 중에는 탭, 페이지, 조작 및 레이아웃 변화 때만 그린다. 사진 시각은 MGU 로컬 수신 시각이다.

## 선언과 설치 시 검증

[앱 선언](app.json) → [실제 BASE의 manifest_for 및 fit_to_unit](../../kit/tools/build.py) → [Kit proxy/onAvailable/on](../../kit/runtime/signals.js) → [CHECK 구독](subscription.js) → [화면](check.js).

| instance 1 | 필드 | flags | 참조 이벤트 후보 |
|---|---|---|---|
| de.bmw.powertrain.Powertrain | dataDisplayGearboxSecure | s | 32775 / 0x8007 |
| de.bmw.infotainment.misc.MDrive | dataDisplayGearbox | s | 32833 / 0x8041 |
| 동일 MDrive | controlDisplayMSystems | rs | 미확인 |

[공유 읽기 경로](subscription.js)는 수신 등록 후 온라인 상태에서 설치된 getter만 읽는다. Initial sync의 Notification / Getter / Await event / Read failed를 확인한다. 카운터에는 성공한 초기 조회도 포함된다. 참고 ID를 직접 사용하지 않는다.

```sh
./build.sh
python3 kit/tools/check_taro_gearbox.py
# 대상 차량에서 이미 생성된 승인된 로컬 앱 정의가 있는 경우에만 실행
python3 kit/tools/check_taro_gearbox.py --interfaces "$LOCAL_APP_INTERFACES"
```

내부 mgu에는 source/manifest.json, permissions.json, oapgen/gen.js가 들어간다. tgz에는 package/manifest.json 및 권한 선언이 들어간다. 차량용 인터페이스와 SOME/IP 요청 ACL은 설치 환경의 generator와 마스터 catalog로 만든다. 이 명령은 명시한 설치 앱의 인터페이스 두 개와 ACL 파일 존재를 검사한다. 실제 권한 판정은 해당 생성물과 차종별 엔트리에서 instance 및 notifier 그룹을 별도 대조한다. catalog가 없으면 _optional 설명만으로 설치 가능 여부를 단정하지 않는다.

## BENCH 모의 주입

개발 호스트에서만 독립 BENCH의 기존 /signals를 사용한다. 테스트 어댑터는 kit/tools에만 있고 차량 패키지에 들어가지 않는다. 기존 링크가 연결된 상태에서 실행한다.

```sh
cd ~/source/mgu/idrive7-apps
./build.sh
export NODE_BIN="$(python3 kit/tools/node22.py)"
"$NODE_BIN" kit/tools/test_taro_gearbox.js
NODE_OPTIONS="--require=$PWD/kit/tools/bench_taro_gearbox.js" BENCH_PORT=28087 ./cluster_map_run.sh
```

다른 터미널에서 아래 명령을 실행한다. 독립 BENCH의 계기판과 HUD 열에는 기존 앱 출력만 보인다. BENCH 콘솔의 `[MOCK CHECK]`는 같은 Kit CID 화면에 그린 진단 문자열이다. 웹 에뮬레이터 기본 화면에는 이 주입기가 설치되지 않는다.

```sh
inject() {
  curl -fsS -X POST http://127.0.0.1:28087/signals -H 'Content-Type: application/json' \
    --data "{\"mode\":\"manual\",\"values\":{\"gearbox\":$1}}"
}
inject '{"open":true}'
sleep 1
inject '{"PT":{"dataDisplayGearboxSecure":{"dummy2":"S_MINUS_PROGRAMM","dummy4":"D"}},"MD":{"dataDisplayGearbox":{"displayProgramGearbox":1,"displayDriveLogicGearbox":"MOCK_A"}}}'
inject '{"button":"Freeze"}'
inject '{"MD":{"dataDisplayGearbox":{"displayProgramGearbox":2,"displayDriveLogicGearbox":"MOCK_B"},"controlDisplayMSystems":{"words":[1,"2"]}}}'
inject '{"button":"Freeze"}'
inject '{"MD":{"online":false}}'
inject '{"MD":{"online":true,"dataDisplayGearbox":{"displayProgramGearbox":"DUNKELSCHALTUNG","displayDriveLogicGearbox":"SIGNAL_UNGUELTIG"}}}'
inject '{"button":"History"}'
inject '{"button":"Clear"}'
inject '{"close":true}'
```

모의 DL 항목 MOCK_A/B는 전환 확인 전용이다. 카메라 시험과 실차 기록을 섞지 않는다. 드라이브 모드, 레이어 및 HUD는 기존 BENCH의 /drive를 별도로 사용한다. 같은 Powertrain payload를 다시 보내고 카운터와 history를 비교한다. 서비스 부재·등록 실패·지연 종료·버퍼 상한은 동일한 어댑터로 test_taro_gearbox.js에서 재현한다.
