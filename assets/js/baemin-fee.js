/* =========================================================
   배민 상생요금제 수수료·정산 계산기 (배민배달 전용)
   2026년 12월 공개 자료 기준
     - 상생요금제 중개이용료: 상위 35% 이내(신규 포함) 7.8% / 35~80% 6.8% / 하위 20% 2.0% (부가세 별도)
     - 결제정산수수료 3.0% (연매출 3억 이하 카드 우대 1.4%)
     - 사장님 부담 배달비: 구간·지역별 1,900~3,400원 (구간별 예시값 사용)
     - 수수료 산정 기준: 배민은 상점부담 할인을 뺀 금액
     - 수수료·배달비 부가세 10% 별도
   ========================================================= */
(function () {
  'use strict';

  var B = window.BizCalc;
  var $ = B.$;
  var $$ = B.$$;
  var STORAGE_KEY = 'bizcalc:baemin-fee:v1';

  /* 구간별 예시값 — 배달비는 경기 안성 등 중소 도시 기준 예시.
     배민 공식 배달비 범위: 상위 35% 2,400~3,400 / 35~50% 2,100~3,100 / 50~80% 1,900~2,900 / 하위 20% 1,900~2,900 */
  var TIERS = [
    { id: 'top35', label: '상위 35% 이내', short: '상위 35%', rate: 7.8, deliveryFee: 3100 },
    { id: 'mid80', label: '35% 초과 ~ 80% 이하', short: '35~80%', rate: 6.8, deliveryFee: 2800 },
    { id: 'low20', label: '하위 20% (80% 초과)', short: '하위 20%', rate: 2.0, deliveryFee: 2600 }
  ];

  var TABLE_PRICES = [10000, 15000, 20000, 25000, 30000, 40000];
  var FIELDS = ['price', 'discount', 'brokerRate', 'payRate', 'deliveryFee', 'monthlyOrders'];

  var activeTier = 'top35';
  var last = null;

  function tierById(id) {
    for (var i = 0; i < TIERS.length; i++) {
      if (TIERS[i].id === id) return TIERS[i];
    }
    return null;
  }

  function readState() {
    return {
      price: Math.max(0, B.num($('#price').value)),
      discount: Math.max(0, B.num($('#discount').value)),
      brokerRate: B.clamp(B.num($('#brokerRate').value), 0, 100),
      payRate: B.clamp(B.num($('#payRate').value), 0, 100),
      deliveryFee: Math.max(0, B.num($('#deliveryFee').value)),
      monthlyOrders: Math.max(0, B.num($('#monthlyOrders').value))
    };
  }

  /* ---------- 주문 1건 계산 (배민 방식: 할인 후 금액 기준) ---------- */
  function computeOrder(price, discount, brokerRate, payRate, deliveryFee) {
    var P = Math.max(0, price);
    var D = Math.min(Math.max(0, discount), P);
    var M = P - D;                                // 고객 실결제 금액(부가세 포함) = 수수료 산정 기준
    var broker = M * brokerRate / 100;
    var pay = M * payRate / 100;
    var feeSubtotal = broker + pay + deliveryFee; // 부가세 별도 공급가 합계
    var feeVat = feeSubtotal * 0.1;
    var totalCharge = feeSubtotal + feeVat;
    var deposit = M - totalCharge;                // 통장 입금액
    var depositRate = P > 0 ? (deposit / P) * 100 : 0;
    return {
      P: P, D: D, M: M, broker: broker, pay: pay, deliveryFee: deliveryFee,
      feeSubtotal: feeSubtotal, feeVat: feeVat, totalCharge: totalCharge,
      deposit: deposit, depositRate: depositRate
    };
  }

  function compute(s) {
    return computeOrder(s.price, s.discount, s.brokerRate, s.payRate, s.deliveryFee);
  }

  /* ---------- 구간별 비교 (구간별 예시 배달비 사용) ---------- */
  function tierRows(s) {
    var top = computeOrder(s.price, s.discount, TIERS[0].rate, s.payRate, TIERS[0].deliveryFee);
    var rows = [];
    TIERS.forEach(function (t) {
      var r = computeOrder(s.price, s.discount, t.rate, s.payRate, t.deliveryFee);
      var monthCharge = r.totalCharge * s.monthlyOrders;
      var monthTop = top.totalCharge * s.monthlyOrders;
      rows.push({
        tier: t, r: r,
        monthCharge: monthCharge,
        monthDeposit: r.deposit * s.monthlyOrders,
        diffMonth: monthCharge - monthTop
      });
    });
    return { rows: rows, top: top };
  }

  function tierNameFor(rate, fee) {
    for (var i = 0; i < TIERS.length; i++) {
      if (Math.abs(TIERS[i].rate - rate) < 0.001 && TIERS[i].deliveryFee === Math.round(fee)) return TIERS[i].label;
    }
    for (var j = 0; j < TIERS.length; j++) {
      if (Math.abs(TIERS[j].rate - rate) < 0.001) return TIERS[j].label;
    }
    return '';
  }

  function diffText(diff) {
    var v = Math.round(diff);
    if (v < 0) return '−' + B.fmt(Math.abs(v)) + '원';
    if (v > 0) return '+' + B.fmt(v) + '원';
    return '0원';
  }

  /* ---------- 렌더링 ---------- */
  function render() {
    var s = readState();
    var r = compute(s);
    var tiers = tierRows(s);
    last = { s: s, r: r, tiers: tiers };

    var tierName = tierNameFor(s.brokerRate, s.deliveryFee);
    var topRow = tiers.rows[0];
    var curMonthCharge = r.totalCharge * s.monthlyOrders;
    var monthDiffVsTop = curMonthCharge - topRow.monthCharge;

    /* 히어로 */
    var hero = $('#heroCard');
    if (hero) hero.classList.toggle('tone-bad', r.deposit < 0);
    B.setHTML($('#resDeposit'), B.fmt(r.deposit) + '<span class="unit">원</span>');
    B.setText($('#resDepositRate'), '정산율 ' + B.pct(r.depositRate));
    B.setHTML(
      $('#resDepositSub'),
      '주문 금액 <b>' + B.won(r.P) + '</b>' + (r.D > 0 ? ' − 상점부담 할인 <b>' + B.won(r.D) + '</b>' : '') +
      ' 중 <b>' + B.won(r.deposit) + '</b>이 통장에 입금됩니다 · 차감 합계 <b>' + B.won(r.totalCharge) + '</b>'
    );

    /* KPI */
    B.setText($('#kpiBroker'), B.won(r.broker));
    B.setText(
      $('#kpiBrokerSub'),
      B.fmt(r.M) + '원 × ' + s.brokerRate + '% · 부가세 포함 ' + B.won(r.broker * 1.1) +
      (tierName ? ' · ' + tierName : '')
    );

    B.setText($('#kpiPay'), B.won(r.pay));
    B.setText($('#kpiPaySub'), B.fmt(r.M) + '원 × ' + s.payRate + '% · 부가세 포함 ' + B.won(r.pay * 1.1));

    B.setText($('#kpiDelivery'), B.won(r.deliveryFee));
    B.setText($('#kpiDeliverySub'), '부가세 포함 ' + B.won(r.deliveryFee * 1.1) + ' · 지역별 1,900~3,400원');

    var diffEl = $('#kpiMonthDiff');
    B.setText(diffEl, diffText(monthDiffVsTop));
    diffEl.classList.toggle('is-pos', monthDiffVsTop < 0);
    diffEl.classList.toggle('is-neg', monthDiffVsTop > 0);
    B.setText(
      $('#kpiMonthDiffSub'),
      '월 ' + B.fmt(s.monthlyOrders) + '건 기준 · 7.8% 구간 대비 (현재 월 차감 합계 ' + B.won(curMonthCharge) + ')'
    );

    /* 도넛 */
    var segments = [
      { name: '통장 입금액 (정산금)', color: '#16a34a', value: r.deposit },
      { name: '중개이용료', color: '#fb923c', value: r.broker },
      { name: '결제정산수수료', color: '#fbbf24', value: r.pay },
      { name: '배달비 (사장님 부담)', color: '#38bdf8', value: r.deliveryFee },
      { name: '수수료·배달비 부가세 10%', color: '#64748b', value: r.feeVat }
    ];
    if (r.D > 0) segments.push({ name: '상점부담 할인·쿠폰', color: '#a78bfa', value: r.D });
    B.renderDonut($('#donut'), segments, {
      label: '정산율',
      main: B.pct(r.depositRate),
      sub: '통장 입금 기준',
      negative: r.deposit < 0,
      ariaLabel: '주문 금액 ' + B.won(r.P) + '의 구성 비율. 정산율 ' + B.pct(r.depositRate) + ', 통장 입금액 ' + B.won(r.deposit)
    });
    var legendHtml = '';
    segments.forEach(function (seg) {
      var share = r.P > 0 ? (seg.value / r.P) * 100 : 0;
      var neg = seg.value < 0;
      var amtText = neg ? '−' + B.fmt(Math.abs(seg.value)) + '원' : B.won(seg.value);
      legendHtml +=
        '<div class="legend-row' + (neg ? ' is-neg' : '') + '">' +
        '<span class="dot" style="background:' + seg.color + '"></span>' +
        '<span class="name">' + seg.name + '</span>' +
        '<span class="amt">' + amtText + '<small>' + B.pct(share) + '</small></span>' +
        '</div>';
    });
    B.setHTML($('#legend'), legendHtml);
    B.setText(
      $('#legendNote'),
      '주문 금액 ' + B.won(r.P) + '을 100%로 본 구성입니다. 중개이용료·결제정산수수료는 상점부담 할인을 뺀 금액(' +
      B.won(r.M) + ') 기준, 부가세 10%는 별도로 더해집니다.'
    );

    /* 1) 주문 금액별 수수료·입금액 표 */
    var prices = TABLE_PRICES.slice();
    if (s.price > 0 && prices.indexOf(Math.round(s.price)) === -1) prices.push(Math.round(s.price));
    prices.sort(function (a, b) { return a - b; });
    var priceRows = '';
    prices.forEach(function (p) {
      var row = computeOrder(p, s.discount, s.brokerRate, s.payRate, s.deliveryFee);
      var isCur = Math.abs(p - s.price) < 0.5;
      priceRows +=
        '<tr' + (isCur ? ' class="is-current"' : '') + '>' +
        '<td>' + B.won(p) + (isCur ? ' <span style="font-size:11px;color:var(--accent-ink)">현재</span>' : '') + '</td>' +
        '<td>' + B.fmt(row.broker) + '</td>' +
        '<td>' + B.fmt(row.pay) + '</td>' +
        '<td>' + B.fmt(row.deliveryFee) + '</td>' +
        '<td>' + B.fmt(row.feeVat) + '</td>' +
        '<td><b>' + B.fmt(row.deposit) + '</b></td>' +
        '<td>' + B.pct(row.depositRate) + '</td>' +
        '</tr>';
    });
    B.setHTML($('#priceTableBody'), priceRows);
    B.setText(
      $('#priceTableNote'),
      '현재 설정: 중개이용료 ' + s.brokerRate + '% · 결제정산수수료 ' + s.payRate + '% · 배달비 ' + B.won(s.deliveryFee) +
      (s.discount > 0 ? ' · 상점부담 할인 ' + B.won(s.discount) : '') + ' 기준입니다. 단위: 원 (부가세는 수수료·배달비 부가세)'
    );

    /* 2) 구간별 월 수수료 비교 표 */
    var tierBody = '';
    tiers.rows.forEach(function (row) {
      var t = row.tier;
      var matched = Math.abs(s.brokerRate - t.rate) < 0.001 && Math.round(s.deliveryFee) === t.deliveryFee;
      tierBody +=
        '<tr' + (matched ? ' class="is-current"' : '') + '>' +
        '<td>' + t.label + (matched ? ' <span style="font-size:11px;color:var(--accent-ink)">선택</span>' : '') + '</td>' +
        '<td>' + t.rate.toFixed(1) + '%</td>' +
        '<td>' + B.fmt(row.r.broker) + '</td>' +
        '<td>' + B.fmt(t.deliveryFee) + '</td>' +
        '<td>' + B.fmt(row.r.totalCharge) + '</td>' +
        '<td><b>' + B.fmt(row.monthCharge) + '</b></td>' +
        '<td class="' + (row.diffMonth < 0 ? 'pos' : '') + '">' + (row.diffMonth < 0 ? '−' + B.fmt(Math.abs(row.diffMonth)) + '원' : '0원') + '</td>' +
        '</tr>';
    });
    B.setHTML($('#tierTableBody'), tierBody);
    B.setText(
      $('#tierTableNote'),
      '주문 금액 ' + B.won(s.price) + ' · 월 ' + B.fmt(s.monthlyOrders) + '건 · 결제정산수수료 ' + s.payRate + '% 기준. 배달비는 구간별 예시값(3,100 / 2,800 / 2,600원)을 적용했습니다. 실제 배달비는 지역·구간에 따라 1,900~3,400원이며, 입력칸에서 바꾼 배달비는 위 1건 계산과 주문 금액별 표에 반영됩니다.'
    );

    /* 3) 상세 계산 흐름 */
    var flow = '';
    flow += '<tr class="sec"><th colspan="2">① 주문 금액에서 출발</th></tr>';
    flow += '<tr><th>주문 금액 <span class="s">고객이 보는 메뉴 가격(배달팁 제외)</span></th><td class="num">' + B.won(r.P) + '</td></tr>';
    if (r.D > 0) {
      flow += '<tr class="minus"><th>상점부담 할인·쿠폰 <span class="s">내가 부담하는 할인</span></th><td class="num">−' + B.fmt(r.D) + '원</td></tr>';
    }
    flow += '<tr class="strong"><th>고객 실결제 금액 <span class="s">배민 중개이용료 산정 기준</span></th><td class="num">' + B.won(r.M) + '</td></tr>';

    flow += '<tr class="sec"><th colspan="2">② 플랫폼이 떼어 가는 돈 (통장 입금 전)</th></tr>';
    flow += '<tr class="minus"><th>중개이용료 <span class="s">' + B.fmt(r.M) + '원 × ' + s.brokerRate + '%' + (tierName ? ' (' + tierName + ')' : '') + ' · 부가세 별도</span></th><td class="num">−' + B.fmt(r.broker) + '원</td></tr>';
    flow += '<tr class="minus"><th>결제정산수수료 <span class="s">' + B.fmt(r.M) + '원 × ' + s.payRate + '% · 부가세 별도</span></th><td class="num">−' + B.fmt(r.pay) + '원</td></tr>';
    flow += '<tr class="minus"><th>배달비 (사장님 부담) <span class="s">부가세 별도 금액</span></th><td class="num">−' + B.fmt(r.deliveryFee) + '원</td></tr>';
    flow += '<tr class="minus"><th>수수료·배달비 부가세 10% <span class="s">(중개 ' + B.fmt(r.broker) + ' + 결제 ' + B.fmt(r.pay) + ' + 배달비 ' + B.fmt(r.deliveryFee) + ') × 10%</span></th><td class="num">−' + B.fmt(r.feeVat) + '원</td></tr>';
    flow += '<tr class="total"><th>통장 입금액 (정산금) <span class="s" style="font-weight:600">정산율 ' + B.pct(r.depositRate) + '</span></th><td class="num">' + B.won(r.deposit) + '</td></tr>';

    flow += '<tr class="sec"><th colspan="2">③ 월 환산 (' + B.fmt(s.monthlyOrders) + '건 기준)</th></tr>';
    flow += '<tr><th>월 중개이용료</th><td class="num">' + B.won(r.broker * 1.1 * s.monthlyOrders) + ' <span class="s" style="display:inline">(부가세 포함)</span></td></tr>';
    flow += '<tr><th>월 결제정산수수료</th><td class="num">' + B.won(r.pay * 1.1 * s.monthlyOrders) + ' <span class="s" style="display:inline">(부가세 포함)</span></td></tr>';
    flow += '<tr><th>월 배달비</th><td class="num">' + B.won(r.deliveryFee * 1.1 * s.monthlyOrders) + ' <span class="s" style="display:inline">(부가세 포함)</span></td></tr>';
    flow += '<tr class="total"><th>월 통장 입금액</th><td class="num">' + B.won(r.deposit * s.monthlyOrders) + '</td></tr>';
    B.setHTML($('#flowBody'), flow);

    /* 경고/안내 */
    var warns = [];
    if (s.discount > s.price && s.price > 0) {
      warns.push('상점부담 할인(' + B.won(s.discount) + ')이 주문 금액보다 큽니다. 할인은 주문 금액까지만 반영했습니다.');
    }
    if (r.deposit < 0 && r.P > 0) {
      warns.push('통장 입금액이 0원 아래입니다. 수수료·배달비가 주문 금액보다 큰 구조입니다.');
    }
    var notice = $('#feeNotice');
    if (notice) {
      if (warns.length) {
        notice.hidden = false;
        B.setHTML(notice, '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg><div>' + warns.join('<br>') + '</div>');
      } else {
        notice.hidden = true;
      }
    }

    /* 모바일 요약 바 */
    B.setText($('#mbMain'), B.won(r.deposit) + ' 입금 · 정산율 ' + B.pct(r.depositRate));
    B.setText($('#mbSub'), '중개 ' + B.won(r.broker) + ' · 결제 ' + B.won(r.pay) + ' · 배달비 ' + B.won(r.deliveryFee));
  }

  /* ---------- 저장/복원 ---------- */
  function save() {
    var s = { tier: activeTier };
    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      s[id] = el.value;
    });
    B.store.set(STORAGE_KEY, s);
  }

  function load() {
    var saved = B.store.get(STORAGE_KEY);
    if (!saved) return false;
    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el || !(id in saved)) return;
      el.value = saved[id];
    });
    activeTier = saved.tier || null;
    return true;
  }

  function updateChips() {
    $$('.chip[data-tier]').forEach(function (chip) {
      var on = chip.dataset.tier === activeTier;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function applyTier(id, silent) {
    var t = tierById(id);
    if (!t) return;
    $('#brokerRate').value = String(t.rate);
    $('#deliveryFee').value = B.fmt(t.deliveryFee);
    activeTier = id;
    updateChips();
    if (!silent) {
      render();
      save();
      B.toast(t.label + ' 구간(중개이용료 ' + t.rate + '%, 배달비 예시 ' + B.fmt(t.deliveryFee) + '원)을 적용했습니다.');
    }
  }

  function resetAll() {
    B.resetToDefaults(document);
    activeTier = 'top35';
    updateChips();
    B.store.remove(STORAGE_KEY);
    render();
    save();
    B.toast('입력값을 처음 상태로 되돌렸습니다');
  }

  function buildSummary() {
    if (!last) return '';
    var s = last.s;
    var r = last.r;
    var tierName = tierNameFor(s.brokerRate, s.deliveryFee);
    var top = last.tiers.top;
    var diffMonth = (r.totalCharge - top.totalCharge) * s.monthlyOrders;
    var lines = [];
    lines.push('[배민 상생요금제 수수료·정산 계산 결과]');
    lines.push(
      '구간: ' + (tierName || '직접 입력') + ' · 중개이용료 ' + s.brokerRate + '% · 주문 금액 ' + B.won(s.price) +
      (s.discount > 0 ? ' · 상점부담 할인 ' + B.won(s.discount) : '')
    );
    lines.push(
      '중개이용료 ' + B.won(r.broker) + ' + 결제정산수수료 ' + B.won(r.pay) + ' + 배달비 ' + B.won(r.deliveryFee) +
      ' = ' + B.won(r.feeSubtotal) + ' (부가세 ' + B.won(r.feeVat) + ')'
    );
    lines.push('→ 통장 입금액 ' + B.won(r.deposit) + ' (정산율 ' + B.pct(r.depositRate) + ')');
    lines.push(
      '→ 월 ' + B.fmt(s.monthlyOrders) + '건 기준: 차감 합계 ' + B.won(r.totalCharge * s.monthlyOrders) +
      ' · 통장 입금 ' + B.won(r.deposit * s.monthlyOrders)
    );
    lines.push('→ 7.8% 구간 대비 월 차이 ' + diffText(diffMonth));
    lines.push('— 사장님 계산기');
    return lines.join('\n');
  }

  function init() {
    B.initNumberInputs(document);

    if (!load()) {
      activeTier = 'top35';
    }
    updateChips();

    $$('.chip[data-tier]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        applyTier(chip.dataset.tier);
      });
    });

    var payBtn = $('#btnPay14');
    if (payBtn) {
      payBtn.addEventListener('click', function () {
        $('#payRate').value = '1.4';
        render();
        save();
        B.toast('결제정산수수료를 1.4%로 바꿨습니다');
      });
    }

    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', function () {
        if (id === 'brokerRate' || id === 'deliveryFee') {
          activeTier = null;
          updateChips();
        }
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
