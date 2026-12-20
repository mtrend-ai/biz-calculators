/* =========================================================
   사장님 부가세 적립금 · 일일 손익분기점 계산기
   2027년 기준 (2026-12-20 확인)
     - 부가가치세율 10% · 음식점업 간이과세 부가가치율 15%(실효 1.5%)
     - 일반과세자: 매출세액(공급대가 × 10/110) − 매입세액(과세 매입 × 10%)
       · 매입세액: 세금계산서 받는 원가 매입, 카드·배달 수수료 부가세, 과세 고정비
       · 의제매입세액공제(개인 음식점): 9/109 (과세기간 과세표준 2억 이하, 2028.12.31까지)
         한도: 반기 과세표준 1억 이하 75% / 1억 초과~2억 70% / 2억 초과 60% (2027.12.31까지)
       · 신용카드등 매출세액공제(개인사업자): 1.3%, 연 1,000만원 한도 (2027.12.31까지)
     - 간이과세자: 공급대가 × 15% × 10% − 매입 공제(공급대가 × 0.5%) − 카드 매출 공제(1.3%)
       · 연 매출 4,800만원 미만은 납부 면제(신고는 필요), 1억 400만원 이상은 일반과세자 대상
     - 손익분기점: 매출 − 원가 − 수수료 − 고정비 − 부가세 = 0 이 되는 월 매출을 계산해 영업일수로 나눔
   ========================================================= */
