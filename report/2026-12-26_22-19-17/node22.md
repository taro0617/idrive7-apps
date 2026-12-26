# Node 22 실행 경로 검증

BASE feature/drive-mode, fa0c52e 작업 트리. taro_drive_mode 0.1.4. Homebrew의 /opt/homebrew/bin/node가 PATH에서 첫 번째인 조건에서 실행했다.

| 영역 | 명령 또는 조건 | 결과 |
|---|---|---|
| 자동 검색 | unset NODE_BIN 후 python3 kit/tools/node22.py | PASS. ~/.nvm/versions/node/v22.24.0/bin/node를 절대 경로로 선택 |
| 명시 경로 | NODE_BIN="$HOME/.nvm/versions/node/v22.14.0/bin/node" ./build_release.sh --review | PASS. v22.14.0 사용. 공개 검토 목록 변경 0건 |
| 로컬 | ./build.sh | PASS. 0.1.4 mgu 및 로컬 tgz, 기존 SDK 포함 방식 |
| Preview 및 타일 | 임시 build.DIST, build.build(preview_only=True), build.make_icon | PASS. 오프라인 stage 및 Kit Canvas PNG 2,039 bytes |
| 공개 빌드와 의존성 | ./build_release.sh 후 --verify dist/release/taro_drive_mode@0.1.4.tgz | PASS. release_icons.js 및 WebP 변환 성공. 111개 파일 해시 일치. node_modules 없음 |
| 실패 검사 | Node 20, 누락/상대 경로, 모의 dyld 오류 | PASS. 잘못된 지정값을 거부. 모의 dyld 오류에서 빌드 2개와 화면 스크립트 3개 모두 조기 종료 |
| HUD | BENCH_PORT=28079 ./hud_run.sh | PASS. 로컬 HTTP 200, server.js와 run-app.js 모두 nvm v22.24.0. 기존 포트 8079 사용 중이어서 별도 포트 사용 |
| DKOMBI | BENCH_PORT=28078 ./cluster_run.sh | PASS. 로컬 HTTP 200, 서버와 앱 모두 같은 v22.24.0. BENCH_NODE에 다른 값을 넣어도 실행 스크립트가 검증한 값으로 통일 |
| 테스트 | python3 kit/tools/test_node22.py, python3 kit/tools/test_release.py, python3 kit/tools/test_fit_to_unit.py | PASS. 3 + 3 + 12 |
| 회귀 | 검증한 Node로 kit/tools/test_taro_drive_mode.js 및 kit/tools/test_runtime.js 실행 | PASS. 기존 로컬 소켓 테스트와 Kit runtime 정상 |
| 화면·차량 | CID 브라우저와 계기판·HUD 픽셀 비교, 실차, GitHub 게시 | 미실행. 이번 검증은 호스트 실행 파일 선택과 빌드 경로에 한정 |

기존 BENCH checkout의 server.js와 run-app.js 실행 계약을 사용했다. 모의 dyld 실패는 임시 실행 파일이 stderr와 종료 코드 127을 반환하는 방식으로 재현했다. 시스템 라이브러리와 차량 환경은 변경하지 않았다.
