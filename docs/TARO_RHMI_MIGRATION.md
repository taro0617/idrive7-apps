# TARO Drive Mode · ID7 일반 설정과 Developer Mode 화면 전환 구현

0.1.138은 오른쪽 미리보기와 드롭다운을 제외한 단일 RHMI 목록으로 시작한다. 이전 설계는 아래를 참조한다.

0.1.134에서 ROOT와 하위 5개 화면을 ID7 RHMI로 구현했다. [현재 사용법](../apps/taro_drive_mode/README.md)과 [검증 기록](../release/0.1.134.md)을 우선한다. ROOT의 Developer Mode에서 MAIN을 열며 ID7 ParentState로 복귀한다. 체크박스와 선택 목록은 기존 설정 저장소를 공유하고, 오른쪽 그림은 화면의 ContentPreview 한 개를 공유한다.

## 초기 검토 기록

대상은 G02의 HU_MGU ID7과 단일 taro_drive_mode 앱이다. 기준은 로컬 feature/drive-mode, HEAD f85536e3f1 및 0.1.130 작업본이다. 아래 화면명 중 ROOT는 제안이다. 이 문서는 설계 검토이며 앱에 적용된 기능이 아니다.

## 결론과 사용자 동선

**기존 Kit로 구현할 수 있다.** 첫 화면에 순정 RHMI 메뉴를 한 장 추가하고, 기존 MAIN을 첫 번째 canvas로 유지한다. 메뉴를 전환해도 같은 프로세스와 저장 설정을 사용한다. 화면을 바꿀 때 앱이나 렌더러 서비스를 재시작할 필요가 없다.

| 조작 | 권장 동작 |
|---|---|
| CID에서 TARO 선택 | ROOT에서 저장된 선택과 체크 상태를 표시 |
| Cluster Drive Mode | 체크박스로 ON/OFF |
| HUD Display Mode | OFF / ON / Normal 단일 선택 |
| M View Only, TBT Live 등 | 지원되는 개별 bool만 체크박스로 배치. HUD 상위 설정과의 관계를 표시 |
| Developer Mode | 버튼을 눌러 기존 MAIN으로 진입. 현재 앱의 화면 전체를 사용할 수 있게 한다 |
| MAIN에서 나가기 | 명시적 Exit to Settings로 MAIN을 닫고 ROOT로 복귀. 물리 Back은 ID7 부모 이동 검증 |
| Home, 다른 앱, 시스템 경고 | 순정 전환에 맡긴다. 화면이 사라졌다는 이유로 ROOT를 강제로 다시 열지 않는다 |

**Developer Mode 진입 버튼과 기존 developerMode 설정은 구별한다.** 전자는 화면 이동, 후자는 진단 메뉴 노출과 일부 관찰 정책에 쓰이는 저장값이다. 진입 버튼으로 기존 설정이나 signalCapture, RAW 기록을 자동 활성화하지 않는다. 기존 개발자 스위치가 켜져야 진단 메뉴가 보이는 정책을 유지한다. 기존 CHECK만 바로 열고 싶은 경우에는 별도의 동선 합의가 필요하다.

## 근거와 적용 범위

