/* =========================================================
   3. 무이자 할부 vs 일시불 할인 — 실질 이득 계산기
   - 할부 납부액을 현재가치(PV)로 환산해 일시불 할인과 비교
   - 첫 할부금은 구매일로부터 1개월 후부터 매월 말 납부한다고 가정
   - 이자소득세 15.4%(소득세 14% + 지방소득세 1.4%) 반영 선택
   ========================================================= */
(function () {
  'use strict';

  var B = window.BizCalc;
  var $ = B.$;
  var $$ = B.$$;
  var STORAGE_KEY = 'bizcalc:installment:v1';
  var TAX_RATE = 0.154; /* 이자소득세 15.4% */

  var FIELDS = ['amount', 'discountRate', 'discountAmount', 'months', 'feeRate', 'depositRate', 'taxOn'];
  var last = null;

  function readState() {
    return {
      amount: Math.max(0, B.num($('#amount').value)),
      discountMode: B.radioValue('discountMode') === 'amount' ? 'amount' : 'rate',
      discountRate: B.clamp(B.num($('#discountRate').value), 0, 100),
      discountAmount: Math.max(0, B.num($('#discountAmount').value)),
      months: B.clamp(Math.round(B.num($('#months').value) || 0), 0, 60),
      feeRate: B.clamp(B.num($('#feeRate').value), 0, 100),
      depositRate: B.clamp(B.num($('#depositRate').value), 0, 100),
      taxOn: $('#taxOn').checked
    };
  }

  function compute(s) {
    var P = s.amount;
    var n = s.months >= 1 ? s.months : 1;
    var D = s.discountMode === 'rate' ? (P * s.discountRate) / 100 : s.discountAmount;
    D = B.clamp(D, 0, P);
    var rateAfter = s.taxOn ? s.depositRate * (1 - TAX_RATE) : s.depositRate;
    var m = rateAfter / 100 / 12;
    var f = s.feeRate / 100 / 12;

    var bal = P;
    var invBal = P;
    var pv = 0;
    var totalPay = 0;
    var totalFee = 0;
    var earned = 0;
    var rows = [];
    var principal = P / n;

    for (var k = 1; k <= n; k++) {
      var fee = bal * f;
      var pmt = principal + fee;
      var df = m > 1e-12 ? Math.pow(1 + m, -k) : 1;
      pv += pmt * df;
      totalPay += pmt;
      totalFee += fee;
      if (m > 1e-12) {
        earned += invBal * m;
        invBal = invBal * (1 + m) - pmt;
      } else {
        invBal -= pmt;
      }
      bal -= principal;
      rows.push({ k: k, pmt: pmt, fee: fee, bal: Math.max(bal, 0) });
    }

    var instBenefit = P - pv;         /* 할부로 아끼는 이자 기회이득(현재가치) */
    var diff = instBenefit - D;       /* > 0 이면 할부 유리, < 0 이면 일시불 유리 */
    var lumpCost = P - D;
    var breakEvenRate = P > 0 ? (instBenefit / P) * 100 : 0;

    return {
      P: P, n: n, D: D, rateAfter: rateAfter, m: m, f: f,
      pv: pv, totalPay: totalPay, totalFee: totalFee, earned: earned,
      rows: rows, instBenefit: instBenefit, diff: diff, lumpCost: lumpCost,
      breakEvenRate: breakEvenRate, monthly: principal
    };
  }

  function render() {
    var s = readState();
    var r = compute(s);
    last = { s: s, r: r };

    /* 할인 입력칸 전환 */
    var wrapRate = $('#wrapDiscRate');
    var wrapAmt = $('#wrapDiscAmount');
    if (wrapRate) wrapRate.hidden = s.discountMode !== 'rate';
    if (wrapAmt) wrapAmt.hidden = s.discountMode !== 'amount';
    B.setText($('#discAmtPreview'), B.won(r.D));

    /* 개월 칩 활성 */
    $$('.chip[data-months]').forEach(function (chip) {
      var on = parseInt(chip.dataset.months, 10) === s.months;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    /* 결론 카드 */
    var card = $('#verdictCard');
    if (card) {
      card.classList.remove('tone-ok', 'tone-bad');
      if (r.diff < -0.5) card.classList.add('tone-ok');
    }
    B.setHTML($('#verdictBig'), '');
    if (r.P <= 0) {
      B.setText($('#verdictBadge'), '금액 입력 필요');
      $('#verdictBig').innerHTML = '구매 금액을 입력하세요';
      B.setText($('#verdictSub'), '구매 금액과 할인 조건을 입력하면 어느 쪽이 얼마나 유리한지 바로 계산합니다.');
    } else if (r.diff < -0.5) {
      B.setText($('#verdictBadge'), '차이 ' + B.won(-r.diff));
      $('#verdictBig').innerHTML = '일시불이 ' + B.fmt(-r.diff) + '<span class="unit">원</span> 더 유리';
      B.setText(
        $('#verdictSub'),
        '일시불 할인 ' + B.won(r.D) + '(' + B.pct(r.P > 0 ? (r.D / r.P) * 100 : 0) + ')이 할부 이자 기회이득 ' + B.won(r.instBenefit) +
        '보다 ' + B.won(-r.diff) + ' 큽니다.'
      );
    } else if (r.diff > 0.5) {
      B.setText($('#verdictBadge'), '차이 ' + B.won(r.diff));
      $('#verdictBig').innerHTML = (s.feeRate > 0 ? '할부가 ' : '무이자 할부가 ') + B.fmt(r.diff) + '<span class="unit">원</span> 더 유리';
      B.setText(
        $('#verdictSub'),
        '할부 이자 기회이득 ' + B.won(r.instBenefit) + '이 일시불 할인 ' + B.won(r.D) + '보다 ' + B.won(r.diff) + ' 큽니다.'
      );
    } else {
      B.setText($('#verdictBadge'), '사실상 동일');
      $('#verdictBig').innerHTML = '두 조건의 차이가 ' + B.fmt(Math.abs(r.diff)) + '<span class="unit">원</span>';
      B.setText($('#verdictSub'), '일시불 할인 ' + B.won(r.D) + '과 할부 이자 기회이득 ' + B.won(r.instBenefit) + '이 거의 같습니다.');
    }

    /* KPI */
    B.setText($('#kpiLumpCost'), B.won(r.lumpCost));
    B.setText($('#kpiLumpCostSub'), '할인 ' + B.won(r.D) + ' 적용 후 결제');

    B.setText($('#kpiInstTotal'), B.won(r.totalPay));
    B.setText(
      $('#kpiInstTotalSub'),
      r.n + '개월 · 월 ' + B.won(r.monthly) + (r.totalFee > 0.5 ? ' + 수수료 ' + B.won(r.totalFee) : ' · 무이자')
    );

    B.setText($('#kpiBenefit'), B.won(r.instBenefit));
    B.setText($('#kpiBenefitSub'), '세후 연 ' + B.pct(r.rateAfter, 2) + ' 기준 (현재가치)');

    B.setText($('#kpiBreakeven'), B.pct(r.breakEvenRate, 2));
    B.setText($('#kpiBreakevenSub'), B.won(r.instBenefit) + ' — 이보다 할인이 크면 일시불 유리');

    /* 비교 막대 */
    var maxVal = Math.max(r.D, r.instBenefit, 1);
    var wD = B.clamp((r.D / maxVal) * 100, 0, 100);
    var wB = B.clamp((r.instBenefit / maxVal) * 100, 0, 100);
    var barsHtml =
      '<div class="bar-row">' +
      '<div class="bar-head"><span>일시불 할인 금액</span><b>' + B.won(r.D) + '</b></div>' +
      '<div class="bar-track"><div class="bar-fill is-ok" style="width:' + wD.toFixed(1) + '%"></div></div>' +
      '</div>' +
      '<div class="bar-row">' +
      '<div class="bar-head"><span>할부 이자 기회이득 (현재가치)</span><b>' + B.won(r.instBenefit) + '</b></div>' +
      '<div class="bar-track"><div class="bar-fill" style="width:' + wB.toFixed(1) + '%"></div></div>' +
      '</div>' +
      '<p class="legend-note">막대가 더 긴 쪽이 유리합니다. 차이만큼이 실제 순이득입니다.</p>';
    B.setHTML($('#cmpBars'), barsHtml);

    /* 상세 표 */
    var rowsHtml = '';
    rowsHtml += '<tr class="sec"><th colspan="2">① 구매 조건</th></tr>';
    rowsHtml += '<tr><th>구매 금액</th><td class="num">' + B.won(r.P) + '</td></tr>';
    rowsHtml +=
      '<tr class="minus"><th>일시불 할인 <span class="s">' +
      (s.discountMode === 'rate' ? '할인율 ' + s.discountRate + '%' : '할인 금액 직접 입력') +
      '</span></th><td class="num">−' + B.fmt(r.D) + '원</td></tr>';
    rowsHtml += '<tr class="strong"><th>일시불 실지출</th><td class="num">' + B.won(r.lumpCost) + '</td></tr>';

    rowsHtml += '<tr class="sec"><th colspan="2">② 할부 조건</th></tr>';
    rowsHtml += '<tr><th>할부 개월 수</th><td class="num">' + r.n + '개월</td></tr>';
    rowsHtml += '<tr><th>월 납부액 <span class="s">원금 ÷ 개월' + (r.totalFee > 0.5 ? ' + 잔액 기준 수수료' : ' (무이자)') + '</span></th><td class="num">' + B.won(r.rows[0].pmt) + (r.totalFee > 0.5 ? (r.rows[0].pmt !== r.rows[r.n - 1].pmt ? ' ~ ' + B.won(r.rows[r.n - 1].pmt) : '') : ' × ' + r.n + '회') + '</td></tr>';
    rowsHtml += '<tr><th>할부 수수료 합계 <span class="s">연 ' + s.feeRate + '% 기준</span></th><td class="num">' + B.won(r.totalFee) + '</td></tr>';
    rowsHtml += '<tr class="strong"><th>할부 총 납부액</th><td class="num">' + B.won(r.totalPay) + '</td></tr>';

    rowsHtml += '<tr class="sec"><th colspan="2">③ 비교 — 모두 현재가치(오늘 돈) 기준</th></tr>';
    rowsHtml +=
      '<tr><th>적용 금리 <span class="s">' + (s.taxOn ? '세전 ' + s.depositRate + '% → 이자소득세 15.4% 공제 후' : '세금 미반영') + '</span></th>' +
      '<td class="num">연 ' + B.pct(r.rateAfter, 2) + '</td></tr>';
    rowsHtml += '<tr><th>할부 납부액의 현재가치</th><td class="num">' + B.won(r.pv) + '</td></tr>';
    rowsHtml += '<tr class="plus"><th>할부 이자 기회이득 <span class="s">구매 금액 − 할부 납부액의 현재가치</span></th><td class="num">+' + B.fmt(r.instBenefit) + '원</td></tr>';
    rowsHtml +=
      '<tr class="' + (r.diff >= 0 ? 'plus' : 'minus') + '"><th>차액 <span class="s">할부 기회이득 − 일시불 할인</span></th><td class="num">' +
      (r.diff >= 0 ? '+' : '−') + B.fmt(Math.abs(r.diff)) + '원</td></tr>';
    var verdictText;
    if (r.diff < -0.5) verdictText = '일시불이 ' + B.won(-r.diff) + ' 유리';
    else if (r.diff > 0.5) verdictText = (s.feeRate > 0 ? '할부' : '무이자 할부') + '가 ' + B.won(r.diff) + ' 유리';
    else verdictText = '사실상 동일';
    rowsHtml += '<tr class="total"><th>결론</th><td class="num" style="color:var(--ink)">' + verdictText + '</td></tr>';
    rowsHtml +=
      '<tr class="muted"><th>참고: 할부 기간 중 세후 이자 수령액 <span class="s">명목 합계 — 계산을 단순화한 참고값</span></th><td class="num">약 ' + B.won(r.earned) + '</td></tr>';
    B.setHTML($('#finstBody'), rowsHtml);

    /* 월별 일정 */
    var sched = '';
    for (var i = 0; i < r.rows.length; i++) {
      var row = r.rows[i];
      sched +=
        '<tr><td>' + row.k + '개월</td><td>' + B.won(row.pmt) + '</td><td>' + B.won(row.bal) + '</td></tr>';
    }
    B.setHTML($('#schedBody'), sched);
    B.setText($('#schedCount'), r.n + '개월');

    /* 모바일 바 */
    if (r.P <= 0) {
      B.setText($('#mbMain'), '구매 금액을 입력하세요');
      B.setText($('#mbSub'), '무이자 할부 vs 일시불 할인');
    } else if (r.diff < -0.5) {
      B.setText($('#mbMain'), '일시불이 ' + B.won(-r.diff) + ' 더 유리');
      B.setText($('#mbSub'), '일시불 할인 ' + B.won(r.D) + ' vs 할부 기회이득 ' + B.won(r.instBenefit));
    } else if (r.diff > 0.5) {
      B.setText($('#mbMain'), '할부가 ' + B.won(r.diff) + ' 더 유리');
      B.setText($('#mbSub'), '할부 기회이득 ' + B.won(r.instBenefit) + ' vs 일시불 할인 ' + B.won(r.D));
    } else {
      B.setText($('#mbMain'), '차이 ' + B.won(Math.abs(r.diff)) + ' — 사실상 동일');
      B.setText($('#mbSub'), '일시불 할인 ' + B.won(r.D) + ' vs 할부 기회이득 ' + B.won(r.instBenefit));
    }
  }

  /* ---------- 저장/복원 ---------- */
  function save() {
    var s = { discountMode: B.radioValue('discountMode') };
    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      s[id] = el.type === 'checkbox' ? el.checked : el.value;
    });
    B.store.set(STORAGE_KEY, s);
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
    if (saved.discountMode) B.setRadio('discountMode', saved.discountMode);
    return true;
  }

  function buildSummary() {
    if (!last) return '';
    var s = last.s;
    var r = last.r;
    var verdict;
    if (r.diff < -0.5) verdict = '일시불이 ' + B.won(-r.diff) + ' 더 유리';
    else if (r.diff > 0.5) verdict = (s.feeRate > 0 ? '할부' : '무이자 할부') + '가 ' + B.won(r.diff) + ' 더 유리';
    else verdict = '사실상 동일';
    return [
      '[무이자 할부 vs 일시불 할인 계산 결과]',
      '구매 금액 ' + B.won(r.P) + ' · 일시불 할인 ' + B.won(r.D) + ' · 할부 ' + r.n + '개월(연 수수료 ' + s.feeRate + '%)',
      '예금 금리 연 ' + s.depositRate + '%' + (s.taxOn ? ' (세후 ' + B.pct(r.rateAfter, 2) + ')' : ' (세금 미반영)'),
      '일시불 실지출 ' + B.won(r.lumpCost) + ' vs 할부 총 납부액 ' + B.won(r.totalPay),
      '할부 이자 기회이득(현재가치) ' + B.won(r.instBenefit),
      '→ 결론: ' + verdict,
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

    /* 개월 빠른 선택 */
    $$('.chip[data-months]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        $('#months').value = chip.dataset.months;
        var feeEl = $('#feeRate');
        if (feeEl) {
          /* 무이자 칩 클릭 시 수수료율은 유지 — 사용자가 입력한 값 존중 */
        }
        render();
        save();
      });
    });

    /* 상세 펼치기(월별 일정) 열릴 때 표시 */
    var schedDetails = $('#schedDetails');
    if (schedDetails) {
      schedDetails.addEventListener('toggle', function () {
        render();
      });
    }

    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      var evt = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
      el.addEventListener(evt, function () {
        render();
        save();
      });
    });

    $$('input[name="discountMode"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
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
