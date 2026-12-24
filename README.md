# forTime 방 서비스 (시험판 2단계)

방 만들기 → 링크로 들어와 보태기 → 합계가 모두에게 바로 올라가기까지 작동합니다. 카카오 로그인과 건강 앱 자동 기록도 들어 있습니다.
기존 운세 사이트(`fortime` 저장소, fortime.kr)와는 완전히 따로 움직입니다.

## 시험 주소에 올리기

Cloudflare 계정과 Node.js(22 이상)가 필요합니다. 이 폴더에서 차례로 실행합니다.

```
npm install
npx wrangler login
npm run deploy
```

끝나면 `https://fortime-rooms.<계정 이름>.workers.dev` 주소가 나옵니다. fortime.kr에는 영향이 없습니다.

## 내 컴퓨터에서 보기

```
npm install
npm run dev
```

http://localhost:8787 을 엽니다. 서버 시험은 다른 창에서 `npm test`(1분 남짓 걸립니다).

로그인 시험은 `npm run dev:login`을 켜 두고 `npm run test:login`(진짜 카카오에는 연결하지 않습니다). 화면 시험은 `python3 test/login_browser.py`.

## 카카오 로그인 켜기

키를 넣기 전에는 로그인 버튼이 나오지 않고, 나머지는 그대로 작동합니다.

1. [카카오 디벨로퍼스](https://developers.kakao.com)에서 앱을 만들고 카카오 로그인을 켭니다.
2. REST API 키의 리다이렉트 URI에 `https://fortime-rooms.d7733770.workers.dev/auth/kakao/callback`을 넣습니다.
3. Cloudflare의 `fortime-rooms` 설정에서 비밀 값(Secret)으로 `KAKAO_REST_KEY`, `KAKAO_CLIENT_SECRET`을 넣습니다.

꼭 Secret 종류로 넣습니다. 로그인이 안 켜지면 `/api/me`의 `missing`에 빠진 이름이 나옵니다(시험 기간에만).

이 저장소에는 키를 절대 적지 않습니다.

## 아이폰 단축어 연결

걷기(걸음 또는 km), 계단 방에서 아이폰 이용자가 "켜기"를 누르면 `/connect/<방>`에서 연결 코드와 만드는 법을 보여 줍니다. 단축어는 `POST /api/in`으로 `code`, `amount`, `day`, `from`을 보냅니다.

- 출처(아이폰, 애플워치)끼리 더하지 않고 하루마다 가장 큰 출처 하나만 씁니다. 출처가 "건강"인 줄은 손으로 적은 것이라 뺍니다.
- 연결 코드는 방 하나에 보태는 일만 할 수 있고, 저장소에는 되돌릴 수 없는 값만 남깁니다.
- 달리기만 따로 뽑을 수 없어 달리기 방은 연결할 수 없습니다. "건강 앱 기록만" 방은 시험 기간에 단축어도 받습니다.
- 숫자를 고쳐 보낼 수 있는 방식이라 시험용입니다. 기록에 "단축어" 표시가 붙습니다.

## 갤럭시 시험 앱

`android/`는 위 주소를 그대로 보여 주면서 헬스 커넥트의 하루 합계만 읽어 주는 작은 앱입니다. `main`에 올리면 GitHub Actions의 "갤럭시 시험 앱"이 설치 파일을 만듭니다.

- 사람이 건강 앱에 손으로 적은 기록은 뺍니다.
- 여러 앱이 같은 걸음을 적었으면 더하지 않고 하루마다 가장 큰 앱 하나만 씁니다.
- 앱을 열거나 다시 돌아왔을 때 읽습니다. 뒤에서 몰래 읽지 않습니다.
- `android/test.keystore`는 시험 설치 전용입니다. 스토어에 올릴 때는 공개되지 않은 새 서명을 씁니다.

## 파일

| 파일 | 하는 일 |
| --- | --- |
| `src/rules.js` | 상한, 마감, 비회원 횟수 같은 규칙 숫자와 입력 검사 |
| `src/worker.js` | 방 하나를 객체 하나(Durable Object)로 두고 기록, 합계, 실시간 전달, 카카오톡 카드 처리 |
| `src/account.js` | 카카오 로그인, 회원, 탈퇴 |
| `public/app.js`, `app.css`, `app.html` | 화면 |
| `public/og/` | 진행률 0~100% 미리보기 이미지. `python3 test/make-images.py`로 다시 만듦 |
| `android/` | 갤럭시 시험 앱 |
| `test/` | 서버 시험과 화면 시험 |

## 시험판에서 다르게 둔 것

- GPS와 스톱워치 측정, 순위, 공개 모집("같이할래요")은 아직 없습니다.
- `wrangler.jsonc`의 `NOINDEX`가 1이라 검색에 나오지 않습니다.
- 가입 전에는 휴대폰 브라우저에 저장한 무작위 값으로 같은 사람인지 구분합니다.
- 건강 앱 숫자는 휴대폰이 보내는 값입니다. 앱을 변조하면 속일 수 있어 하루 상한을 함께 둡니다. 상품을 걸기 전에는 앱 진위 확인(Play Integrity)을 붙여야 합니다.
