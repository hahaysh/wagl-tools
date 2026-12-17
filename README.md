# 와글툴 (WaglTools)

부가세·원천징수, 실수령액·퇴직금, 이미지 압축·변환, 글자수·바이트를 **설치 없이 브라우저에서** 계산·변환하는 무료 웹 도구 모음입니다. 와글넷(WaglNet)이 만들고 운영합니다.

- 라이브: https://tools.waglwagl.com/
- 문의: hahaysh@waglwagl.com

## 도구

| 페이지 | 내용 |
| --- | --- |
| `tax.html` | 부가세(포함·별도·역산), 납부세액(일반·간이과세), 3.3% 원천징수, 마진 |
| `payroll.html` | 연봉 실수령액(4대보험·근로소득세), 퇴직금(평균임금 3개월) |
| `image.html` | 이미지 압축·포맷 변환(JPG·PNG·WebP), 목표 용량, ZIP 묶음 저장 |
| `text.html` | 글자수·바이트(UTF-8·CP949), 제한 게이지, 공백·줄바꿈 정리 |
| `guide-*.html` | 부가세·원천징수·퇴직금·자소서 글자수 가이드 4편 |
| `check.html` | 방문자 브라우저에서 계산 12개를 즉시 확인하는 자가진단(noindex) |

## 원칙

- 입력값과 파일은 **서버로 전송되지 않습니다.** 계산은 `assets/calc.js`, 이미지 처리는 브라우저 캔버스에서 끝납니다.
- 세율·요율은 법령·공공기관 자료를 확인해 페이지에 기준 연도와 함께 표기합니다. 결과는 **참고용 추정치**입니다.
- 광고(Google AdSense)·제휴 링크로 운영합니다. 승인 전에는 외부 스크립트를 불러오지 않습니다.
- 서버·프레임워크·CDN·외부 API 의존성 0. 순수 HTML/CSS/JS 정적 파일입니다.

## 구조

이 저장소의 루트가 그대로 GitHub Pages로 배포됩니다(`main` 브랜치 `/` 루트).

```
index.html  tax.html  payroll.html  image.html  text.html
guide-vat.html  guide-withholding.html  guide-severance.html  guide-bytes.html
about.html  contact.html  privacy.html  terms.html  404.html  check.html
assets/     style.css · calc.js · site.js · tool-*.js · config.js · 로고 · OG 이미지
sitemap.xml  robots.txt  .nojekyll
```

- `assets/config.js`의 `contactEmail`·`adsenseClient`·`adsenseSlots`·`studioUrl` 값만 바꾸면 광고·문의·상품 링크가 반영됩니다.
- 원본(템플릿·빌드 스크립트·자동 검증 686개)은 제작 저장소에서 관리하며, 이 저장소에는 **배포본**과 색인용 파일을 둡니다(`.github/workflows/indexnow.yml`, `tools/indexnow_ping.py`).

## 검색엔진 색인

- 소유확인: `google907d69a6ff1e7c4d.html` · `navercee4e95e0409dec284893c7ccbe642b2.html` · `<meta name="msvalidate.01">`
- **IndexNow**: 사이트 루트의 키 파일 **`ecc1eeb6e2c240df927c59683a4f439b.txt`** 로 소유를 증명합니다. `main`에 푸시되면 `.github/workflows/indexnow.yml`이 **이 커밋의 GitHub Pages 배포가 끝나기를 기다렸다가** `sitemap.xml`의 URL을 `https://api.indexnow.org/indexnow`로 통보합니다(Bing·Yandex·Seznam·Naver). 손으로 돌리려면 Actions 탭에서 «IndexNow 자동 색인» → Run workflow, 로컬에서는 `python3 tools/indexnow_ping.py`.

## 계산 근거 (2026년)

- 4대보험: 국민연금 9.5%(근로자 4.75%), 건강보험 7.19%(3.595%), 장기요양 = 건강보험료 × 13.14%, 고용보험 1.8%(0.9%)
- 부가세: 매출세액 − 매입세액 − 카드발행공제(1.3%, 500만 한도) − 전자신고공제(5,000원), 간이과세 부가가치율은 시행령 §111②
- 원천징수: 사업소득 3.3%, 기타소득 20%+2%(필요경비 60% 인정 시 실효 8.8%)
- 근로소득세: 소득세법 §47·§55·§59 기준 연간 추정 후 12분할
- 퇴직금: 평균임금 × 30일 × 재직일수/365

## 라이선스

사이트의 디자인·문구·계산 로직은 와글넷(WaglNet)에 있습니다. 출처를 밝히는 인용은 허용되지만, 도구를 복제해 별도 서비스로 운영하는 것은 허용되지 않습니다.
