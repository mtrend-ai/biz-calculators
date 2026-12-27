/* =========================================================
   간이과세 vs 일반과세 유불리 비교 계산기
   기준: 2027년 부가가치세법 (2026-12-27 확인)
     - 간이과세 적용: 직전 연도 공급대가 1억 400만 원 미만
       (부동산임대업·과세유흥장소는 4,800만 원 미만) — 부가가치세법 제61조·제62조, 시행령 제109조
     - 간이과세 납부의무 면제: 해당 과세기간 공급대가 4,800만 원 미만 — 법 제69조①
     - 간이과세 납부세액 = 과세표준(공급대가) × 업종별 부가가치율 × 10% − 공제세액 — 법 제63조②
       · 매입세금계산서등 수취세액공제: 매입 공급대가 × 0.5% — 법 제63조③①
       · 신용카드매출전표등 발행세액공제: 카드·현금영수증 매출 × 1.3%, 연 1,000만 원 한도 — 법 제46조① (2027.12.31까지, 법률 제22149호)
     - 업종별 부가가치율(시행령 제111조②, 2021.7.1 이후):
       음식점·소매·재생용 재료수집 15% / 제조·농림어업·소화물운송 20% / 숙박 25% /
       건설·운수창고·정보통신 30% / 그 밖의 서비스 30% / 금융보험·전문과학기술·사업지원임대·부동산서비스·부동산임대 40%
     - 일반과세: 매출세액 = 공급대가 × 10/110, 매입세액 = 과세 매입·수수료 × 10/110,
       의제매입세액(개인 음식점 9/109, 과세표준 2억 이하, 2028.12.31까지; 한도 반기 과세표준 1억 이하 75%·1억~2억 70%·2억 초과 60%, 2027.12.31까지 — 법 제42조, 시행령 제84조②),
       신용카드등 매출세액공제 1.3%·연 1,000만 원 한도(2027.12.31까지) — 법 제46조①
     - 카드 발행세액공제 대상: 소매·음식점·숙박·미용·세탁 등 주로 소비자에게 공급하는 개인사업자(직전 연도 공급가액 10억 원 이하)와 영수증 발급 간이과세자 — 법 제46조①, 시행령 제73조·제88조
   ========================================================= */
