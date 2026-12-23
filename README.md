# forTime 방 서비스 (시험판 1단계)

방 만들기 → 링크로 들어와 보태기 → 합계가 모두에게 바로 올라가기까지 작동합니다.
기존 운세 사이트(`fortime` 저장소, fortime.kr)와는 완전히 따로 움직입니다.

## 시험 주소에 올리기

Cloudflare 계정과 Node.js(22 이상)가 필요합니다. 이 폴더에서 차례로 실행합니다.

```
npm install
npx wrangler login
npm run deploy
```

끝나면 `https://fortime-rooms-test.<계정 이름>.workers.dev` 주소가 나옵니다. fortime.kr에는 영향이 없습니다.

## 내 컴퓨터에서 보기

```
npm install
npm run dev
```

http://localhost:8787 을 엽니다. 서버 시험은 다른 창에서 `npm test`(1분 남짓 걸립니다).

## 파일

| 파일 | 하는 일 |
| --- | --- |
| `src/rules.js` | 상한, 마감, 축하 기간 같은 규칙 숫자와 입력 검사 |
| `src/worker.js` | 방 하나를 객체 하나(Durable Object)로 두고 기록, 합계, 실시간 전달, 카카오톡 카드 처리 |
| `public/app.js`, `app.css`, `app.html` | 화면 |
| `public/og/` | 진행률 0~100% 미리보기 이미지. `python3 test/make-images.py`로 다시 만듦 |
| `test/` | 서버 시험과 화면 시험 |

## 시험판에서 다르게 둔 것

- 로그인이 아직 없어 "비회원은 기록 3회까지" 제한을 걸지 않았습니다.
- GPS와 스톱워치가 아직 없어 모든 기록이 직접 입력입니다. 그래서 순위도 넣지 않았습니다.
- `wrangler.jsonc`의 `NOINDEX`가 1이라 검색에 나오지 않습니다.
- 같은 사람인지는 휴대폰 브라우저에 저장한 무작위 값으로 구분합니다. 브라우저 기록을 지우면 새 사람으로 봅니다.
