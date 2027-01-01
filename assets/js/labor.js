/* =========================================================
   2. 주휴수당 · 알바 총 인건비 계산기 (사장님 / 알바 모두)
   기준: 2027년 확정 요율 (2027-01-01 시행 확인)
     - 국민연금 10.0% (근로자·사업주 각 5.0%) — 확정(국민연금법 부칙)
     - 건강보험 7.19% (각 3.595%) — 2027년 동결 확정
     - 장기요양 = 건강보험료(각자 몫) × 13.90% (소득 대비 0.9994%)
       — 대통령령 제37003호(2026.12.29 공포, 2027.1.1 시행) 확정
     - 고용보험 실업급여 2.0% (각 1.0%) — 대통령령 제37053호(2026.12.31 공포, 2027.1.1 시행) 확정
       + 사업주 고용안정·직업능력개발 0.25% (150인 미만)
     - 산재보험 도소매·음식·숙박업 0.8% + 출퇴근재해 0.06% = 0.86% (사업주 전액)
       — 고용노동부고시 제2026-88호(2026.12.31 고시, 2027.1.1 시행) 확정, 2026년과 동일
     - 임금채권보장 부담금 0.09% (사업주, 2026년~ 유지)
     - 2027년 최저시급 10,700원 (월 환산 2,236,300원, 209시간)
   ========================================================= */