- [ID7 RHMI 위젯 자료](https://github.com/cauliflowermossgrape/idrive7-apps/blob/main/docs/rhmi-widgets.md) · [로컬 사본](rhmi-widgets.md). 컴포넌트 타입과 스킨의 위젯 이름은 서로 다르다. checkBox와 dropDownMenu가 정의돼 있어도 차량별 외형, 포커스, 입력 지원은 별도로 검증한다.
- [BMW Connected Analysis · RHMI Resources](https://bimmergestalt.github.io/BMWConnectedAnalysis/rhmi-resources/). 상태, 모델, 액션, 대상 상태 전환을 설명하는 휴대폰 Connected App 자료다. 구조 이해에만 사용한다. TARO는 HU 로컬 OAP 앱이므로 Kit의 생성기와 런타임으로 화면을 선언하고 제어한다. 별도 휴대폰 연결이나 RHMI 리소스 업로드를 설계에 추가하지 않는다.
- [기존 Native UI 가이드](NATIVE_UI.md) §3~5와 [앱 개발 규약](APP_DEVELOPMENT.md) §3~5를 따른다. [Doom 화면 선언](../apps/doom/app.json)은 menu와 설정, 앱 버튼을 한 화면에 두는 저장소 내 사례다. 실제 대상 차량에서의 TARO 전환 성공은 미확인이다.

### 기존 Kit가 처리하는 범위

| 항목 | 확인한 계약 | 설계에 미치는 영향 |
|---|---|---|
| 진입 화면 | [mgu.js](../kit/runtime/mgu.js#L976)는 screens 첫 항목을 엔트리로 매핑한다. [display.js](../kit/runtime/display.js#L122)는 첫 canvas를 자체 그리기 대상으로 선택한다. | ROOT를 먼저 두고 MAIN의 이름과 MAIN_GFX를 보존한다. 불필요한 시작 직후 화면 전환이 없다. |
| 설정 자동 생성 | [build.py](../kit/tools/build.py#L297)는 hidden을 건너뛰고 ID7 bool을 checkBox, choice와 number를 dropDownMenu로 생성한다. menu에서는 items 다음에 설정을 붙인다. | 체크박스는 직접 그릴 필요가 없다. 드롭다운은 고정 목록에서 한 값을 고르는 용도다. |
| 설정 동기화 | [wireSettings](../kit/runtime/mgu.js#L649)는 SET_ 이름에 초기값과 action을 연결한다. bool은 cycle, 선택은 ev.row를 원래 options 또는 steps 값에 대응시킨다. | 자동 연결된 행에 클릭을 이중 등록하지 않는다. 수동 checkbox는 checked로 표시하고 실제 저장값으로 다시 동기화한다. |
| Back 및 표시 | [빌더](../kit/tools/build.py#L357)는 ID7에서 후속 화면의 ParentState를 첫 화면으로 지정한다. parent:false는 부모를 생략한다. [UI API](../kit/runtime/mgu.js#L388)는 open, close, onVisible, onFocus를 제공한다. | 임의의 중첩 부모 지정은 기존 선언만으로 보장되지 않는다. Home과 Back을 같은 이벤트로 처리하지 않는다. |
| 자원 | [localize.py](../kit/tools/localize.py#L113)는 문자열 1,024개 제한을 검사한다. | 메뉴를 숨겨도 빌드 때 생성한 리소스는 남는다. 전체 보정값을 드롭다운으로 펼치지 않는다. |

## TARO 적용안

현재 [app.json](../apps/taro_drive_mode/app.json)의 순서는 MAIN(canvas), POSITION(menu, settings:true), GENERAL(canvas), CHECK(canvas)다. 설정 166개 중 46개는 hidden이 아니며 120개는 hidden이다. [menu.js](../apps/taro_drive_mode/menu.js#L183)는 MAIN 위에 Kit sheet를 먼저 열고, 불가능하면 POSITION과 GENERAL을 사용한다. [check.js](../apps/taro_drive_mode/check.js#L124)는 CHECK 닫기와 sheet 내부 이동을 별도로 처리한다.

### 1. 첫 화면은 작은 네이티브 목록으로 구성

- 권장 경로는 ROOT를 settings 자동 삽입이 없는 menu로 두고, 허용한 checkbox와 Developer Mode 버튼만 명시하는 것이다. HUD 같은 choice는 현재 값을 표시하는 button → 별도 순정 목록에서 한 항목 선택 → 목록 닫기로 구현 가능하다. 이는 단일 선택 목록이다. 실제 펼침형 컨트롤이 필수이면 아래 경로를 선택한다.
- **실제 드롭다운이 필요한 경우** ROOT를 유일한 settings:true 메뉴로 두고 일반 설정만 자동 생성 대상으로 남긴다. 기존 POSITION과 중복 생성하면 SET_ 이름과 콜백이 충돌할 수 있다. 현재 Kit는 settings:true에서 특정 그룹만 골라 생성하지 않는다. 또한 직접 items에 dropDownMenu 이름만 추가해도 옵션 행과 SelectedItem이 자동 생성되지 않는다.
- 드롭다운 경로는 개발자용 필드를 app.json에서 숨기기 전에 기존 sheet 필터, POSITION 대체 경로, 초기 저장값 및 조건부 표시를 먼저 검증해야 한다. [menu.js](../apps/taro_drive_mode/menu.js#L68)는 hidden 항목을 제외하고 POSITION 진입 시 행 가시성을 조작한다. [main.js](../apps/taro_drive_mode/main.js#L37)는 sheetSteps를 steps로 확장한다. 빌드 시 선택 행 수와 실행 중 값 배열이 일치하는 항목만 자동 드롭다운에 포함한다.
- 기본 ON/OFF부터 보여야 한다면 items가 자동 설정보다 먼저 생성되는 순서에 주의한다. Developer Mode를 맨 아래에 두려면 수동 행 또는 별도 메뉴가 적합하다. 현재 Kit를 수정하기 전에 이 두 경로를 먼저 검증한다.

### 2. 설정값과 액션은 공유

- cluster는 bool이다. hud는 false, true, 'basic'을 각각 OFF, ON, Normal로 표시한다. 문자열을 불리언으로 변환하면 Normal이 유실된다. 별도 HUD 마스터 저장 키를 추가하지 않는다.
- 기존 ctx.settings를 단일 저장소로 사용한다. 변경 시 [앱의 기존 처리](../apps/taro_drive_mode/main.js#L585)를 거쳐 최종 저장된 값으로 양쪽 UI를 갱신한다. 수동 행은 최초 진입, 설정 변경, 복귀 시 다시 읽는다. sheet가 떠 있는 동안 자동 refresh가 생략될 수 있으므로 복귀 검증이 필요하다.
- UI의 표시 여부와 기능 활성화를 구분한다. 배기 제어, Reset, Preview 등 별도 동작은 단순 저장 체크박스로 치환하지 않는다. Debug 화면 진입만으로 차량 구독이나 제어를 추가하지 않는다.

### 3. Developer Mode 진입과 복귀

1. [main.js](../apps/taro_drive_mode/main.js#L880)의 background, start 생명주기를 유지한다. 메뉴 클릭 핸들러는 최초 한 번 등록하고 중복 진입을 막는다. 기존 MAIN의 loop, target, CHECK, Settings 처리는 재사용한다.
2. ROOT에서 Developer Mode를 누르면 MAIN을 연다. 기존 canvas의 설정 sheet 위에서 Back은 먼저 sheet를 닫는다. CHECK 내부 상세 화면은 기존 상위 단계로 돌아간다. MAIN 최상위에서 Exit to Settings를 누르면 MAIN을 닫는다.
3. **주의할 예외:** ROOT가 첫 화면이면 GENERAL, CHECK, POSITION의 기본 부모도 ROOT가 된다. 기존 MAIN으로의 단계별 복귀가 필요한 경우 앱 내부 Back 동작을 따로 검증한다. 물리 Back이 항상 직전 화면으로 간다고 가정하지 않는다. parent:false만으로 원하는 복귀가 보장되지 않는다.
4. ROOT가 다시 보이면 설정값과 선택 행을 동기화한다. MAIN이 가려질 때 [Kit 표시 관리](../kit/runtime/display.js#L122)가 sheet와 입력 소유권을 해제하는지 확인한다. 보이지 않는 canvas가 노브와 터치를 받거나 화면을 덮으면 전환 실패다. CID 이탈만으로 HUD·Cluster 출력 소유권을 해제하지 않는다.

## 구현 전 결정 및 검증 순서

**우선 확인할 결정은 실제 드롭다운이 필수인지다.** 기존 보정 화면과 POSITION을 온전히 유지하는 것이 우선이면 수동 체크박스와 별도 선택 목록이 변경 범위가 작다. 한 화면에서 펼치는 드롭다운이 필수이면 settings 자동 생성 대상과 POSITION의 역할 조정이 먼저다.

| 단계 | 검증 항목 | 현재 상태 |
|---|---|---|
| 정적 조사 | 두 외부 문서, Kit 빌더·런타임, 현재 화면과 저장 키 대조 | 확인 |
| Kit 빌드 | 중복 SET_ 및 누락 컴포넌트, 첫 상태, ParentState, 선택 인덱스, 문자열 예산과 버전 점검 | 미실시 |
| CID 에뮬레이터 | 최초 진입, 체크 1회당 1회 변경, 세 가지 HUD 값, 기존 저장값 복원, 연속 진입·종료, Back/Home, sheet 및 소프트웨어 경로 | 미실시 |
| 정차 실차 G02 | 노브·터치, 선택 취소, 포커스 복원, 스킨과 글자 잘림, 경고 후 복귀, 앱 재실행, 순정 안내와 HUD·계기판 출력 유지 | 미실시 |

이번 조사는 문서만 추가했다. 앱 코드, 공용 Kit, 사용자 설정, 패키지 및 차량 동작 변경은 범위 밖이다.
