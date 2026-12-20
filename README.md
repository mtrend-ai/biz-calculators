# 사장님 계산기 (biz-calculators)

통장에 실제로 남는 돈을 계산하는 무료 정적 웹 계산기 5종입니다.
외부 API·서버·빌드 도구 없이 **순수 HTML/CSS/JS**로만 동작해 GitHub Pages나 Cloudflare Pages에 **서버비 0원**으로 바로 배포할 수 있습니다.

## 구성

| 파일 | 설명 |
| --- | --- |
| `index.html` | 허브(홈) — 계산기 5종 카드, 특징, 출처 |
| `delivery.html` | ① 배달앱 실정산·판매가 역산 계산기 (배민배달·가게배달·픽업·쿠팡이츠) |
| `baemin-fee.html` | ①-1 배민 상생요금제 수수료·정산 계산기 (7.8%·6.8%·2.0% 구간별 수수료·월 차이) |
| `labor.html` | ② 주휴수당·알바 총 인건비 계산기 (사장님/알바, 2026년 4대보험 요율) |
| `parttime-under15.html` | ②-1 주 15시간 미만 알바 주휴수당·4대보험 계산기 (14시간 vs 15시간, 초단시간 고용·산재) |
| `installment.html` | ③ 무이자 할부 vs 일시불 할인 계산기 (현재가치, 이자소득세 15.4%) |
| `404.html` | GitHub Pages/Cloudflare Pages 404 페이지 |
| `assets/css/style.css` | 공통 디자인 시스템 (모바일 우선 반응형) |
| `assets/js/common.js` | 숫자 포맷·로컬 저장·도넛 차트·복사/인쇄 공통 유틸 |
| `assets/js/delivery.js` · `labor.js` · `installment.js` | 각 계산기 로직 |
| `assets/js/baemin-fee.js` · `parttime-under15.js` | 세부 키워드 계산기 로직 |
| `assets/img/` | 파비콘·앱 아이콘·OG 이미지(1200×630) |
| `tools/make_images.py` | 아이콘·OG 이미지 재생성 스크립트 (PIL) |
| `tools/set_domain.py`, `set-domain.sh` | 배포 후 절대 주소(canonical/OG/sitemap) 반영 스크립트 |
| `robots.txt`, `sitemap.xml`, `site.webmanifest`, `.nojekyll` | SEO·PWA 기본 파일 |

## 로컬 미리보기

```bash
python3 -m http.server 8000 --directory projects/biz-calculators
# 브라우저에서 http://localhost:8000 열기
```

## 배포 방법 (둘 중 하나)

### 1) GitHub Pages
1. 새 저장소(예: `biz-calculators`)에 이 폴더 **안의 내용물**을 push합니다. (`.nojekyll` 포함)
2. 저장소 → Settings → Pages → Build and deployment → Source: **Deploy from a branch** → Branch: `main`, 폴더: `/ (root)` 저장.
3. 1~2분 뒤 `https://<아이디>.github.io/<저장소 이름>/` 에서 열립니다.

### 2) Cloudflare Pages
1. Cloudflare 대시보드 → Workers & Pages → Create → **Pages** → (Git 연결 또는 **Upload assets**로 폴더 직접 업로드).
2. Git 연결 시: Build command는 비우고(없음), Build output directory는 저장소 루트(`/`)로 둡니다.
3. 배포되면 `https://<프로젝트>.pages.dev/` 주소가 나옵니다. (추후 도메인이 생기면 Custom domains에서 연결)

### 배포 후 한 번 실행: 절대 주소 반영

canonical·OG 이미지·sitemap 주소를 배포 주소로 바꿉니다. (깜빡해도 페이지는 정상 동작하지만, 카카오톡·페이스북 공유 미리보기와 SEO에 좋습니다.)

```bash
./set-domain.sh https://<아이디>.github.io/<저장소 이름>
# 또는 ./set-domain.sh https://<프로젝트>.pages.dev
```

변경된 HTML·`sitemap.xml`·`robots.txt`를 커밋해 다시 push하면 끝입니다. (도메인을 새로 붙이면 같은 명령을 새 주소로 한 번 더 실행)

## 수치 갱신 방법 (요율·최저시급이 바뀔 때)

