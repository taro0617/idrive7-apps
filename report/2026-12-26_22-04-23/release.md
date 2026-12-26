# Drive Mode 0.1.4 공개 패키지 검증

feature/drive-mode, BASE fa0c52e 작업 트리. 2026-12-26 KST.
공개 패키지 경로는 `dist/release/taro_drive_mode@0.1.4.tgz`이다. 동일 버전의 로컬 파일과 경로가 다르다.

SHA-256 `bc33ab2fc78b28fbfef3dd2a5521b7052b22f4d34f92863fbdd9ef348254f521`

| 확인 | 결과 | 관찰 |
|---|---|---|
| python3 kit/tools/build_release.py | PASS | 111개 파일. 반복 빌드에서 SHA-256 동일. 빈 임시 입력에서 기존 build.py의 RHMI, pack_panel_icons 및 npm 포장을 호출 |
| python3 kit/tools/build_release.py --verify dist/release/taro_drive_mode@0.1.4.tgz | PASS | node_modules 없음. kit/mgu.js 외부 import 유지. JavaScript 및 리소스 전체가 고정 목록과 일치 |
| python3 kit/tools/build_release.py --verify dist/taro_drive_mode@0.1.4.tgz | 차단 성공 | Forbidden package entry: package/node_modules |
| python3 kit/tools/test_release.py | PASS | 3개 테스트. SDK 경로가 비어 있어도 빌드, 로컬 패키지 보존, 실패 시 기존 공개 파일 보존. SDK 폴더·번들 삽입·외부 import 삭제·기타 JS 변경·이미지 pack 변조·파일 추가 6개 차단 |
| 계기판 그래픽 | PASS | 공개판 전용 Kit 문자 C/E/S/SI/S+. tar에서 panel_icons.pack을 꺼내 deflate 해제. 5개 각각 51×49×4=9,996바이트, 알파 0/255 포함. 로컬 pack과 내용 상이. BMW 순정 자료 및 공개 권한 미확인 원본 WebP 제외 |
| 로컬 회귀 | PASS | 임시 build.DIST로 build.build('taro_drive_mode'), build.build('redline') 실행. 각각 mgu 및 SDK 포함 tgz 확인. 기존 0.1.4 USB mgu와 tgz의 작업 전후 SHA-256 일치 |
| python3 kit/tools/test_fit_to_unit.py | PASS | 12 checks, 0 failed |
| node kit/tools/test_runtime.js | PASS | runtime: all ok |
| node kit/tools/test_taro_drive_mode.js | PASS | 기존 BASE 로컬 stage 회귀. 임시 Unix socket 사용. 공개판 화면 결과와 구분 |
| MGU Store | PASS | 로컬 mgu-store 8ce0caf70da1b34b8d794b99980497245caf7d90, docs/PUBLISHING.md §1, native/mgu-updater/js/sources.js packageEntry → taro_drive_mode 0.1.4 ID7. tools/oap_link.js needsSdk true → preparePackage → false. tools/test/synthetic_donor.js 기본 모의 donor에서 SDK 생성 확인 |
| Kit 모듈 로딩 | 제한적 PASS | 기본 모의 logging 객체는 getLogger만 제공하여 getSDKLogger 호출에서 실패. 임시 fixture에 getSDKLogger 별칭을 추가한 후 생성된 모듈로 kit/mgu.js의 run export까지 확인. 참조 checkout 변경 없음 |
| CID / DKOMBI / HUD | NOT RUN | 이번 작업은 패키징 검증. 공개판 새 문자 아이콘의 BENCH 가독성, 승인된 실차의 경고 보존, HU donor 버전과 실행은 별도 검증 필요 |
| GitHub / 실차 | NOT RUN | 원격 업로드, publish, 실차 설치, 서비스 재시작 없음 |

파일 해시는 검토한 결과와의 일치를 검사한다. 새로운 버전에서는 출처와 라이선스, 생성 코드, 의존성 및 실제 변경 파일을 검토한 후 기준 목록을 갱신한다. 실차 및 공개 승인 전 로컬 검증용으로만 보관한다.