(function () {
  'use strict';

  var B = window.BizCalc;
  var $ = B.$;
  var $$ = B.$$;
  var STORAGE_KEY = 'bizcalc:simplified-vs-general:v1';

  var SIMPLE_EXEMPT = 48000000;        /* 간이과세 납부의무 면제 기준 (미만) */
  var SIMPLE_LIMIT = 104000000;        /* 간이과세 적용 기준 (미만) */
  var SIMPLE_RENTAL_LIMIT = 48000000;  /* 부동산임대업·과세유흥장소 기준 */
  var SIMPLE_PURCHASE_CREDIT = 0.005;  /* 간이과세 매입 공제 0.5% */
  var CARD_CREDIT_RATE = 0.013;        /* 신용카드등 매출세액공제 1.3% (2027.12.31까지) */
  var CARD_CREDIT_CAP = 10000000;      /* 연간 한도 1,000만 원 */
  var DEEMED_PREF = 9 / 109;           /* 개인 음식점 과세표준 2억 이하 (2028.12.31까지) */
  var DEEMED_STD = 8 / 108;            /* 그 외 */
  var CARD_SALES_LIMIT = 1000000000;   /* 직전 연도 공급가액 10억 원 이하 개인사업자 */

  var INDUSTRIES = [
    { id: 'food', name: '음식점업', rate: 15, deemed: true, card: true, simpleLimit: SIMPLE_LIMIT,
      note: '소매업·음식점업 — 공급대가의 1.5%' },
    { id: 'retail', name: '소매업', rate: 15, deemed: false, card: true, simpleLimit: SIMPLE_LIMIT,
      note: '소매업·음식점업 — 공급대가의 1.5%' },
    { id: 'manufacture', name: '제조업·농림어업', rate: 20, deemed: false, card: false, simpleLimit: SIMPLE_LIMIT,
      note: '제조업·농림어업·소화물운송 — 공급대가의 2%' },
    { id: 'lodging', name: '숙박업', rate: 25, deemed: false, card: true, simpleLimit: SIMPLE_LIMIT,
      note: '숙박업 — 공급대가의 2.5%' },
    { id: 'construction', name: '건설업·운수·정보통신업', rate: 30, deemed: false, card: false, simpleLimit: SIMPLE_LIMIT,
      note: '건설업·운수창고업·정보통신업 — 공급대가의 3%' },
    { id: 'service', name: '그 밖의 서비스업 (미용·세탁·수리 등)', rate: 30, deemed: false, card: true, simpleLimit: SIMPLE_LIMIT,
      note: '그 밖의 서비스업 — 공급대가의 3%' },
    { id: 'rental', name: '부동산임대업', rate: 40, deemed: false, card: false, simpleLimit: SIMPLE_RENTAL_LIMIT,
      note: '부동산임대업 — 공급대가의 4% (간이과세 기준 4,800만 원)' }
  ];

  var LEVELS = [40000000, 48000000, 60000000, 80000000, 100000000, 104000000, 150000000];
  var LEVELS_RENTAL = [24000000, 48000000, 60000000, 80000000, 100000000, 120000000];

  var FIELDS = ['sgSales', 'sgIndustry', 'sgTaxablePurchase', 'sgDeemedPurchase', 'sgFees', 'sgCardShare', 'sgCardOn'];

  var last = null;

  function industryById(id) {
    for (var i = 0; i < INDUSTRIES.length; i++) {
      if (INDUSTRIES[i].id === id) return INDUSTRIES[i];
    }
    return INDUSTRIES[0];
  }

  function readState() {
    return {
      sales: Math.max(0, B.num($('#sgSales').value)),
      industry: industryById($('#sgIndustry').value),
      taxablePurchase: Math.max(0, B.num($('#sgTaxablePurchase').value)),
      deemedPurchase: Math.max(0, B.num($('#sgDeemedPurchase').value)),
      fees: Math.max(0, B.num($('#sgFees').value)),
      cardShare: B.clamp(B.num($('#sgCardShare').value), 0, 100),
      cardOn: !!($('#sgCardOn') && $('#sgCardOn').checked)
    };
  }

  /* ---------- 한 매출 규모에 대한 두 과세유형 계산 (연간) ---------- */
  function computeBoth(sales, s) {
    var ind = s.industry;
    var S = Math.max(0, sales);
    var exempt = S < SIMPLE_EXEMPT;
    var limit = ind.simpleLimit;
    var simpleAllowed = S < limit;

    /* ---- 간이과세 ---- */
    var simpleOut = S * ind.rate / 100 * 0.1;                          /* 공급대가 × 부가가치율 × 10% */
    var simplePurchaseBase = s.taxablePurchase + s.fees + (ind.deemed ? s.deemedPurchase : 0);
    var simplePurchaseCredit = simplePurchaseBase * SIMPLE_PURCHASE_CREDIT;

    /* 카드·현금영수증 매출세액공제 */
    var cardSales = S * s.cardShare / 100;
    var cardEligible = s.cardOn && (S / 1.1) <= CARD_SALES_LIMIT;
    var cardCredit = cardEligible ? Math.min(cardSales * CARD_CREDIT_RATE, CARD_CREDIT_CAP) : 0;
    var cardOverCap = cardEligible && cardSales * CARD_CREDIT_RATE > CARD_CREDIT_CAP;

    var simpleCreditRaw = simplePurchaseCredit + cardCredit;
    var simpleTax = exempt ? 0 : Math.max(0, simpleOut - simpleCreditRaw);
    var simpleCreditUsed = exempt ? 0 : Math.min(simpleCreditRaw, simpleOut);
    var simpleEffRate = S > 0 ? simpleTax / S * 100 : 0;

    /* ---- 일반과세 ---- */
    var genOut = S * 10 / 110;
    var genInputTaxable = s.taxablePurchase * 10 / 110;
    var genInputFees = s.fees * 10 / 110;

    /* 의제매입: 과세기간(반기) 과세표준 기준 한도율·공제율 */
    var halfBase = S / 1.1 / 2;
    var limitRate = halfBase <= 100000000 ? 0.75 : (halfBase <= 200000000 ? 0.70 : 0.60);
    var deemedRate = halfBase <= 200000000 ? DEEMED_PREF : DEEMED_STD;
    var deemedCapAnnual = halfBase * limitRate * 2;                    /* 연간 환산 한도 매입액 */
    var deemedBase = ind.deemed ? Math.min(s.deemedPurchase, deemedCapAnnual) : 0;
    var genDeemed = ind.deemed ? deemedBase * deemedRate : 0;

    var genCreditRaw = genInputTaxable + genInputFees + genDeemed + cardCredit;
    var genRaw = genOut - genCreditRaw;
    var genTax = Math.max(0, genRaw);
    var genRefund = Math.max(0, -genRaw);
    var genEffRate = S > 0 ? (genTax - genRefund) / S * 100 : 0;

    var diff = genTax - simpleTax;   /* > 0 이면 간이과세가 유리 */

    return {
      S: S, ind: ind, limit: limit, exempt: exempt, simpleAllowed: simpleAllowed,
      simpleOut: simpleOut, simplePurchaseBase: simplePurchaseBase, simplePurchaseCredit: simplePurchaseCredit,
      cardSales: cardSales, cardCredit: cardCredit, cardEligible: cardEligible, cardOverCap: cardOverCap,
      simpleCreditRaw: simpleCreditRaw, simpleCreditUsed: simpleCreditUsed, simpleTax: simpleTax,
      simpleEffRate: simpleEffRate,
      genOut: genOut, genInputTaxable: genInputTaxable, genInputFees: genInputFees,
      halfBase: halfBase, limitRate: limitRate, deemedRate: deemedRate, deemedCapAnnual: deemedCapAnnual,
      deemedBase: deemedBase, genDeemed: genDeemed, genCreditRaw: genCreditRaw,
      genTax: genTax, genRefund: genRefund, genEffRate: genEffRate,
      diff: diff
    };
  }

  function syncControls() {
    var ind = industryById($('#sgIndustry').value);
    var wrap = $('#wrapDeemed');
    if (wrap) {
      wrap.hidden = !ind.deemed;
      wrap.classList.toggle('is-disabled', !ind.deemed);
    }
    var shareWrap = $('#wrapCardShare');
    if (shareWrap) shareWrap.classList.toggle('is-disabled', !($('#sgCardOn') && $('#sgCardOn').checked));
    var noteEl = $('#industryNote');
    if (noteEl) noteEl.textContent = ind.name + ' — 부가가치율 ' + ind.rate + '% (' + ind.note + ')';
  }

  /* ---------- 렌더링 ---------- */
  function render() {
    syncControls();
    var s = readState();
    var ind = s.industry;
    var r = computeBoth(s.sales, s);
    last = { s: s, r: r };

    var limit = ind.simpleLimit;
    var overLimit = s.sales >= limit;
    var exempt = s.sales > 0 && s.sales < SIMPLE_EXEMPT;
    var noSales = s.sales <= 0;
    var simpleBetter = r.simpleTax < r.genTax;
    var genBetter = r.genTax < r.simpleTax;
    var tie = !simpleBetter && !genBetter;
    var diffAbs = Math.abs(r.diff);

    /* 히어로 */
    var hero = $('#heroCard');
    var badge = $('#resBadge');
    var label = $('#resLabel');
    var big = $('#resBig');
    var sub = $('#resSub');
    var heroTone = '';

    if (noSales) {
      B.setText(badge, '연 매출 입력');
      B.setText(label, '연 매출(공급대가)을 입력하면 간이·일반 유불리를 비교합니다');
      B.setHTML(big, '0<span class="unit">원</span>');
      B.setText(sub, '매출·매입·수수료를 넣으면 두 과세유형의 연간 부가세 차이를 계산합니다.');
    } else if (exempt) {
      B.setText(badge, '간이과세 납부면제');
      B.setText(label, '간이과세 납부의무 면제 — 낼 부가세 0원');
      B.setHTML(big, '0<span class="unit">원</span>');
      B.setHTML(sub,
        '연 공급대가 <b>' + B.won(s.sales) + '</b>은 4,800만 원 미만이라 간이과세 납부의무가 면제됩니다(신고서 제출은 필요). ' +
        '같은 조건 일반과세라면 <b>' + B.won(r.genTax) + '</b>을 냅니다 — 차이 <b>' + B.won(r.genTax) + '</b>');
    } else if (overLimit) {
      B.setText(badge, '간이과세 기준 초과');
      B.setText(label, '일반과세 전환 대상 — 일반과세 예상 납부세액');
      B.setHTML(big, B.fmt(r.genTax) + '<span class="unit">원</span>');
      B.setHTML(sub,
        '직전 연도 공급대가가 <b>' + B.won(limit) + '</b> 이상이면 간이과세를 유지할 수 없고 다음 해 7월 1일부터 일반과세자로 전환됩니다. ' +
        '참고로 같은 조건의 간이과세 계산상 세액은 <b>' + B.won(r.simpleTax) + '</b>입니다.');
      heroTone = 'tone-bad';
    } else if (simpleBetter) {
      B.setText(badge, '간이과세 유리');
      B.setText(label, '간이과세가 더 유리한 연간 부가세 차이 (절세액)');
      B.setHTML(big, B.fmt(diffAbs) + '<span class="unit">원</span>');
      B.setHTML(sub,
        '연 공급대가 <b>' + B.won(s.sales) + '</b> · ' + ind.name + '(' + ind.rate + '%) 기준 — ' +
        '간이과세 <b>' + B.won(r.simpleTax) + '</b> vs 일반과세 <b>' + B.won(r.genTax) + '</b> · 월 <b>' + B.won(diffAbs / 12) + '</b> 차이');
    } else if (genBetter) {
      B.setText(badge, '일반과세 유리');
      B.setText(label, '일반과세가 더 유리한 연간 부가세 차이');
      B.setHTML(big, B.fmt(diffAbs) + '<span class="unit">원</span>');
      B.setHTML(sub,
        '연 공급대가 <b>' + B.won(s.sales) + '</b> · ' + ind.name + '(' + ind.rate + '%) 기준 — ' +
        '간이과세 <b>' + B.won(r.simpleTax) + '</b> vs 일반과세 <b>' + (r.genRefund > 0 ? '환급 ' + B.won(r.genRefund) : B.won(r.genTax)) + '</b> · 월 <b>' + B.won(diffAbs / 12) + '</b> 차이');
    } else {
      B.setText(badge, '사실상 동일');
      B.setText(label, '두 과세유형의 연간 부가세가 같습니다');
      B.setHTML(big, '0<span class="unit">원</span>');
      B.setHTML(sub, '연 공급대가 <b>' + B.won(s.sales) + '</b> 기준 간이과세·일반과세 모두 <b>' + B.won(r.simpleTax) + '</b>입니다.');
    }
    if (hero) {
      hero.classList.remove('tone-bad', 'tone-ok');
      if (heroTone) hero.classList.add(heroTone);
      else if (!noSales && !exempt && !overLimit && simpleBetter) hero.classList.add('tone-ok');
    }

    /* KPI */
    B.setText($('#kpiSimple'), exempt ? '0원 (면제)' : B.won(r.simpleTax));
    B.setText($('#kpiSimpleSub'), exempt
      ? '납부면제 · 계산상 매출세액 ' + B.won(r.simpleOut)
      : '실효 부담률 ' + B.pct(r.simpleEffRate) + ' · 매출세액 ' + B.won(r.simpleOut) + ' − 공제 ' + B.won(r.simpleCreditUsed));

    var genEl = $('#kpiGeneral');
    B.setText(genEl, r.genRefund > 0 ? '환급 ' + B.won(r.genRefund) : B.won(r.genTax));
    B.setText($('#kpiGeneralSub'), '실효 부담률 ' + B.pct(r.genEffRate) + ' · 매출세액 ' + B.won(r.genOut) + ' − 공제 ' + B.won(r.genCreditRaw));

    B.setText($('#kpiDiff'), noSales ? '0원' : B.won(diffAbs));
    B.setText($('#kpiDiffSub'), noSales ? '—' : (tie ? '두 유형 세액 동일' : (simpleBetter ? '간이과세가 유리' : '일반과세가 유리') + ' · 연간 차이'));

    B.setText($('#kpiDiffMonth'), noSales ? '0원' : B.won(diffAbs / 12));
    B.setText($('#kpiDiffMonthSub'), noSales ? '—' : '연간 차이를 12개월로 나눈 금액');

    B.setText($('#kpiExempt'), s.sales < SIMPLE_EXEMPT ? '면제 대상' : '면제 기준 초과');
    B.setText($('#kpiExemptSub'), s.sales < SIMPLE_EXEMPT
      ? '4,800만 원까지 ' + B.won(SIMPLE_EXEMPT - s.sales) + ' 남음'
      : '4,800만 원 초과 +' + B.won(s.sales - SIMPLE_EXEMPT));

    B.setText($('#kpiLimit'), overLimit ? '기준 초과' : '유지 가능');
    B.setText($('#kpiLimitSub'), overLimit
      ? '기준 ' + B.won(limit) + ' 초과 +' + B.won(s.sales - limit)
      : '기준 ' + B.won(limit) + '까지 ' + B.won(limit - s.sales) + ' 여유');

    /* 두 과세유형 카드 */
    var cardShareText = s.cardOn && r.cardEligible
      ? ' (카드매출 ' + B.fmt(r.cardSales) + '원 × 1.3%)'
      : (s.cardOn ? ' (공제 대상 아님)' : ' (미적용)');
    var simpleTag = exempt ? '납부면제' : (overLimit ? '유지 불가' : (simpleBetter ? '유리' : (tie ? '동일' : '불리')));
    var genTag = r.genRefund > 0 ? '환급' : (genBetter ? '유리' : (tie ? '동일' : '불리'));

    var simpleRows =
      '<li><span>과세표준 (공급대가)</span><b>' + B.won(r.S) + '</b></li>' +
      '<li><span>매출세액 (공급대가 × ' + ind.rate + '% × 10%)</span><b>' + B.won(r.simpleOut) + '</b></li>';
    if (exempt) {
      simpleRows +=
        '<li><span>납부의무 면제 (공급대가 4,800만 원 미만)</span><b>−' + B.fmt(r.simpleOut) + '원</b></li>' +
        '<li class="is-total"><span>납부세액</span><b>0원</b></li>';
    } else {
      simpleRows +=
        '<li><span>매입 공제 (적격매입 ' + B.fmt(r.simplePurchaseBase) + '원 × 0.5%)</span><b>−' + B.fmt(r.simplePurchaseCredit) + '원</b></li>' +
        '<li><span>카드·현금영수증 공제' + cardShareText + '</span><b>−' + B.fmt(r.cardCredit) + '원</b></li>' +
        '<li class="is-total"><span>납부세액</span><b>' + B.won(r.simpleTax) + '</b></li>';
    }
    var simpleCard =
      '<div class="plat-card vs-simple' + (simpleBetter && !exempt && !overLimit ? ' is-first' : '') + '">' +
      '<div class="plat-head"><span class="plat-dot"></span>간이과세<span class="rank-badge">' + simpleTag + '</span></div>' +
      '<div class="plat-plan">공급대가 × 부가가치율 ' + ind.rate + '% × 10% − 공제세액</div>' +
      '<div class="plat-big">' + B.fmt(r.simpleTax) + '<span class="unit">원</span></div>' +
      '<div class="plat-sub">연간 납부세액 · 실효 부담률 ' + B.pct(r.simpleEffRate) + '</div>' +
      '<ul>' + simpleRows + '</ul>' +
      '</div>';

    var genRows =
      '<li><span>매출세액 (공급대가 × 10/110)</span><b>' + B.won(r.genOut) + '</b></li>' +
      '<li><span>과세 매입세액 (' + B.fmt(s.taxablePurchase) + '원 × 10/110)</span><b>−' + B.fmt(r.genInputTaxable) + '원</b></li>' +
      '<li><span>배달·결제 수수료 매입세액 (' + B.fmt(s.fees) + '원 × 10/110)</span><b>−' + B.fmt(r.genInputFees) + '원</b></li>';
    if (ind.deemed) {
      genRows +=
        '<li><span>의제매입세액 (' + B.fmt(r.deemedBase) + '원 × ' + (r.deemedRate === DEEMED_PREF ? '9/109' : '8/108') + ', 한도 ' + Math.round(r.limitRate * 100) + '%)</span><b>−' + B.fmt(r.genDeemed) + '원</b></li>';
    }
    genRows += '<li><span>카드 매출세액공제' + cardShareText + '</span><b>−' + B.fmt(r.cardCredit) + '원</b></li>';
    if (r.genRefund > 0) {
      genRows += '<li><span>환급 예상 (매입세액이 매출세액보다 큼)</span><b>+' + B.fmt(r.genRefund) + '원</b></li>';
    }
    genRows += '<li class="is-total"><span>' + (r.genRefund > 0 ? '납부세액 (환급)' : '납부세액') + '</span><b>' + B.won(r.genTax) + '</b></li>';

    var genCard =
      '<div class="plat-card vs-general' + (genBetter || r.genRefund > 0 ? ' is-first' : '') + '">' +
      '<div class="plat-head"><span class="plat-dot"></span>일반과세<span class="rank-badge">' + genTag + '</span></div>' +
      '<div class="plat-plan">매출세액(공급대가 × 10/110) − 매입세액·의제매입·카드 공제</div>' +
      '<div class="plat-big">' + B.fmt(r.genTax) + '<span class="unit">원</span></div>' +
      '<div class="plat-sub">연간 납부세액 · 실효 부담률 ' + B.pct(r.genEffRate) + '</div>' +
      '<ul>' + genRows + '</ul>' +
      '</div>';

    B.setHTML($('#vsGrid'), simpleCard + genCard);

    /* 안내·경고 */
    var notes = [];
    if (noSales) {
      notes.push('연 매출(공급대가, 부가세 포함)을 입력하면 간이과세와 일반과세의 납부세액을 비교합니다.');
    }
    if (overLimit) {
      notes.push('<b>간이과세 기준 초과:</b> 직전 연도 공급대가가 ' + B.won(limit) + ' 이상이면 간이과세를 유지할 수 없고, 그 해 다음 해 7월 1일부터 일반과세자로 전환됩니다(부가가치세법 제61조·제62조). 간이과세 숫자는 비교 참고용입니다.');
    }
    if (ind.id === 'rental') {
      notes.push('<b>부동산임대업 기준:</b> 부동산임대업·과세유흥장소는 직전 연도 공급대가 <b>4,800만 원 미만</b>이어야 간이과세자입니다(법 제61조①3호).');
    }
    if (exempt) {
      notes.push('<b>간이과세 납부면제:</b> 공급대가 4,800만 원 미만이면 납부의무가 면제됩니다. 다만 신고서 제출은 해야 하고, 사업자등록 지연 등 가산세는 면제되지 않습니다(법 제69조).');
    }
    if (s.sales === SIMPLE_EXEMPT) {
      notes.push('<b>경계값:</b> 공급대가가 정확히 4,800만 원이면 "미만"이 아니므로 납부의무 면제가 적용되지 않습니다.');
    }
    if (s.sales === SIMPLE_LIMIT) {
      notes.push('<b>경계값:</b> 공급대가가 정확히 1억 400만 원이면 "미만"이 아니므로 간이과세 대상에서 빠집니다(일반과세 전환).');
    }
    if (ind.id === 'manufacture') {
      notes.push('제조업(일부 예외), 도매업·상품중개업, 부동산매매업, 전문직(변호사·세무사·의사 등), 복식부기의무자는 간이과세 대상에서 제외될 수 있습니다(시행령 제109조②).');
    }
    if (s.cardOn && !r.cardEligible) {
      notes.push('<b>카드 매출세액공제 제외:</b> 직전 연도 공급가액이 10억 원을 넘는 개인사업자이거나 소비자 대상 업종이 아니면 1.3% 공제를 받지 못합니다. 공제 없이 계산했습니다.');
    }
    if (r.cardOverCap) {
      notes.push('<b>카드 공제 한도:</b> 카드 매출세액공제는 연간 <b>1,000만 원</b>이 한도라 한도까지만 반영했습니다(법 제46조①3호).');
    }
    if (!exempt && !overLimit && genBetter) {
      notes.push('<b>일반과세가 유리한 이유:</b> 매입세액 공제(과세 매입·의제매입·수수료)가 커서 간이과세(공급대가 × ' + ind.rate + '% × 10% − 0.5% 공제)보다 부담이 적습니다.');
    }
    if (!exempt && !overLimit && simpleBetter && s.cardOn && r.cardCredit > 0) {
      notes.push('<b>간이과세가 유리한 이유:</b> 간이과세는 공급대가의 ' + (ind.rate / 10) + '%만 매출세액으로 잡고 카드·현금영수증 공제(1.3%)와 매입 공제(0.5%)를 빼기 때문입니다.');
    }
    var noticeEl = $('#sgNotice');
    if (noticeEl) {
      noticeEl.innerHTML = notes.length
        ? '<div class="callout is-info"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg><div>' + notes.join('<br>') + '</div></div>'
        : '';
    }

    /* 연 매출 구간별 비교표 */
    var levels = (ind.id === 'rental' ? LEVELS_RENTAL : LEVELS).slice();
    if (s.sales > 0 && levels.indexOf(Math.round(s.sales)) === -1) levels.push(Math.round(s.sales));
    levels.sort(function (a, b) { return a - b; });
    var rows = '';
    levels.forEach(function (T) {
      var scale = s.sales > 0 ? T / s.sales : 1;
      var scaled = {
        industry: ind,
        taxablePurchase: s.taxablePurchase * scale,
        deemedPurchase: s.deemedPurchase * scale,
        fees: s.fees * scale,
        cardShare: s.cardShare,
        cardOn: s.cardOn
      };
      var rr = computeBoth(T, scaled);
      var d = rr.genTax - rr.simpleTax;
      var isCur = Math.abs(T - s.sales) < 0.5;
      var diffCell;
      if (d > 0) diffCell = '<span class="pos">간이 +' + B.fmt(d) + '</span>';
      else if (d < 0) diffCell = '<span class="neg">일반 +' + B.fmt(-d) + '</span>';
      else diffCell = '동일';
      rows +=
        '<tr' + (isCur ? ' class="is-current"' : '') + '>' +
        '<td>' + B.won(T) + (isCur ? ' <b>현재</b>' : '') + '</td>' +
        '<td>' + (rr.simpleAllowed ? (rr.exempt ? '0원 (면제)' : B.fmt(rr.simpleTax) + '원') : '<span class="muted">유지 불가</span>') + '</td>' +
        '<td>' + (rr.genRefund > 0 ? '환급 ' + B.fmt(rr.genRefund) + '원' : B.fmt(rr.genTax) + '원') + '</td>' +
        '<td>' + diffCell + '</td>' +
        '<td>' + (rr.simpleAllowed ? (rr.exempt ? '—' : B.pct(rr.simpleEffRate)) : '—') + '</td>' +
        '</tr>';
    });
    B.setHTML($('#levelBody'), rows);
    B.setText($('#levelNote'),
      '매입(과세 ' + B.fmt(s.taxablePurchase) + '원·면세 ' + B.fmt(ind.deemed ? s.deemedPurchase : 0) + '원)과 수수료(' + B.fmt(s.fees) + '원), 카드 매출 비중(' + s.cardShare + '%)은 현재 입력값과 같은 비율로 매출에 비례해 환산한 추정치입니다. 간이과세는 매출 ' + B.won(limit) + ' 이상이면 "유지 불가"(일반 전환 대상)입니다.');

    /* 모바일 바 */
    B.setText($('#mbMain'), noSales ? '연 매출을 입력하세요' : (exempt ? '간이과세 납부면제 0원' : (tie ? '두 유형 세액 동일' : (simpleBetter ? '간이과세 유리 ' : '일반과세 유리 ') + B.won(diffAbs))));
    B.setText($('#mbSub'), '간이 ' + B.won(r.simpleTax) + ' · 일반 ' + (r.genRefund > 0 ? '환급 ' + B.won(r.genRefund) : B.won(r.genTax)));
  }

  /* ---------- 저장/복원 ---------- */
  function save() {
    var o = {};
    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      o[id] = el.type === 'checkbox' ? el.checked : el.value;
    });
    B.store.set(STORAGE_KEY, o);
  }

  function load() {
    var saved = B.store.get(STORAGE_KEY);
    if (!saved) return false;
    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el || !(id in saved)) return;
      if (el.type === 'checkbox') el.checked = !!saved[id];
      else el.value = saved[id];
    });
    return true;
  }

  function buildSummary() {
    if (!last) return '';
    var s = last.s;
    var r = last.r;
    var verdict;
    if (r.S <= 0) verdict = '연 매출 미입력';
    else if (r.exempt) verdict = '간이과세 납부면제(0원)';
    else if (r.S >= r.limit) verdict = '간이과세 기준 초과(일반과세 전환 대상)';
    else if (r.diff > 0) verdict = '간이과세가 ' + B.won(r.diff) + ' 유리';
    else if (r.diff < 0) verdict = '일반과세가 ' + B.won(-r.diff) + ' 유리';
    else verdict = '두 유형 동일';
    return [
      '[간이과세 vs 일반과세 비교 결과]',
      '연 공급대가 ' + B.won(r.S) + ' · ' + s.industry.name + ' (부가가치율 ' + s.industry.rate + '%)',
      '간이과세 납부세액 ' + B.won(r.simpleTax) + ' (매출세액 ' + B.won(r.simpleOut) + ' − 공제 ' + B.won(r.simpleCreditUsed) + ')',
      '일반과세 납부세액 ' + (r.genRefund > 0 ? '환급 ' + B.won(r.genRefund) : B.won(r.genTax)) + ' (매출세액 ' + B.won(r.genOut) + ' − 공제 ' + B.won(r.genCreditRaw) + ')',
      '→ ' + verdict + (r.S > 0 && r.diff !== 0 ? ' (월 ' + B.won(Math.abs(r.diff) / 12) + ' 차이)' : ''),
      '— 사장님 계산기'
    ].join('\n');
  }

  function resetAll() {
    B.resetToDefaults(document);
    B.store.remove(STORAGE_KEY);
    render();
    save();
    B.toast('입력값을 처음 상태로 되돌렸습니다');
  }

  function init() {
    B.initNumberInputs(document);
    load();

    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      if (id === 'sgIndustry') return; /* 업종 변경은 아래에서 따로 처리 */
      var evt = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
      el.addEventListener(evt, function () { render(); save(); });
    });

    var indSel = $('#sgIndustry');
    if (indSel) {
      indSel.addEventListener('change', function () {
        var ind = industryById(indSel.value);
        var cardEl = $('#sgCardOn');
        if (cardEl) cardEl.checked = !!ind.card;
        render();
        save();
      });
    }

    $$('.chip[data-sales]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var v = Number(chip.dataset.sales);
        if (!isFinite(v) || v <= 0) return;
        $('#sgSales').value = B.fmt(v);
        $$('.chip[data-sales]').forEach(function (c) {
          var on = c === chip;
          c.classList.toggle('is-active', on);
          c.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        render();
        save();
      });
    });

    B.bindActionButtons({ getSummary: buildSummary, reset: resetAll });

    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