| 바꿀 내용 | 위치 |
| --- | --- |
| 배민·쿠팡이츠 프리셋(중개이용료·배달비·기본 결제수수료) | `assets/js/delivery.js` 상단 `PRESETS` + `baemin-fee.js` 상단 `TIERS` + 각 HTML의 프리셋 칩·안내 문구 |
| 4대보험 요율·2026년 기준값 | `assets/js/labor.js` 상단 `RATES_2026` + `parttime-under15.js` 상단 `RATES_2026` + 각 HTML ‘요율 상세’ 입력칸 `value`·`data-default` |
| 최저시급 | `labor.html`·`parttime-under15.html`의 시급 기본값·힌트 문구, `labor.js`·`parttime-under15.js`의 `btnMinWage` 버튼(10320) |
| 이자소득세율 | `assets/js/installment.js`의 `TAX_RATE` (0.154) |
| 기준일 표기 | 각 HTML의 `updated`, `dateModified`, 푸터 |

금액·요율은 해당 페이지의 ‘적용 기준과 출처’도 함께 고쳐 주세요.

## 제휴 링크 추가 자리

각 계산기 페이지에는 실제로 도움이 되는 체크리스트 카드(`.checklist-card`)가 있고, 그 HTML 바로 위에 `<!-- [제휴 자리] -->` 주석이 있습니다. 더미 광고 문구 없이 이 카드 하단에 링크 한 줄을 자연스럽게 붙일 수 있습니다.

```html
<p class="partner-slot-note">
  매장 운영에 도움이 되는 제휴 혜택 →
  <a href="https://..." target="_blank" rel="sponsored noopener" style="font-weight:700;color:var(--accent-ink)">OO 포장용기 첫 주문 할인 보기</a>
</p>
```

제휴 링크에는 `rel="sponsored noopener"`를 붙여 주세요.

## 계산 가정 요약

- **배달 정산**: 판매가(P, 부가세 포함)에서 상점부담 할인(D)을 뺀 실결제액(M) 기준. 중개이용료·결제수수료는 수수료 산정 기준금액(배민=할인 후 M, 쿠팡이츠=할인 전 P)에 요율을 곱하고, 플랫폼 청구 방식대로 부가세 10%를 더합니다. 통장 입금액 = P − D − (수수료+배달비)×1.1. 매출 부가세 = M/11, 수수료 부가세는 일반과세자 매입세액 공제로 순이익에서 제외. 순이익 = M/1.1 − 수수료·배달비(공급가) − 원가.
- **배민 상생요금제**: 배민배달 중개이용료는 상점부담 할인을 뺀 고객 실결제 금액 기준. 구간별 중개이용료 7.8%·6.8%·2.0%와 예시 배달비 3,100·2,800·2,600원을 프리셋으로 두고, 결제정산수수료(기본 3.0%·우대 1.4%)와 배달비에 부가세 10%를 더해 통장 입금액 = 주문 금액 − 할인 − (수수료+배달비)×1.1. 구간별 월 차이는 각 구간 예시 배달비 기준.
- **주 15시간 미만 알바**: 주휴수당·연차·퇴직금은 주 15시간 이상만, 국민연금·건강보험은 월 60시간 미만(주 15시간 미만) 제외, 고용보험은 주 15시간 이상 또는 3개월 이상 초단시간에 적용, 산재보험(0.86%)은 근로시간 무관 적용. 임금채권보장 부담금은 주 15시간 이상 근로자분에만 반영.
- **인건비**: 주휴수당 = (주 소정근로시간÷40)×8×시급(주 15시간 이상, 40시간 상한). 월 환산 4.345주(365÷7÷12). 4대보험은 10원 미만 절사, 국민연금 기준소득월액 410,000~6,590,000원(2026.7~2027.6), 건강보험료 10,080~4,591,740원. 퇴직금 충당 = 세전 월급÷12, 연차 충당 = 1일 소정근로시간×시급×(1년 미만 1일/월, 1년 이상 1.25일/월, 5인 이상만).
- **할부**: 구매일 1개월 후부터 매월 말 원금 P÷n 납부 가정. 할부 수수료는 잔액×연 수수료율÷12. 세후 금리 = 연 금리×(1−15.4%) (체크 시). 할부 기회이득 = P − 현재가치(납부액들). 일시불 실지출 = P − 할인. 결론 = 기회이득 − 할인.

## 라이선스/주의

계산 결과는 공개 자료 기반 참고용 추정치입니다. 실제 정산·보험료·세금은 플랫폼 계약, 공단 고지, 세무 처리에 따라 달라집니다. 폰트는 외부 로드 없이 시스템 한글 폰트 스택을 사용합니다. OG 이미지·아이콘 생성에 쓴 Noto Sans CJK KR(OFL)은 이미지 생성 시에만 사용했습니다.
