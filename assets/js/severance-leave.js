/* =========================================================
   퇴직금·연차수당 정산 계산기
   기준: 2027년 (2026-12-27 확인)
     - 퇴직금: 계속근로기간 1년에 대하여 30일분 이상의 평균임금 — 근로자퇴직급여 보장법 제8조①
       · 주 15시간 이상 + 1년 이상 계속 근로 시 설정 의무 (법 제4조①)
       · 평균임금 = 사유발생일(퇴직일) 이전 3개월 동안 지급된 임금 총액 ÷ 그 기간의 총일수(89~92일)
         — 근로기준법 제2조①6호, 시행령 제2조
       · 평균임금이 통상임금보다 적으면 통상임금액을 평균임금으로 한다 — 근로기준법 제2조②
         (법제처 법령해석 26-0209, 2026.5.26: 퇴직금 산정에도 적용)
       · 통상임금: 정기적·일률적으로 지급하기로 정한 임금 — 근로기준법 시행령 제6조
       · 3개월 총일수: 퇴직일 전날부터 소급 3개월(89~92일), 지급사유 발생 당일은 산입하지 않음 — 고용노동부 안내
       · 정기상여금: 퇴직일 이전 12개월 지급액의 3/12을 3개월 임금에 포함 — 고용노동부 퇴직금 계산기 안내
     - 연차유급휴가: 상시 5인 이상 사업장, 4주 평균 주 15시간 이상 — 근로기준법 제11조·제60조
       · 1년 미만: 1개월 개근 시 1일 (최대 11일) — 제60조②
       · 1년 이상: 연 15일 — 제60조①
       · 3년 이상: 최초 1년을 초과하는 계속근로연수 매 2년마다 1일 가산 (최대 25일) — 제60조④
       · 미사용 연차수당 = 미사용 일수 × 1일 소정근로시간 × 통상임금 시급
     - 2027년 최저시급 10,700원(월 2,236,300원, 209시간) — 고용노동부고시 제2026-60호
     - 퇴직금 지급 기한: 퇴직일부터 14일 이내 (당사자 합의로 연장 가능) — 근로자퇴직급여 보장법 제9조
     - 2027년 퇴직급여 사외적립 의무화는 국회 계류 중인 개정안(2028~2030 단계 시행) — 현행 퇴직금제도 유지
   ========================================================= */
