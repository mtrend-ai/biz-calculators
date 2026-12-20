/* =========================================================
   1. 배달앱 실정산 · 판매가 역산 계산기
   - 배민배달(구 배민1플러스) · 가게배달(구 오픈리스트) · 픽업
   - 쿠팡이츠 상생요금제
   2027년 기준 프리셋 (2026-12-20 공개 자료 확인, 실제 요율은 사장님 앱에서 확인)
     - 배민·쿠팡이츠 상생요금제(2025~2027 3년 적용): 7.8% / 6.8% / 2.0%, 배달비 1,900~3,400원
     - 수수료 산정 기준: 배민=할인 후 금액(2026.11 배달팁 할인도 제외),
       쿠팡이츠=중개이용료는 할인 전 판매가, 결제대행 수수료는 점주부담 할인액 제외(2026.4~)
   ========================================================= */
(function () {
  'use strict';

  var B = window.BizCalc;
  var $ = B.$;
  var $$ = B.$$;
  var STORAGE_KEY = 'bizcalc:delivery:v1';

  /* 프리셋: 공개 요금 기준 예시값.
     - 배달비는 경기 안성 등 중소 도시 기준(지역별 1,900~3,400원)
     - 결제정산수수료 3.0%(일반). 연매출 3억 이하 카드 우대 1.4%는 버튼으로 적용 */
  var PRESETS = {
    'baemin-78': { brokerRate: 7.8, payRate: 3.0, deliveryFee: 3100, feeBase: 'after' },
    'baemin-68': { brokerRate: 6.8, payRate: 3.0, deliveryFee: 2800, feeBase: 'after' },
    'baemin-20': { brokerRate: 2.0, payRate: 3.0, deliveryFee: 2600, feeBase: 'after' },
    'baemin-store': { brokerRate: 6.8, payRate: 3.0, deliveryFee: 0, feeBase: 'after' },
    'baemin-pickup': { brokerRate: 6.8, payRate: 3.0, deliveryFee: 0, feeBase: 'after' },
    'coupang-78': { brokerRate: 7.8, payRate: 3.0, deliveryFee: 3100, feeBase: 'before' },
    'coupang-68': { brokerRate: 6.8, payRate: 3.0, deliveryFee: 2900, feeBase: 'before' },
    'coupang-20': { brokerRate: 2.0, payRate: 3.0, deliveryFee: 2900, feeBase: 'before' }
  };

  var FIELDS = [
    'price', 'discount', 'costRate', 'brokerRate', 'payRate', 'deliveryFee',
    'feeBase', 'vatOnFees', 'inputVatCredit', 'targetMode', 'targetValue',
    'rounding', 'monthlyOrders'
  ];

  var activePreset = 'baemin-78';
  var last = null;

  /* ---------- 입력 읽기 ---------- */
  function readState() {
    return {
      price: Math.max(0, B.num($('#price').value)),
      discount: Math.max(0, B.num($('#discount').value)),
      costRate: B.clamp(B.num($('#costRate').value), 0, 100),
      brokerRate: B.clamp(B.num($('#brokerRate').value), 0, 100),
      payRate: B.clamp(B.num($('#payRate').value), 0, 100),
      deliveryFee: Math.max(0, B.num($('#deliveryFee').value)),
      feeBase: $('#feeBase').value === 'before' ? 'before' : 'after',
      vatOnFees: $('#vatOnFees').checked,
      inputVatCredit: $('#inputVatCredit').checked,
      targetMode: $('#targetMode').value === 'profit' ? 'profit' : 'margin',
      targetValue: Math.max(0, B.num($('#targetValue').value)),
      rounding: Math.max(100, B.num($('#rounding').value) || 100),
      monthlyOrders: Math.max(0, B.num($('#monthlyOrders').value))
    };
  }

  /* ---------- 핵심 계산 ---------- */
  function compute(s, priceOverride) {
    var P = Math.max(0, priceOverride === undefined ? s.price : priceOverride);
    var D = Math.min(s.discount, P);
    var M = P - D;                       // 고객 실결제 금액(부가세 포함)
    var c = s.costRate / 100;
    var sRate = (s.brokerRate + s.payRate) / 100;
    var base = s.feeBase === 'before' ? P : M;   // 중개이용료 산정 기준 금액 (배민=할인 후, 쿠팡이츠=할인 전)
    var payBase = M;                             // 결제수수료 산정 기준: 두 플랫폼 모두 점주부담 할인액 제외
    var broker = base * s.brokerRate / 100;
    var pay = payBase * s.payRate / 100;
    var feeSubtotal = broker + pay + s.deliveryFee;   // 부가세 별도 공급가 합계
    var feeVat = s.vatOnFees ? feeSubtotal * 0.1 : 0;
    var feeVatCost = s.vatOnFees && !s.inputVatCredit ? feeVat : 0;
    var deposit = P - D - feeSubtotal - feeVat;       // 통장 입금액(정산금)
    var depositRate = P > 0 ? (deposit / P) * 100 : 0;
    var outputVat = M - M / 1.1;
    var cost = P * c;
    var netProfit = M / 1.1 - feeSubtotal - feeVatCost - cost;
    var marginRate = P > 0 ? (netProfit / P) * 100 : 0;
    return {
      P: P, D: D, M: M, base: base, payBase: payBase, broker: broker, pay: pay, deliveryFee: s.deliveryFee,
      feeSubtotal: feeSubtotal, feeVat: feeVat, feeVatCost: feeVatCost,
      deposit: deposit, depositRate: depositRate, outputVat: outputVat,
      cost: cost, netProfit: netProfit, marginRate: marginRate,
      sRate: sRate * 100, c: s.costRate
    };
  }

  /* 목표 마진을 남기는 판매가 역산
     순이익 = (P − D)/1.1 − k·[(P−D 방식이면 P−D, 아니면 P)·s + 배달비] − c·P
     P에 대해 풀면 P* = (D/1.1 + k·t + 목표) ÷ (1/1.1 − c − k·s − [목표마진율]) */
  function reversePrice(s) {
    var c = s.costRate / 100;
    var sRate = (s.brokerRate + s.payRate) / 100;
    var k = s.vatOnFees && !s.inputVatCredit ? 1.1 : 1;
    /* 중개이용료 기준이 할인 전(쿠팡이츠)이어도 결제수수료는 할인 후 금액 기준이므로
       할인 1원당 수수료 감소분은 결제수수료율만큼 */
    var t = s.deliveryFee - ((s.feeBase === 'after' ? sRate : s.payRate / 100) * s.discount);
    var denomBase = 1 / 1.1 - c - k * sRate;
    var numBase = s.discount / 1.1 + k * t;
    var denom;
    var raw;
    if (s.targetMode === 'margin') {
      denom = denomBase - s.targetValue / 100;
      raw = denom > 1e-7 ? numBase / denom : NaN;
    } else {
      denom = denomBase;
      raw = denom > 1e-7 ? (numBase + s.targetValue) / denom : NaN;
    }
    var feasible = isFinite(raw) && raw >= 0;
    var rounded = feasible ? B.roundUpTo(raw, s.rounding) : NaN;
    var breakEven = denomBase > 1e-7 ? numBase / denomBase : NaN;
    return {
      feasible: feasible, raw: raw, price: rounded, breakEven: breakEven,
      denomBase: denomBase, denom: denom, k: k, sRate: sRate * 100
    };
  }

  /* ---------- 렌더링 ---------- */
  function render() {
    var s = readState();
    var r = compute(s);
    var rev = reversePrice(s);
    last = { s: s, r: r, rev: rev };

    /* 목표 값 단위 표시 */
    B.setText($('#targetUnit'), s.targetMode === 'margin' ? '%' : '원');

    /* 히어로: 통장 입금액 + 정산율 */
    var hero = $('#heroCard');
    if (hero) {
      hero.classList.toggle('tone-bad', r.netProfit < 0 || r.deposit < 0);
    }
    B.setHTML($('#resDeposit'), B.fmt(r.deposit) + '<span class="unit">원</span>');
    B.setText($('#resDepositRate'), '정산율 ' + B.pct(r.depositRate));
    B.setHTML(
      $('#resDepositSub'),
      '판매가 <b>' + B.won(r.P) + '</b> 중 <b>' + B.won(r.deposit) + '</b>이 통장에 입금됩니다 · 차감 합계 <b>' + B.won(r.P - r.deposit) + '</b>'
    );

    /* KPI */
    var profitEl = $('#kpiProfit');
    B.setText(profitEl, B.won(r.netProfit));
    profitEl.classList.toggle('is-neg', r.netProfit < 0);
    B.setText($('#kpiProfitSub'), '순이익률 ' + B.pct(r.marginRate) + ' (판매가 기준)');

    B.setText($('#kpiDeduct'), B.won(r.P - r.deposit));
    B.setText($('#kpiDeductSub'), '판매가의 ' + B.pct(r.P > 0 ? ((r.P - r.deposit) / r.P) * 100 : 0));

    B.setText($('#kpiFees'), B.won(r.feeSubtotal));
    B.setText(
      $('#kpiFeesSub'),
      '중개 ' + B.fmt(r.broker) + ' + 결제 ' + B.fmt(r.pay) + ' + 배달비 ' + B.fmt(r.deliveryFee) + ' (부가세 별도)'
    );

    var mProfit = r.netProfit * s.monthlyOrders;
    var mDeposit = r.deposit * s.monthlyOrders;
    var monthlyEl = $('#kpiMonthly');
    B.setText(monthlyEl, B.won(mProfit));
    monthlyEl.classList.toggle('is-neg', mProfit < 0);
    B.setText($('#kpiMonthlySub'), '월 ' + B.fmt(s.monthlyOrders) + '건 · 월 정산금 ' + B.won(mDeposit));

    /* 도넛 + 범례 */
    var segments = [
      { name: '원가 (식자재·포장재)', color: '#94a3b8', value: r.cost },
      { name: '중개이용료', color: '#fb923c', value: r.broker },
      { name: '결제정산수수료', color: '#fbbf24', value: r.pay },
      { name: '배달비 (사장님 부담)', color: '#38bdf8', value: r.deliveryFee },
      { name: '상점부담 할인·쿠폰', color: '#a78bfa', value: r.D },
      { name: '매출 부가세', color: '#64748b', value: r.outputVat + r.feeVatCost },
      { name: '순이익', color: '#16a34a', value: r.netProfit }
    ];
    B.renderDonut($('#donut'), segments, {
      label: '정산율',
      main: B.pct(r.depositRate),
      sub: '통장 입금 기준',
      negative: r.netProfit < 0,
      ariaLabel: '판매가 ' + B.won(r.P) + '의 구성 비율. 정산율 ' + B.pct(r.depositRate) + ', 순이익 ' + B.won(r.netProfit)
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
    B.setText($('#legendNote'), '판매가 ' + B.won(r.P) + '을 100%로 본 구성입니다. 원가율·수수료율은 입력값 기준 추정치입니다.');

    /* 상세 계산 흐름 */
    var flow = '';
    flow += '<tr class="sec"><th colspan="2">① 판매가에서 출발</th></tr>';
    flow += '<tr><th>판매가 <span class="s">고객이 보는 메뉴 가격(배달팁 제외)</span></th><td class="num">' + B.won(r.P) + '</td></tr>';
    flow += '<tr class="minus"><th>상점부담 할인·쿠폰 <span class="s">내가 부담하는 할인</span></th><td class="num">−' + B.fmt(r.D) + '원</td></tr>';
    flow += '<tr class="strong"><th>고객 실결제 금액</th><td class="num">' + B.won(r.M) + '</td></tr>';

    flow += '<tr class="sec"><th colspan="2">② 플랫폼이 떼어 가는 돈 (통장 입금 전)</th></tr>';
    flow += '<tr class="minus"><th>중개이용료 <span class="s">' + B.fmt(r.base) + '원 × ' + B.num($('#brokerRate').value) + '%' + (s.feeBase === 'before' ? ' (할인 전 기준)' : ' (할인 후 기준)') + '</span></th><td class="num">−' + B.fmt(r.broker) + '원</td></tr>';
    flow += '<tr class="minus"><th>결제정산수수료 <span class="s">' + B.fmt(r.payBase) + '원 × ' + B.num($('#payRate').value) + '% (점주부담 할인 제외)</span></th><td class="num">−' + B.fmt(r.pay) + '원</td></tr>';
    if (r.deliveryFee > 0) {
      flow += '<tr class="minus"><th>배달비 (사장님 부담) <span class="s">부가세 별도 금액</span></th><td class="num">−' + B.fmt(r.deliveryFee) + '원</td></tr>';
    }
    if (s.vatOnFees) {
      flow += '<tr class="minus"><th>수수료·배달비 부가세 10% <span class="s">(중개 ' + B.fmt(r.broker) + ' + 결제 ' + B.fmt(r.pay) + ' + 배달비 ' + B.fmt(r.deliveryFee) + ') × 10%</span></th><td class="num">−' + B.fmt(r.feeVat) + '원</td></tr>';
    }
    flow += '<tr class="total"><th>통장 입금액 (정산금) <span class="s" style="font-weight:600">판매가의 ' + B.pct(r.depositRate) + '</span></th><td class="num">' + B.won(r.deposit) + '</td></tr>';

    flow += '<tr class="sec"><th colspan="2">③ 부가세 정산과 원가 반영 — 실제 내 몫</th></tr>';
    flow += '<tr class="minus"><th>매출 부가세 <span class="s">고객 실결제 ' + B.fmt(r.M) + '원의 부가세 상당액</span></th><td class="num">−' + B.fmt(r.outputVat) + '원</td></tr>';
    if (r.feeVat > 0 && s.inputVatCredit) {
      flow += '<tr class="plus"><th>수수료 부가세 매입세액 공제 <span class="s">일반과세자 환급·공제</span></th><td class="num">+' + B.fmt(r.feeVat) + '원</td></tr>';
    }
    if (r.feeVatCost > 0) {
      flow += '<tr class="minus"><th>수수료 부가세 (공제 미반영) <span class="s">간이과세자·매입세액 공제 제외 시 비용</span></th><td class="num">−' + B.fmt(r.feeVatCost) + '원</td></tr>';
    }
    flow += '<tr class="minus"><th>원가 <span class="s">판매가의 ' + s.costRate + '% (식자재·포장재 등)</span></th><td class="num">−' + B.fmt(r.cost) + '원</td></tr>';
    flow += '<tr class="total' + (r.netProfit < 0 ? ' is-neg' : '') + '"><th>건당 순이익</th><td class="num" style="' + (r.netProfit < 0 ? 'color:#b91c1c' : '') + '">' + B.won(r.netProfit) + '</td></tr>';
    B.setHTML($('#flowBody'), flow);

    /* 역산 카드 */
    renderReverse(s, r, rev);

    /* 경고 */
    var warns = [];
    if (s.discount > s.price && s.price > 0) {
      warns.push('상점부담 할인(' + B.won(s.discount) + ')이 판매가보다 큽니다. 할인은 판매가까지만 반영했습니다.');
    }
    if (r.netProfit < 0 && r.P > 0) {
      warns.push('건당 순이익이 <b>' + B.won(Math.abs(r.netProfit)) + '</b> 적자입니다. 판매가를 올리거나 할인·배달비·원가 구조를 점검해 보세요.');
    }
    if (r.deposit < 0 && r.P > 0) {
      warns.push('통장 입금액이 0원 아래입니다. 수수료·배달비가 판매가보다 큰 구조입니다.');
    }
    var notice = $('#deliveryNotice');
    if (notice) {
      if (warns.length) {
        notice.hidden = false;
        B.setHTML(notice, '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg><div>' + warns.join('<br>') + '</div>');
      } else {
        notice.hidden = true;
      }
    }

    /* 모바일 요약 바 */
    B.setText(
      $('#mbMain'),
      B.won(r.deposit) + ' 입금 · 순이익 ' + B.won(r.netProfit)
    );
    B.setText($('#mbSub'), '정산율 ' + B.pct(r.depositRate) + ' · 판매가 ' + B.won(r.P));
  }

  function renderReverse(s, r, rev) {
    var box = $('#revBox');
    var priceEl = $('#revPrice');
    var diffEl = $('#revDiff');
    var barsEl = $('#revBars');
    var titleEl = $('#revTitle');

    if (!rev.feasible) {
      /* 구조적으로 불가능한 목표 */
      B.setText(titleEl, '목표 마진을 남기는 적정 판매가');
      priceEl.innerHTML = '달성 불가';
      if (s.targetMode === 'margin') {
        var sumPct = s.costRate + rev.sRate * rev.k + s.targetValue;
        B.setText(
          diffEl,
          '원가율 ' + s.costRate + '% + 수수료 ' + B.pct(rev.sRate) + ' + 목표 마진 ' + B.pct(s.targetValue) + ' = ' + B.pct(sumPct) +
          '가 판매가에서 부가세를 뺀 몫(90.9%)을 넘어, 가격을 어떻게 정해도 목표를 달성할 수 없습니다.'
        );
      } else {
        B.setText(
          diffEl,
          '원가율 ' + s.costRate + '%와 수수료 ' + B.pct(rev.sRate) + '%를 합치면 판매가에서 부가세를 뺀 몫(90.9%)을 넘어, 어떤 판매가에서도 흑자가 나지 않습니다.'
        );
      }
      barsEl.innerHTML = '';
      B.setText($('#revProfit'), '—');
      B.setText($('#revDeposit'), '—');
      B.setText($('#revBreakEven'), isFinite(rev.breakEven) ? B.won(B.roundUpTo(rev.breakEven, s.rounding)) : '—');
      return;
    }

    var P2 = rev.price;
    var r2 = compute(s, P2);
    priceEl.innerHTML = B.fmt(P2) + '<span class="unit">원</span>';

    if (s.targetMode === 'margin') {
      B.setText(
        titleEl,
        '목표 순이익률 ' + B.pct(s.targetValue) + '를 남기는 적정 판매가'
      );
    } else {
      B.setText(titleEl, '건당 순이익 ' + B.won(s.targetValue) + '을 남기는 적정 판매가');
    }

    var diff = P2 - s.price;
    if (s.price <= 0) {
      B.setText(diffEl, '이 가격 이상으로 판매하면 목표 마진이 남습니다 (' + B.fmt(s.rounding) + '원 단위 올림)');
    } else if (Math.abs(diff) < 0.5) {
      B.setText(diffEl, '현재 판매가(' + B.won(s.price) + ')가 이미 목표를 충족합니다.');
    } else if (diff > 0) {
      B.setText(diffEl, '현재 판매가 ' + B.won(s.price) + '보다 ' + B.won(diff) + ' 올리면 목표 달성 (' + B.fmt(s.rounding) + '원 단위 올림)');
    } else {
      B.setText(diffEl, '현재 판매가 ' + B.won(s.price) + '보다 ' + B.won(-diff) + ' 낮춰도 목표 달성 (' + B.fmt(s.rounding) + '원 단위 올림)');
    }

    B.setText($('#revProfit'), B.won(r2.netProfit) + ' (' + B.pct(r2.marginRate) + ')');
    B.setText($('#revDeposit'), B.won(r2.deposit) + ' (정산율 ' + B.pct(r2.depositRate) + ')');
    B.setText(
      $('#revBreakEven'),
      isFinite(rev.breakEven) ? B.won(B.roundUpTo(rev.breakEven, s.rounding)) : '—'
    );

    /* 비교 막대: 현재 vs 목표 */
    var curVal, tgtVal, curText, tgtText, curLabel, tgtLabel;
    if (s.targetMode === 'margin') {
      curVal = r.marginRate;
      tgtVal = s.targetValue;
      curText = B.pct(curVal);
      tgtText = B.pct(tgtVal);
      curLabel = '현재 판매가의 순이익률';
      tgtLabel = '목표 순이익률';
    } else {
      curVal = r.netProfit;
      tgtVal = s.targetValue;
      curText = B.won(curVal);
      tgtText = B.won(tgtVal);
      curLabel = '현재 판매가의 건당 순이익';
      tgtLabel = '목표 건당 순이익';
    }
    var maxVal = Math.max(curVal, tgtVal, 1);
    var curW = B.clamp((Math.max(curVal, 0) / maxVal) * 100, 0, 100);
    var tgtW = B.clamp((Math.max(tgtVal, 0) / maxVal) * 100, 0, 100);
    var curCls = curVal < 0 ? ' is-bad' : curVal >= tgtVal ? ' is-ok' : ' is-warn';
    barsEl.innerHTML =
      '<div class="bar-row">' +
      '<div class="bar-head"><span>' + curLabel + '</span><b>' + curText + '</b></div>' +
      '<div class="bar-track"><div class="bar-fill' + curCls + '" style="width:' + curW.toFixed(1) + '%"></div></div>' +
      '</div>' +
      '<div class="bar-row">' +
      '<div class="bar-head"><span>' + tgtLabel + '</span><b>' + tgtText + '</b></div>' +
      '<div class="bar-track"><div class="bar-fill is-muted" style="width:' + tgtW.toFixed(1) + '%"></div></div>' +
      '</div>';
  }

  /* ---------- 상태 저장/복원 ---------- */
  function save() {
    var s = { preset: activePreset };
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
    activePreset = saved.preset || null;
    return true;
  }

  /* ---------- 프리셋 칩 ---------- */
  function updateChips() {
    $$('.chip[data-preset]').forEach(function (chip) {
      var on = chip.dataset.preset === activePreset;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function setField(id, value) {
    var el = document.getElementById(id);
    if (el) el.value = value;
  }

  function applyPreset(id, silent) {
    var p = PRESETS[id];
    if (!p) return;
    setField('brokerRate', String(p.brokerRate));
    setField('payRate', String(p.payRate));
    setField('deliveryFee', B.fmt(p.deliveryFee));
    setField('feeBase', p.feeBase);
    activePreset = id;
    updateChips();
    if (!silent) {
      render();
      save();
      B.toast('요금제 예시값을 불러왔습니다. 실제 요금은 사장님 앱에서 확인하세요.');
    }
  }

  /* ---------- 결과 요약 문구 ---------- */
  function buildSummary() {
    if (!last) return '';
    var s = last.s;
    var r = last.r;
    var rev = last.rev;
    var lines = [];
    lines.push('[배달앱 실정산 계산 결과]');
    lines.push('판매가 ' + B.won(r.P) + ' · 상점부담 할인 ' + B.won(r.D) + ' · 원가율 ' + s.costRate + '%');
    lines.push(
      '중개이용료 ' + s.brokerRate + '% · 결제정산수수료 ' + s.payRate + '% · 배달비 ' + B.won(s.deliveryFee) +
      ' (수수료 기준: ' + (s.feeBase === 'before' ? '할인 전 판매가' : '할인 후 금액') + ')'
    );
    lines.push('→ 통장 입금액 ' + B.won(r.deposit) + ' (정산율 ' + B.pct(r.depositRate) + ')');
    lines.push('→ 건당 순이익 ' + B.won(r.netProfit) + ' (순이익률 ' + B.pct(r.marginRate) + ')');
    if (rev.feasible) {
      lines.push(
        '→ 권장 판매가 ' + B.won(rev.price) + ' (' +
        (s.targetMode === 'margin' ? '목표 순이익률 ' + B.pct(s.targetValue) : '목표 순이익 ' + B.won(s.targetValue)) + ' 기준)'
      );
    } else {
      lines.push('→ 목표 마진은 현재 구조에서 달성 불가');
    }
    lines.push('— 사장님 계산기');
    return lines.join('\n');
  }

  /* ---------- 초기화 ---------- */
  function resetAll() {
    B.resetToDefaults(document);
    activePreset = 'baemin-78';
    updateChips();
    B.store.remove(STORAGE_KEY);
    render();
    save();
    B.toast('입력값을 처음 상태로 되돌렸습니다');
  }

  function init() {
    B.initNumberInputs(document);

    var hadSaved = load();
    if (!hadSaved) {
      /* HTML 기본값이 baemin-78 프리셋과 일치하도록 맞춰 둠 */
      activePreset = 'baemin-78';
    }
    updateChips();

    /* 프리셋 칩 */
    $$('.chip[data-preset]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        applyPreset(chip.dataset.preset);
      });
    });

    /* 결제수수료 우대 버튼 */
    var payBtn = $('#btnPay14');
    if (payBtn) {
      payBtn.addEventListener('click', function () {
        setField('payRate', '1.4');
        activePreset = null;
        updateChips();
        render();
        save();
        B.toast('결제정산수수료를 1.4%로 바꿨습니다');
      });
    }

    /* 이벤트 연결 */
    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      var evt = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
      el.addEventListener(evt, function () {
        if (id === 'brokerRate' || id === 'payRate' || id === 'deliveryFee' || id === 'feeBase') {
          activePreset = null;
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
