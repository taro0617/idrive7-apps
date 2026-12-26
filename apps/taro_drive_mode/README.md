# Drive Mode 0.1.0

`taro_drive_mode`는 iDrive 7의 읽기 전용 주행 모드 앱이다. 최초 설정은 둘 다 OFF다.

| MAIN 체크박스 | 출력 |
|---|---|
| HUD 드라이브 모드 | `hud`에 현재 모드 한 줄 |
| 계기판 드라이브 모드 | `panel`에 현재 모드 한 줄 |

Runtime이 체크박스 두 개를 저장한다. 앱을 다시 시작하면 설정만 복구하고 새 FES 입력을 기다린다. CID의 Back/Home은 설정을 바꾸지 않는다. MainApp의 자동 시작과 백그라운드 실행이 허용되어야 화면을 닫은 상태에서도 동작한다. 앱 종료 및 Stop all은 두 표시를 정리한다. 렌더러는 별도 서비스이며 이 앱은 설치·재시작·차량 제어를 수행하지 않는다.

## 데이터

`de.bmw.infotainment.drivingexcitement.FES.statusFESVehicleDynamicSwitchHMI.actualValueModeDrivingExperience`

[신호 계약](../../docs/INTERFACES.md#sakura-drive-mode)과 [앱 권한](app.json)을 참조한다. 인스턴스 1의 FES 필드 하나만 `rs`로 구독한다. Kit의 초기 조회와 변경 통지를 두 화면이 공유한다. 모드 판정에 기어, 패들, M Setup, M1/M2, 진단 조회, 모의 대체값을 사용하지 않는다.

- [mode.js](mode.js)는 BENCH shared/hud.js의 DRIVE_MODE_NAMES에 있는 20개 코드와 원문 이름, 정수 문자열 및 확인된 일반 표기를 처리한다. raw, code, name, 표시 문구, 품질을 구분한다. 예를 들어 1은 SPORT, 2는 SPORT+, 3은 SPORT INDIVIDUAL, 4는 COMFORT, 7은 ECO PRO, 9는 ECO PRO INDIVIDUAL, 10은 ADAPTIVE다. 미지원 값을 SPORT나 COMFORT로 추론하지 않는다.
- 두 출력이 꺼지면 구독과 자체 연결을 모두 해제한다. 한쪽만 켜도 같은 구독을 계속 사용하며, 나중에 켠 화면은 유효한 현재 값을 즉시 받는다. 같은 표시명이 반복되면 이미지 전송을 생략한다.
- 최초 미수신·형식 오류·미등록 값·서비스 단절은 빈 출력이다. Runtime이 제공하는 서비스 가용성만 250 ms마다 로컬에서 확인한다. 차량 폴링은 하지 않는다. 변경이 없으면 신호가 조용할 수 있어 경과 시간만으로 정상 모드를 지우지 않는다. 가용성 통지 없이 멈춘 송신자는 판별이 어렵다. 알림·초기 조회에 순번이 없으면 같은 구독 내의 수신 역전도 확정할 수 없다.
- 제조사 G02 카탈로그와 실차 원본 샘플은 미확보다. enum은 공개 코드와 로컬 fixture 근거다. 실제 노티파이어 조건, 무효 코드와 주기는 정차 검증 대상이다.

## 표시와 우선권

[widget.js](widget.js)는 두 target에 각각 연결하고 알려진 뷰포트에서만 Kit 글꼴을 투명 RGBA로 그린다. 전환 때 자체 image 한 개만 갱신한다. 무효값, OFF, 종료 시 자체 레이어 참조와 연결을 정리한다. 연결이 끊기면 기존 ref를 폐기하고 새 hello에서 크기를 다시 확인한다. FES 재연결은 새 신호를 기다린다.

- HUD의 800×480과 panel의 1920×720은 BENCH의 ID7 기준이다. BENCH의 hello는 타깃 이름만 제공한다. 실차에서는 예고된 크기와 일치해야 출력한다.
- 작은 ambient 레이어에 투명 배경을 유지한다. exclusive·contend·guide_hold를 요청하지 않고 yield를 켠다. 경고, 순정 팝업, 안내 및 OEM 표시와의 우선순위는 차량 서비스와 실제 레이아웃에 의존한다. 실차에서 가시 영역과 경고·내비게이션 겹침을 확인하기 전에는 사용 승인을 판단할 수 없다.
- [렌더러 계약](../../../idrive-apps/native/cluster-render/README.md#L142)에 따르면 ID7 panel을 표시하면 순정 미디어 위젯이 잠시 사라질 수 있다. [대체 scene ID](../../../idrive-apps/native/cluster-render/README.md#L189)가 HUD와 같으면 두 타깃을 동시에 표시할 수 없다. 설정은 각각 유지하며 별도 테마·순정 레이어를 숨기는 명령을 보내지 않는다.

### 렌더러 전제 조건

별도로 제공되는 cluster-render의 프로토콜 v1 및 타깃별 image 레이어 지원이 필요하다. 로컬 CLUSTER 참조 버전은 0.11.0이다. 해당 버전은 최소 지원 버전으로 확정되지 않았다. 차종별 실측과 Store 의존성 대조를 거쳐야 한다. 오류가 나면 자체 표시를 숨기고 다른 앱의 레이어를 직접 제어하지 않는다.

## 개발자 확인

BASE 루트에서 로컬로 실행한다. installable 로컬 빌드는 보유 SDK가 있어야 한다.

```sh
python3 kit/tools/build.py --preview-only taro_drive_mode
python3 kit/tools/build.py taro_drive_mode
node kit/tools/test_taro_drive_mode.js
node kit/tools/emu.js taro_drive_mode --port 18077
```

CID의 Native RHMI 목록은 웹 에뮬레이터에서 실제 스킨이 그려지지 않는다. HMI 이벤트와 설정 저장, 생성된 ID7 XML을 대조한다. BENCH는 [독립 실행 지침](../../docs/APP_DEVELOPMENT.md)에 따라 타깃별로 앱 전용 staging을 준비하고 `node bench/server.js taro_drive_mode`로 시작한다. BENCH의 view 선택에만 임시 manifest의 config.target을 hud 또는 panel로 지정한다. 제품 manifest는 두 설정을 독립적으로 처리한다.

## 근거와 라이선스

- BASE 6b49cb3. kit/tools/build.py, kit/runtime/mgu.js·signals.js·canvas.js를 그대로 사용한다. 기존 Kit가 제공하는 글꼴과 앱 직접 제작 아이콘을 사용한다.
- BENCH bfecc14. shared/hud.js의 enum과 shared/visible.js의 가시성 모의 기준을 참고했다. Redline 및 Live Data의 분류 차이는 [인터페이스 문서](../../docs/INTERFACES.md#sakura-drive-mode)에 기록했다.
- CLUSTER의 Node 8 클라이언트를 원본 그대로 포함한다. 출처·고정 SHA·권리자 표기는 [NOTICE](NOTICE), 클라이언트 라이선스는 [LICENSE](LICENSE)에 있다. 서비스와 차량 자료는 소스에 포함하지 않는다.

[로컬 검증 기록](VALIDATION.md)
