# TARO HUD TBT 모듈과 검증 범위

## 적용 범위

0.1.83은 저장한 Draft 02의 P단 Mock을 앱 HUD에 표시한다. 기존 Guidance와 기어 상태는 표시 허용과 해제에 사용한다. 실제 차량의 회전·거리·차로·도로명 디코딩과 주행 중 자체 안내는 아직 연결하지 않았다. 기존 디자인 Bench는 독립 실행한다. 실차 입력을 확장할 때는 [안내 데이터 계약](HUD_NAVIGATION.md)을 먼저 확인한다.

## 의존 관계

아래 파일은 `apps/taro_drive_mode/`에 있다. 위에서 아래로 데이터가 전달된다. 신호 수신기에서 HUD 전송을 직접 호출하지 않는다.

| 모듈 | 책임과 입력 → 출력 |
|---|---|
| 기존 features.js, main.js | 기존 신호 공유, HUD 허용·P·경로 전환·세션 종료 판단. 별도 내비 구독 없음 |
| tbt_source.js | loadFixture는 Kit pack에서 프리셋과 아트 수신. decodeSample은 로컬 샘플의 현재·다음 안내, 두 차로, 거리, 문구 추출 |
| tbt_state.js | GuidanceState가 세션 ID와 세대 번호, 최신 샘플 하나를 보유. 종료 후 과거 세대의 입력은 거부 |
| tbt_policy.js | 상태와 설정에서 표시할 블록, 픽셀 키, 합성 위치와 투명도 산출. 저장된 좌·우회전만 지원 |
| tbt_clock.js | 업로드 시각과 현재 거리로 변경 요청을 한 개로 모음. 렌더러와 무관한 일회성 예약 |
| tbt_preview.js | P단 세션 조립, 방향 이미지 크기 맞춤, 블록별 그리기 선택, 이전 프레임 재사용 |
| tbt_text.js, tbt_lanes.js | 거리·도로명 마스크와 차로 타일 그리기. laneWindow가 추천 차선을 중심으로 생략칸 결정 |
| tbt_cache.js | 블록별 최신 타일 한 개와 바이트 한도 관리 |
| tbt_composite.js | 잘림과 투명도를 반영해 투명 RGBA 한 장 합성 |
| tbt_output.js | 가시 영역 원점 변환, 기존 ImageLayers.show로 hud_box에 송신 |
| hud.js | HUD 연결·종료, Preview 예약 취소와 리소스 반환. main.js의 HUD 모드와 기존 슬롯 정책 적용 |
| menu.js, app.json, calibration.js | Kit 설정 저장, 전용 시트에서만 숫자 범위 전개. 기존 HUD 좌표 자동 보정 대상에서 제외 |

### 변경 감지

- 현재턴과 다음턴은 각각 방향과 박스 크기를 키로 쓴다. 거리 두 개는 표시 숫자·단위·글꼴·굵기·회색 여부·글자 크기·박스 크기를 사용한다. 같은 표시 거리로 양자화되면 다시 그리지 않는다.
- 차로는 각 행의 방향·구분선·추천 상태·색상·알파·노출 개수·상한·크기로 판정한다. 2단이 보일 때만 1단 윗줄을 그린다. 생략칸도 최대 칸 수에 포함한다.
- 도로명은 NFC 정규화와 길이 제한 후의 문자열, 크기와 굵기가 같으면 타일을 재사용한다. 위치와 전체 투명도만 바뀌면 합성만 갱신한다. 숨긴 블록의 타일은 해제한다.
- 100m 이하 200ms, 300m 이하 300ms, 나머지 400ms. 첫 화면은 즉시 표시하고, 변경이 있을 때만 타이머 하나를 예약한다. 전체 표시 키가 같으면 이전 버퍼를 반환하고 전송도 생략한다.
- 경로 활성·종료 등 기존 경로 상태 변경, P 해제, HUD OFF, 앱 종료 시 Preview를 취소한다. Clock.stop은 대기 중인 콜백을 무효화하고 장면 정리는 다음턴과 차로를 포함한 샘플, 블록과 최종 프레임을 해제한다. 새 세션은 새 세대 번호로 시작한다. 실제 경로 재탐색 ID의 검출은 별도 실차 입력 검증 대상이다.

### HUD 소유권과 정차 확인

HUD Settings → HUD Display Mode를 ON으로 두고 P에서 TBT Mock Preview (P)를 켠다. TBT Layout (P)에서 각 항목을 수정한다. 거리와 한글 굵기는 HUD Settings의 TBT 그룹에서 선택한다. 위치 문구 샘플은 Korean Sample Text로 전환한다. Reset TBT Layout은 전용 시트의 값만 복원한다.

HUD Display Mode OFF는 TARO HUD 전체를 해제한다. 다시 켜도 Mock은 직접 활성화해야 한다. 앱은 순정 안내를 시작시키지 않는다. 순정 카드 재표시는 BMW의 남은 경로와 다른 HUD 사용자의 점유에 달려 있다. 기존 hud_box 하나에 yield를 사용하며 별도 hold, 전용 채널 또는 신규 모드 요청이 없다.

### 좌표와 리소스

- 가시 영역 (120,100) 기준 저장 박스 (230,80,330,170). 전송 위치 (350,180). 내부 좌표는 박스 상대값이다. Location X는 우측 끝이다. 차로 Center X가 켜졌을 때 X는 중앙 기준 이동량이다. 저장 원본의 1단 Y 149 + 높이 23 중 마지막 2px은 박스에서 잘린다. 끝까지 보려면 Y 147로 보정한다.
- 블록 캐시 512 KiB, 최종 330×170 RGBA 224,400 B. 고정 화살표 두 장은 127,008 B, 차로 마스크 14개는 최대 57,344 B다. Kit 팩 인덱스와 JS 객체, 임시 합성 버퍼, 렌더러 복사본은 별도다.
- Kit 한글 베이커 한도 1024×3072, 공용 폰트 공간 1024×4096 두 열, 분할 높이 최대 512행이다. TBT는 새 GPU 글리프 아틀라스 없이 CPU에서 알파 마스크를 읽는다. binary.js가 Kit 인덱스에 따라 필요한 256코드 단위 페이지만 읽고 파일을 닫는다. 디코딩한 페이지 최대 6개, 이 빌드에서 상위 6페이지 합계 최대 1,745,382 B. 한글 굵기 교체 시 이전 한글 페이지와 글자 타일 참조를 해제한다. 힙 회수 시점은 런타임이 결정한다.
- kit/tools/prepare_taro_text.py의 입력은 D-DIN-PRO Normal 디렉터리와 Noto Sans KR 가변 TTF다. Light/Regular/Medium 및 Regular/Medium/Bold 마스크와 출처 해시는 tbt/faces.json과 각 가중치 JSON에 저장한다. 두 OFL 문서를 함께 유지한다. 한글 구현은 Redline의 글자 폭 제한과 축소 방식을 참고했다. 글꼴 원본은 [Noto Sans KR](https://github.com/google/fonts/tree/main/ofl/notosanskr)과 로컬 D-DIN-PRO다.
- kit/tools/prepare_taro_mock.py는 preview.json 폴더와 Draft 02 폴더를 차례로 받아 Mock 화살표와 차로 마스크를 만든다. 앱에는 차량 사진이 들어가지 않는다. 기존 Kit 빌드에서는 준비된 tbt/를 패킹한다.
