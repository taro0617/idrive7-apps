# Passenger Seat · taro_passenger_seat 0.1.8

ID7 조수석 전용 독립 앱. MAIN의 왼쪽 목록과 오른쪽 설명 이미지 ContentPreview를 사용한다. 앱 아이콘은 assets/taro_passenger_seat_icon.png를 icon.png로 복사해 사용한다. 화면 제목·라벨·행별 미리보기 바인딩은 app.json에서 관리한다. 각 행의 preview는 assets/ 기준 PNG 파일명이다. ID7에서 초점 이동만으로 이미지를 바꾸며 버튼 동작은 클릭으로만 실행한다.

## 조작

- Gentleman: 전후·높이·등받이 6개 수동 조절. 같은 행을 다시 눌러 수동 모터를 정지한다. 수동 조정의 기존 시간 제한, 화면 이탈 및 주행 판정은 유지한다.
- MEMORY: 수동 조절과 동일한 Kit 주행 판정을 사용한다. 빈 Memory 1/2를 누르면 현재 조수석 위치를 저장한다. 저장된 번호는 등받이 → 전후 → 높이 순서로 복원한다. 이동 중 같은 번호를 다시 누르면 중단한다.
- Save to memory를 누르고 10초 안에 번호를 선택하면 해당 슬롯을 덮어쓴다. Cancel 또는 화면 이탈로 선택을 취소한다. 앱 데이터 폴더의 memory.json에 두 슬롯을 보관한다. 순정 메모리와 독립적이며 0.1.0 앱 저장값도 읽는다.
- 위치 응답 소실, 주행 감지, 화면 이탈, 정지 응답 실패 시 복원을 중단한다. 조수석 주변에 사람과 장애물이 없는 상태에서 사용한다.

## 근거와 확인

6개 수동 행과 조작 순서는 사용자 제공 Gentleman 2.1.0 동작 분석을 참고했다. 참고 앱 원본 번들과 순정 시트 그래픽을 포함하지 않는다. [제어 분석](../../docs/EXHAUST_FLAP_AND_GENTLEMAN.md) · [신호 계약](../../docs/INTERFACES.md) · [변경 기록](../../release/0.1.7.md)

```sh
python3 kit/tools/build.py taro_passenger_seat
node kit/tools/test_taro_passenger_seat.js
```

Kit HU stub과 가상 진단 모듈로 확인했다. 실차 조수석 이동 방향, 정지, 위치 오차, 우측 이미지는 미검증이다.