(function () {
  'use strict';

  var B = window.BizCalc;
  var $ = B.$;
  var $$ = B.$$;
  var STORAGE_KEY = 'bizcalc:labor:v2';
  var WEEKS_PER_MONTH = 4.345; /* 365 ÷ 7 ÷ 12 */

  var FIELDS = [
    'hourlyWage', 'weeklyHours', 'dailyHours', 'size', 'insured',
    'includeSeverance', 'includeAnnual', 'annualBasis', 'incomeTax',
    'npEmp', 'npEmpr', 'hiEmp', 'hiEmpr', 'ltcRate', 'uiEmp', 'uiEmpr',
    'stable', 'injury', 'wageClaim', 'includeWageClaim'
  ];

  var RATES_2027 = {
    npEmp: '5', npEmpr: '5', hiEmp: '3.595', hiEmpr: '3.595',
    ltcRate: '13.90', uiEmp: '1.0', uiEmpr: '1.0', stable: '0.25',
    injury: '0.86', wageClaim: '0.09'
  };
  /* 참고용: 2026년 요율 / 고용보험 실업급여 인상 전(1.8%) 가정 */
  var RATES_2026 = {
    npEmp: '4.75', npEmpr: '4.75', hiEmp: '3.595', hiEmpr: '3.595',
    ltcRate: '13.14', uiEmp: '0.9', uiEmpr: '0.9', stable: '0.25',
    injury: '0.86', wageClaim: '0.09'
  };
  var RATES_2027_UI18 = { uiEmp: '0.9', uiEmpr: '0.9' };

  var last = null;

  function readState() {
    return {
      hourlyWage: Math.max(0, B.num($('#hourlyWage').value)),
      weeklyHours: B.clamp(B.num($('#weeklyHours').value), 0, 80),
      dailyHours: B.clamp(B.num($('#dailyHours').value), 0, 24),
      size: $('#size').value === 'over5' ? 'over5' : 'under5',
      insured: $('#insured').checked,
      includeSeverance: $('#includeSeverance').checked,
      includeAnnual: $('#includeAnnual').checked,
      annualBasis: $('#annualBasis').value === 'after' ? 'after' : 'first',
      incomeTax: Math.max(0, B.num($('#incomeTax').value)),
      npEmp: Math.max(0, B.num($('#npEmp').value)),
      npEmpr: Math.max(0, B.num($('#npEmpr').value)),
      hiEmp: Math.max(0, B.num($('#hiEmp').value)),
      hiEmpr: Math.max(0, B.num($('#hiEmpr').value)),
      ltcRate: Math.max(0, B.num($('#ltcRate').value)),
      uiEmp: Math.max(0, B.num($('#uiEmp').value)),
      uiEmpr: Math.max(0, B.num($('#uiEmpr').value)),
      stable: Math.max(0, B.num($('#stable').value)),
      injury: Math.max(0, B.num($('#injury').value)),
      wageClaim: Math.max(0, B.num($('#wageClaim').value)),
      includeWageClaim: $('#includeWageClaim').checked
    };
  }

  function rateText(v) {
    var n = Math.round(v * 1000) / 1000;
    return String(n) + '%';
  }

  /* ---------- 핵심 계산 ---------- */
  function compute(s) {
    var eligible15 = s.weeklyHours >= 15;
    var isOver5 = s.size === 'over5';
    var insured = s.insured && eligible15;

    var weeklyBase = s.weeklyHours * s.hourlyWage;
    var weeklyHoliday = eligible15 ? (Math.min(s.weeklyHours, 40) / 40) * 8 * s.hourlyWage : 0;
    var monthBase = weeklyBase * WEEKS_PER_MONTH;
    var monthHoliday = weeklyHoliday * WEEKS_PER_MONTH;
    var gross = Math.round(monthBase + monthHoliday);

    /* 4대보험 */
    var npBase = B.clamp(Math.floor(gross / 1000) * 1000, 410000, 6590000); /* 2026.7~2027.6 기준소득월액 하한·상한 (2027.7~ 고시 전) */
    var empNP = 0, emprNP = 0, empHI = 0, emprHI = 0, empLTC = 0, emprLTC = 0;
    var empUI = 0, emprUI = 0, emprStable = 0, injury = 0, wageClaim = 0;
    if (insured && gross > 0) {
      empNP = B.floor10(npBase * s.npEmp / 100);
      emprNP = B.floor10(npBase * s.npEmpr / 100);
      empHI = B.clamp(B.floor10(gross * s.hiEmp / 100), 10080, 4591740);
      emprHI = B.clamp(B.floor10(gross * s.hiEmpr / 100), 10080, 4591740);
      empLTC = B.floor10(empHI * s.ltcRate / 100);
      emprLTC = B.floor10(emprHI * s.ltcRate / 100);
      empUI = B.floor10(gross * s.uiEmp / 100);
      emprUI = B.floor10(gross * s.uiEmpr / 100);
      emprStable = B.floor10(gross * s.stable / 100);
      injury = B.floor10(gross * s.injury / 100);
      wageClaim = s.includeWageClaim ? B.floor10(gross * s.wageClaim / 100) : 0;
    }

    var empInsurance = empNP + empHI + empLTC + empUI;
    var empDeduct = empInsurance + s.incomeTax;
    var netPay = gross - empDeduct;

    var emprInsurance = emprNP + emprHI + emprLTC + emprUI + emprStable + injury + wageClaim;
    var severance = eligible15 && s.includeSeverance ? Math.round(gross / 12) : 0;
    var annualDays = s.annualBasis === 'after' ? 1.25 : 1;
    var dailyH = Math.min(s.dailyHours, s.weeklyHours);
    var annual = eligible15 && isOver5 && s.includeAnnual ? Math.round(dailyH * s.hourlyWage * annualDays) : 0;

    var emprExtra = emprInsurance + severance + annual;
    var totalCost = gross + emprExtra;
    var overheadRate = gross > 0 ? (emprExtra / gross) * 100 : 0;
    var monthlyHours = s.weeklyHours * WEEKS_PER_MONTH;
    var effectiveHourlyCost = monthlyHours > 0 ? totalCost / monthlyHours : 0;
    var hourlyWithHoliday = s.weeklyHours > 0 ? gross / monthlyHours : 0;

    return {
      eligible15: eligible15, isOver5: isOver5, insured: insured,
      weeklyBase: weeklyBase, weeklyHoliday: weeklyHoliday,
      monthBase: Math.round(monthBase), monthHoliday: Math.round(monthHoliday),
      gross: gross, netPay: netPay,
      empNP: empNP, empHI: empHI, empLTC: empLTC, empUI: empUI, empInsurance: empInsurance,
      incomeTax: s.incomeTax, empDeduct: empDeduct,
      emprNP: emprNP, emprHI: emprHI, emprLTC: emprLTC, emprUI: emprUI, emprStable: emprStable,
      injury: injury, wageClaim: wageClaim, emprInsurance: emprInsurance,
      severance: severance, annual: annual, annualDays: annualDays, dailyH: dailyH,
      emprExtra: emprExtra, totalCost: totalCost, overheadRate: overheadRate,
      monthlyHours: monthlyHours, effectiveHourlyCost: effectiveHourlyCost,
      hourlyWithHoliday: hourlyWithHoliday, npBase: npBase
    };
  }

  /* ---------- 입력 상태에 따른 활성/비활성 ---------- */
  function syncControls() {
    var s = readState();
    var eligible15 = s.weeklyHours >= 15;
    var isOver5 = s.size === 'over5';

    var insuredEl = $('#insured');
    if (insuredEl) insuredEl.disabled = !eligible15;
    var sevEl = $('#includeSeverance');
    if (sevEl) sevEl.disabled = !eligible15;
    var sevWrap = $('#wrapSeverance');
    if (sevWrap) sevWrap.classList.toggle('is-disabled', !eligible15);

    var annualEl = $('#includeAnnual');
    var basisEl = $('#annualBasis');
    var dailyEl = $('#dailyHours');
    if (annualEl) annualEl.disabled = !eligible15 || !isOver5;
    if (basisEl) basisEl.disabled = !eligible15 || !isOver5 || !s.includeAnnual;
    if (dailyEl) dailyEl.disabled = !eligible15 || !isOver5 || !s.includeAnnual;
    var annualWrap = $('#wrapAnnual');
    if (annualWrap) annualWrap.classList.toggle('is-disabled', !eligible15 || !isOver5);
  }

  /* ---------- 렌더링 ---------- */
  function render() {
    syncControls();
    var s = readState();
    var r = compute(s);
    last = { s: s, r: r };

    /* 히어로 */
    B.setHTML($('#resTotal'), B.fmt(r.totalCost) + '<span class="unit">원</span>');
    B.setText($('#resOverheadBadge'), '급여 외 부담률 ' + B.pct(r.overheadRate));
    B.setHTML(
      $('#resTotalSub'),
      '세전 월급 <b>' + B.won(r.gross) + '</b> + 사장님 추가 부담 <b>' + B.won(r.emprExtra) + '</b> · 알바 실수령 <b>' + B.won(r.netPay) + '</b>'
    );

    /* KPI */
    var netEl = $('#kpiNet');
    B.setText(netEl, B.won(r.netPay));
    B.setText($('#kpiNetSub'), '세전 월급 ' + B.won(r.gross) + ' − 공제 ' + B.won(r.empDeduct));

    B.setText($('#kpiGross'), B.won(r.gross));
    B.setText($('#kpiGrossSub'), '기본급 ' + B.won(r.monthBase) + ' + 주휴수당 ' + B.won(r.monthHoliday));

    var ohEl = $('#kpiOverhead');
    B.setText(ohEl, B.won(r.emprExtra));
    B.setText($('#kpiOverheadSub'), '세전 월급 대비 ' + B.pct(r.overheadRate));

    B.setText($('#kpiHoliday'), B.won(r.monthHoliday));
    if (r.eligible15) {
      B.setText(
        $('#kpiHolidaySub'),
        r.weeklyHoliday > 0
          ? '주 ' + B.fmt(r.weeklyHoliday) + '원 · 시급 환산 시 ' + B.won(r.hourlyWithHoliday) + ' 효과'
          : '주휴수당 대상'
      );
    } else {
      B.setText($('#kpiHolidaySub'), '주 15시간 미만 — 대상 아님');
    }

    B.setText($('#kpiSeverance'), B.won(r.severance));
    B.setText($('#kpiSeveranceSub'), r.severance > 0 ? '월 급여의 8.33% 적립 (1년 이상 근속 시 지급)' : '주 15시간 미만 또는 미포함');

    B.setText($('#kpiHourlyCost'), B.won(r.effectiveHourlyCost));
    B.setText($('#kpiHourlyCostSub'), '시급 ' + B.won(s.hourlyWage) + ' 대비 · 월 ' + B.fmt(r.monthlyHours) + '시간 기준');

    /* 도넛 */
    var segments = [
      { name: '알바 실수령액', color: '#0f766e', value: r.netPay },
      { name: '근로자 4대보험 공제', color: '#5eead4', value: r.empInsurance },
      { name: '소득세', color: '#fcd34d', value: r.incomeTax },
      { name: '사업주 4대보험·부담금', color: '#f59e0b', value: r.emprInsurance },
      { name: '퇴직금 월 충당금', color: '#6366f1', value: r.severance },
      { name: '연차유급휴가 충당금', color: '#a78bfa', value: r.annual }
    ];
    B.renderDonut($('#donut'), segments, {
      label: '급여 외 부담률',
      main: B.pct(r.overheadRate),
      sub: '세전 급여 대비',
      ariaLabel: '월 총 인건비 ' + B.won(r.totalCost) + '의 구성. 급여 외 부담률 ' + B.pct(r.overheadRate)
    });
    var legendHtml = '';
    segments.forEach(function (seg) {
      if (seg.value <= 0) return; /* 0원 항목은 범례에서 생략 */
      var share = r.totalCost > 0 ? (seg.value / r.totalCost) * 100 : 0;
      legendHtml +=
        '<div class="legend-row">' +
        '<span class="dot" style="background:' + seg.color + '"></span>' +
        '<span class="name">' + seg.name + '</span>' +
        '<span class="amt">' + B.won(seg.value) + '<small>' + B.pct(share) + '</small></span>' +
        '</div>';
    });
    B.setHTML($('#legend'), legendHtml);
    B.setText(
      $('#legendNote'),
      '총 인건비 ' + B.won(r.totalCost) + ' 구성을 100%로 본 비율입니다. 주휴수당 ' + B.won(r.monthHoliday) + '은 세전 월급에 포함되어 있어요.'
    );

    /* 표 A: 알바 급여 */
    var pay = '';
    pay += '<tr class="sec"><th colspan="2">알바(근로자) 월 급여 — 주 ' + WEEKS_PER_MONTH + '주 환산</th></tr>';
    pay +=
      '<tr><th>기본급 <span class="s">시급 ' + B.won(s.hourlyWage) + ' × 주 ' + s.weeklyHours + '시간 × ' + WEEKS_PER_MONTH + '주</span></th>' +
      '<td class="num">' + B.won(r.monthBase) + '</td></tr>';
    if (r.eligible15) {
      pay +=
        '<tr><th>주휴수당 <span class="s">(' + s.weeklyHours + ' ÷ 40) × 8시간 × ' + B.fmt(s.hourlyWage) + '원 × ' + WEEKS_PER_MONTH + '주</span></th>' +
        '<td class="num">' + B.won(r.monthHoliday) + '</td></tr>';
    } else {
      pay +=
        '<tr class="muted"><th>주휴수당 <span class="s">주 15시간 미만은 지급 대상이 아닙니다</span></th><td class="num">0원</td></tr>';
    }
    pay += '<tr class="strong"><th>세전 월급 합계</th><td class="num">' + B.won(r.gross) + '</td></tr>';
    if (r.insured) {
      pay += '<tr class="minus"><th>국민연금 (' + rateText(s.npEmp) + ') <span class="s">기준소득월액 ' + B.fmt(r.npBase) + '원</span></th><td class="num">−' + B.won(r.empNP) + '</td></tr>';
      pay += '<tr class="minus"><th>건강보험 (' + rateText(s.hiEmp) + ')</th><td class="num">−' + B.won(r.empHI) + '</td></tr>';
      pay += '<tr class="minus"><th>장기요양보험 <span class="s">건강보험료의 ' + rateText(s.ltcRate) + '</span></th><td class="num">−' + B.won(r.empLTC) + '</td></tr>';
      pay += '<tr class="minus"><th>고용보험 (' + rateText(s.uiEmp) + ')</th><td class="num">−' + B.won(r.empUI) + '</td></tr>';
    } else {
      pay += '<tr class="muted"><th>4대보험 <span class="s">' + (r.eligible15 ? '미적용으로 설정됨' : '주 15시간 미만 — 직장가입 대상 아님') + '</span></th><td class="num">0원</td></tr>';
    }
    if (r.incomeTax > 0) {
      pay += '<tr class="minus"><th>소득세 <span class="s">직접 입력값 (간이세액표 기준)</span></th><td class="num">−' + B.won(r.incomeTax) + '</td></tr>';
    } else {
      pay += '<tr class="muted"><th>소득세 <span class="s">직접 입력 0원 — 소액 알바는 대부분 0원</span></th><td class="num">0원</td></tr>';
    }
    pay += '<tr class="total"><th>예상 실수령액</th><td class="num">' + B.won(r.netPay) + '</td></tr>';
    B.setHTML($('#payBody'), pay);

    /* 표 B: 사장님 추가 부담 */
    var cost = '';
    cost += '<tr class="sec"><th colspan="2">사장님 추가 부담 — 세전 월급 외에 더 나가는 돈</th></tr>';
    if (r.insured) {
      cost += '<tr><th>국민연금 (' + rateText(s.npEmpr) + ')</th><td class="num">' + B.won(r.emprNP) + '</td></tr>';
      cost += '<tr><th>건강보험 (' + rateText(s.hiEmpr) + ')</th><td class="num">' + B.won(r.emprHI) + '</td></tr>';
      cost += '<tr><th>장기요양보험 <span class="s">건강보험료의 ' + rateText(s.ltcRate) + '</span></th><td class="num">' + B.won(r.emprLTC) + '</td></tr>';
      cost +=
        '<tr><th>고용보험 (' + rateText(s.uiEmpr + s.stable) + ') <span class="s">실업급여 ' + rateText(s.uiEmpr) + ' + 고용안정·직업능력개발 ' + rateText(s.stable) + '</span></th>' +
        '<td class="num">' + B.won(r.emprUI + r.emprStable) + '</td></tr>';
      cost += '<tr><th>산재보험 (' + rateText(s.injury) + ') <span class="s">도소매·음식·숙박업 + 출퇴근재해 요율</span></th><td class="num">' + B.won(r.injury) + '</td></tr>';
      cost += '<tr><th>임금채권보장 부담금 (' + rateText(s.wageClaim) + ')' + (s.includeWageClaim ? '' : ' <span class="s">미포함 설정</span>') + '</th><td class="num">' + B.won(r.wageClaim) + '</td></tr>';
    } else {
      cost += '<tr class="muted"><th>사업주 4대보험·부담금 <span class="s">' + (r.eligible15 ? '미적용으로 설정됨' : '주 15시간 미만 — 적용 대상 아님') + '</span></th><td class="num">0원</td></tr>';
    }
    cost +=
      '<tr><th>퇴직금 월 충당금 <span class="s">세전 월급 ÷ 12 (연 8.33%)' + (r.severance === 0 ? (r.eligible15 ? ' · 미포함 설정' : ' · 주 15시간 미만 대상 아님') : '') + '</span></th>' +
      '<td class="num">' + B.won(r.severance) + '</td></tr>';
    if (r.isOver5 && r.eligible15) {
      cost +=
        '<tr><th>연차유급휴가 충당금 <span class="s">' + (s.annualBasis === 'after' ? '1년 이상 · 연 15일(월 1.25일)' : '1년 미만 · 월 1일') + ' × 1일 ' + r.dailyH + '시간 × ' + B.fmt(s.hourlyWage) + '원</span></th>' +
        '<td class="num">' + B.won(r.annual) + '</td></tr>';
    } else {
      cost +=
        '<tr class="muted"><th>연차유급휴가 충당금 <span class="s">' + (r.eligible15 ? '5인 미만 사업장은 연차유급휴가 의무 없음' : '주 15시간 미만 — 대상 아님') + '</span></th><td class="num">0원</td></tr>';
    }
    cost += '<tr class="strong"><th>추가 부담 합계</th><td class="num">' + B.won(r.emprExtra) + '</td></tr>';
    cost += '<tr class="total"><th>사장님 총 인건비 <span class="s" style="font-weight:600">세전 월급 + 추가 부담</span></th><td class="num">' + B.won(r.totalCost) + '</td></tr>';
    B.setHTML($('#costBody'), cost);

    /* 안내 문구 */
    var notices = '';
    if (!r.eligible15) {
      notices +=
        '<div class="callout is-warn"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>' +
        '<div><b>주 15시간 미만(' + s.weeklyHours + '시간):</b> 주휴수당·퇴직금·연차유급휴가 대상이 아니며, 4대보험 직장가입 대상에서도 제외됩니다. → 해당 항목을 0원으로 계산했습니다.</div></div>';
    } else if (r.isOver5) {
      notices +=
        '<div class="callout is-info"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg>' +
        '<div><b>5인 이상 사업장:</b> 연차유급휴가(미사용 시 수당)와 연장·야간·휴일 가산수당, 해고 제한 등의 의무가 추가됩니다. 연차 충당금을 ' + B.won(r.annual) + ' 포함했습니다.</div></div>';
    } else {
      notices +=
        '<div class="callout is-info"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg>' +
        '<div><b>5인 미만 사업장:</b> 주휴수당·퇴직금·4대보험은 그대로 적용되지만, 연차유급휴가·가산수당 의무는 없습니다.</div></div>';
    }
    if (!r.insured && r.eligible15) {
      notices +=
        '<div class="callout"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg>' +
        '<div>4대보험을 <b>미적용</b>으로 계산했습니다. 주 15시간 이상·월 60시간 이상이면 원칙적으로 직장가입 대상이므로, 신고 여부를 노무사·공단(1355, 1577-1000)에 확인해 보세요.</div></div>';
    }
    B.setHTML($('#laborNotice'), notices);

    /* 모바일 바 */
    B.setText($('#mbMain'), '총 인건비 ' + B.won(r.totalCost));
    B.setText($('#mbSub'), '실수령 ' + B.won(r.netPay) + ' · 급여 외 부담 ' + B.pct(r.overheadRate));
  }

  /* ---------- 저장/복원 ---------- */
  function save() {
    var s = {};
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
    return true;
  }

  function buildSummary() {
    if (!last) return '';
    var s = last.s;
    var r = last.r;
    return [
      '[주휴수당·총 인건비 계산 결과]',
      '시급 ' + B.won(s.hourlyWage) + ' · 주 ' + s.weeklyHours + '시간 · ' + (r.isOver5 ? '5인 이상' : '5인 미만') + ' · 4대보험 ' + (r.insured ? '적용' : '미적용'),
      '세전 월급 ' + B.won(r.gross) + ' (기본급 ' + B.won(r.monthBase) + ' + 주휴수당 ' + B.won(r.monthHoliday) + ')',
      '알바 예상 실수령액 ' + B.won(r.netPay),
      '사장님 추가 부담 ' + B.won(r.emprExtra) + ' (4대보험·부담금 ' + B.won(r.emprInsurance) + ' + 퇴직금 충당 ' + B.won(r.severance) + ' + 연차 충당 ' + B.won(r.annual) + ')',
      '→ 사장님 총 인건비 ' + B.won(r.totalCost) + ' (급여 외 부담률 ' + B.pct(r.overheadRate) + ', 실질 시급 원가 ' + B.won(r.effectiveHourlyCost) + ')',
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

    /* 최저시급 버튼 */
    var minBtn = $('#btnMinWage');
    if (minBtn) {
      minBtn.addEventListener('click', function () {
        $('#hourlyWage').value = B.fmt(10700);
        render();
        save();
        B.toast('2027년 최저시급 10,700원을 적용했습니다');
      });
    }

    /* 요율 버튼 */
    var rate2027Btn = $('#btnRate2027');
    if (rate2027Btn) {
      rate2027Btn.addEventListener('click', function () {
        Object.keys(RATES_2027).forEach(function (id) {
          var el = document.getElementById(id);
          if (el) el.value = RATES_2027[id];
        });
        render();
        save();
        B.toast('2027년 요율을 적용했습니다');
      });
    }
    var resetRateBtn = $('#btnRate2026');
    if (resetRateBtn) {
      resetRateBtn.addEventListener('click', function () {
        Object.keys(RATES_2026).forEach(function (id) {
          var el = document.getElementById(id);
          if (el) el.value = RATES_2026[id];
        });
        render();
        save();
        B.toast('2026년 요율로 바꿨습니다 (비교용)');
      });
    }
    var ui18Btn = $('#btnUi18');
    if (ui18Btn) {
      ui18Btn.addEventListener('click', function () {
        Object.keys(RATES_2027_UI18).forEach(function (id) {
          var el = document.getElementById(id);
          if (el) el.value = RATES_2027_UI18[id];
        });
        render();
        save();
        B.toast('고용보험 실업급여 1.8%(2026년 요율)로 바꿨습니다');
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

    B.bindActionButtons({ getSummary: buildSummary, reset: resetAll });

    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
