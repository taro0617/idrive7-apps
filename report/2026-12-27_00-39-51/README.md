# Drive Mode 0.1.5 · 계기판과 BC 동시 표시 비교

BASE eb5229f 작업 트리 · CLUSTER 1c96bd5 · BENCH bfecc14 · Node 22.24.0

**실차 판정 보류.** 기존 차량 결과는 계기판을 켜면 BC가 사라지고 끄면 즉시 복원된다는 사용자 관찰이다. 이번 0.1.5의 두 방식은 로컬에서 검사했다. BENCH에는 차량 BC 우측 위젯의 표시 중재가 없다.

## 렌더러 계약

- 이전에도 계기판은 원본과 같은 51×49 image 1장(9,996 bytes)이었다. 타깃과 텍스처의 크기는 서로 다르다. 앱이 전체 해상도 canvas나 scene을 생성하지 않는다. overlay 클래스와 최소 z는 서비스 내부의 정렬 순서에 영향을 준다. 경고 클래스는 그 위에 그린다. HUD는 동일한 ambient이다.
- [공개 프로토콜](https://github.com/robertnisipeanu/idrive-apps/blob/main/native/cluster-render/PROTOCOL.md) 및 앱의 원본 client에서 독립 이미지에 own을 지정하는 계약은 확인되지 않았다. 앱은 공식 image, set, pixels, drop과 상태 이벤트를 사용한다. exclusive=0, contend=0, yield=1, guide_hold=0이다. 사용자 영역 전체 숨김, 임의 scene, 강제 점유, preload, 추가 canvas를 요청하지 않는다.
- [이슈 #199](https://github.com/robertnisipeanu/idrive-apps/issues/199)는 G80 M3의 아래쪽 검은 잔상에 대한 비교다. 작은 표시로 바꿔도 순정 위젯 슬롯이 내려갔다. 646을 이 차량의 BC 경계로 가정하지 않았다. [렌더러 README](https://github.com/robertnisipeanu/idrive-apps/blob/main/native/cluster-render/README.md#L142-L155)의 panel 표시 중 미디어 위젯 해제는 관찰과 부합한다. 미디어 위젯과 사용자 차량 BC가 같은 슬롯인지는 알 수 없다.
- map은 ID7 중앙에 있으며 다른 콘텐츠가 잡은 경우 기다릴 수 있다. 활성 지도 및 기존 지도 앱과의 타깃 공유는 실차에서 확인해야 한다. 차종별 오프셋과 가림, 기존 지도와 화살표 안내의 가시성은 BENCH 결과로 보장되지 않는다.

## 로컬 검증

| 대상 | 결과 | 기록 |
|---|---|---|
| MGU | PASS · Kit fixture | [기본](fixture-comfort.png) · [시험 선택](fixture-map.png). 타깃 전환은 생성한 SET_CLUSTERMAP 체크박스의 action으로 검증. 실제 차량 CID 미시험 |
| 계기판 | PASS · 독립 BENCH | [기본 출력](cluster-1.json) · [map 전환](map-1.json) · [무효 입력](map-255.json) |
| HUD | PASS · 독립 BENCH | [기존 저장 좌표](hud-1.json) · [Comfort에서 선 제거](hud-4.json) · [신호 무효](hud-255.json) |
| 이미지 | PASS | [픽셀 대조표](pixels.csv). /px의 1, 4, 7 모드별 9,996바이트가 panel과 map 및 원본 캐시에서 완전 일치. [Sport](sport.png) · [Comfort](comfort.png) · [Eco](eco.png)는 실제 전송 RGBA 원크기다. 기존 설정 기준 HUD 선은 (182,300) 128×2이며 양쪽 시험에서 동일했다. JSON과 RGBA는 레이어 캡처다. 실차 화면이나 차량 배경 합성본을 포함하지 않는다. |
| 연결 | PASS · Kit 테스트 소켓 | panel → map → panel, 영구 저장과 리셋, 좌표 수정 시 픽셀 재전송 없음, HUD 소켓 및 단일 구독 유지. 미지원 크기 및 map 없는 hello에서 panel 재점유 없음. 재연결 시 최근 모드 1회 복원, 종료·오류·신호 소실 정리 |
| 빌드 | PASS | BASE 로컬 mgu/tgz와 공개 tgz를 별도 생성. 기존 0.1.4 해시와 생성 차이를 대조해 앱 모듈, 버전, RHMI 설정 및 라벨만 검토 후 승인 목록에 반영. 공개 패키지 111개 파일 검사. Node 8.17.0 변경 앱 JS 5개 문법 검사 통과 |
| 미실행 | 실차·게시 | 설치, 서비스 재시작, 순정 BC와 동시 표시, 실제 지도·경고 중재, GitHub 게시 미실행 |

### 재현

```sh
./build.sh
NODE_BIN="$(python3 kit/tools/node22.py)" || exit 1
export NODE_BIN
DRIVE_MODE_FRAMES="$PWD/report/2026-12-27_00-39-51" "$NODE_BIN" kit/tools/test_taro_drive_mode.js
./build_release.sh
python3 kit/tools/test_release.py
BENCH_PORT=28278 ./cluster_run.sh
# Ctrl+C
BENCH_PORT=28279 ./hud_run.sh
# Ctrl+C 후 아래는 별도 BENCH에서 실행
cd ../apps
PATH="${NODE_BIN%/*}:$PATH" BENCH_NODE="$NODE_BIN" BENCH_TARGET=map BENCH_PORT=28080 "$NODE_BIN" bench/server.js taro_drive_mode
```

BENCH의 /drive에 모의 입력을 전송했다. /setting에서 clusterMap을 전환한 뒤 /events의 scene과 /px를 확인하고 원래의 panel 선택으로 복구했다. 255에서는 두 레이어가 모두 해제됐다. 소스 변경 없이 인접 BENCH를 사용했다. 앱의 픽셀 캐시와 좌표만 시험했다.

## 실차 정차 확인표

차량, i-step, 레이아웃, renderer 버전과 지도 출처를 기록한다. 같은 BC 페이지·같은 모드를 유지하고 정차 상태에서 계기판만 전환해 각 단계 5초 이상 관찰한다. Map Test 체크는 유지되므로 시험 뒤 해제한다.

| 순서 | 화면 | BC 내용/페이지 이동 | 아이콘 | 순정 지도·안내·경고 | 로그 |
|---|---|---|---|---|---|
| 1 | 계기판 OFF | | | | |
| 2 | panel (저장 위치) | | | | |
| 3 | Map Test ON | | | | |
| 4 | 계기판 OFF | | | | |
| 5 | Map Test OFF 후 원래 상태 | | | | |

동시 표시 성공 조건은 BC 갱신 및 페이지 이동과 정상 모드 아이콘이 한 화면에 보이는 것이다. map target이 parked이면 점유 중인 지도 화면 및 이유를 기록한다. HUD 표시가 유지되는지 별도로 확인한다. 경고나 안내 가림·블랙 화면·오류가 있으면 시험을 중단하고 앱 출력을 꺼서 순정 화면 복귀를 확인한다.
