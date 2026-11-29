# 수학날개 앱

- 학생 앱: https://oh8299-art.github.io/app/ — 학생 코드 4자리로 내 숙제·테스트·자료 확인
- 숙제체크(원장님·선생님): https://oh8299-art.github.io/app/t/ — 원장님·선생님 코드로 들어가기

기록은 원장님 구글 계정의 Apps Script(구글 시트·드라이브)에 저장되고, 입력하는 즉시 반영됩니다.

- 노래방: https://oh8299-art.github.io/app/songs/ — 노래로 외우는 수학 개념 (새 노래는 `songs/audio`에 mp3, `songs/songs.js`에 목록 추가)

- `config.js` — 구글 서버 주소
- `t/` — 숙제체크 앱
- `tools/Code.gs` — 구글 Apps Script 서버 코드 (OWNER_CODE 는 붙여 넣은 뒤 직접 바꾸기)

## 시험지 (선생님 앱 → 시험지 탭)
- 문제창고: Claude가 교재 PDF로 만든 `*.snbank.json` 파일을 원장님이 올림 (구글 드라이브 '수학날개 앱 파일' 폴더에 비공개 저장)
- 시험지 만들기: 교재·단원·영역·쪽 범위·문제 수 → 무작위 시험지 + 정답지 PDF, 첫 장 QR → `t/?exam=코드` 로 정답 보기 (선생님 코드 필요)
- 채점하기: 틀린 번호 + 원인 → 학생 오답 노트에 문제·정답 그림이 들어가고, 학생은 '정답 보기 → 스스로 채점'으로 다른 날 2번 맞히면 클리어
- `t/qr.js` — QR 만들기 (Kazuhiko Arase, MIT)
