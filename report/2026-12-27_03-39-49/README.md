# taro_drive_mode 0.1.6 · 정차 진단 준비 결과

**로컬 소프트웨어 시험 PASS / G02의 생성 인터페이스·ACL·실수신·DL 매핑 미검증.** 설치, 코딩, ECU 쓰기, Git push, Store 게시를 실행하지 않았다. 아래 화면은 BASE Kit의 실제 Canvas 결과에 모의 알림을 넣어 만든 예다. 실제 촬영 화면과 구별해야 한다.

[사용법과 사진 기록지](../../apps/taro_drive_mode/CHECK.md) · [애플리케이션 구독 선언](../../apps/taro_drive_mode/app.json) · [빌드 체크섬](SHA256SUMS)

## 화면별 관찰

| 영역 | 결과 | 증거 |
|---|---|---|
| MGU 메인 | PASS | [변경 전](../2026-12-27_00-39-51/fixture-comfort.png) · [CHECK 진입점](check-entry.png). 기존 두 설정과 별도 터치 타깃 |
| MGU Summary | PASS | [미수신](check-waiting.png) · [원시 enum](check-summary.png) · [무효](check-invalid.png) · [Stale](check-stale.png) |
| Powertrain | PASS | [가용성, 카운터 및 앞부분](check-powertrain.png) · [나머지 5개 필드](check-dummy.png) |
| MDrive | PASS | [MD/CTRL 독립 상태](check-mdrive.png) · [DL와 Control 구조](check-control.png) · [서비스 손실](check-offline.png) · [복귀](check-reconnect.png) |
| 사진·기록 | PASS | [고정 화면](check-frozen.png) · [고정 이력](check-held-history.png) · [갱신된 이력](check-live-history.png) · [CLEAR](check-clear.png) |
| 기존 BENCH | PASS | 기존 run-app과 /signals에서 앱별 소프트웨어 어댑터로 PT·MD·CTRL를 모의 주입했다. CHECK에서 MOCK_A와 MOCK_B, Offline을 확인했다. 앱과 참조 저장소의 기존 server/Kit는 수정하지 않았다. |
| Cluster / HUD | PASS | [Comfort](map-4.json), [Sport](map-1.json), [Eco](map-7.json), [무효값](map-255.json). BENCH의 기존 저장값 기준 map 51×49, HUD 128×2. 마지막에 원래 panel과 HUD 스위치 복원. 별도 소켓 회귀 시험에서 CHECK 동작 중 같은 FES 구독과 HUD·panel 소켓을 유지하고 픽셀 추가 전송 0회. |
| 실차 | NOT RUN | G02에서 기존 MAP·우측 BC·HUD와 위치는 사용자 확인. 0.1.6 신규 신호와 CID 실제 인식 여부는 확인 전 |

내부 BENCH 최초 실행 때 HUD가 저장값 OFF여서 계기판 단독 출력만 나왔다. 후속 시험에서는 기존 panel과 HUD 설정을 확인한 후 일시적으로 HUD ON, map ON으로 비교하고 원래 상태로 복구했다. 지도 슬롯이나 차량의 순정 BC 가시성을 소프트웨어만으로 판정하지 않았다.

## 시험과 산출물

- Node 22로 `./build.sh` 실행. ID7 MAIN / POSITION / CHECK 생성. 로컬 `dist/taro_drive_mode@0.1.6.mgu`와 `dist/taro_drive_mode@0.1.6.tgz`에 동일 manifest, 앱 모듈, 권한 선언이 포함됐다. 모의 주입기와 테스트 파일은 제외했다. 0.1.5와 0.1.6 tgz의 아이콘 pack·모드·계기판·HUD·좌표·클라이언트 모듈을 바이트 단위로 비교했다.
- `python3 kit/tools/check_taro_gearbox.py`는 인스턴스 1, s/s/rs, 원래 FES 접근, Kit 스크립트와 패키지 버전을 확인했다. 실제 fit_to_unit에서 합성 카탈로그에 Powertrain이 빠지고 CTRL에 notifier만 있는 경우도 시험했다. Powertrain만 제거, CTRL s 유지, FES rs 유지. 이 결과는 차량 카탈로그 검증과 구분한다.
- 앱 USB 패키지의 oapgen/gen.js는 설치할 때 사용하는 도구다. 두 압축본의 manifest에는 요청 선언이 담기며 정적 acl.json은 들어 있지 않다. 로컬 SDK와 지정 백업에는 두 인터페이스의 확인 가능한 정의가 없다. 해당 마스터 카탈로그와 BMW 정의/권한 생성기가 없는 개발 환경에서 실차 ACL 판정은 BLOCKED다. 참조 이벤트 번호를 운용 코드에 상수로 넣지 않았다.
- `kit/tools/test_taro_gearbox.js` PASS. 인공 시계·네이티브 알림 대역·Kit live HU stub. CRC 및 alive만 다른 44개 입력에서 통지 44회, 변경 1회. 모드 비교, D 위치 조건, 숫자와 숫자 문자열, 무효·unknown·지연, 20건 상한, 사진 화면 고정과 재개, CLEAR, 일부 필드 구독 실패, 서비스 미지원, 초기화 실패, 지연 종료, 가용성 복귀와 해제 확인. 두 렌더링 스위치가 OFF인 채 진입하고 복귀했다. FREEZE 이후 100ms 간격 12회 변경 중 이미지 재전송 0회.
- `kit/tools/test_taro_drive_mode.js` PASS. 기존 enum, 설정 범위 및 이동, OFF/복구, HUD·계기판 독립성, map 재연결, 무효·연결 해제, 종료 처리. CHECK 사용 동안 동일한 FES 구독과 renderer socket 및 누적 프레임 수를 확인했다.
- `kit/tools/test_release.py` 3개 통과. 검토용 임시 패키지에 승인한 CHECK 모듈과 생성 UI만 반영했다. 검토 목록 113개와 비교했으며 모의 어댑터와 SDK 부재를 검사했다. 공개 빌드 게시 미실행.
- Node 8.17.0 `--check`로 앱 진입점, 메뉴, CHECK 및 수신 모듈의 구문을 확인했다. 차량 네이티브 모듈과 이벤트 그룹 실동작은 추가 검증 대상이다.

## 증거 경계

이전 0.1.5 작업 트리 위에 0.1.6을 적용했다. BASE와 독립 BENCH의 현재 checkout 및 버전은 아래 참조한다. 참고 G01의 44개 프레임에 관해 제공받은 결론과 이번 무결성 카운터 모의 44회 시험은 별개다. MOCK 값과 시각은 소프트웨어 검증 예시다. G02에서 service / instance / group / actual event ID / schema, 정차 중 실제 동작 DL 타입과 enum은 확인 전이다.


- . · eb5229ff41a4471cdec3843adc5d1dbe91199500

- ../apps · bfecc14c23053159a461fe39f8977fa9686d66bf

- ../idrive-apps · 1c96bd5ed9ee2f55806612e514f4111ed0dfbaf3
