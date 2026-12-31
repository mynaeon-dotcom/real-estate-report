# 부동산 경제 및 법률 보고서 · 배포용

인터넷에 올라가 있는 화면이다. Vercel 이 이 폴더를 그대로 띄운다(빌드 과정 없음).

**자료는 이 폴더에 없다.** 화면은 열릴 때마다 Supabase 의 `records` 표를 읽는다.

## 이 폴더를 손으로 고치지 않는다

`index.html` · `script.js` · `styles.css` 는 **`데이터\배포하기.py` 가 만들어 넣는다.**
여기서 고쳐 봐야 다음에 돌릴 때 덮어써진다. 고칠 곳은 두 곳뿐이다.

| 고치고 싶은 것 | 고칠 곳 |
|---|---|
| 탭 이름 · 순서 · 기준값 | `config.md` |
| 화면 동작 · 모양 | `결과물\부동산보고서-웹앱\script.js` · `styles.css` |

이 폴더에서 손으로 관리하는 것은 `config.js`(Supabase 열쇠) · `supabase-loader.js` ·
`vercel.json` 셋뿐이다. `배포하기.py` 는 이 셋을 건드리지 않는다.

## 자료와 화면을 한꺼번에 올리는 법

```
C:\mywork\5교시_나만의-웹앱-실습\데이터\매일돌리기.bat   (두 번 누르기)
```

자료 모으기 → Supabase 올리기 → 화면 다시 만들기 → 원본 대조 → 배포까지 한 번에 한다.
화면만 다시 올리려면:

```bat
cd C:\mywork\5교시_나만의-웹앱-실습\데이터
python run_daily.py --배포만
```

**자료만 바뀌었다면 배포하지 않아도 된다.** 화면은 열릴 때마다 Supabase 를 읽으므로
주소를 새로 고치기만 하면 된다.

## 알아 둘 것

- `config.js` 의 anon 열쇠는 브라우저에 노출되는 것을 전제로 만들어진 공개 열쇠다.
  표에는 읽기만 허용(RLS)돼 있어 이 열쇠로는 자료를 고치거나 지울 수 없다.
- **service_role 열쇠는 절대 이 폴더에 두지 않는다.** 자료를 올릴 때만
  `데이터\올리기.py` 가 환경변수 `SUPABASE_SERVICE_KEY` 에서 읽어 쓴다.
- `X-Robots-Tag: noindex` 를 걸어 두어 검색엔진에 잡히지 않는다.
  다만 **주소를 아는 사람은 누구나 볼 수 있다.** 비밀번호를 걸려면 Vercel 의
  Deployment Protection(유료 플랜) 을 켜야 한다.
- `script.js` 끝의 `readyState` 가드를 지우지 않는다. 이 판은 자료를 받은 뒤에야
  `script.js` 를 붙이므로, `DOMContentLoaded` 만 기다리면 화면이 영영 시작하지
  못하고 머리말만 남는다 (2026-09-20 에 실제로 겪었다).

## 옛 방식 (더는 쓰지 않는다)

예전에는 GitHub(`mynaeon-dotcom/real-estate-report`) 에 `git push` 하면 Vercel 이
따라 올라갔다. 지금 이 PC 에는 git 이 없고, `배포하기.py` 가 Vercel CLI 로 바로
올린다. `.git` 폴더는 그때 것이 남아 있는 것이다.
