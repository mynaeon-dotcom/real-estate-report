# 부동산 경제 및 법률 보고서 · 배포용

`결과물\부동산보고서-웹앱\` 의 화면 파일 세 개를 그대로 복사해 둔 곳이다.
Vercel 은 이 폴더를 그대로 올린다(빌드 과정 없음).

## 다시 올리는 법

```bat
cd C:\mywork\5교시_나만의-웹앱-실습\결과물\부동산보고서-웹앱
python build.py

cd ..\vercel-deploy
copy ..\부동산보고서-웹앱\index.html .
copy ..\부동산보고서-웹앱\styles.css .
copy ..\부동산보고서-웹앱\script.js .
npx vercel --prod
```

## 알아 둘 것

- 자료는 `index.html` 안에 통째로 박혀 있다. 올리는 순간 그 자료가 인터넷에 공개된다.
- API 키는 이 폴더에 없다. 화면은 인터넷에서 아무것도 불러오지 않는다.
- `X-Robots-Tag: noindex` 를 걸어 두어 검색엔진에 잡히지 않는다.
  다만 **주소를 아는 사람은 누구나 볼 수 있다.** 비밀번호를 걸려면 Vercel 의
  Deployment Protection(유료 플랜) 을 켜야 한다.
