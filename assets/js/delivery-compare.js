/* =========================================================
   배민 · 쿠팡이츠 · 요기요 배달 3사 실수령 비교 계산기
   2027년 기준 (2026-12-20 공개 자료 확인)
     - 배민·쿠팡이츠 상생요금제는 2025년부터 3년간 적용되어 2027년에도 유지(2027년 재협상 예정)
     - 배민배달 상생요금제: 상위 35%·신규(기본) 7.8% / 35~80% 6.8% / 하위 20% 2.0%
       사장님 부담 배달비 예시(경기 안성 기준) 3,100 / 2,800 / 2,600원 (공식 1,900~3,400원)
     - 쿠팡이츠 상생요금제: 1구간(기본) 7.8% / 2구간 6.8% / 3구간 6.8% / 4구간 2.0%
       배달비 예시 3,100 / 2,800 / 2,600 / 2,600원 (공식 1,900~3,400원)
     - 요기요 요기요라이트: 기본 9.7%, 주문 성과에 따라 최저 4.7%까지 인하
       요기배달 배달대행 이용료 2,900원, 요기패스(멤버십) 혜택 주문 +1.2%p
     - 결제수수료: 3사 모두 3.0%(부가세 별도) 가정, 연매출 3억 이하 카드 우대 1.4% 반영 가능
     - 수수료·배달비 부가세 10% 별도
     - 실제 마진액 = 매출 부가세(P/11)와 수수료·배달비 매입세액 공제를 반영한 일반과세자 기준
   ========================================================= */