(function () {
  'use strict';

  var B = window.BizCalc;
  var $ = B.$;
  var $$ = B.$$;
  var STORAGE_KEY = 'bizcalc:vat-reserve:v1';

  var VAT_RATE = 0.10;
  var SIMPLE_VALUE_RATE = 0.15;      /* 음식점업 간이과세 부가가치율 15% */
  var SIMPLE_INPUT_CREDIT = 0.005;   /* 간이과세 매입 공제 0.5% */
  var CARD_CREDIT_RATE = 0.013;      /* 신용카드등 매출세액공제 1.3% (2027.12.31까지) */
  var CARD_CREDIT_ANNUAL_CAP = 10000000; /* 연간 한도 1,000만원 */
  var DEEMED_RATE_STD = 8 / 108;     /* 개인 음식점 기본 8/108 */
  var DEEMED_RATE_PREF = 9 / 109;    /* 과세표준 2억 이하 우대 9/109 (2028.12.31까지) */
  var SIMPLE_EXEMPT_ANNUAL = 48000000;   /* 간이과세 납부 면제 기준 */
  var SIMPLE_ELIGIBLE_ANNUAL = 104000000; /* 간이과세 적용 기준 */
  var TABLE_SALES = [10000000, 20000000, 30000000, 40000000, 50000000, 70000000, 100000000];

  var FIELDS = [
    'monthlySales', 'costRate', 'taxablePurchaseRate', 'deemedPurchase',
    'payRate', 'fixedCost', 'fixedTaxableRate', 'workDays', 'avgTicket'
  ];
  var CHECKS = ['deemedOn', 'cardCreditOn'];
  var last = null;

  function readState() {
    return {
      taxType: $('#taxType') && $('#taxType').value === 'simple' ? 'simple' : 'general',
      monthlySales: Math.max(0, B.num($('#monthlySales').value)),
      costRate: B.clamp(B.num($('#costRate').value), 0, 100),
      taxablePurchaseRate: B.clamp(B.num($('#taxablePurchaseRate').value), 0, 100),
      deemedOn: !!($('#deemedOn') && $('#deemedOn').checked),
      deemedPurchase: Math.max(0, B.num($('#deemedPurchase').value)),
      cardCreditOn: !!($('#cardCreditOn') && $('#cardCreditOn').checked),
      payRate: B.clamp(B.num($('#payRate').value), 0, 100),
      fixedCost: Math.max(0, B.num($('#fixedCost').value)),
      fixedTaxableRate: B.clamp(B.num($('#fixedTaxableRate').value), 0, 100),
      workDays: B.clamp(B.num($('#workDays').value), 1, 31),
      avgTicket: Math.max(0, B.num($('#avgTicket').value))
    };
  }

  /* ---------- 부가세 계산 (월 매출 S 기준) ---------- */
  function computeVat(S, s) {
    var Sg = S / 1.1;
    var C = S * s.costRate / 100;
    var G = s.fixedCost;
    var cardCredit = s.cardCreditOn ? Math.min(S * CARD_CREDIT_RATE, CARD_CREDIT_ANNUAL_CAP / 12) : 0;
    var annualSales = S * 12;

    if (s.taxType === 'simple') {
      var exempt = annualSales < SIMPLE_EXEMPT_ANNUAL;
      var simpleTax = S * SIMPLE_VALUE_RATE * VAT_RATE;
      var purchaseBase = C * s.taxablePurchaseRate / 100 + G * s.fixedTaxableRate / 100;
      var inputCredit = exempt ? 0 : purchaseBase * SIMPLE_INPUT_CREDIT;
      var cardUse = exempt ? 0 : cardCredit;
      var vatRawSimple = simpleTax - inputCredit - cardUse;
      var vatSimple = Math.max(0, vatRawSimple);
      return {
        mode: 'simple', exempt: exempt, annualSales: annualSales, Sg: Sg, cost: C,
        outputVat: exempt ? 0 : simpleTax,
        simpleTax: simpleTax,
        inputCost: 0, inputFee: 0, inputFixed: 0, deemedInput: 0,
        inputCredit: inputCredit, purchaseBase: purchaseBase, cardCredit: cardUse,
        totalInput: inputCredit + cardUse,
        vatRaw: exempt ? 0 : vatRawSimple, vat: exempt ? 0 : vatSimple,
        refund: exempt ? 0 : Math.max(0, -vatRawSimple)
      };
    }

    /* 일반과세자 */
    var outputVat = S / 11;
    var inputCost = C * s.taxablePurchaseRate / 100 * VAT_RATE;
    var inputFee = Sg * s.payRate / 100 * VAT_RATE;
    var inputFixed = G * s.fixedTaxableRate / 100 * VAT_RATE;

    /* 의제매입세액공제: 반기 과세표준 기준 한도율·공제율 (개인 음식점) */
    var halfBase = Sg * 6;
    var limitRate = halfBase <= 100000000 ? 0.75 : (halfBase <= 200000000 ? 0.70 : 0.60);
    var deemedRate = halfBase <= 200000000 ? DEEMED_RATE_PREF : DEEMED_RATE_STD;
    var deemedMonthlyCap = halfBase * limitRate / 6;
    var deemedBase = s.deemedOn ? Math.min(s.deemedPurchase, deemedMonthlyCap) : 0;
    var deemedInput = s.deemedOn ? deemedBase * deemedRate : 0;

    var totalInput = inputCost + inputFee + inputFixed + deemedInput + cardCredit;
    var vatRaw = outputVat - totalInput;
    return {
      mode: 'general', exempt: false, annualSales: annualSales, Sg: Sg, cost: C,
      outputVat: outputVat,
      inputCost: inputCost, inputFee: inputFee, inputFixed: inputFixed,
      deemedRate: deemedRate, limitRate: limitRate, deemedMonthlyCap: deemedMonthlyCap,
      deemedBase: deemedBase, deemedInput: deemedInput, cardCredit: cardCredit,
      totalInput: totalInput, vatRaw: vatRaw, vat: Math.max(0, vatRaw), refund: Math.max(0, -vatRaw)
    };
  }

  /* ---------- 손익분기점 계산 ----------
     이익(S) = S − 원가율·S − 수수료율·S − 고정비 − 부가세(S)
     부가세(S) = max(0, A·S − B): 변동 공제는 현재 매출 기준 비율로 추정 */
  function computeBep(s, curVat) {
    var c = s.costRate / 100;
    var r = s.payRate / 100;
    var G = s.fixedCost;
    var A = 0, Bv = 0;

    if (s.taxType === 'simple') {
      if (!curVat.exempt) {
        A = SIMPLE_VALUE_RATE * VAT_RATE - SIMPLE_INPUT_CREDIT * c * s.taxablePurchaseRate / 100 - (s.cardCreditOn ? CARD_CREDIT_RATE : 0);
        Bv = SIMPLE_INPUT_CREDIT * G * s.fixedTaxableRate / 100;
      }
    } else {
      var dRate = s.monthlySales > 0 ? curVat.deemedInput / s.monthlySales : 0;
      var cardRate = s.monthlySales > 0 ? curVat.cardCredit / s.monthlySales : 0;
      A = (1 - r) / 11 - VAT_RATE * c * s.taxablePurchaseRate / 100 - dRate - cardRate;
      Bv = VAT_RATE * G * s.fixedTaxableRate / 100;
    }

    var marginNoVat = 1 - c - r;              /* 부가세를 빼기 전 공헌이익률 */
    var bep0 = marginNoVat > 1e-9 ? G / marginNoVat : NaN;
    var feasible = true;
    var bepMonthly;

    if (A <= 1e-9 || Bv <= 0) {
      bepMonthly = bep0;
    } else {
      var threshold = Bv / A;
      if (isFinite(bep0) && bep0 <= threshold + 1e-9) {
        bepMonthly = bep0;
        Bv = 0;                               /* 손익분기점에서는 부가세가 0 */
      } else {
        var denom = marginNoVat - A;
        feasible = denom > 1e-9;
        bepMonthly = feasible ? (G - Bv) / denom : NaN;
      }
    }
    if (!isFinite(bepMonthly) || bepMonthly < 0) feasible = false;

    var daily = feasible ? bepMonthly / s.workDays : NaN;
    var orders = feasible && s.avgTicket > 0 ? daily / s.avgTicket : NaN;
    var vatAtBep = feasible && A > 1e-9 && Bv > 0 ? Math.max(0, A * bepMonthly - Bv) : 0;
    var contribution = feasible ? (1 - c - r - (bepMonthly > 0 ? vatAtBep / bepMonthly : 0)) : marginNoVat - A;

    return {
      c: c, r: r, A: A, B: Bv, marginNoVat: marginNoVat,
      bepMonthly: bepMonthly, daily: daily, orders: orders,
      contribution: contribution, feasible: feasible
    };
  }

  function compute(s) {
    var curVat = computeVat(s.monthlySales, s);
    var bep = computeBep(s, curVat);
    var C = s.monthlySales * s.costRate / 100;
    var profit = s.monthlySales - C - s.monthlySales * s.payRate / 100 - s.fixedCost - curVat.vat;
    return { vat: curVat, bep: bep, cost: C, profit: profit };
  }

  function updateTypeChips() {
    var cur = $('#taxType') ? $('#taxType').value : 'general';
    $$('.chip[data-txtype]').forEach(function (chip) {
      var on = chip.dataset.txtype === cur;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /* ---------- 렌더 ---------- */
  function render() {
    updateTypeChips();
    var s = readState();
    var r = compute(s);
    var v = r.vat;
    var bep = r.bep;
    last = { s: s, r: r };

    var isSimple = s.taxType === 'simple';
    var vatPct = s.monthlySales > 0 ? (v.vat / s.monthlySales) * 100 : 0;

    /* 과세 유형에 따른 안내/표시 전환 */
    var generalOnly = $$('.only-general');
    generalOnly.forEach(function (el) { el.hidden = isSimple; });
    var simpleOnly = $$('.only-simple');
    simpleOnly.forEach(function (el) { el.hidden = !isSimple; });

    /* 히어로 */
    var hero = $('#heroCard');
    if (hero) hero.classList.toggle('tone-bad', r.profit < 0);
    var badgeText;
    if (isSimple && v.exempt) badgeText = '납부 면제 (연 4,800만 원 미만)';
    else if (!isSimple && v.refund > 0) badgeText = '환급·이월 예상';
    else badgeText = '매출의 ' + B.pct(vatPct, 2);

    B.setText($('#resVatBadge'), badgeText);
    B.setHTML($('#resVat'), B.fmt(v.vat) + '<span class="unit">원</span>');

    var subText;
    if (isSimple && v.exempt) {
      subText = '연 매출 <b>' + B.won(v.annualSales) + '</b>으로 간이과세 납부 면제 대상(연 4,800만 원 미만)입니다. 납부할 세금은 0원이지만 <b>신고서는 내야 합니다.</b>';
    } else if (isSimple) {
      subText = '월 매출 <b>' + B.won(s.monthlySales) + '</b> 기준 — 간이과세 납부세액 <b>' + B.won(v.simpleTax) + '</b> − 매입 공제 <b>' + B.won(v.inputCredit) + '</b> − 카드 매출 공제 <b>' + B.won(v.cardCredit) + '</b> = <b>' + B.won(v.vat) + '</b>';
    } else if (v.refund > 0) {
      subText = '매출세액 <b>' + B.won(v.outputVat) + '</b>보다 매입세액 공제 <b>' + B.won(v.totalInput) + '</b>가 커서 <b>' + B.won(v.refund) + '</b> 환급·이월이 예상됩니다. 매달 떼어둘 금액은 0원입니다.';
    } else {
      subText = '월 매출 <b>' + B.won(s.monthlySales) + '</b> 기준 — 매출세액 <b>' + B.won(v.outputVat) + '</b> − 매입세액 공제 <b>' + B.won(v.totalInput) + '</b> = <b>' + B.won(v.vat) + '</b> · 연간 <b>' + B.won(v.vat * 12) + '</b>';
    }
    B.setHTML($('#resVatSub'), subText);

    /* KPI */
    B.setText($('#kpiDailyBep'), bep.feasible ? B.won(bep.daily) : '달성 불가');
    B.setText($('#kpiDailyBepSub'), '월 ' + s.workDays + '일 영업 기준 · 하루 최소 매출');

    B.setText($('#kpiDailyOrders'), bep.feasible && isFinite(bep.orders) ? (B.pct(bep.orders, 1).replace('%', '') + '건') : '—');
    B.setText($('#kpiDailyOrdersSub'), '평균 객단가 ' + B.won(s.avgTicket) + ' 기준 · 소수 첫째 자리 반올림');

    B.setText($('#kpiMonthlyBep'), bep.feasible ? B.won(bep.bepMonthly) : '달성 불가');
    B.setText($('#kpiMonthlyBepSub'), '현재 월 매출의 ' + (s.monthlySales > 0 && bep.feasible ? B.pct((bep.bepMonthly / s.monthlySales) * 100) : '—'));

    var profitEl = $('#kpiProfit');
    B.setText(profitEl, B.won(r.profit));
    profitEl.classList.toggle('is-neg', r.profit < 0);
    B.setText($('#kpiProfitSub'), '현재 매출 기준 · 이익률 ' + (s.monthlySales > 0 ? B.pct((r.profit / s.monthlySales) * 100) : '—'));

    /* 부가세 적립금 내역 */
    var flow = '';
    if (!isSimple) {
      flow += '<tr class="sec"><th colspan="2">① 매출세액 (납부할 부가세 출발점)</th></tr>';
      flow += '<tr><th>월 카드·배달 매출 <span class="s">부가세 포함 금액</span></th><td class="num">' + B.won(s.monthlySales) + '</td></tr>';
      flow += '<tr><th>공급가액 <span class="s">매출 ÷ 1.1</span></th><td class="num">' + B.won(v.Sg) + '</td></tr>';
      flow += '<tr class="strong"><th>매출세액 <span class="s">매출 × 10/110</span></th><td class="num">' + B.won(v.outputVat) + '</td></tr>';

      flow += '<tr class="sec"><th colspan="2">② 매입세액 공제 (증빙 챙길수록 줄어듭니다)</th></tr>';
      flow += '<tr class="plus"><th>원가 매입 <span class="s">원가 ' + B.won(v.cost) + ' × 과세 매입 ' + s.taxablePurchaseRate + '% × 10%</span></th><td class="num">+' + B.fmt(v.inputCost) + '원</td></tr>';
      flow += '<tr class="plus"><th>카드·배달 수수료 <span class="s">공급가 ' + B.fmt(v.Sg) + ' × ' + s.payRate + '% × 10%</span></th><td class="num">+' + B.fmt(v.inputFee) + '원</td></tr>';
      flow += '<tr class="plus"><th>과세 고정비 <span class="s">' + B.fmt(s.fixedCost) + '원 × ' + s.fixedTaxableRate + '% × 10%</span></th><td class="num">+' + B.fmt(v.inputFixed) + '원</td></tr>';
      if (s.deemedOn) {
        flow += '<tr class="plus"><th>의제매입세액공제 <span class="s">면세 식재료 ' + B.fmt(s.deemedPurchase) + '원(한도 ' + B.fmt(v.deemedMonthlyCap) + '원) × ' + (v.deemedRate === DEEMED_RATE_PREF ? '9/109' : '8/108') + '</span></th><td class="num">+' + B.fmt(v.deemedInput) + '원</td></tr>';
      } else {
        flow += '<tr class="muted"><th>의제매입세액공제 <span class="s">미반영 설정</span></th><td class="num">0원</td></tr>';
      }
      if (s.cardCreditOn) {
        flow += '<tr class="plus"><th>신용카드등 매출세액공제 <span class="s">카드·배달 매출 × 1.3% (연 한도 1,000만 원)</span></th><td class="num">+' + B.fmt(v.cardCredit) + '원</td></tr>';
      } else {
        flow += '<tr class="muted"><th>신용카드등 매출세액공제 <span class="s">미반영 설정</span></th><td class="num">0원</td></tr>';
      }
      flow += '<tr class="strong"><th>매입세액 공제 합계</th><td class="num">+' + B.won(v.totalInput) + '</td></tr>';
      flow += '<tr class="sec"><th colspan="2">③ 매달 떼어둘 부가세</th></tr>';
      if (v.refund > 0) {
        flow += '<tr class="total"><th>예상 납부 부가세 (환급·이월 예상) <span class="s" style="font-weight:600">환급·이월 ' + B.won(v.refund) + '</span></th><td class="num">0원</td></tr>';
      } else {
        flow += '<tr class="total"><th>예상 납부 부가세 = 월 적립금 <span class="s" style="font-weight:600">매출의 ' + B.pct(vatPct, 2) + '</span></th><td class="num">' + B.won(v.vat) + '</td></tr>';
      }
      flow += '<tr><th>연간 적립 목표 (× 12개월)</th><td class="num">' + B.won(v.vat * 12) + '</td></tr>';
      flow += '<tr><th>반기(6개월) 모아둘 금액 <span class="s">1기·2기 확정신고 대비</span></th><td class="num">' + B.won(v.vat * 6) + '</td></tr>';
    } else {
      flow += '<tr class="sec"><th colspan="2">① 간이과세 매출세액 (음식점업 부가가치율 15%)</th></tr>';
      flow += '<tr><th>월 카드·배달 매출 <span class="s">공급대가(부가세 포함)</span></th><td class="num">' + B.won(s.monthlySales) + '</td></tr>';
      flow += '<tr class="strong"><th>매출세액 <span class="s">공급대가 × 15% × 10%</span></th><td class="num">' + B.won(v.simpleTax) + '</td></tr>';
      flow += '<tr class="sec"><th colspan="2">② 공제세액</th></tr>';
      flow += '<tr class="plus"><th>매입 공제 <span class="s">매입 공급대가 ' + B.fmt(v.purchaseBase) + '원 × 0.5%</span></th><td class="num">+' + B.fmt(v.inputCredit) + '원</td></tr>';
      flow += '<tr class="plus"><th>신용카드등 매출세액공제 <span class="s">카드·배달 매출 × 1.3% (연 한도 1,000만 원)</span></th><td class="num">+' + B.fmt(v.cardCredit) + '원</td></tr>';
      flow += '<tr class="sec"><th colspan="2">③ 매달 떼어둘 부가세</th></tr>';
      if (v.exempt) {
        flow += '<tr class="total"><th>예상 납부세액 <span class="s" style="font-weight:600">연 매출 4,800만 원 미만 납부 면제</span></th><td class="num">0원</td></tr>';
      } else {
        flow += '<tr class="total"><th>예상 납부세액 = 월 적립금 <span class="s" style="font-weight:600">매출의 ' + B.pct(vatPct, 2) + '</span></th><td class="num">' + B.won(v.vat) + '</td></tr>';
      }
      flow += '<tr><th>연간 적립 목표 (× 12개월)</th><td class="num">' + B.won(v.vat * 12) + '</td></tr>';
      flow += '<tr><th>7월 예정부과 <span class="s">직전 과세기간 납부세액의 50% (50만 원 미만 고지 없음)</span></th><td class="num">참고</td></tr>';
    }
    B.setHTML($('#vatFlowBody'), flow);

    /* 손익분기 계산 내역 */
    var bepFlow = '';
    var fixedNet = s.fixedCost - (isSimple
      ? (v.exempt ? 0 : s.fixedCost * s.fixedTaxableRate / 100 * SIMPLE_INPUT_CREDIT)
      : s.fixedCost * s.fixedTaxableRate / 100 * VAT_RATE);
    bepFlow += '<tr class="sec"><th colspan="2">① 1원을 팔 때 남는 비율 (공헌이익률)</th></tr>';
    bepFlow += '<tr class="minus"><th>음식 원가율</th><td class="num">−' + B.pct(s.costRate) + '</td></tr>';
    bepFlow += '<tr class="minus"><th>카드·배달 수수료율 <span class="s">매출 대비 현금 지출 기준</span></th><td class="num">−' + B.pct(s.payRate) + '</td></tr>';
    bepFlow += '<tr class="minus"><th>부가세 부담률 <span class="s">' + (isSimple ? '간이과세 실효세율 − 공제' : '매출세액 − 변동 매입세액 공제') + '</span></th><td class="num">' + (bep.feasible ? '−' + B.pct(Math.max(0, bep.A) * 100) : '—') + '</td></tr>';
    bepFlow += '<tr class="strong"><th>공헌이익률 <span class="s">1 − 원가율 − 수수료율 − 부가세 부담률</span></th><td class="num">' + (bep.feasible ? B.pct(bep.contribution * 100) : '—') + '</td></tr>';
    bepFlow += '<tr class="sec"><th colspan="2">② 고정비를 회수하는 최소 매출</th></tr>';
    bepFlow += '<tr><th>월 고정비 <span class="s">임대료·관리비·인건비·공과금 등</span></th><td class="num">' + B.won(s.fixedCost) + '</td></tr>';
    bepFlow += '<tr><th>고정비 매입세액 공제 반영 후 <span class="s">' + (isSimple ? '간이과세 매입 공제 0.5%' : '과세 고정비 ' + s.fixedTaxableRate + '% × 10%') + '</span></th><td class="num">' + B.won(fixedNet) + '</td></tr>';
    if (bep.feasible) {
      bepFlow += '<tr class="total"><th>월 손익분기 매출</th><td class="num">' + B.won(bep.bepMonthly) + '</td></tr>';
      bepFlow += '<tr><th>일일 손익분기 매출 <span class="s">÷ 월 ' + s.workDays + '일</span></th><td class="num">' + B.won(bep.daily) + '</td></tr>';
      bepFlow += '<tr><th>일일 손익분기 주문 수 <span class="s">÷ 평균 객단가 ' + B.fmt(s.avgTicket) + '원</span></th><td class="num">' + (isFinite(bep.orders) ? B.pct(bep.orders, 1).replace('%', '') + '건' : '—') + '</td></tr>';
      bepFlow += '<tr><th>현재 매출의 안전여유 <span class="s">(현재 매출 − 손익분기 매출) ÷ 현재 매출</span></th><td class="num">' + (s.monthlySales > 0 ? B.pct(((s.monthlySales - bep.bepMonthly) / s.monthlySales) * 100) : '—') + '</td></tr>';
    } else {
      bepFlow += '<tr class="total"><th>월 손익분기 매출</th><td class="num">달성 불가</td></tr>';
    }
    bepFlow += '<tr class="sec"><th colspan="2">③ 현재 매출 기준 한 달 손익</th></tr>';
    bepFlow += '<tr><th>월 매출</th><td class="num">' + B.won(s.monthlySales) + '</td></tr>';
    bepFlow += '<tr class="minus"><th>음식 원가 (' + s.costRate + '%)</th><td class="num">−' + B.won(r.cost) + '</td></tr>';
    bepFlow += '<tr class="minus"><th>카드·배달 수수료 (' + s.payRate + '%)</th><td class="num">−' + B.won(s.monthlySales * s.payRate / 100) + '</td></tr>';
    bepFlow += '<tr class="minus"><th>월 고정비</th><td class="num">−' + B.won(s.fixedCost) + '</td></tr>';
    bepFlow += '<tr class="minus"><th>부가세 적립금 (월)</th><td class="num">−' + B.won(v.vat) + '</td></tr>';
    bepFlow += '<tr class="total' + (r.profit < 0 ? ' is-neg' : '') + '"><th>월 예상 영업이익</th><td class="num">' + B.won(r.profit) + '</td></tr>';
    B.setHTML($('#bepFlowBody'), bepFlow);

    /* 월 매출별 부가세 적립금 표 */
    var sales = TABLE_SALES.slice();
    if (s.monthlySales > 0 && sales.indexOf(Math.round(s.monthlySales)) === -1) sales.push(Math.round(s.monthlySales));
    sales.sort(function (a, b) { return a - b; });
    var sRows = '';
    sales.forEach(function (ms) {
      var vv = computeVat(ms, s);
      var isCur = Math.abs(ms - s.monthlySales) < 0.5;
      var pct = ms > 0 ? (vv.vat / ms) * 100 : 0;
      sRows +=
        '<tr' + (isCur ? ' class="is-current"' : '') + '>' +
        '<td>' + B.won(ms) + (isCur ? ' <span style="font-size:11px;color:var(--accent-ink)">현재</span>' : '') + '</td>' +
        '<td>' + B.fmt(vv.outputVat) + '</td>' +
        '<td>' + B.fmt(vv.totalInput) + '</td>' +
        '<td><b>' + B.fmt(vv.vat) + '</b></td>' +
        '<td>' + B.pct(pct, 2) + '</td>' +
        '<td>' + B.fmt(vv.vat * 12) + '</td>' +
        '</tr>';
    });
    B.setHTML($('#salesTableBody'), sRows);
    B.setText(
      $('#salesTableNote'),
      '현재 입력한 원가율(' + s.costRate + '%)·과세 매입 비중(' + s.taxablePurchaseRate + '%)·면세 매입(' + B.fmt(s.deemedPurchase) + '원)·수수료율(' + s.payRate + '%)·고정비(' + B.fmt(s.fixedCost) + '원)를 그대로 적용한 추정치입니다. ' +
      (isSimple ? '간이과세는 연 매출 4,800만 원 미만이면 납부 면제, 1억 400만 원 이상이면 일반과세자 대상입니다.' : '의제매입세액 한도(반기 과세표준 기준)와 카드 매출세액공제 연 한도(1,000만 원)가 매출에 따라 달라집니다.')
    );

    /* 신고 일정 표 (동적 금액) */
    var sched = '';
    if (!isSimple) {
      sched += '<tr><td>2027년 1월 25일(월)</td><td>2026년 2기 확정신고 <span class="muted">(2026년 7~12월분)</span></td><td>' + B.won(v.vat * 6) + ' <span class="muted">(현재 매출 기준 6개월)</span></td></tr>';
      sched += '<tr><td>2027년 4월 26일(월)</td><td>2027년 1기 예정신고·예정고지 <span class="muted">(개인 일반과세자는 직전 6개월 세액의 50% 고지)</span></td><td>' + B.won(v.vat * 6 * 0.5) + ' <span class="muted">(예상)</span></td></tr>';
      sched += '<tr><td>2027년 7월 26일(월)</td><td>2027년 1기 확정신고 <span class="muted">(2027년 1~6월분)</span></td><td>' + B.won(v.vat * 6) + '</td></tr>';
      sched += '<tr><td>2027년 10월 25일(월)</td><td>2027년 2기 예정신고·예정고지</td><td>' + B.won(v.vat * 6 * 0.5) + ' <span class="muted">(예상)</span></td></tr>';
      sched += '<tr><td>2028년 1월 25일(화)</td><td>2027년 2기 확정신고 <span class="muted">(2027년 7~12월분)</span></td><td>' + B.won(v.vat * 6) + '</td></tr>';
    } else {
      sched += '<tr><td>2027년 7월 26일(월)</td><td>간이과세 예정부과 <span class="muted">(직전 과세기간 납부세액의 50%, 50만 원 미만은 고지 안 함)</span></td><td>' + B.won(v.vat * 6) + ' <span class="muted">(예상)</span></td></tr>';
      sched += '<tr><td>2028년 1월 25일(화)</td><td>2027년 귀속 간이과세 확정신고 <span class="muted">(1년분 일괄 신고)</span></td><td>' + B.won(v.vat * 12) + ' <span class="muted">(연간)</span></td></tr>';
    }
    B.setHTML($('#scheduleBody'), sched);

    /* 안내/경고 */
    var warns = [];
    if (isSimple && v.annualSales >= SIMPLE_ELIGIBLE_ANNUAL && s.monthlySales > 0) {
      warns.push('연 매출 <b>' + B.won(v.annualSales) + '</b>으로 간이과세 기준(연 1억 400만 원)을 넘습니다. 일반과세자 대상이니 과세 유형을 바꿔 확인해 보세요.');
    }
    if (!bep.feasible && s.monthlySales >= 0) {
      warns.push('원가율(' + s.costRate + '%)과 수수료율(' + s.payRate + '%)의 합이 매출을 넘어서 손익분기 매출이 존재하지 않습니다.');
    }
    if (r.profit < 0 && s.monthlySales > 0 && bep.feasible) {
      warns.push('현재 월 매출 ' + B.won(s.monthlySales) + '으로는 월 <b>' + B.won(Math.abs(r.profit)) + '</b> 적자입니다. 손익분기까지 하루 <b>' + B.won(Math.max(0, bep.daily - s.monthlySales / s.workDays)) + '</b>씩, 월 <b>' + B.won(Math.max(0, bep.bepMonthly - s.monthlySales)) + '</b>을 더 팔아야 합니다.');
    }
    if (isSimple && v.exempt) {
      warns.push('연 매출 4,800만 원 미만으로 <b>납부세액은 0원</b>이지만, 다음 해 1월 25일까지 <b>간이과세 신고서는 반드시 제출</b>해야 합니다.');
    }
    if (!isSimple && v.refund > 0) {
      warns.push('매입세액이 매출세액보다 커서 <b>' + B.won(v.refund) + '</b> 환급·이월 예상입니다. 실제 환급 여부는 신고 내용과 세무서 검토에 따라 달라집니다.');
    }
    var notice = $('#vatNotice');
    if (notice) {
      if (warns.length) {
        notice.hidden = false;
        B.setHTML(notice, '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg><div>' + warns.join('<br>') + '</div>');
      } else {
        notice.hidden = true;
      }
    }

    /* 모바일 요약 */
    B.setText($('#mbMain'), '월 적립금 ' + B.won(v.vat));
    B.setText($('#mbSub'), (bep.feasible ? '일일 손익분기 ' + B.won(bep.daily) + ' · ' + (isFinite(bep.orders) ? B.pct(bep.orders, 1).replace('%', '') + '건' : '') : '손익분기 달성 불가'));
  }

  /* ---------- 저장/복원 ---------- */
  function save() {
    var s = { taxType: $('#taxType') ? $('#taxType').value : 'general' };
    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) s[id] = el.value;
    });
    CHECKS.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) s[id] = el.checked;
    });
    B.store.set(STORAGE_KEY, s);
  }

  function load() {
    var saved = B.store.get(STORAGE_KEY);
    if (!saved) return false;
    if ($('#taxType') && saved.taxType) $('#taxType').value = saved.taxType;
    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (el && id in saved) el.value = saved[id];
    });
    CHECKS.forEach(function (id) {
      var el = document.getElementById(id);
      if (el && id in saved) el.checked = !!saved[id];
    });
    return true;
  }

  function resetAll() {
    B.resetToDefaults(document);
    B.store.remove(STORAGE_KEY);
    render();
    save();
    B.toast('입력값을 처음 상태로 되돌렸습니다');
  }

  function buildSummary() {
    if (!last) return '';
    var s = last.s;
    var r = last.r;
    var v = r.vat;
    var bep = r.bep;
    var lines = [];
    lines.push('[부가세 적립금 · 일일 손익분기점 계산]');
    lines.push((s.taxType === 'simple' ? '간이과세자' : '일반과세자') + ' · 월 매출 ' + B.won(s.monthlySales) + ' · 원가율 ' + s.costRate + '% · 수수료율 ' + s.payRate + '% · 월 고정비 ' + B.won(s.fixedCost));
    lines.push('→ 매출세액 ' + B.won(v.outputVat) + ' − 매입세액·공제 ' + B.won(v.totalInput) + ' = 월 부가세 적립금 ' + B.won(v.vat) + ' (매출의 ' + B.pct(s.monthlySales > 0 ? (v.vat / s.monthlySales) * 100 : 0, 2) + ', 연 ' + B.won(v.vat * 12) + ')');
    if (bep.feasible) {
      lines.push('→ 월 손익분기 매출 ' + B.won(bep.bepMonthly) + ' · 일일 손익분기 매출 ' + B.won(bep.daily) + ' · 하루 ' + B.pct(bep.orders, 1).replace('%', '') + '건 (객단가 ' + B.won(s.avgTicket) + ', 월 ' + s.workDays + '일)');
    } else {
      lines.push('→ 손익분기 매출 달성 불가');
    }
    lines.push('→ 현재 매출 기준 월 예상 영업이익 ' + B.won(r.profit));
    lines.push('— 사장님 계산기 (참고용 추정치)');
    return lines.join('\n');
  }

  function init() {
    B.initNumberInputs(document);
    load();

    var typeSel = $('#taxType');
    if (typeSel) {
      typeSel.addEventListener('change', function () {
        render();
        save();
        B.toast(typeSel.value === 'simple' ? '간이과세자 기준으로 바꿨습니다' : '일반과세자 기준으로 바꿨습니다');
      });
    }
    $$('.chip[data-txtype]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        if (!typeSel) return;
        typeSel.value = chip.dataset.txtype;
        render();
        save();
        B.toast(chip.dataset.txtype === 'simple' ? '간이과세자 기준으로 바꿨습니다' : '일반과세자 기준으로 바꿨습니다');
      });
    });

    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', function () {
        render();
        save();
      });
    });
    CHECKS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', function () {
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
