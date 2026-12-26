# iDrive 7 Native RHMI 개발 카탈로그

MGU 메뉴·설정·짧은 상태는 차량 HMI가 그리는 목록과 설정 컨트롤로 구성한다. 사용자 정의 계측·그래프에만 Canvas를 사용한다. 계기판과 HUD는 별도 cluster-render 대상이다. 한 앱에서 동일 상태를 공유하고 화면별 에뮬레이터는 독립 실행한다.

[BASE README §§4.4, 6](../README.md) · [위젯 기술 문서](rhmi-widgets.md) · [에뮬레이터](emulator.md) · [빌더](../kit/tools/build.py#L94) · [Runtime](../kit/runtime/mgu.js#L301)

BASE 7790b96의 ID7 코드 기준이다. **지원**은 선언을 빌더가 변환한다는 의미다. **UNSUPPORTED**는 현재 BASE 선언 경로가 없다는 뜻이다. **UNKNOWN**은 해당 스킨의 표시·입력이나 속성을 확인하지 못한 경우다. SDK 클래스 존재, XML 생성, 에뮬레이터 동작, G02 표시 성공은 각각 별도로 기록한다. 소스 조사 후 §1과 §3의 JSON 예시와 표의 12개 선언을 기존 build_ui로 메모리에서 변환했다. 번역 credit은 비활성으로 두고 XML 구문과 widget 이름을 검사했다. 앱 빌드와 화면 실행은 NOT RUN이다.

## 1. 화면을 먼저 선택한다

다음은 앱의 `app.json`에 들어갈 부분 예제다. 표의 배열은 `items` 한 원소이고 JS는 `mgu.run`의 `start(ctx)` 안에서 `const { ui, settings } = ctx`를 꺼낸 뒤 쓰는 호출이다. 예제별 이름은 해당 화면에서만 사용한다.

```json
{
  "screens": [
    {"name":"MAIN","kind":"list","title":"Drive Mode","items":[
      ["text","MODE","—"],["button","DETAIL","Signal"]
    ]},
    {"name":"INFO","kind":"list","title":"Signal","items":[
      ["text","QUALITY","—"],["button","RETURN","Back"]
    ]}
  ]
}
```

```js
ui.onClick('DETAIL', () => ui.open('INFO'))
ui.onClick('RETURN', () => ui.close('INFO'))
ui.onVisible((name, shown) => {
    if (name === 'INFO' && shown) ui.text('QUALITY', '—')
})
```

위 예시는 페이지 이동용이다. 실제 데이터 페이지에서는 재진입 시 저장된 최신 유효 상태를 다시 표시한다. 내장 Back으로 충분하면 RETURN 행은 생략한다. [Doom 메뉴](../apps/doom/app.json#L37)와 [클릭 처리](../apps/doom/main.js#L99)가 BASE의 실사용 사례다. BASE apps/*/app.json의 일반 items 사용은 Doom의 text와 button에서 확인했다. 나머지 행의 근거는 빌더 매핑과 Runtime 또는 아래 참조 앱이다.

| app.json 화면 조각 | XML state widget / 그룹 | 용도와 동작 |
|---|---|---|
| `{"name":"MAIN","kind":"list","items":[["text","MODE","—"]]}` | LT_State_Regular_ContentHidden / List | 기본값. 한 줄 상태와 상세 페이지 |
| `{"name":"MAIN","kind":"menu","settings":true,"items":[["button","INFO","Info"]]}` | LT_State_Wide / List | 메뉴 행 뒤에 설정을 붙인다. 설정은 최상위 settings 배열에 선언 |
| `{"name":"SETTINGS","kind":"settings"}` | LT_State_Wide / List | 설정 전용. 별도 자동 생성 시 이 선언을 생략한다 |
| `{"name":"MAIN","kind":"canvas","buttons":[["RESET","Reset"]]}` | LT_State_Laptimer / List + Bar | 기본 MAIN_GFX와 선택적 버튼. 예: [G-Force](../apps/gforce/app.json) |

### XML과 JSON을 대조하는 법

[build_ui](../kit/tools/build.py#L208)는 같은 ID로 레이아웃과 모델을 연결한다. 설치용 `rhmiData/uiDescription/`과 패키지용 `uiDescriptions/ID7/`에서 application.xml과 uiDescription.json을 확인한다. 문자열 리소스는 빌더가 연결한다. 아래는 출력 일부의 개념 예시로 ID는 설명용이다.

```xml
<container id="1" type="state" widget="LT_State_Regular_ContentHidden">
  <layoutGroup id="4" name="List">
    <property id="3" value="1"/>
    <component id="2" type="label" widget="LT_Label_1Row">
      <property id="2" value="1"/>
      <property id="3" value="0"/>
    </component>
  </layoutGroup>
</container>
```

```json
{"schemaVersion":"1.3.0","containers":{"1":{"type":"state","name":"MAIN","components":{
  "2":{"type":"label","name":"MODE","properties":{"Visible":{"value":1,"type":"UInt"},"Focusable":{"value":0,"type":"UInt"}},"rows":[{"Text":{"value":"","type":"Text"}}]}
}}}}
```

- XML 루트는 application이다. XML은 container → layoutGroup → component와 widget, property를 정한다. JSON은 containers → components → name, properties, rows 및 cells를 연결한다. Runtime은 이름으로 검색한다. ID와 리소스 핸들은 빌더에 맡긴다.
- 일반 정적 문구는 rows[0].Text의 StringId, 빈 문구는 Text다. 동적 문구는 `ui.text(name, text, row, cell)`로 갱신한다. 행은 0부터 센다. `ui.cells(name, 0, {...})`는 여러 텍스트 셀을 쓴다. `ui.rows(name, n)`은 해당 SDK 객체의 setRowCount를 호출한다. 동적 행을 늘려도 스킨의 레이아웃 지원은 UNKNOWN이다.
- 속성 1 Enabled, 2 Visible, 3 Focusable, 9 ParentState. `ui.enabled('DETAIL', true)`, `ui.visible('MODE', true)`는 UInt로 쓴다. 아래 V/F는 빌더 기본값이다. —는 미선언이다. `ui.comp(name)`으로 SDK 객체를 찾을 수 있다. 등록되지 않은 이름은 로그를 확인한다. 아래 예시에서 INFO는 §1의 두 번째 state다. 항목별 공통 이동과 에뮬레이터 판정은 §4를 적용한다.

## 2. ID7 컴포넌트 카탈로그

List는 layoutGroup이다. 항목 하나마다 독립 component가 생성된다. 선택 가능한 일반 List Entry는 button이다. SDK의 ValueList는 별도 타입이다. 표에서 **버튼**은 HMI가 회전 포커스와 누름·터치를 처리하고 action을 보낸다는 의미다. **표시**는 자체 선택 콜백이 없는 행이다. 실제 터치 영역·포커스 순서·문자 잘림은 G02에서 UNKNOWN이다.

| 용도 | 최소 선언 | XML type / widget | V/F | JSON 모델과 Runtime 사용 | 입력·근거 |
|---|---|---|---|---|---|
| 이미지 | `["graphic", "GRAPHIC"]` | label / `LT_Label_1Graphic_Scalable` | 1/0 | `Graphic · ui.image('GRAPHIC', canvas) (앱이 만든 Canvas)` | 표시 |
| 계측 바 버튼 | `["BARBUTTON", "Info"]` | button / `LT_Button_1Row_Laptimer` | —/3 | `Text/StringId → ui.text('BARBUTTON', 'Comfort')` | canvas의 buttons 원소 · ui.onClick('BARBUTTON', () => ui.open('INFO')) |
| 그룹 제목 | `["header", "HEADER", "Mode"]` | label / `LT_Label_Header_1Row` | 1/0 | `Text/StringId → ui.text('HEADER', 'Comfort')` | 표시 |
| 상태 한 줄 | `["text", "TEXT", "Mode"]` | label / `LT_Label_1Row` | 1/0 | `Text/StringId → ui.text('TEXT', 'Comfort')` | 표시 |
| 긴 설명 3행 | `["text3", "TEXT3", "Mode"]` | label / `LT_Label_3Row_1TextDyn` | 1/0 | `Text/StringId → ui.text('TEXT3', 'Comfort')` | 표시 |
| 이동과 실행 | `["button", "BUTTON", "Mode"]` | button / `LT_Button_1Row` | 1/2 | `Text/StringId → ui.text('BUTTON', 'Comfort')` | 버튼 · ui.onClick('BUTTON', () => ui.open('INFO')) |
| 왼쪽 아이콘 버튼 | `["iconbutton", "ICONBUTTON", "Mode"]` | button / `LT_Button_1Row_1IconLeft` | 1/2 | `Text/StringId → ui.text('ICONBUTTON', 'Comfort')` | 버튼 · ui.onClick('ICONBUTTON', () => ui.open('INFO')) |
| 한 행 두 열 | `["twocol", "TWOCOL", "Mode"]` | button / `LT_Button_1Row_2Col7030_2Text` | 1/2 | `Text1stCol, Text2ndCol · ui.cells('TWOCOL', 0, {Text1stCol:'Mode',Text2ndCol:'—'})` | 버튼 · ui.onClick('TWOCOL', () => ui.open('INFO')) |
| 두 줄 버튼 | `["tworow", "TWOROW", "Mode"]` | button / `LT_Button_2Row_2Text` | 1/2 | `Text1stRow, Text2ndRow · ui.cells('TWOROW', 0, {Text1stRow:'Mode',Text2ndRow:'—'})` | 버튼 · ui.onClick('TWOROW', () => ui.open('INFO')) |
| 선택 상태 표시 | `["checkbox", "CHECKBOX", "Mode"]` | checkBox / `LT_CheckBox_1Row` | 1/2 | `Text, eParam_RowSelected · ui.checked('CHECKBOX', true)` | action · ui.onClick('CHECKBOX', () => ui.checked('CHECKBOX', true)) |
| 긴 문구 | `["scroll", "SCROLL", "Mode"]` | label / `LT_ScrollLabel_UnlimitedRow_TextDyn` | 1/1 | `Text/StringId → ui.text('SCROLL', 'Comfort')` | 스크롤 포커스 후보 · 노브 동작 UNKNOWN |
| 랩타임 전용 | `["laptimer", "LAPTIMER"]` | label / `LT_Label_Laptimer` | —/0 | `빈 행. 전용 셀·호출 UNKNOWN` | 표시 |

- 자동 제목은 `{"name":"MAIN","title":"Drive Mode"}`로 지정한다. Titlebar의 title, 이름 MAIN_TITLE, Text/StringId다. `ui.text('MAIN_TITLE','Drive Mode')`로 갱신할 수 있다. 제목은 표시 전용이다.
- 일반 버튼은 `ui.onClick('DETAIL', ev => ui.open('INFO'))`로 연결한다. SDK action에서 row, value, subType은 전달된 경우에만 읽는다. `ui.comp('DETAIL').on('focus', ev => ctx.log.info(String(ev.value)))`는 컴포넌트 포커스 예시다. 기본 버튼의 focus 통지 여부는 HU에서 확인한다. barbutton은 Focusable=3을 사용한다.
- iconbutton은 템플릿과 Text 초기화까지 확인했다. BASE가 일반 items의 네 번째 값으로 아이콘을 연결하는 경로는 UNSUPPORTED다. 아이콘 셀과 리소스 바인딩은 UNKNOWN이다. 로컬 x_call의 실제 아이콘 버튼은 별도 앱 사례다.
- tworow는 settings의 기타 타입에서 두 셀을 생성하지만 일반 items에서는 Text만 초기화한다. 두 행을 명시적으로 갱신하고 HU에서 확인한다. twocol은 70/30이므로 긴 문자열에는 잘림 검사가 필요하다.
- graphic은 RHMI label의 Graphic 셀이다. `ui.image`는 display.present를 거치며 RHMI 경로에서는 PNG를 등록해 Asset을 쓴다. `"kind":"canvas"`는 기존 Runtime의 커스텀 그리기 경로다. [G-Force의 이미지 갱신](../apps/gforce/main.js#L373)을 참고한다. 독자 계측에는 중립 배경과 한 가지 강조색을 쓰고 순정 로고·글꼴·스크린샷을 포장하지 않는다.

### 화면별 구현 근거와 검증 범위

- 일반 items의 제목과 상태를 구분한다. header는 본문 그룹용이고 title은 화면마다 자동 생성된다. text3는 한 Text 셀로 세 줄을 채운다. 긴 문구는 scroll의 실제 스크롤 여부를 확인한다.
- 표시 전용 label은 선택 동작을 연결하지 않는다. checked는 선택 그림만 바꾸므로 직접 checkbox의 초기 상태와 action 이후 값을 앱이 동기화한다. ID7의 checkbox는 [Runtime checked](../kit/runtime/mgu.js#L375)에서 Bool을 쓴다. SDK 행 이벤트와 앱 저장값이 동시에 값을 뒤집지 않도록 상태 원천을 한 곳에 둔다.
- [Doom](../apps/doom/app.json#L61)은 canvas Bar와 [버튼 처리](../apps/doom/main.js#L133)를 함께 쓴다. [Ambient Drive](#6-로컬-참조-앱-비교)는 checkbox와 text3, LocalSend는 header, text3, tworow의 참조 예다. 일반 iconbutton, twocol, scroll, laptimer의 BASE 앱별 사용 사례는 UNKNOWN이다.
- [차량 위젯 문서](rhmi-widgets.md)와 SDK의 Button, CheckBox, Label, DropDown 클래스를 읽어 이벤트를 확인한다. 포커스를 받을 수 있는 행은 노브로 이동하고 누름 또는 터치 후 action 경로를 검증한다. Back과 Home은 모든 행에서 §4의 state 경계를 따른다.

입력 가능한 행의 SDK action을 우선 사용한다. CheckBox와 DropDown은 SDK 내부에서도 상태를 갱신한다. [wireSettings](../kit/runtime/mgu.js#L668)는 선택 행의 인덱스를 읽고 저장값과 비교한다. List의 문자열을 직접 정렬하면 인덱스가 어긋나므로 options와 steps 순서를 유지한다.

## 3. 설정과 선택

[settings_items](../kit/tools/build.py#L250)와 [wireSettings](../kit/runtime/mgu.js#L649)가 함께 처리한다. [Doom](../apps/doom/app.json#L101)의 실제 메뉴 설정과 [Redline](../apps/redline/app.json)의 숫자·조건부 설정을 참고한다.

```json
{
  "screens":[{"name":"MAIN","kind":"menu","settings":true,"items":[]}],
  "settings":[
    {"key":"show","type":"bool","label":"Show mode","default":false},
    {"key":"format","type":"choice","label":"Format","options":[["short","Short"],["full","Full"]],"default":"short"},
    {"key":"size","type":"number","label":"Size","steps":[1,2,3],"default":2,"when":{"show":true}}
  ]
}
```

| 기능 | 생성 결과와 이벤트 | 사용 예 |
|---|---|---|
| bool | checkBox, Text와 eParam_RowSelected/Bool. action에서 cycle 후 갱신 | `settings.get('show')`, `settings.set('show', true, 'user')` |
| choice | dropDownMenu, widget 지정 없음. rows[].ItemText/Text, cells.HeaderText/Text와 SelectedItem/UInt | `settings.get('format')`. 선택한 options 쌍의 첫 원소가 저장된다 |
| number | 동일 dropDownMenu. steps 순서의 이산 선택. unit, labels, markDefault 지원 | `settings.set('size', 2, 'user')`. 연속 slider는 UNSUPPORTED |
| 기타 타입 | tworow에 Text1stRow, Text2ndRow. 임의 데이터 편집 지원 UNKNOWN | 표시 전용이면 별도 text 항목 사용 |

```js
settings.onChange(() => ui.visible('MODE', !!settings.get('show')))
```

위 콜백은 §3의 menu에 ["text","MODE","—"]를 추가한 경우에 사용한다. 초기 상태는 별도로 반영한다. 자동 설정 이름은 SET_와 대문자 키의 조합이다. `ui.selected('SET_FORMAT', 1)`은 표시 인덱스를 바꾼다. Runtime은 ev.row를 실제 options 또는 steps 값으로 바꾸고 settings.set으로 저장한다. 자동 연결 항목에 클릭을 중복 등록하면 두 번 토글될 수 있다. 저장 위치는 앱 데이터의 settings.json이다. hidden 항목은 생성에서 제외되고 when은 가시성을 제어한다.

최상위 settings에 값이 있고 어느 화면에도 settings:true가 없으면 빌더가 SETTINGS를 추가한다. 직접 같은 이름을 중복 선언하지 않는다. 설정 목록에 프로젝트 크레딧 행이 추가된다. 번역 크레딧은 해당 리소스가 있을 때만 추가된다. BTN_SETTINGS는 Runtime에서 먼저 그리기 기반 sheet를 시도하고 실패하면 SETTINGS를 연다. Native 설정을 항상 노출하려면 menu에 settings:true를 넣거나 별도 일반 버튼에서 생성된 SETTINGS를 연다.

<a id="cluster-position"></a>
### 타깃 좌표 설정 예시

[Drive Mode](../apps/taro_drive_mode/app.json)는 Cluster Settings와 HUD Settings를 분리한다. ID7 키는 clusterX, clusterY, hudX, hudY, hudThickness다. 정수 단위의 type:number와 steps로 선언하며 배열은 허용하는 숫자만 1px 간격으로 나열한다. 직접 정수 입력 위젯은 이 빌더에 없다. 저장값에 맞는 옵션이 선택되고 신규 설치는 default를 사용한다. 픽셀 단위로 조절하는 좌측 상단 좌표와 실제 허용 범위는 [개발 규칙](../AGENTS.md#drive-mode-rendering)을 참조한다.

[진입 화면](../apps/taro_drive_mode/menu.js)의 각 대상은 기존 Kit listSheet에 해당 number 설정만 넘긴다. 이 목록을 지원하지 않으면 ui.open('POSITION')으로 Native menu에 들어간다. 같은 공용 컨테이너에서 대상에 따라 SET_CLUSTERX, SET_CLUSTERY 또는 SET_HUDX, SET_HUDY, SET_HUDTHICKNESS와 해당 초기화 버튼만 노출한다. 두 Reset to Default는 각각 RESET_CLUSTER와 RESET_HUD로 연결된다. 직접 키패드를 작성하지 않는다. HUD는 560×280 가시 창의 상대 좌표를 메인 화면·목록·선택 옵션·초기화에 사용한다. 기본값은 hudX=56, hudY=228이다. UI에서 렌더러용 오프셋을 더하지 않는다. Runtime이 dropDownMenu의 action.row를 steps 인덱스로 해석하므로 앱이 같은 행을 두 번 저장하지 않는다.

BASE 브라우저에서 Kit 목록 선택과 저장·재시작을 시험한다. 네이티브 분기에는 생성 XML·컴포넌트와 HU stub의 action 검사가 필요하다. 차량의 위젯 스킨, 주행 중 가용성, 컨트롤러·터치 입력은 별도 검증한다. 숫자 직접 입력은 지원되는 upstream 계약과 빌더 동작을 확인한 경우에만 채택한다.

## 4. 이동·포커스와 검증

- ID7에서 첫 화면이 기본 부모다. 이후 화면은 parent 기본값 true로 첫 화면의 ID가 ParentState에 들어간다. parent:false는 생략한다. 문자열로 임의 부모를 지정하는 기능은 UNSUPPORTED다. `ui.open('INFO')`, `ui.close('INFO')`는 openState와 closeState를 호출한다. Back은 HMI의 부모 이동을 우선한다. Home 재정의 API는 UNKNOWN이다.
- `ui.onVisible((name, on) => ctx.log.info(name + ' ' + on))`으로 진입·이탈을 보고 `ui.isVisible('MAIN')`으로 확인한다. 화면을 덮는 팝업은 `ui.onFocus((name, on) => ctx.log.info(name + ' ' + on))`, `ui.hasFocus('MAIN')`로 구분한다. 앱을 떠나면 불필요한 구독과 갱신을 정리한다. 메뉴에서 컨트롤러 입력을 독점하지 않는다.
- [CID 웹 화면](../kit/emu/web/emu-app.js#L166)과 [HU stub](../kit/tools/hu-stub.js#L337)은 화면 스택·Back/Home·버튼 action을 모의 처리한다. menu의 일반 button과 canvas의 buttons는 HMI 패널에서 선택할 수 있다. list의 button도 stub 대상이지만 실제 목록 렌더링은 UNSUPPORTED다.
- title, header, text, text3, scroll, laptimer, graphic의 native 스킨과 iconbutton, twocol, tworow, checkbox, dropDownMenu의 실제 조작·배치는 에뮬레이터에서 UNSUPPORTED다. 설정 패널로 값을 바꿔 앱 반응을 확인한다. Canvas 프레임과 bar 입력은 별도로 점검한다. 에뮬레이터는 홈 위젯을 그리지 않는다.
- 앱 생성 후 BASE에서 `python3 kit/tools/build.py --preview-only <id>`로 XML/JSON과 이름, 행, 선택값을 확인하고 `node kit/tools/emu.js <id>`로 8077에서 이동·재진입·상태를 검사한다. G02에서 필요한 검증은 승인 후 정차 상태에서 노브, 터치, Back/Home, 경고 후 포커스, 한글, 긴 문구, 주야간 순으로 기록한다. 에뮬레이터의 대체 안내 화면은 Native UI 검증 사진으로 사용할 수 없다.

## 5. SDK와 BASE의 경계

[RHMI 기술 문서](rhmi-widgets.md)의 SDK 타입과 스킨 검증 표를 별도로 읽는다. 로컬 oap-sdk/source/src/rhmi의 RhmiApplication.js, RhmiConstants.js, components/types.js, rhmiBehaviorMixin.js와 각 클래스를 대조했다. 로컬 x_call/rhmiData/uiDescriptions/ID7의 application.xml과 uiDescription.json에서 LT_State_CallScreen, LT_Label_1Row_1IconLeft_Small, LT_Button_1Row_1IconLeft 및 preview 배치를 확인했다. 이 관찰은 해당 앱과 스킨에 한정된다.

다음 표의 BASE 신규 선언과 에뮬레이터 native 렌더링은 모두 **UNSUPPORTED**다. 해당 스킨의 배치, 셀 이름, 터치·Back 처리는 별도 근거가 없으면 **UNKNOWN**이다. 임의 app.json 키를 만들지 않는다.

| SDK 타입 또는 클래스 | 확인한 역할·API | 기존 BASE에서의 선택 |
|---|---|---|
| valueList, radioButton, selectionBar 및 하위 버튼·체크박스 | ValueList는 action의 row를 SelectedItem으로 갱신한 뒤 change를 전달 | 정적 목록은 items, 단일 선택은 choice |
| slider, progressBar | Slider의 setMinAndMaxValue, setNumberOfSteps, setStepValue, changed 이벤트. MinValue, MaxValue, NumberOfSteps, Value는 SInt | 단계 선택은 number. 진행 상태는 text |
| popUp, overlay, IcHudPopUp | PopUp은 stateFocus/stateVisible 처리. LocalSend의 예는 아래 참조 | 확인이 필요하면 일반 상세 state와 명시적 버튼. 시스템 경고 우선 |
| image, preview, previewMap, player, toolBar 및 하위 버튼·체크박스 | 독립 이미지·미리보기·플레이어·툴바 클래스 | graphic 또는 일반 페이지 버튼. canvas Bar와 toolBar는 별개 |
| dateRoll, timeRoll, editRoll, separator, bookmark | 날짜·시간·입력·구분·북마크 타입. BASE 전용 호출 예시 UNKNOWN | 검증된 텍스트·선택 행 안에서 설계 |

홈 화면은 별도 지원 경로다. [eDrive](../apps/edrive/app.json#L74)의 `"startWidget":{"name":"Mode","layout":"LT_Table_OnlineApps_DriveRecorderWidget","image":"BackgroundImage1"}`는 레이아웃 예시다. [build_start_widget](../kit/tools/build.py#L524)가 logical/startWidget과 Widget, SelectionName, SelectionIcon을 만든다. [Runtime](../kit/runtime/mgu.js#L522)에서 `if (ctx.widget) ctx.widget.onChange(() => ctx.log.info(String(ctx.widget.active())))`처럼 연결한다. G02의 레이아웃 지원과 실제 탭 동작은 UNKNOWN이다. Runtime은 onTap으로 기본 진입점을 이미 연결한다. 홈 화면에 별도 검증이 필요하다.

## 6. 로컬 참조 앱 비교

참조 루트는 `~/source/bmw-mgu/local-ref/`다. 로컬 Ambient Drive `9228c91`, LocalSend `b554e83`의 설계와 빌드 경로를 비교했다. 참조 코드와 보호 자산은 배포물에서 제외한다.

| 항목 | Ambient Drive | LocalSend |
|---|---|---|
| 화면 구조 | ambient-drive/apps/dorin_ambientdrive/app.json의 MAIN menu → COLORS list. 활성 체크와 모드별 색상 선택, preview, startWidget | mgu-localsend/apps/localsend/app.json의 MAIN player와 toolBar 탭, 수신·상태 popUp, 파일·장치·정보 하위 menu |
| 입력·포커스 | main.js의 onClick과 focus, onVisible, applicationStackChanged. 선택 항목 ID를 DefaultFocusComponent에 설정하고 COLORS를 연다 | ui_controller.js에서 탭 action과 슬롯 버튼을 연결한다. lib/views/settings.js는 언어를 순환하고 ui.open으로 하위 페이지를 연다 |
| 상태 갱신 | client 요청 응답을 받아 checked, enabled, visible, image로 갱신한다. native-focus.js와 native-swatches.js도 참조 | visible과 변경된 셀만 갱신하는 _setCells, ui.text, ui.cells 사용. 언어와 탭에 따라 표시 전환. SET_AUTO_ACCEPT는 onClick에서 onToggleAutoAccept를 호출한다 |
| 저장 | 앱의 settings 배열은 비어 있다. 별도 native/dorin-ambient/settings-store.js에서 임시 파일을 쓴 뒤 rename한다 | settings 배열은 비어 있다. 컨트롤러가 settings.get/set으로 autoOffSec와 language를 관리한다. 영속화는 참조 Kit 내부까지 UNKNOWN |
| 생성·빌드 | 자체 kit/tools/build.py가 colorpick, coloroption과 preview 속성을 XML/JSON에 추가하고 .mgu와 .tgz를 만든다 | scripts/build_app.py가 --app-root와 함께 vendor/mgu-kit 또는 MGU_KIT_DIR로 위임한다. 로컬 vendor 소스 미확인. scripts/build_all.js가 Go 도구와 SDK 제외 앱을 별도 .tgz로 패키징한다 |
| BASE 재사용 | checkbox, text3, 목록 → 상세 이동, 조건부 표시를 활용한다. 색상 선택은 일반 choice로 단순화 가능 | 일반 버튼, tworow, 언어·시간 choice, 설정 저장, 하위 state를 활용한다 |
| 확장 검토 대상 | LT_Button_ColorPick, 전용 radioButton, preview 연결과 기본 포커스 정책 | player, toolBarButton 아이콘 탭, popUp, separator, 참조 앱 전용 문자열 처리 |

두 앱의 사용자 정의 설정 행은 자동 dropDownMenu 사례와 구분한다. BASE의 일반 설정으로 해결되는 메뉴에는 기존 스키마를 사용한다. 전체 빌더나 별도 패키징 도구를 가져오지 않는다.

### 기존 BASE로 같은 동작을 구성하는 법

두 참조 프로젝트의 원본을 수정하지 않고 동작 단위로 비교한다. 현재 BASE에서는 화면을 명시적으로 열고, 설정 키로 선택을 기록하고, onVisible에서 다시 읽는 흐름을 우선한다.

| 참조 동작 | BASE 선언 조각 | start 안의 예시 |
|---|---|---|
| 활성 상태 토글 | `["checkbox","ENABLE","Enabled"]` | `ui.onClick('ENABLE', () => settings.set('show', !settings.get('show'), 'user'))`. 별도 show 키를 §3처럼 선언하고 초기화·변경 시 `ui.checked('ENABLE', !!settings.get('show'))`로 동기화한다. 자동 bool 행과 중복 표시하지 않는다 |
| 상세 페이지 진입 | `["button","MORE","Details"]` | `ui.onClick('MORE', () => ui.open('INFO'))` |
| 파일 또는 항목의 행별 갱신 | `["tworow","SLOT","Name"]` | `ui.cells('SLOT', 0, {Text1stRow:'Name',Text2ndRow:'—'})`와 `ui.visible('SLOT', true)`를 사용한다 |
| 확인 팝업 대체 | `{"name":"ASK","kind":"list","items":[["text","Q","Continue?"],["button","CANCEL","Cancel"]]}` | `ui.onClick('CANCEL', () => ui.close('ASK'))`. Back도 같은 취소 의미로 유지한다 |

실제 참조 위치는 Ambient Drive의 app.json, main.js, ui-schema.js, native-focus.js, native-swatches.js, kit/tools/build.py와 LocalSend의 app.json, ui_controller.js, lib/views/settings.js, lib/ui_helpers.js, scripts/build_app.py, scripts/build_all.js다. 참조 앱 자체의 widget 키를 사용하는 화면에는 해당 프로젝트의 XML/JSON 생성부가 필요하다. 현재 작업은 코드와 리소스 이식 없이 동작만 비교했다.

### 참조 화면을 읽는 순서

1. Ambient Drive에서 MAIN의 checkbox → 모드별 colorpick → COLORS의 coloroption을 추적한다. UI의 Illustration 셀 갱신, 활성 행과 포커스 변경을 분리한다. BASE에 없는 preview 속성과 coloroption은 UNKNOWN으로 둔다.
2. LocalSend에서는 MAIN_TOOLBAR → TB_SETTINGS → SET_LANGUAGE 또는 SET_AUTO_ACCEPT → 하위 state 순으로 추적한다. INCOMING_POPUP의 popupbutton과 STATUS_POPUP은 전용 선언이다. delegate 빌더가 비어 있어 현재 참조에서 실제 생성 XML과 아이콘 등록 계약은 UNKNOWN이다.
3. CID의 native 메뉴를 유지하며 [display.js](../kit/runtime/display.js)와 [canvas.js](../kit/runtime/canvas.js)는 필요한 도형에만 쓴다. 계기판과 HUD는 [프로토콜](../../idrive-apps/native/cluster-render/PROTOCOL.md)의 target과 가시 상태를 확인하고 [BENCH](../../apps/bench/server.js)를 한 번에 한 앱씩 사용한다. CID 포커스와 Home을 외부 레이어가 대신 처리하지 않는다.

## 7. 주행 모드 최소 페이지

```json
{"screens":[{"name":"MAIN","kind":"list","title":"Drive Mode","items":[["text","MODE","—"]]}]}
```

```js
let modeText = '—'
function updateMode(next) {
    if (next === modeText) return
    modeText = next
    if (ui.isVisible('MAIN')) ui.text('MODE', modeText)
}
ui.onVisible((page, shown) => {
    if (page === 'MAIN' && shown) ui.text('MODE', modeText)
})
ui.text('MODE', modeText)
```

이 조각의 updateMode 인수는 디코더가 검증을 마친 표시 문자열이다. 수신 콜백에서는 직접 enum을 문자열로 캐스팅하지 않는다.

[차량 신호 계약](INTERFACES.md#31-주행-모드-fes-읽기-근거)에 따라 읽기 전용 상태 한 개를 관리한다. MAIN의 제목에 Drive Mode를 두고 text 한 줄에 모드만 출력한다. 확인 전에는 —, 연결이 끊기면 연결 상태를 표시한다. 값이 바뀌거나 페이지가 다시 보일 때만 ui.text를 호출한다. 한글 길이와 한 줄 표시가 적합한지 확인한다. 속도계나 기어, M 프리셋을 추정하지 않는다. 추가 화면은 같은 상태로 cluster-render의 가용 대상과 레이어 수명을 각각 검증한다.

<a id="drive-mode-plan"></a>

### 7.1 TARO Drive Mode 개발 계획과 Sakura 비교

기준은 BASE `6b49cb3`와 [Sakura Cluster](../AGENTS.md)의 로컬 checkout `769fa09`이다. [FES 수신 비교와 합성 입력 결과](INTERFACES.md#sakura-drive-mode)를 적용한다. 여기서 확인한 출력 위치와 크기는 각 저장소의 설계 좌표다. 대상 G02의 실제 가시 영역은 UNKNOWN이다.

| 항목 | Sakura Drive Mode | BASE Redline | BASE Live Data |
|---|---|---|---|
| manifest와 진입점 | [drive_mode 0.1.1](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/apps/drive_mode/app.json#L124). MAIN canvas, BTN_SETTINGS, 선택 설정 두 개. shared 목록에 27개 JS를 지정한다. [mgu.run 시작부](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/apps/drive_mode/main.js#L83)가 HudApp을 먼저 생성하고 Page를 연결한다 | [Redline](../apps/redline/app.json#L150) MAIN canvas, 자체 HUD 설정과 렌더러 의존성. [시작 조건](../apps/redline/main.js#L135)가 자동 실행·HUD OFF·MAIN 비표시 조건에서 시작을 미룬다 | [Live Data](../apps/live_data/app.json#L191) MAIN canvas, 렌더러와 입력 서비스 의존성. [async start](../apps/live_data/main.js#L132)가 신호·페이지·위젯을 준비한다 |
| CID | [Page](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/apps/drive_mode/main.js#L30)는 1600×520 Canvas를 ctx.loop로 초당 4회 갱신한다. MAIN_GFX에 모드·보조 문구·계기판 스위치·진단 원시값을 그린다. 탭과 상태 변경 시 kick한다 | MAIN에서 ctx.loop의 15 Hz 계측 화면을 그린다. 모드는 계측 데이터와 HUD 정책에 사용한다 | [MAIN](../apps/live_data/main.js#L1937) 4 Hz. 신호 목록에서 주행 모드를 일반 계측 행으로 표시한다 |
| Cluster | [drivemode.json](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/apps/drive_mode/hud/layouts/drivemode.json)의 panel 1920×720. 모드 영역 x=260, y=196, w=1400, h=91. eDrive 영역 x=460, y=306, w=1000, 아래에 속도·기어. 검은 배경이 상단 660픽셀을 덮는다 | 이 앱의 주행 모드용 panel 출력은 확인되지 않았다 | 주행 모드용 panel 출력은 확인되지 않았다 |
| HUD | shared/hud.js는 HUD도 지원하지만 [Drive Mode 설정](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/apps/drive_mode/app.json#L171)은 panel만 선택한다. hudLayout은 이 앱에서 계기판 설정 키다 | [cluster_render_client](../apps/redline/cluster_render_client.js)로 hud의 overlay 레이어에 경로·신호·계측을 배치한다. FES 그룹은 표시 항목과 숨김 정책을 선택한다 | 전용 cluster-render 출력은 확인되지 않았다. 홈 위젯은 CID의 별도 경로다 |

Sakura의 BTN_SETTINGS는 Kit의 설정 진입점이다. CID에서 모드만 표시할 때는 §7의 native text를 값이 바뀔 때 갱신한다. 계기판 Off와 신호 구독 해제는 별도로 판단한다.

#### 렌더러 연결과 종료

1. Sakura는 hudLayout 기본값이 drivemode다. units는 us와 metric 중 선택한다. [shared/hud.js](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/shared/hud.js#L580)는 환경변수 HUD_CLUSTER_SOCKET → config.socketPath → 기본 경로 순으로 결정한다. manifest의 기본값은 `/dev/shm/cluster-render/render.sock`이다. 앱 ID로 ClusterRender 클라이언트를 생성하고 ready에서 레이어를 재구성한다. tick은 50 ms이며 수신 주기와 별개다. shareScreen과 FES 가용성은 별개다.
2. [클라이언트](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/shared/cluster_render_client.js#L133)는 연결 소실 시 대기 프레임을 지우고 250·500·1000·2000 ms 간격으로 재시도한다. 마지막 간격을 반복한다. 렌더러 재접속으로 FES 값의 유효성이 갱신되지는 않는다.
3. [Off와 재구성](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/shared/hud.js#L2002)은 연결이 준비되고 차량 상태 보호 조건이 허용하면 기존 레이어를 drop하고 off에서는 새 레이어를 만들지 않는다. 설정 Off 뒤에도 프로세스와 소켓이 남을 수 있다. shareScreen=false라서 Cluster Themes와의 양보 절차가 비활성이다. [CID 경고](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/apps/drive_mode/main.js#L41)는 cluster.json의 on과 7초 미만인 기록을 확인한다. 이 7초는 화면 충돌 안내용이다.
4. 앱은 process exit에서 [HudApp.stop](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/shared/hud.js#L1097)을 호출한다. tick·상태·테마·진단 타이머 정리, 차량 상태 감시 종료, client.close와 atlas 해제를 수행한다. close는 재시도 타이머와 소켓을 정리한다. 페이지 루프와 Car 전체 구독을 직접 닫는 처리는 확인하지 못했다. Runtime의 MainApp shutdown은 200 ms 후 프로세스를 종료한다. exit 이벤트는 비동기 정리의 완료를 보장하지 않는다.
5. Redline은 [HUD off](../apps/redline/hud.js#L1159)에서 레이어 정리, 리스너 제거, close를 수행한다. 연결 해제 시 다시 연결할 상태를 준비한다. Live Data는 동적 구독의 해제와 지연 완료 처리를 참고한다. FES 신호 끊김·CID 이탈·렌더러 단절을 서로 다른 사건으로 처리한다.

Sakura의 앱 설정과 프로세스 종료는 구별한다. CID 화면을 닫아도 계기판을 위해 HudApp은 실행을 계속할 수 있다. [Redline의 HUD 설정](../apps/redline/app.json)은 기본 off다. 두 Runtime의 공통 종료 지점은 [Sakura](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/kit/runtime/mgu.js#L505)와 [BASE](../kit/runtime/mgu.js#L736)의 app.on('shutdown')이다. TARO는 화면 수요가 사라질 때 정리를 시작하고 중복 종료 요청을 한 번만 처리한다.

종료 검증 시 CID의 onVisible과 앱의 shutdown을 각각 기록한다. 화면이 다시 열렸을 때 이전 구독 콜백이 새 표시를 덮지 않는지 확인한다. BENCH에서 가짜 렌더러를 사용한다면 재연결 전후 활성 레이어 수와 닫은 뒤 재연결 시도 횟수도 기록한다.

#### 빌드 호환성

[NOTICE](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/apps/drive_mode/NOTICE)는 MGU App Kit의 출처를 BASE의 공개 원본으로 명시한다. 앱 코드는 MIT, cluster_render_client.js는 MPL-2.0, Barlow 계열 글꼴은 OFL이다. 라이선스와 실제 복사 범위는 각 파일별로 검토한다. 이번 조사는 원본을 읽고 출력 동작만 대조했다.

- [Sakura Store 구성](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/mgu-repo.json)과 [빌더](https://github.com/romeoatoyandeveloper/sakura-cluster/blob/769fa09870f6951dafca00703d9f18a0f75d67ec/kit/tools/build.py#L441)는 저장소의 kit와 shared를 사용한다. shared 목록의 JS를 main.js 옆으로 배치하고 kit/runtime을 kit로 복사하며 hud 디렉터리를 pack으로 묶는다. 앱 main.js의 `require('./hud')`는 배치된 hud.js를 가리킨다. hud/에는 레이아웃·글꼴 데이터가 있다. .mgu와 .tgz는 해당 checkout의 산출물이다.
- [BASE 빌더](../kit/tools/build.py#L679)도 main.js를 app.js로 준비하고 앱 JS와 데이터 폴더, config를 취급한다. Sakura의 shared 복사 단계는 없다. 폴더만 옮기면 HudApp과 그 하위 의존성이 누락된다. 빌더, mgu.js, signals.js, car.js의 파일 해시도 다르다. manifest의 config, kit의 공통 함수, 공통 upstream만으로 호환을 판정하지 않는다. 같은 SHA로 고정된 Kit 버전은 UNKNOWN이다.
- BASE checkout의 Runtime과 빌더를 사용하고 Sakura의 kit·shared·bench·폰트·레이아웃을 가져오지 않는다. 차량용 renderer 의존성은 필요할 때 Store의 실제 capability와 requires 계약을 별도로 대조한다.

#### 최소 범위와 완료 조건

대상 앱 ID는 `taro_drive_mode`다. 실제 선언은 BASE [개발 지침](APP_DEVELOPMENT.md)에 맞춘다. CID 주행 화면에서 진단 도구와 계기판 스위치는 생략한다. 진단 이력은 모드 멤버의 길이와 개수를 제한한다. 화면 전체 교체와 충돌 경고 파일 의존은 제외한다.

1. **계약부터 확인한다.** 대상 HU 카탈로그에서 [신호 계약 §3.1](INTERFACES.md#sakura-drive-mode)의 getter와 notifier를 확인한다. FES 상태 필드 하나에 읽기와 알림만 선언한다. MDrive, 진단 조회, 속도, 기어, eDrive 추정과 차량 제어 권한은 첫 단계에서 제외한다.
2. **표시명과 모드 계열을 분리한다.** 한 상태에 원본 타입과 값, 모드와 변형, 출처, 품질, 갱신 시각을 둔다. 숫자 4·1·2·7과 표에 근거가 있는 문자열을 모의 입력으로 검증한다. SPORT와 SPORT+가 같은 색상이라도 텍스트는 갱신한다. ADAPTIVE와 COMFORT, FES와 M 엔진 설정을 구분한다. 알려진 조합만 허용하고 미확인 복합 이름과 지원 근거가 없는 값은 unknown으로 처리한다.
3. **기존 MAIN 한 줄부터 검증한다.** 앞의 list와 text 예시를 유지한다. 미수신·무효는 —, 확인한 연결 소실은 연결 상태로 표시한다. 중복 수신도 마지막 관측 시각은 갱신한다. 표시값·품질이 같으면 화면 쓰기는 생략한다. 갱신 주기가 확인되기 전까지 고정 6초 타이머는 보류한다.
4. **수명과 경합을 시험한다.** 화면에 진입하면 한 번 구독한다. 최초 조회 대기 중 알림, 누락 멤버, 미등록 코드, 장시간 동일 모드, 가용성 소실·회복, getter 실패를 각각 재현한다. 제공자 가용성이 미확인인 초기 상태와 명시적 단절을 분리한다. 화면 이탈·종료 때 세션을 무효화하고 구독 결과가 늦게 도착해도 shutdown한다. 같은 세션의 조회·알림은 공통 콜백이라 출처·순번이 없는 역전은 구별할 수 없다. 이전 세션 이벤트는 폐기하고 동일 세션 역전은 추적 가능한 시각·순번 근거를 확보할 때까지 미해결로 기록한다.
5. **BASE에서 통과한 뒤 화면을 확장한다.** fixture → BASE preview·빌드·권한 → CID 입력·Back/Home과 실제 Native 표시 순으로 기록한다. 요청된 경우에만 같은 상태로 독립 BENCH의 Cluster와 HUD를 차례로 확인한다. 대상의 크기·가시 영역·경고 우선권을 검증한 작은 투명 레이어만 사용한다. OFF·오류·연결 소실 시 자체 레이어를 해제하고 재접속 시에는 유효한 상태와 표시 권한을 다시 검사한다. 레이어와 재접속 타이머, 소켓, 구독이 남지 않는지 확인한다.