(function () {
  'use strict';

  var B = window.BizCalc;
  var $ = B.$;
  var $$ = B.$$;
  var STORAGE_KEY = 'bizcalc:delivery-compare:v1';

  var PLATFORMS = [
    { id: 'baemin', name: '배민배달', short: '배민', color: '#ea580c' },
    { id: 'coupang', name: '쿠팡이츠', short: '쿠팡이츠', color: '#0ea5e9' },
    { id: 'yogiyo', name: '요기요', short: '요기요', color: '#e11d48' }
  ];

  /* 각 사 요금제 프리셋 — 배달비는 경기 안성 등 중소 도시 기준 예시값 */
  var TIERS = {
    baemin: {
      '78': { short: '상생 기본 7.8%', long: '상생요금제 기본(상위 35% 이내·신규)', rate: 7.8, fee: 3100 },
      '68': { short: '상생 6.8%', long: '상생요금제 35% 초과~80% 이하', rate: 6.8, fee: 2800 },
      '20': { short: '상생 2.0%', long: '상생요금제 하위 20%(80% 초과)', rate: 2.0, fee: 2600 }
    },
    coupang: {
      '78': { short: '상생 기본 7.8%', long: '상생요금제 1구간(기본·상위 35% 이내)', rate: 7.8, fee: 3100 },
      '68a': { short: '상생 6.8%', long: '상생요금제 2구간(35% 초과~50% 이하)', rate: 6.8, fee: 2800 },
      '68b': { short: '상생 6.8%', long: '상생요금제 3구간(50% 초과~80% 이하)', rate: 6.8, fee: 2600 },
      '20': { short: '상생 2.0%', long: '상생요금제 4구간(하위 20%)', rate: 2.0, fee: 2600 }
    },
    yogiyo: {
      '97': { short: '요기요라이트 9.7%', long: '요기요라이트 기본요금제', rate: 9.7, fee: 2900 },
      '47': { short: '성과 인하 4.7%', long: '요기요라이트 성과 기반 인하(최저)', rate: 4.7, fee: 2900 }
    }
  };

  var SCENARIOS = {
    top: { baemin: '78', coupang: '78', yogiyo: '97' },
    mid: { baemin: '68', coupang: '68b', yogiyo: '97' },
    low: { baemin: '20', coupang: '20', yogiyo: '47' }
  };

  var TABLE_PRICES = [10000, 15000, 20000, 25000, 30000, 40000];
  var FIELDS = ['price', 'costRate', 'payRate', 'monthlyOrders'];
  var activeScenario = 'top';
  var last = null;

  function tierOf(pid) {
    var sel = document.getElementById('tier-' + pid);
    var key = sel ? sel.value : null;
    var map = TIERS[pid];
    return (key && map[key]) || map[Object.keys(map)[0]];
  }

  function readState() {
    var s = {
      price: Math.max(0, B.num($('#price').value)),
      costRate: B.clamp(B.num($('#costRate').value), 0, 100),
      payRate: B.clamp(B.num($('#payRate').value), 0, 100),
      monthlyOrders: Math.max(0, B.num($('#monthlyOrders').value)),
      vatOnFees: !!($('#vatOnFees') && $('#vatOnFees').checked),
      yogiyoMembership: !!($('#yogiyoMembership') && $('#yogiyoMembership').checked),
      tiers: {},
      fees: {}
    };
    PLATFORMS.forEach(function (p) {
      s.tiers[p.id] = tierOf(p.id);
      var feeEl = document.getElementById('fee-' + p.id);
      s.fees[p.id] = feeEl ? Math.max(0, B.num(feeEl.value)) : s.tiers[p.id].fee;
    });
    return s;
  }

  /* ---------- 1건 계산 ---------- */
  function computeOrder(P, rate, payRate, deliveryFee, vatOnFees, costRate) {
    var price = Math.max(0, P);
    var broker = price * rate / 100;
    var pay = price * payRate / 100;
    var feeSubtotal = broker + pay + deliveryFee;       // 부가세 별도 공급가 합계
    var feeVat = vatOnFees ? feeSubtotal * 0.1 : 0;
    var totalCharge = feeSubtotal + feeVat;             // 통장 입금 전 차감 합계
    var deposit = price - totalCharge;                  // 통장 입금액(실수령액)
    var realFeeRate = price > 0 ? (totalCharge / price) * 100 : 0;   // 실질 수수료율
    var outputVat = price / 11;                         // 매출 부가세 상당액
    var cost = price * costRate / 100;                  // 음식 원가
    /* 실제 마진액(일반과세자, 매입세액 공제 가정)
       = 통장 입금액 − 원가 − 매출 부가세 + 수수료·배달비 부가세 공제 */
    var margin = deposit - cost - outputVat + feeVat;
    var marginRate = price > 0 ? (margin / price) * 100 : 0;
    return {
      P: price, rate: rate, payRate: payRate, deliveryFee: deliveryFee,
      broker: broker, pay: pay, feeSubtotal: feeSubtotal, feeVat: feeVat,
      totalCharge: totalCharge, deposit: deposit, depositRate: price > 0 ? (deposit / price) * 100 : 0,
      realFeeRate: realFeeRate, outputVat: outputVat, cost: cost, margin: margin, marginRate: marginRate
    };
  }

  function compute(s) {
    return PLATFORMS.map(function (p) {
      var t = s.tiers[p.id];
      var rate = t.rate + (p.id === 'yogiyo' && s.yogiyoMembership ? 1.2 : 0);
      var r = computeOrder(s.price, rate, s.payRate, s.fees[p.id], s.vatOnFees, s.costRate);
      r.platform = p;
      r.tier = t;
      return r;
    });
  }

  function rankList(list) {
    return list.map(function (r) {
      var greater = 0;
      list.forEach(function (o) {
        if (o.deposit > r.deposit + 0.5) greater++;
      });
      return greater + 1;
    });
  }

  function rankLabel(rank, list) {
    if (rank === 1) {
      var ties = list.filter(function (r) { return Math.abs(r.deposit - list[0].deposit) <= 0.5; }).length;
      return ties > 1 ? '공동 1위' : '1위';
    }
    return rank + '위';
  }

  function signedWon(n) {
    var v = Math.round(n);
    if (v > 0) return '+' + B.fmt(v) + '원';
    if (v < 0) return '−' + B.fmt(Math.abs(v)) + '원';
    return '0원';
  }

  function signedPct(n, d) {
    var v = Number(n).toFixed(d === undefined ? 1 : d);
    if (n > 0.0001) return '+' + v + '%p';
    if (n < -0.0001) return '−' + Math.abs(n).toFixed(d === undefined ? 1 : d) + '%p';
    return '0.0%p';
  }

  /* ---------- 렌더 ---------- */
  function render() {
    var s = readState();
    var results = compute(s);
    var ranks = rankList(results);
    results.forEach(function (r, i) { r.rank = ranks[i]; });
    var sorted = results.slice().sort(function (a, b) {
      if (Math.abs(b.deposit - a.deposit) > 0.5) return b.deposit - a.deposit;
      return b.margin - a.margin;
    });
    var best = sorted[0];
    var worst = sorted[sorted.length - 1];
    var second = sorted[1] || sorted[0];
    var diff13 = Math.round(best.deposit) - Math.round(worst.deposit);
    var diff12 = Math.round(best.deposit) - Math.round(second.deposit);
    var ties = sorted.filter(function (r) { return Math.abs(r.deposit - best.deposit) <= 0.5; });
    var bestNames = ties.map(function (r) { return r.platform.name; }).join(' · ');
    last = { s: s, results: results, sorted: sorted, best: best, worst: worst };

    /* 히어로 */
    var hero = $('#heroCard');
    if (hero) hero.classList.toggle('tone-bad', best.deposit < 0);
    B.setText($('#resBestBadge'), (ties.length > 1 ? '공동 1위' : '1위') + ' · ' + bestNames);
    B.setHTML($('#resBestDeposit'), B.fmt(best.deposit) + '<span class="unit">원</span>');
    B.setHTML(
      $('#resBestSub'),
      '주문 <b>' + B.won(best.P) + '</b> · 원가율 <b>' + s.costRate + '%</b> 기준 — ' + bestNames + '에서 통장 입금 <b>' + B.won(best.deposit) + '</b>, ' +
      '실제 마진 <b>' + B.won(best.margin) + '</b>, 실질 수수료율 <b>' + B.pct(best.realFeeRate) + '</b>' +
      (diff12 > 0.5 ? ' · 2위 ' + second.platform.name + '보다 건당 <b>' + B.won(diff12) + '</b> 더 남습니다' : ' · 2위와 건당 차이 없음')
    );

    /* KPI */
    B.setText($('#kpiBestDeposit'), B.won(best.deposit));
    B.setText($('#kpiBestDepositSub'), bestNames + ' · 정산율 ' + B.pct(best.depositRate) + ' (주문 금액 대비)');

    var marginEl = $('#kpiBestMargin');
    B.setText(marginEl, B.won(best.margin));
    marginEl.classList.toggle('is-neg', best.margin < 0);
    B.setText($('#kpiBestMarginSub'), '마진율 ' + B.pct(best.marginRate) + ' · 매출 부가세·수수료 매입세액 반영');

    B.setText($('#kpiBestFeeRate'), B.pct(best.realFeeRate));
    B.setText($('#kpiBestFeeRateSub'), '차감 합계 ' + B.won(best.totalCharge) + ' ÷ 주문 금액 ' + B.won(best.P));

    B.setText($('#thMonthlyOrders'), B.fmt(s.monthlyOrders));

    B.setText($('#kpiDiff'), diff13 > 0.5 ? B.won(diff13) : '0원');
    B.setText(
      $('#kpiDiffSub'),
      '1위 ' + best.platform.short + ' vs ' + worst.platform.short + ' · 월 ' + B.fmt(s.monthlyOrders) + '건이면 ' + B.won(diff13 * s.monthlyOrders)
    );

    /* 3사 카드 */
    var cardsHtml = '';
    PLATFORMS.forEach(function (p, i) {
      var r = results[i];
      var isFirst = r.rank === 1;
      var planText = r.tier.long + ' · 중개이용료 ' + (Math.round(r.rate * 10) / 10) + '%' +
        (p.id === 'yogiyo' && s.yogiyoMembership ? ' (요기패스 +1.2%p 포함)' : '');
      cardsHtml +=
        '<div class="vs-card plat-card plat-' + p.id + (isFirst ? ' is-first' : '') + '">' +
        '<div class="plat-head"><span class="plat-dot" aria-hidden="true"></span>' + p.name +
        '<span class="rank-badge">' + rankLabel(r.rank, sorted) + '</span></div>' +
        '<div class="plat-plan">' + planText + '</div>' +
        '<div class="plat-big">' + B.fmt(r.deposit) + '<span class="unit">원</span></div>' +
        '<div class="plat-sub">통장 입금(실수령) · 실질 수수료율 ' + B.pct(r.realFeeRate) + '</div>' +
        '<ul>' +
        '<li><span>실제 마진액</span><b>' + B.won(r.margin) + '</b></li>' +
        '<li><span>중개이용료 (' + (Math.round(r.rate * 10) / 10) + '%)</span><b>' + B.won(r.broker) + '</b></li>' +
        '<li><span>결제·외부결제 수수료 (' + s.payRate + '%)</span><b>' + B.won(r.pay) + '</b></li>' +
        '<li><span>배달비 (사장님 부담)</span><b>' + B.won(r.deliveryFee) + '</b></li>' +
        '<li><span>수수료·배달비 부가세 10%</span><b>' + B.won(r.feeVat) + '</b></li>' +
        '<li class="is-total"><span>차감 합계</span><b>' + B.won(r.totalCharge) + '</b></li>' +
        '</ul></div>';
    });
    B.setHTML($('#platCards'), cardsHtml);

    /* 막대 */
    var maxDep = Math.max.apply(null, results.map(function (r) { return r.deposit; }).concat([1]));
    var barsHtml = '';
    results.forEach(function (r) {
      var w = B.clamp((Math.max(r.deposit, 0) / maxDep) * 100, 0, 100);
      barsHtml +=
        '<div class="bar-row">' +
        '<div class="bar-head"><span>' + r.platform.name + ' · ' + (Math.round(r.rate * 10) / 10) + '% · 배달비 ' + B.fmt(r.deliveryFee) + '원</span><b>' + B.won(r.deposit) + '</b></div>' +
        '<div class="bar-track"><div class="bar-fill bar-' + r.platform.id + '" style="width:' + w.toFixed(1) + '%"></div></div>' +
        '</div>';
    });
    B.setHTML($('#compareBars'), barsHtml);

    /* 1위 대비 차이 표 */
    var diffRows = '';
    sorted.forEach(function (r, idx) {
      var d = Math.round(best.deposit) - Math.round(r.deposit);
      var feeGap = r.realFeeRate - best.realFeeRate;
      diffRows +=
        '<tr' + (idx === 0 ? ' class="is-current"' : '') + '>' +
        '<td>' + rankLabel(r.rank, sorted) + '</td>' +
        '<td>' + r.platform.name + ' <span class="muted" style="display:block;font-size:11px;font-weight:600">' + r.tier.short + (r.platform.id === 'yogiyo' && s.yogiyoMembership ? ' + 1.2%p' : '') + '</span></td>' +
        '<td><b>' + B.fmt(r.deposit) + '</b></td>' +
        '<td class="' + (d > 0.5 ? 'neg' : '') + '">' + (d > 0.5 ? '−' + B.fmt(d) + '원' : '기준') + '</td>' +
        '<td class="' + (d > 0.5 ? 'neg' : '') + '">' + (d > 0.5 ? '−' + B.fmt(d * s.monthlyOrders) + '원' : '기준') + '</td>' +
        '<td>' + B.fmt(r.margin) + '</td>' +
        '<td>' + B.pct(r.realFeeRate) + '</td>' +
        '<td>' + (Math.abs(feeGap) < 0.05 ? '—' : signedPct(feeGap)) + '</td>' +
        '</tr>';
    });
    B.setHTML($('#diffTableBody'), diffRows);
    B.setText(
      $('#diffTableNote'),
      '주문 ' + B.won(s.price) + ' · 월 ' + B.fmt(s.monthlyOrders) + '건 기준. 실제 마진액은 통장 입금액에서 음식 원가(' + s.costRate + '%)와 매출 부가세를 빼고 수수료·배달비 매입세액 공제를 더한 일반과세자 기준 추정치입니다. 광고비·상점부담 할인·카드 우대 환급은 반영하지 않았습니다.'
    );

    /* 항목별 3사 상세 비교 */
    function row3(label, sub, fn, cls) {
      return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + label + (sub ? ' <span class="muted" style="display:block;font-size:11px;font-weight:600">' + sub + '</span>' : '') + '</td>' +
        results.map(function (r) { return '<td>' + fn(r) + '</td>'; }).join('') + '</tr>';
    }
    var detail = '';
    detail += '<tr class="is-current"><td>적용 요금제</td>' + results.map(function (r) {
      return '<td><b>' + r.tier.short + '</b>' + (r.platform.id === 'yogiyo' && s.yogiyoMembership ? '<span style="display:block;font-size:11px;font-weight:600;color:var(--muted)">멤버십 +1.2%p 포함 · ' + (Math.round(r.rate * 10) / 10) + '%</span>' : '') + '</td>';
    }).join('') + '</tr>';
    detail += row3('주문 금액', '고객이 보는 메뉴 가격', function (r) { return B.fmt(r.P); });
    detail += row3('중개이용료', '부가세 별도', function (r) { return B.fmt(r.broker); });
    detail += row3('결제·외부결제 수수료', '부가세 별도 · ' + s.payRate + '%', function (r) { return B.fmt(r.pay); });
    detail += row3('배달비 (사장님 부담)', '부가세 별도', function (r) { return B.fmt(r.deliveryFee); });
    detail += row3('수수료·배달비 부가세 10%', s.vatOnFees ? '반영' : '미반영', function (r) { return B.fmt(r.feeVat); });
    detail += row3('차감 합계', '통장 입금 전 빠지는 돈', function (r) { return '<b>' + B.fmt(r.totalCharge) + '</b>'; });
    detail += row3('실질 수수료율', '차감 합계 ÷ 주문 금액', function (r) { return B.pct(r.realFeeRate); });
    detail += row3('통장 입금액 (실수령액)', '정산율 ' + '기준', function (r) { return '<b>' + B.fmt(r.deposit) + '</b>'; });
    detail += row3('음식 원가', '주문 금액의 ' + s.costRate + '%', function (r) { return B.fmt(r.cost); });
    detail += row3('실제 마진액', '일반과세자·매입세액 공제 반영', function (r) { return '<b>' + B.fmt(r.margin) + '</b>'; });
    detail += row3('마진율', '실제 마진액 ÷ 주문 금액', function (r) { return B.pct(r.marginRate); });
    detail += row3('월 ' + B.fmt(s.monthlyOrders) + '건 마진', '현재 설정 기준', function (r) { return B.fmt(r.margin * s.monthlyOrders); });
    B.setHTML($('#detailTableBody'), detail);

    /* 주문 금액별 3사 실수령액 */
    var prices = TABLE_PRICES.slice();
    if (s.price > 0 && prices.indexOf(Math.round(s.price)) === -1) prices.push(Math.round(s.price));
    prices.sort(function (a, b) { return a - b; });
    var priceRows = '';
    prices.forEach(function (p) {
      var deps = PLATFORMS.map(function (pl) {
        var t = s.tiers[pl.id];
        var rate = t.rate + (pl.id === 'yogiyo' && s.yogiyoMembership ? 1.2 : 0);
        return computeOrder(p, rate, s.payRate, s.fees[pl.id], s.vatOnFees, s.costRate).deposit;
      });
      deps = deps.map(function (d) { return Math.round(d); });
      var mx = Math.max.apply(null, deps);
      var mn = Math.min.apply(null, deps);
      var winners = [];
      PLATFORMS.forEach(function (pl, i) { if (Math.abs(deps[i] - mx) <= 0.5) winners.push(pl.short); });
      var isCur = Math.abs(p - s.price) < 0.5;
      priceRows +=
        '<tr' + (isCur ? ' class="is-current"' : '') + '>' +
        '<td>' + B.won(p) + (isCur ? ' <span style="font-size:11px;color:var(--accent-ink)">현재</span>' : '') + '</td>' +
        deps.map(function (d, i) {
          var win = Math.abs(d - mx) <= 0.5;
          return '<td' + (win ? ' class="pos"' : '') + '>' + B.fmt(d) + '</td>';
        }).join('') +
        '<td>' + winners.join('·') + '</td>' +
        '<td>' + B.fmt(mx - mn) + '</td>' +
        '</tr>';
    });
    B.setHTML($('#priceTableBody'), priceRows);
    B.setText(
      $('#priceTableNote'),
      '현재 선택한 요금제·배달비·결제수수료(' + s.payRate + '%)를 주문 금액별로 적용한 통장 입금액입니다. 배달비는 건당 고정이라 주문 금액이 작을수록 배달비 비중이 커지고, 주문 금액이 클수록 중개이용료율 차이가 커집니다.'
    );

    /* 상세 계산 흐름 (1위 플랫폼) */
    B.setText($('#flowTitleName'), best.platform.name + ' (' + best.tier.short + ')');
    var flow = '';
    flow += '<tr class="sec"><th colspan="2">① 주문 금액에서 출발</th></tr>';
    flow += '<tr><th>주문 금액 <span class="s">고객이 보는 메뉴 가격(배달팁 제외)</span></th><td class="num">' + B.won(best.P) + '</td></tr>';
    flow += '<tr class="sec"><th colspan="2">② 플랫폼이 떼어 가는 돈 (통장 입금 전)</th></tr>';
    flow += '<tr class="minus"><th>중개이용료 <span class="s">' + B.fmt(best.P) + '원 × ' + (Math.round(best.rate * 10) / 10) + '% · 부가세 별도</span></th><td class="num">−' + B.fmt(best.broker) + '원</td></tr>';
    flow += '<tr class="minus"><th>결제·외부결제 수수료 <span class="s">' + B.fmt(best.P) + '원 × ' + s.payRate + '% · 부가세 별도</span></th><td class="num">−' + B.fmt(best.pay) + '원</td></tr>';
    flow += '<tr class="minus"><th>배달비 (사장님 부담) <span class="s">부가세 별도</span></th><td class="num">−' + B.fmt(best.deliveryFee) + '원</td></tr>';
    flow += '<tr class="minus"><th>수수료·배달비 부가세 10% <span class="s">(' + B.fmt(best.broker) + ' + ' + B.fmt(best.pay) + ' + ' + B.fmt(best.deliveryFee) + ') × 10%' + (s.vatOnFees ? '' : ' · 미반영') + '</span></th><td class="num">−' + B.fmt(best.feeVat) + '원</td></tr>';
    flow += '<tr class="total"><th>통장 입금액 (실수령액) <span class="s" style="font-weight:600">실질 수수료율 ' + B.pct(best.realFeeRate) + '</span></th><td class="num">' + B.won(best.deposit) + '</td></tr>';
    flow += '<tr class="sec"><th colspan="2">③ 진짜 내 몫 (일반과세자·매입세액 공제 기준)</th></tr>';
    flow += '<tr class="minus"><th>매출 부가세 <span class="s">주문 금액 ' + B.fmt(best.P) + '원의 부가세 상당액(÷11)</span></th><td class="num">−' + B.fmt(best.outputVat) + '원</td></tr>';
    flow += '<tr class="plus"><th>수수료·배달비 부가세 매입세액 공제 <span class="s">부가세 신고 때 환급·공제</span></th><td class="num">+' + B.fmt(best.feeVat) + '원</td></tr>';
    flow += '<tr class="minus"><th>음식 원가 <span class="s">주문 금액의 ' + s.costRate + '%</span></th><td class="num">−' + B.fmt(best.cost) + '원</td></tr>';
    flow += '<tr class="total' + (best.margin < 0 ? ' is-neg' : '') + '"><th>실제 마진액 <span class="s" style="font-weight:600">마진율 ' + B.pct(best.marginRate) + '</span></th><td class="num">' + B.won(best.margin) + '</td></tr>';
    flow += '<tr class="sec"><th colspan="2">④ 월 환산 (' + B.fmt(s.monthlyOrders) + '건 기준)</th></tr>';
    flow += '<tr><th>월 통장 입금액</th><td class="num">' + B.won(best.deposit * s.monthlyOrders) + '</td></tr>';
    flow += '<tr><th>월 실제 마진액</th><td class="num">' + B.won(best.margin * s.monthlyOrders) + '</td></tr>';
    B.setHTML($('#flowBody'), flow);

    /* 안내/경고 */
    var warns = [];
    if (best.P <= 0) {
      warns.push('주문 금액을 입력하면 3사를 비교합니다.');
    }
    if (best.deposit < 0 && best.P > 0) {
      warns.push('통장 입금액이 0원 아래입니다. 수수료·배달비가 주문 금액보다 큰 구조입니다.');
    }
    if (best.margin < 0 && best.P > 0) {
      warns.push('실제 마진액이 <b>' + B.won(Math.abs(best.margin)) + '</b> 적자입니다. 원가율·배달비·요금제를 다시 확인해 보세요.');
    }
    if (s.costRate + best.realFeeRate >= 100 && best.P > 0 && best.margin >= 0) {
      warns.push('원가율(' + s.costRate + '%)과 실질 수수료율(' + B.pct(best.realFeeRate) + ')을 더하면 100%에 가깝습니다. 가격·원가 구조를 점검해 보세요.');
    }
    var notice = $('#compareNotice');
    if (notice) {
      if (warns.length) {
        notice.hidden = false;
        B.setHTML(notice, '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg><div>' + warns.join('<br>') + '</div>');
      } else {
        notice.hidden = true;
      }
    }

    /* 모바일 요약 바 */
    B.setText($('#mbMain'), '1위 ' + bestNames + ' ' + B.won(best.deposit));
    B.setText($('#mbSub'), diff12 > 0.5 ? '2위 ' + second.platform.short + '보다 +' + B.fmt(diff12) + '원 · 마진 ' + B.won(best.margin) : '마진 ' + B.won(best.margin) + ' · 실질 수수료율 ' + B.pct(best.realFeeRate));
  }

  /* ---------- 상태 저장/복원 ---------- */
  function save() {
    var s = { scenario: activeScenario };
    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) s[id] = el.value;
    });
    ['vatOnFees', 'yogiyoMembership'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) s[id] = el.checked;
    });
    PLATFORMS.forEach(function (p) {
      var t = document.getElementById('tier-' + p.id);
      var f = document.getElementById('fee-' + p.id);
      if (t) s['tier-' + p.id] = t.value;
      if (f) s['fee-' + p.id] = f.value;
    });
    B.store.set(STORAGE_KEY, s);
  }

  function load() {
    var saved = B.store.get(STORAGE_KEY);
    if (!saved) return false;
    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (el && id in saved) el.value = saved[id];
    });
    ['vatOnFees', 'yogiyoMembership'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && id in saved) el.checked = !!saved[id];
    });
    PLATFORMS.forEach(function (p) {
      var t = document.getElementById('tier-' + p.id);
      var f = document.getElementById('fee-' + p.id);
      if (t && ('tier-' + p.id) in saved) t.value = saved['tier-' + p.id];
      if (f && ('fee-' + p.id) in saved) f.value = saved['fee-' + p.id];
    });
    activeScenario = saved.scenario || null;
    return true;
  }

  /* ---------- 시나리오 칩 ---------- */
  function updateChips() {
    $$('.chip[data-scenario]').forEach(function (chip) {
      var on = chip.dataset.scenario === activeScenario;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function matchScenario() {
    var found = null;
    Object.keys(SCENARIOS).forEach(function (id) {
      var sc = SCENARIOS[id];
      var ok = PLATFORMS.every(function (p) {
        var t = document.getElementById('tier-' + p.id);
        return t && t.value === sc[p.id];
      });
      if (ok) found = id;
    });
    activeScenario = found;
    updateChips();
  }

  function applyScenario(id, silent) {
    var sc = SCENARIOS[id];
    if (!sc) return;
    PLATFORMS.forEach(function (p) {
      var key = sc[p.id];
      var t = document.getElementById('tier-' + p.id);
      var f = document.getElementById('fee-' + p.id);
      if (t) t.value = key;
      if (f && TIERS[p.id][key]) f.value = B.fmt(TIERS[p.id][key].fee);
    });
    activeScenario = id;
    updateChips();
    if (!silent) {
      render();
      save();
      B.toast('3사 요금제를 ' + (id === 'top' ? '기본(최고 구간)' : id === 'mid' ? '중간 구간' : '최저 구간') + '으로 맞췄습니다');
    }
  }

  function applyTier(pid, silent) {
    var t = tierOf(pid);
    var f = document.getElementById('fee-' + pid);
    if (f) f.value = B.fmt(t.fee);
    matchScenario();
    if (!silent) {
      render();
      save();
    }
  }

  function resetAll() {
    B.resetToDefaults(document);
    activeScenario = 'top';
    updateChips();
    B.store.remove(STORAGE_KEY);
    render();
    save();
    B.toast('입력값을 처음 상태로 되돌렸습니다');
  }

  function buildSummary() {
    if (!last) return '';
    var s = last.s;
    var lines = [];
    lines.push('[배민·쿠팡이츠·요기요 배달 3사 실수령 비교]');
    lines.push('주문 금액 ' + B.won(s.price) + ' · 음식 원가율 ' + s.costRate + '% · 결제수수료 ' + s.payRate + '% · 월 ' + B.fmt(s.monthlyOrders) + '건');
    last.sorted.forEach(function (r, i) {
      lines.push(
        (i + 1) + ') ' + r.platform.name + ' (' + r.tier.short + (r.platform.id === 'yogiyo' && s.yogiyoMembership ? ' +1.2%p' : '') + ', 배달비 ' + B.won(r.deliveryFee) + '): ' +
        '통장 입금 ' + B.won(r.deposit) + ' · 실제 마진 ' + B.won(r.margin) + ' · 실질 수수료율 ' + B.pct(r.realFeeRate)
      );
    });
    var best = last.best;
    var worst = last.worst;
    lines.push('→ 1위 ' + best.platform.name + ' vs 최하위 ' + worst.platform.short + ' 건당 차이 ' + B.won(best.deposit - worst.deposit) + ' (월 ' + B.won((best.deposit - worst.deposit) * s.monthlyOrders) + ')');
    lines.push('— 사장님 계산기 (참고용 추정치)');
    return lines.join('\n');
  }

  function init() {
    B.initNumberInputs(document);

    var hadSaved = load();
    if (!hadSaved) {
      applyScenario('top', true);
    } else {
      matchScenario();
    }
    updateChips();

    $$('.chip[data-scenario]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        applyScenario(chip.dataset.scenario);
      });
    });

    PLATFORMS.forEach(function (p) {
      var t = document.getElementById('tier-' + p.id);
      if (t) {
        t.addEventListener('change', function () {
          applyTier(p.id);
        });
      }
      var f = document.getElementById('fee-' + p.id);
      if (f) {
        f.addEventListener('input', function () {
          render();
          save();
        });
      }
    });

    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', function () {
        render();
        save();
      });
    });

    ['vatOnFees', 'yogiyoMembership'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', function () {
        render();
        save();
      });
    });

    var payBtn = $('#btnPay14');
    if (payBtn) {
      payBtn.addEventListener('click', function () {
        $('#payRate').value = '1.4';
        render();
        save();
        B.toast('결제·외부결제 수수료를 1.4%로 바꿨습니다');
      });
    }

    B.bindActionButtons({ getSummary: buildSummary, reset: resetAll });

    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