(function () {
  'use strict';

  var B = window.BizCalc;
  var $ = B.$;
  var $$ = B.$$;
  var STORAGE_KEY = 'bizcalc:severance-leave:v1';
  var MIN_WAGE_2027 = 10700;
  var WEEKS_PER_MONTH = 4.345; /* 365 ÷ 7 ÷ 12 */
  var MONTHLY_HOURS_40 = 209;  /* 최저임금 월 환산 기준시간 수 */

  var FIELDS = [
    'slHireDate', 'slRetireDate', 'slWeeklyHours', 'slSize', 'slMonthlyWage',
    'slAnnualBonus', 'slDailyHours', 'slUnusedDays', 'slUseFloor'
  ];

  var last = null;

  /* ---------- 날짜 유틸 (UTC 기준) ---------- */
  function parseDate(str) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || '').trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }
  function daysBetween(a, b) {
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }
  function addMonths(date, n) {
    var y = date.getUTCFullYear();
    var m = date.getUTCMonth() + n;
    var d = date.getUTCDate();
    var first = new Date(Date.UTC(y, m, 1));
    var ny = first.getUTCFullYear();
    var nm = first.getUTCMonth();
    var lastDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
    return new Date(Date.UTC(ny, nm, Math.min(d, lastDay)));
  }
  function fullMonths(hire, retire) {
    var n = 0;
    while (n < 600) {
      if (addMonths(hire, n + 1).getTime() <= retire.getTime()) n++;
      else break;
    }
    return n;
  }
  function monthlyHoursOf(weeklyHours) {
    var capped = Math.min(weeklyHours, 40);
    if (capped >= 40) return MONTHLY_HOURS_40;
    return (weeklyHours + (capped / 40) * 8) * WEEKS_PER_MONTH;
  }

  function readState() {
    return {
      hire: parseDate($('#slHireDate').value),
      retire: parseDate($('#slRetireDate').value),
      weeklyHours: B.clamp(B.num($('#slWeeklyHours').value), 0, 80),
      size: $('#slSize').value === 'under5' ? 'under5' : 'over5',
      monthlyWage: Math.max(0, B.num($('#slMonthlyWage').value)),
      annualBonus: Math.max(0, B.num($('#slAnnualBonus').value)),
      dailyHours: B.clamp(B.num($('#slDailyHours').value), 0, 24),
      unusedDays: B.clamp(B.num($('#slUnusedDays').value), 0, 365),
      useFloor: !!($('#slUseFloor') && $('#slUseFloor').checked)
    };
  }

  /* ---------- 핵심 계산 ---------- */
  function compute(s) {
    var valid = !!(s.hire && s.retire);
    var periodDays = valid ? daysBetween(s.hire, s.retire) : 0;
    var orderOk = valid && periodDays > 0;
    if (periodDays < 0) periodDays = 0;

    var eligible15 = s.weeklyHours >= 15;
    var isOver5 = s.size === 'over5';
    var severanceEligible = orderOk && eligible15 && periodDays >= 365;

    var wholeYears = Math.floor(periodDays / 365);
    var remDays = periodDays - wholeYears * 365;
    var remMonths = orderOk ? (function () {
      /* 남은 일수 → 개월 (대략 30.44일) */
      var mm = Math.floor(remDays / 30.44);
      return Math.min(11, Math.max(0, mm));
    })() : 0;

    /* 최근 3개월 임금 */
    var windowStart = orderOk ? addMonths(s.retire, -3) : null;
    var windowDays = orderOk ? daysBetween(windowStart, s.retire) : 0; /* 89~92일 */
    var bonus3 = s.annualBonus * 3 / 12;
    var threeMonthPay = s.monthlyWage * 3 + bonus3;
    var avgDaily = windowDays > 0 ? threeMonthPay / windowDays : 0;

    var monthlyHours = monthlyHoursOf(s.weeklyHours);
    var hourlyOrdinary = monthlyHours > 0 ? s.monthlyWage / monthlyHours : 0;
    var dailyOrdinary = hourlyOrdinary * s.dailyHours;
    var floorApplies = s.useFloor && dailyOrdinary > avgDaily + 0.0001;
    var appliedDaily = floorApplies ? dailyOrdinary : avgDaily;
    var severance = severanceEligible ? appliedDaily * 30 * periodDays / 365 : 0;

    /* 연차 발생 */
    var annualEligible = orderOk && eligible15 && isOver5;
    var accruedDays = 0;
    var accruedNote = '';
    if (!orderOk) {
      accruedDays = 0;
    } else if (!eligible15) {
      accruedDays = 0;
      accruedNote = '주 15시간 미만 — 대상 아님';
    } else if (!isOver5) {
      accruedDays = 0;
      accruedNote = '5인 미만 — 연차 의무 없음';
    } else if (periodDays < 365) {
      accruedDays = Math.min(fullMonths(s.hire, s.retire), 11);
      accruedNote = '1년 미만 · 월 1일 (최대 11일)';
    } else {
      var extra = wholeYears >= 3 ? Math.floor((wholeYears - 1) / 2) : 0;
      accruedDays = Math.min(25, 15 + extra);
      accruedNote = '1년 이상 15일' + (extra > 0 ? ' + 가산 ' + extra + '일' : '');
    }
    var unusedEffective = annualEligible ? Math.min(s.unusedDays, accruedDays) : 0;
    var unusedCapped = annualEligible && s.unusedDays > accruedDays;
    var annualPay = annualEligible ? unusedEffective * s.dailyHours * hourlyOrdinary : 0;
    var total = severance + annualPay;

    var belowMinimum = eligible15 && s.monthlyWage > 0 && hourlyOrdinary > 0 && hourlyOrdinary < MIN_WAGE_2027 - 0.5;

    return {
      valid: valid, orderOk: orderOk, periodDays: periodDays, wholeYears: wholeYears, remMonths: remMonths,
      eligible15: eligible15, isOver5: isOver5, severanceEligible: severanceEligible, annualEligible: annualEligible,
      windowStart: windowStart, windowDays: windowDays, bonus3: bonus3, threeMonthPay: threeMonthPay,
      avgDaily: avgDaily, monthlyHours: monthlyHours, hourlyOrdinary: hourlyOrdinary,
      dailyOrdinary: dailyOrdinary, floorApplies: floorApplies, appliedDaily: appliedDaily,
      severance: severance, accruedDays: accruedDays, accruedNote: accruedNote,
      unusedEffective: unusedEffective, unusedCapped: unusedCapped, annualPay: annualPay,
      total: total, belowMinimum: belowMinimum
    };
  }

  function fmtDate(d) {
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function syncControls() {
    var s = readState();
    var unusedEl = $('#slUnusedDays');
    if (unusedEl) unusedEl.disabled = false;
    var fillBtn = $('#btnFillAccrued');
    if (fillBtn) fillBtn.disabled = !(s.hire && s.retire);
  }

  /* ---------- 렌더링 ---------- */
  function render() {
    syncControls();
    var s = readState();
    var r = compute(s);
    last = { s: s, r: r };

    /* 히어로 */
    B.setHTML($('#resTotal'), B.fmt(r.total) + '<span class="unit">원</span>');
    var badges = [];
    if (r.severanceEligible) badges.push('퇴직금 대상');
    if (r.annualEligible && r.unusedEffective > 0) badges.push('연차수당 ' + r.unusedEffective + '일');
    B.setText($('#resBadge'), badges.length ? badges.join(' · ') : '정산 대상 아님');
    var subParts = [];
    if (r.orderOk) {
      subParts.push('재직 <b>' + B.fmt(r.periodDays) + '일</b>(' + r.wholeYears + '년 ' + r.remMonths + '개월)');
      subParts.push('퇴직금 <b>' + B.won(r.severance) + '</b>');
      subParts.push('연차수당 <b>' + B.won(r.annualPay) + '</b>');
      subParts.push('세전 기준 · 퇴직소득세 별도');
    } else {
      subParts.push('입사일·퇴사일을 확인해 주세요. 퇴사일에는 마지막 근무일 다음 날을 넣습니다.');
    }
    B.setHTML($('#resSub'), subParts.join(' · '));
    var hero = $('#heroCard');
    if (hero) {
      hero.classList.toggle('tone-bad', !r.orderOk);
      hero.classList.toggle('tone-ok', r.orderOk && r.total > 0);
    }

    /* KPI */
    B.setText($('#kpiSeverance'), B.won(r.severance));
    B.setText($('#kpiSeveranceSub'), r.severanceEligible
      ? '적용 일급 ' + B.won(r.appliedDaily) + ' × 30 × ' + B.fmt(r.periodDays) + '/365'
      : (!r.orderOk ? '—' : (!r.eligible15 ? '주 15시간 미만 — 대상 아님' : (r.periodDays < 365 ? '1년 미만 — 대상 아님' : '대상 아님'))));

    B.setText($('#kpiAnnual'), B.won(r.annualPay));
    B.setText($('#kpiAnnualSub'), r.annualEligible
      ? (r.accruedDays > 0 ? '미사용 ' + r.unusedEffective + '일 × 1일 ' + s.dailyHours + '시간 × 시급 ' + B.won(r.hourlyOrdinary) : '발생 연차 없음')
      : (!r.orderOk ? '—' : (!r.eligible15 ? '주 15시간 미만 — 대상 아님' : (!r.isOver5 ? '5인 미만 — 연차 의무 없음' : '대상 아님'))));

    B.setText($('#kpiPeriod'), r.orderOk ? B.fmt(r.periodDays) + '일' : '—');
    B.setText($('#kpiPeriodSub'), r.orderOk
      ? r.wholeYears + '년 ' + r.remMonths + '개월 · 3개월 총일수 ' + r.windowDays + '일'
      : '입사일·퇴사일 입력 필요');

    B.setText($('#kpiAvg'), B.won(r.avgDaily));
    B.setText($('#kpiAvgSub'), '3개월 임금 ' + B.won(r.threeMonthPay) + ' ÷ ' + r.windowDays + '일');

    B.setText($('#kpiOrdinary'), B.won(r.dailyOrdinary));
    B.setText($('#kpiOrdinarySub'), '월급 ' + B.won(s.monthlyWage) + ' ÷ ' + B.fmt(r.monthlyHours) + '시간 × ' + s.dailyHours + '시간');

    B.setText($('#kpiFloor'), r.floorApplies ? '통상임금 적용' : '평균임금 적용');
    B.setText($('#kpiFloorSub'), r.severanceEligible
      ? (r.floorApplies ? '평균임금이 더 낮아 통상임금 하한 적용 (근로기준법 제2조②)' : '평균임금이 통상임금보다 높음')
      : '—');

    /* 퇴직금 내역 */
    var sev = '';
    sev += '<tr><th>입사일 → 퇴사일 <span class="s">퇴사일은 마지막 근무일 다음 날</span></th><td class="num">' + (s.hire ? fmtDate(s.hire) : '—') + ' → ' + (s.retire ? fmtDate(s.retire) : '—') + '</td></tr>';
    sev += '<tr><th>재직일수 <span class="s">퇴사일 − 입사일 (고용노동부 계산 기준)</span></th><td class="num">' + B.fmt(r.periodDays) + '일</td></tr>';
    sev += '<tr><th>퇴직금 요건 <span class="s">주 15시간 이상 + 1년(365일) 이상 계속 근로</span></th><td class="num">' + (r.severanceEligible ? '충족' : '미충족') + '</td></tr>';
    sev += '<tr><th>최근 3개월 급여 <span class="s">월 급여 ' + B.fmt(s.monthlyWage) + '원 × 3개월</span></th><td class="num">' + B.won(s.monthlyWage * 3) + '</td></tr>';
    sev += '<tr><th>상여금 3개월 반영액 <span class="s">최근 1년 상여 ' + B.fmt(s.annualBonus) + '원 × 3/12</span></th><td class="num">' + B.won(r.bonus3) + '</td></tr>';
    sev += '<tr class="strong"><th>최근 3개월 임금 총액</th><td class="num">' + B.won(r.threeMonthPay) + '</td></tr>';
    sev += '<tr><th>3개월 총일수 <span class="s">' + (r.windowStart ? fmtDate(r.windowStart) + ' ~ ' + (s.retire ? fmtDate(new Date(s.retire.getTime() - 86400000)) : '—') : '—') + '</span></th><td class="num">' + r.windowDays + '일</td></tr>';
    sev += '<tr><th>1일 평균임금 <span class="s">3개월 임금 총액 ÷ 3개월 총일수</span></th><td class="num">' + B.won(r.avgDaily) + '</td></tr>';
    sev += '<tr><th>1일 통상임금 <span class="s">월 급여 ÷ ' + B.fmt(r.monthlyHours) + '시간 × ' + s.dailyHours + '시간</span></th><td class="num">' + B.won(r.dailyOrdinary) + '</td></tr>';
    sev += '<tr><th>적용 1일 임금 <span class="s">' + (r.floorApplies ? '평균임금 &lt; 통상임금 → 통상임금 적용' : '평균임금이 통상임금보다 큼 → 평균임금 적용') + '</span></th><td class="num">' + B.won(r.appliedDaily) + '</td></tr>';
    sev += '<tr class="total"><th>퇴직금 <span class="s" style="font-weight:600">적용 1일 임금 × 30일 × 재직일수 ÷ 365</span></th><td class="num">' + B.won(r.severance) + '</td></tr>';
    B.setHTML($('#sevBody'), sev);

    /* 연차수당 내역 */
    var ann = '';
    ann += '<tr><th>연차 요건 <span class="s">상시 5인 이상 사업장 · 주 15시간 이상</span></th><td class="num">' + (r.annualEligible ? '충족' : (!r.orderOk ? '—' : (!r.eligible15 ? '주 15시간 미만' : (!r.isOver5 ? '5인 미만' : '미충족')))) + '</td></tr>';
    ann += '<tr><th>발생 연차일수 <span class="s">' + (r.accruedNote || '—') + '</span></th><td class="num">' + (r.annualEligible ? r.accruedDays + '일' : '0일') + '</td></tr>';
    ann += '<tr><th>미사용 연차일수 <span class="s">입력값' + (r.unusedCapped ? ' — 발생 연차를 넘는 일수는 반영하지 않음' : '') + '</span></th><td class="num">' + (r.annualEligible ? r.unusedEffective + '일' : '0일') + '</td></tr>';
    ann += '<tr><th>통상임금 시급 <span class="s">월 급여 ÷ ' + B.fmt(r.monthlyHours) + '시간</span></th><td class="num">' + B.won(r.hourlyOrdinary) + '</td></tr>';
    ann += '<tr><th>1일 소정근로시간</th><td class="num">' + s.dailyHours + '시간</td></tr>';
    ann += '<tr><th>연차 1일분 수당 <span class="s">1일 ' + s.dailyHours + '시간 × 시급</span></th><td class="num">' + B.won(s.dailyHours * r.hourlyOrdinary) + '</td></tr>';
    ann += '<tr class="total"><th>미사용 연차수당</th><td class="num">' + B.won(r.annualPay) + '</td></tr>';
    B.setHTML($('#annualBody'), ann);

    /* 근속 기간별 예상 퇴직금·연차 */
    var tenureYears = [1, 2, 3, 4, 5, 7, 10];
    var tenRows = '';
    tenureYears.forEach(function (n) {
      var days = n * 365;
      var extra = n >= 3 ? Math.floor((n - 1) / 2) : 0;
      var acc = Math.min(25, 15 + extra);
      var sevN = r.severanceEligible || (r.orderOk && r.eligible15) ? r.appliedDaily * 30 * n : 0;
      if (!r.orderOk || !r.eligible15) sevN = 0;
      var accN = (r.orderOk && r.eligible15 && r.isOver5) ? acc : 0;
      var payN = r.orderOk ? accN * s.dailyHours * r.hourlyOrdinary : 0;
      var cur = r.orderOk && r.wholeYears === n && r.remMonths === 0;
      tenRows +=
        '<tr' + (cur ? ' class="is-current"' : '') + '>' +
        '<td>' + n + '년' + (cur ? ' <b>현재</b>' : '') + '</td>' +
        '<td>' + B.fmt(days) + '일</td>' +
        '<td>' + (r.orderOk ? B.won(sevN) : '—') + '</td>' +
        '<td>' + (accN > 0 ? accN + '일' : '0일') + '</td>' +
        '<td>' + (r.orderOk ? B.won(payN) : '—') + '</td>' +
        '</tr>';
    });
    B.setHTML($('#tenureBody'), tenRows);
    B.setText($('#tenureNote'),
      '지금 입력한 월 급여 ' + B.won(s.monthlyWage) + (s.annualBonus > 0 ? '·연간 상여 ' + B.won(s.annualBonus) : '') + '과 3개월 총일수 ' + r.windowDays + '일을 그대로 두고 근속만 바꿨을 때의 예상치입니다. 연차수당은 발생 연차를 전부 미사용했을 때 기준입니다.');

    /* 안내 */
    var notes = [];
    if (!r.valid) {
      notes.push('입사일과 퇴사일을 모두 입력해 주세요.');
    } else if (!r.orderOk) {
      notes.push('<b>날짜 확인:</b> 퇴사일이 입사일보다 뒤여야 합니다. 퇴사일에는 마지막 근무일의 다음 날을 넣습니다.');
    }
    if (r.orderOk && !r.eligible15) {
      notes.push('<b>주 15시간 미만(' + s.weeklyHours + '시간):</b> 4주를 평균한 주 소정근로시간이 15시간 미만이면 퇴직금·연차유급휴가 대상이 아닙니다. → 두 항목 모두 0원으로 계산했습니다.');
    }
    if (r.orderOk && r.eligible15 && r.periodDays < 365) {
      notes.push('<b>1년 미만 근속(' + B.fmt(r.periodDays) + '일):</b> 퇴직금은 계속근로 1년 이상부터 발생합니다. 연차유급휴가는 1개월 개근 시 1일(최대 11일)이 발생합니다.');
    }
    if (r.orderOk && r.eligible15 && !r.isOver5) {
      notes.push('<b>5인 미만 사업장:</b> 연차유급휴가 의무가 없어 연차수당은 0원입니다. 퇴직금·주휴수당은 5인 미만도 그대로 적용됩니다.');
    }
    if (r.severanceEligible) {
      if (r.floorApplies) {
        notes.push('<b>통상임금 하한 적용:</b> 1일 평균임금 <b>' + B.won(r.avgDaily) + '</b>이 1일 통상임금 <b>' + B.won(r.dailyOrdinary) + '</b>보다 낮아, 근로기준법 제2조②에 따라 통상임금을 평균임금으로 계산했습니다.');
      } else if (r.avgDaily > 0) {
        notes.push('1일 평균임금 <b>' + B.won(r.avgDaily) + '</b>이 1일 통상임금 <b>' + B.won(r.dailyOrdinary) + '</b>보다 높아 평균임금으로 계산했습니다.');
      }
    }
    if (r.annualEligible && r.unusedCapped) {
      notes.push('<b>연차 일수:</b> 발생 연차 ' + r.accruedDays + '일보다 많이 입력된 미사용 일수(' + s.unusedDays + '일)는 ' + r.accruedDays + '일까지만 반영했습니다. 이월 연차가 있으면 따로 더해 주세요.');
    }
    if (r.belowMinimum) {
      notes.push('<b>최저임금 확인:</b> 시급 환산 ' + B.won(r.hourlyOrdinary) + '이 2027년 최저시급 <b>10,700원</b>보다 낮습니다. 주휴수당을 포함해 시급 환산이 최저임금 이상이어야 합니다.');
    }
    var noticeEl = $('#slNotice');
    if (noticeEl) {
      noticeEl.innerHTML = notes.length
        ? '<div class="callout is-info"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg><div>' + notes.join('<br>') + '</div></div>'
        : '';
    }

    /* 모바일 바 */
    B.setText($('#mbMain'), r.orderOk ? '정산 예상 ' + B.won(r.total) : '입사일·퇴사일을 입력하세요');
    B.setText($('#mbSub'), r.orderOk ? '퇴직금 ' + B.won(r.severance) + ' · 연차수당 ' + B.won(r.annualPay) : '—');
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
    return [
      '[퇴직금·연차수당 정산 결과]',
      '재직 ' + (s.hire ? fmtDate(s.hire) : '—') + ' → ' + (s.retire ? fmtDate(s.retire) : '—') + ' (' + B.fmt(r.periodDays) + '일, ' + r.wholeYears + '년 ' + r.remMonths + '개월)',
      '주 ' + s.weeklyHours + '시간 · ' + (r.isOver5 ? '5인 이상' : '5인 미만') + ' · 월 급여 ' + B.won(s.monthlyWage) + ' · 연간 상여 ' + B.won(s.annualBonus),
      '평균임금 1일 ' + B.won(r.avgDaily) + ' (3개월 임금 ' + B.won(r.threeMonthPay) + ' ÷ ' + r.windowDays + '일) · 통상임금 1일 ' + B.won(r.dailyOrdinary),
      '퇴직금 ' + B.won(r.severance) + (r.severanceEligible ? ' (적용 1일 임금 ' + B.won(r.appliedDaily) + ')' : ' (대상 아님)'),
      '연차 ' + (r.annualEligible ? r.accruedDays + '일 발생 · 미사용 ' + r.unusedEffective + '일' : '대상 아님') + ' → 연차수당 ' + B.won(r.annualPay),
      '→ 정산 예상 합계 ' + B.won(r.total) + ' (세전, 퇴직소득세 별도)',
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
      var evt = (el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'date') ? 'change' : 'input';
      el.addEventListener(evt, function () { render(); save(); });
      /* date 입력은 input 이벤트도 함께 받는다 */
      if (el.type === 'date') el.addEventListener('input', function () { render(); save(); });
    });

    /* 2027년 최저시급 기준 월급 채우기 */
    var minBtn = $('#btnMinWageMonthly');
    if (minBtn) {
      minBtn.addEventListener('click', function () {
        var weekly = B.clamp(B.num($('#slWeeklyHours').value), 0, 80);
        var mh = monthlyHoursOf(weekly);
        var wage = Math.round(MIN_WAGE_2027 * mh / 100) * 100;
        $('#slMonthlyWage').value = B.fmt(wage);
        render(); save();
        B.toast('2027년 최저시급 10,700원 × ' + B.fmt(mh) + '시간 = ' + B.won(wage) + '을 적용했습니다');
      });
    }

    /* 발생 연차 전부 미사용으로 채우기 */
    var fillBtn = $('#btnFillAccrued');
    if (fillBtn) {
      fillBtn.addEventListener('click', function () {
        var s = readState();
        var r = compute(s);
        if (!r.annualEligible || r.accruedDays <= 0) {
          B.toast('연차 발생 대상이 아닙니다');
          return;
        }
        $('#slUnusedDays').value = B.fmt(r.accruedDays);
        render(); save();
        B.toast('발생 연차 ' + r.accruedDays + '일을 미사용 일수로 채웠습니다');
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
