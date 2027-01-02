# M Setup · taro_m_drive_setup 0.1.1

ID7 MGU CID 전용 독립 앱. Kit Canvas 한 장에 터치와 iDrive 컨트롤러로 선택하는 세 화면을 그린다. 앱 실행과 탭 이동, Refresh는 변경 요청을 보내지 않는다. 별도 저장 설정과 자동 전환은 없다.

- **Drive Mode** · ECO PRO / ECO INDIVIDUAL / COMFORT / SPORT / SPORT PLUS / SPORT INDIVIDUAL. 누를 때마다 FES에 해당 모드를 한 번 요청한다. 시동 기본 모드 설정은 변경하지 않는다.
- **Sport Individual** · Engine 3개, Steering 2개, Suspension 2개. SPORT용 설정 상태를 표시하고 조절한다. 설정 화면 진입이나 설정 변경 자체로 SPORT 모드를 별도 요청하지 않는다. 엔진 1/2/3과 조향·수직 감쇠 1/2는 차량 사양에 따른 실제 메뉴 이름 및 장착 여부 확인이 필요하다.
- **Drivelogic** · D1~3 / S1~3. 기어 위치 D와 프로그램을 함께 확인한 행에서만 단계 버튼이 동작한다. D/S 전환 명령이나 M1/M2 프리셋 쓰기는 없다. 실제 M은 M으로 따로 표시한다. DL은 기어박스 표시, M control은 별개의 M 제어 표시다. 3단의 표시 코드와 요청 코드는 각각 3과 4다.

파란색은 수신값, `--`는 미수신 또는 해당 선택지에 대응하는 값이 없다는 뜻이다. 하단 Sending → Accepted는 요청 경로의 응답이다. Target observed는 요청 후 같은 목표값을 읽거나 수신했다는 의미다. No matching value는 4초 안에 대응값을 관측하지 못했다는 의미다. 현재값을 다시 누른 경우에도 동일값이 올 수 있다. 실제 변경은 순정 표시와 대조한다.

Refresh는 Getter가 있는 FES 3개와 M 제어 표시 1개를 조회한다. 기어 위치와 표시 단계는 이벤트 전용이라 새 알림이 필요하다. RAW 대조는 기존 M Drive 앱에서 [Gearbox Signal Capture와 RAW 기록](../taro_drive_mode/USB_DEBUG.md)을 사용한다. FES 전략·동역학과 MD 표시 필드의 차량 수신값을 확인할 수 있다. Setter 응답은 Setup 하단에서 확인한다. 이 앱은 별도 로그 파일을 생성하지 않는다.

## 빌드 및 검증

저장소 루트에서 기존 Kit와 로컬 SDK를 사용한다.

```sh
python3 kit/tools/build.py taro_m_drive_setup
node kit/tools/test_taro_m_drive_setup.js
node kit/tools/emu.js taro_m_drive_setup
```

[모드 변경 근거](../../docs/AUTO_DRIVE_MODE_AND_BUTTONS.md) · [인터페이스 계약](../../docs/INTERFACES.md#taro_m_drive_setup) · 사용자 제공 TARO_MDrive_Drivelogic_Research_20261230.md §3~4. Auto Drive Mode 기본판(84e916a041980b3acdd48bbc93367dc61dba54cd)의 view.js와 main.js에서 수동 요청 구조와 시간 제한을 대조했다. 외부 앱 소스나 리소스를 복제하지 않았다.

로컬 빌드, 카탈로그·권한 검사, Kit 모의 테스트 8건과 CID 에뮬레이터 렌더링 및 입력 확인. 주행 모드는 참조 앱과 대조했다. 세부 설정과 단계는 카탈로그 기반 시험 요청이다. 실제 서비스 제공·권한·목표값 해석·다른 설정 보존·변속 결과는 미검증이다. 정차 후 순정 메뉴에서 기존 값을 기록하고 한 번에 한 항목씩 확인한다. 실제 D/S 프로그램 변경은 순정 조작에 따른다.
