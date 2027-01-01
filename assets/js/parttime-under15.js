/* =========================================================
   주 15시간 미만 알바 주휴수당·4대보험 계산기 (초단시간 전용)
   2027년 확정 기준 (2027-01-01 시행 확인, labor.js와 동일한 요율·환산 방식)
     - 주휴수당·연차: 4주 평균 주 소정근로시간 15시간 이상일 때만 (근로기준법 제18조 제3항)
     - 퇴직금: 주 15시간 이상 + 1년 이상 근속 (근로자퇴직급여보장법 제4조)
     - 국민연금 10.0%(각 5.0% 확정) · 건강보험 7.19%(각 3.595% 동결) · 장기요양 13.90%(대통령령 제37003호 확정)
       → 월 소정근로시간 60시간 미만(주 15시간 미만)이면 원칙 제외 (국민연금법·건강보험법 시행령)
     - 고용보험: 2027.1.1부터 적용 제외 기준이 '주 15시간 미만'에서 '월 보수 80만원 미만'(시행령 확정·시행)으로 변경
       (고용보험법 제10조, 법률 제21473호). 월 보수가 기준 미만이어도 3개월 이상 계속 근로·일용근로자는 적용.
       실업급여 2.0%(각 1.0%, 대통령령 제37053호 확정) + 사업주 고용안정·직업능력개발 0.25%
     - 산재보험: 근로시간과 무관하게 적용 (산재보험법 제6조) 도소매·음식·숙박업 0.86%
     - 임금채권보장 부담금 0.09% (퇴직급여제도 설정 사업 — 주 15시간 이상 근로자에게만 반영)
     - 2027년 최저시급 10,700원 (월 환산 2,236,300원, 209시간)
   ========================================================= */
(function () {
  'use strict';

  var B = window.BizCalc;
  var $ = B.$;
  var STORAGE_KEY = 'bizcalc:parttime-under15:v2';
  var WEEKS_PER_MONTH = 4.345; /* 365 ÷ 7 ÷ 12 */

  var FIELDS = [
    'hourlyWage', 'baseHours', 'compareHours', 'duration', 'size', 'dailyHours',
    'npEmp', 'npEmpr', 'hiEmp', 'hiEmpr', 'ltcRate', 'uiEmp', 'uiEmpr',
    'stable', 'injury', 'wageClaim'
  ];

  var RATES_2027 = {
    npEmp: '5', npEmpr: '5', hiEmp: '3.595', hiEmpr: '3.595',
    ltcRate: '13.90', uiEmp: '1.0', uiEmpr: '1.0', stable: '0.25',
    injury: '0.86', wageClaim: '0.09'
  };
  /* 참고용: 2026년 요율 */
  var RATES_2026 = {
    npEmp: '4.75', npEmpr: '4.75', hiEmp: '3.595', hiEmpr: '3.595',
    ltcRate: '13.14', uiEmp: '0.9', uiEmpr: '0.9', stable: '0.25',
    injury: '0.86', wageClaim: '0.09'
  };
  var UI_INCOME_THRESHOLD = 800000; /* 2027 고용보험 소득기준(월 보수 80만원, 2027.1.1 시행 확정) */

  var last = null;

  function readState() {
    return {
      hourlyWage: Math.max(0, B.num($('#hourlyWage').value)),
      baseHours: B.clamp(B.num($('#baseHours').value), 0, 80),
      compareHours: B.clamp(B.num($('#compareHours').value), 0, 80),
      duration: $('#duration').value === 'under3' ? 'under3' : 'over3',
      size: $('#size').value === 'over5' ? 'over5' : 'under5',
      dailyHours: B.clamp(B.num($('#dailyHours').value), 0, 24),
      npEmp: Math.max(0, B.num($('#npEmp').value)),
      npEmpr: Math.max(0, B.num($('#npEmpr').value)),
      hiEmp: Math.max(0, B.num($('#hiEmp').value)),
      hiEmpr: Math.max(0, B.num($('#hiEmpr').value)),
      ltcRate: Math.max(0, B.num($('#ltcRate').value)),
      uiEmp: Math.max(0, B.num($('#uiEmp').value)),
      uiEmpr: Math.max(0, B.num($('#uiEmpr').value)),
      stable: Math.max(0, B.num($('#stable').value)),
      injury: Math.max(0, B.num($('#injury').value)),
      wageClaim: Math.max(0, B.num($('#wageClaim').value))
    };
  }

  function rateText(v) {
    var n = Math.round(v * 1000) / 1000;
    return String(n) + '%';
  }

  /* ---------- 특정 주 근무시간에 대한 월 인건비 계산 ---------- */
  function computeFor(s, hours) {
    var eligible15 = hours >= 15;                       // 주휴·연차·퇴직금·국민연금·건강보험 경계
    var isOver5 = s.size === 'over5';
    var insured4 = eligible15;                          // 국민연금·건강보험 (월 60시간 미만 제외)
    var injuryApplied = hours > 0;                      // 산재보험 (근로시간 무관)

    var weeklyBase = hours * s.hourlyWage;
    var weeklyHoliday = eligible15 ? (Math.min(hours, 40) / 40) * 8 * s.hourlyWage : 0;
    var monthBase = weeklyBase * WEEKS_PER_MONTH;
    var monthHoliday = weeklyHoliday * WEEKS_PER_MONTH;
    var gross = Math.round(monthBase + monthHoliday);
    /* 2027년 고용보험: 월 보수 80만원 이상이거나 3개월 이상 계속 근로·일용근로자면 적용 */
    var meetsIncome = gross >= UI_INCOME_THRESHOLD;
    var employIns = gross > 0 && (meetsIncome || s.duration === 'over3');

    /* 국민연금·건강보험·장기요양 (주 15시간 이상만) */
    var npBase = B.clamp(Math.floor(gross / 1000) * 1000, 410000, 6590000); /* 2026.7~2027.6 기준소득월액 하한·상한 (2027.7~ 고시 전) */
    var empNP = 0, emprNP = 0, empHI = 0, emprHI = 0, empLTC = 0, emprLTC = 0;
    if (insured4 && gross > 0) {
      empNP = B.floor10(npBase * s.npEmp / 100);
      emprNP = B.floor10(npBase * s.npEmpr / 100);
      empHI = B.clamp(B.floor10(gross * s.hiEmp / 100), 10080, 4591740);
      emprHI = B.clamp(B.floor10(gross * s.hiEmpr / 100), 10080, 4591740);
      empLTC = B.floor10(empHI * s.ltcRate / 100);
      emprLTC = B.floor10(emprHI * s.ltcRate / 100);
    }

    /* 고용보험 (15시간 이상 또는 3개월 이상 초단시간) */
    var empUI = 0, emprUI = 0, emprStable = 0;
    if (employIns && gross > 0) {
      empUI = B.floor10(gross * s.uiEmp / 100);
      emprUI = B.floor10(gross * s.uiEmpr / 100);
      emprStable = B.floor10(gross * s.stable / 100);
    }

    /* 산재보험 (근로시간 무관) */
    var injury = injuryApplied ? B.floor10(gross * s.injury / 100) : 0;
    /* 임금채권보장 부담금 (퇴직급여제도 적용 사업 = 주 15시간 이상) */
    var wageClaim = eligible15 && gross > 0 ? B.floor10(gross * s.wageClaim / 100) : 0;

    var empInsurance = empNP + empHI + empLTC + empUI;
    var netPay = gross - empInsurance;

    var emprInsurance = emprNP + emprHI + emprLTC + emprUI + emprStable + injury + wageClaim;
    var severance = eligible15 ? Math.round(gross / 12) : 0;
    var dailyH = Math.min(s.dailyHours, hours);
    var annual = eligible15 && isOver5 ? Math.round(dailyH * s.hourlyWage * 1) : 0; /* 1년 미만 월 1일 기준 */

    var emprExtra = emprInsurance + severance + annual;
    var totalCost = gross + emprExtra;
    var overheadRate = gross > 0 ? (emprExtra / gross) * 100 : 0;
    var monthlyHours = hours * WEEKS_PER_MONTH;
    var effectiveHourlyCost = monthlyHours > 0 ? totalCost / monthlyHours : 0;

    return {
      hours: hours, eligible15: eligible15, isOver5: isOver5, insured4: insured4, employIns: employIns, meetsIncome: meetsIncome, incomeThreshold: UI_INCOME_THRESHOLD,
      weeklyBase: weeklyBase, weeklyHoliday: weeklyHoliday,
      monthBase: Math.round(monthBase), monthHoliday: Math.round(monthHoliday),
      gross: gross, netPay: netPay,
      empNP: empNP, empHI: empHI, empLTC: empLTC, empUI: empUI, empInsurance: empInsurance,
      emprNP: emprNP, emprHI: emprHI, emprLTC: emprLTC, emprUI: emprUI, emprStable: emprStable,
      injury: injury, wageClaim: wageClaim, emprInsurance: emprInsurance,
      severance: severance, annual: annual, dailyH: dailyH,
      emprExtra: emprExtra, totalCost: totalCost, overheadRate: overheadRate,
      monthlyHours: monthlyHours, effectiveHourlyCost: effectiveHourlyCost, npBase: npBase
    };
  }

  function signed(n) {
    var v = Math.round(n);
    if (v > 0) return '+' + B.fmt(v) + '원';
    if (v < 0) return '−' + B.fmt(Math.abs(v)) + '원';
    return '0원';
  }

  function hoursLabel(h) {
    var v = Math.round(h * 100) / 100;
    return '주 ' + v + '시간';
  }

  function syncChips(s) {
    B.$$('.chip[data-base]').forEach(function (chip) {
      var on = Math.abs(B.num(chip.dataset.base) - s.baseHours) < 0.001 && Math.abs(B.num(chip.dataset.compare) - s.compareHours) < 0.001;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /* ---------- 렌더링 ---------- */
  function render() {
    var s = readState();
    syncChips(s);
    var base = computeFor(s, s.baseHours);
    var cmp = computeFor(s, s.compareHours);
    last = { s: s, base: base, cmp: cmp };

    var diffMonth = cmp.totalCost - base.totalCost;
    var diffYear = diffMonth * 12;
    var diffHoliday = cmp.monthHoliday - base.monthHoliday;
    var diffExtra = cmp.emprExtra - base.emprExtra;

    var baseLbl = hoursLabel(s.baseHours);
    var cmpLbl = hoursLabel(s.compareHours);
    var baseTag = base.eligible15 ? '주휴 발생' : '초단시간';
    var cmpTag = cmp.eligible15 ? '주휴 발생' : '초단시간';

    /* 히어로 */
    var hero = $('#heroCard');
    if (hero) hero.classList.toggle('tone-bad', diffMonth > 0);
    B.setText($('#heroLabel'), baseLbl + ' → ' + cmpLbl + ', 사장님 월 인건비 차이');
    var big = diffMonth > 0 ? '+' + B.fmt(diffMonth) : diffMonth < 0 ? '−' + B.fmt(Math.abs(diffMonth)) : '0';
    B.setHTML($('#resDiff'), big + '<span class="unit">원</span>');
    B.setText(
      $('#resDiffRate'),
      base.totalCost > 0 ? '월 부담 ' + (diffMonth >= 0 ? '+' : '−') + B.pct(Math.abs(diffMonth / base.totalCost) * 100) : '—'
    );
    B.setHTML(
      $('#resDiffSub'),
      baseLbl + ' <b>' + B.won(base.totalCost) + '</b> → ' + cmpLbl + ' <b>' + B.won(cmp.totalCost) + '</b> · 월 <b>' + B.won(Math.abs(diffMonth)) + '</b>' +
      (diffMonth > 0 ? ' 더 듭니다' : diffMonth < 0 ? ' 덜 듭니다' : ' 차이 없음') +
      ' (시급 ' + B.won(s.hourlyWage) + ' 기준)'
    );

    /* KPI */
    B.setText($('#kpiBaseLabel'), baseLbl + ' 월 총 인건비 (' + baseTag + ')');
    B.setText($('#kpiBase'), B.won(base.totalCost));
    B.setText($('#kpiBaseSub'), '세전 월급 ' + B.won(base.gross) + ' + 사업주 부담 ' + B.won(base.emprExtra));

    B.setText($('#kpiCompareLabel'), cmpLbl + ' 월 총 인건비 (' + cmpTag + ')');
    B.setText($('#kpiCompare'), B.won(cmp.totalCost));
    B.setText($('#kpiCompareSub'), '세전 월급 ' + B.won(cmp.gross) + ' + 사업주 부담 ' + B.won(cmp.emprExtra));

    B.setText($('#kpiMonthDiff'), signed(diffMonth));
    B.setText($('#kpiMonthDiffSub'), cmpLbl + ' − ' + baseLbl + ' (1개월)');

    B.setText($('#kpiYearDiff'), signed(diffYear));
    B.setText($('#kpiYearDiffSub'), '월 차이 × 12개월');

    var hEl = $('#kpiHolidayDiff');
    B.setText(hEl, signed(diffHoliday));
    B.setText($('#kpiHolidayDiffSub'), baseLbl + ' ' + B.won(base.monthHoliday) + ' → ' + cmpLbl + ' ' + B.won(cmp.monthHoliday));

    var eEl = $('#kpiExtraDiff');
    B.setText(eEl, signed(diffExtra));
    B.setText($('#kpiExtraDiffSub'), '사업주 4대보험·부담금 + 퇴직금 충당 차이');

    /* 비교 카드 2장 */
    renderVsCard('#vsBase', base, baseLbl, baseTag, !base.eligible15 && cmp.eligible15);
    renderVsCard('#vsCompare', cmp, cmpLbl, cmpTag, cmp.eligible15);

    /* 비교 막대 */
    var maxTotal = Math.max(base.totalCost, cmp.totalCost, 1);
    var barsHtml =
      '<div class="bar-row">' +
      '<div class="bar-head"><span>' + baseLbl + ' (' + baseTag + ')</span><b>' + B.won(base.totalCost) + '</b></div>' +
      '<div class="bar-track"><div class="bar-fill' + (base.eligible15 ? ' is-ok' : '') + '" style="width:' + ((base.totalCost / maxTotal) * 100).toFixed(1) + '%"></div></div>' +
      '</div>' +
      '<div class="bar-row">' +
      '<div class="bar-head"><span>' + cmpLbl + ' (' + cmpTag + ')</span><b>' + B.won(cmp.totalCost) + '</b></div>' +
      '<div class="bar-track"><div class="bar-fill' + (cmp.eligible15 ? ' is-warn' : ' is-muted') + '" style="width:' + ((cmp.totalCost / maxTotal) * 100).toFixed(1) + '%"></div></div>' +
      '</div>';
    B.setHTML($('#vsBars'), barsHtml);

    /* 항목별 상세 비교 표 */
    var rows = '';
    rows += '<tr><td>주휴수당 대상 <span class="muted">(4주 평균 15시간 이상·개근)</span></td>' +
      '<td class="' + (base.eligible15 ? '' : 'muted') + '">' + (base.eligible15 ? '대상' : '대상 아님') + '</td>' +
      '<td class="' + (cmp.eligible15 ? '' : 'muted') + '">' + (cmp.eligible15 ? '대상' : '대상 아님') + '</td></tr>';
    rows += '<tr><td>기본급 (월)</td><td>' + B.fmt(base.monthBase) + '</td><td>' + B.fmt(cmp.monthBase) + '</td></tr>';
    rows += '<tr><td>주휴수당 (월)</td><td class="' + (base.monthHoliday > 0 ? '' : 'muted') + '">' + B.fmt(base.monthHoliday) + '</td><td class="' + (cmp.monthHoliday > 0 ? '' : 'muted') + '">' + B.fmt(cmp.monthHoliday) + '</td></tr>';
    rows += '<tr><td><b>세전 월급</b></td><td><b>' + B.fmt(base.gross) + '</b></td><td><b>' + B.fmt(cmp.gross) + '</b></td></tr>';

    rows += '<tr><td>국민연금 (사업주) <span class="muted">월 60시간 미만 제외</span></td><td class="' + (base.emprNP > 0 ? '' : 'muted') + '">' + B.fmt(base.emprNP) + '</td><td class="' + (cmp.emprNP > 0 ? '' : 'muted') + '">' + B.fmt(cmp.emprNP) + '</td></tr>';
    rows += '<tr><td>건강보험 (사업주) <span class="muted">월 60시간 미만 제외</span></td><td class="' + (base.emprHI > 0 ? '' : 'muted') + '">' + B.fmt(base.emprHI) + '</td><td class="' + (cmp.emprHI > 0 ? '' : 'muted') + '">' + B.fmt(cmp.emprHI) + '</td></tr>';
    rows += '<tr><td>장기요양보험 (사업주)</td><td class="' + (base.emprLTC > 0 ? '' : 'muted') + '">' + B.fmt(base.emprLTC) + '</td><td class="' + (cmp.emprLTC > 0 ? '' : 'muted') + '">' + B.fmt(cmp.emprLTC) + '</td></tr>';
    rows += '<tr><td>고용보험 (사업주) <span class="muted">월 보수 80만원 이상 또는 3개월 이상</span></td><td class="' + (base.emprUI + base.emprStable > 0 ? '' : 'muted') + '">' + B.fmt(base.emprUI + base.emprStable) + '</td><td class="' + (cmp.emprUI + cmp.emprStable > 0 ? '' : 'muted') + '">' + B.fmt(cmp.emprUI + cmp.emprStable) + '</td></tr>';
    rows += '<tr><td>산재보험 (사업주) <span class="muted">근로시간 무관 적용</span></td><td>' + B.fmt(base.injury) + '</td><td>' + B.fmt(cmp.injury) + '</td></tr>';
    rows += '<tr><td>임금채권보장 부담금</td><td class="' + (base.wageClaim > 0 ? '' : 'muted') + '">' + B.fmt(base.wageClaim) + '</td><td class="' + (cmp.wageClaim > 0 ? '' : 'muted') + '">' + B.fmt(cmp.wageClaim) + '</td></tr>';
    rows += '<tr><td>퇴직금 월 충당금 <span class="muted">15시간 이상·1년 이상</span></td><td class="' + (base.severance > 0 ? '' : 'muted') + '">' + B.fmt(base.severance) + '</td><td class="' + (cmp.severance > 0 ? '' : 'muted') + '">' + B.fmt(cmp.severance) + '</td></tr>';
    rows += '<tr><td>연차유급휴가 충당금 <span class="muted">5인 이상·15시간 이상</span></td><td class="' + (base.annual > 0 ? '' : 'muted') + '">' + B.fmt(base.annual) + '</td><td class="' + (cmp.annual > 0 ? '' : 'muted') + '">' + B.fmt(cmp.annual) + '</td></tr>';
    rows += '<tr><td><b>사업주 추가 부담 합계</b></td><td><b>' + B.fmt(base.emprExtra) + '</b></td><td><b>' + B.fmt(cmp.emprExtra) + '</b></td></tr>';
    rows += '<tr class="is-current"><td>사장님 월 총 인건비</td><td>' + B.fmt(base.totalCost) + '</td><td>' + B.fmt(cmp.totalCost) + '</td></tr>';
    rows += '<tr><td>알바 예상 실수령액 <span class="muted">(근로자 공제 후)</span></td><td>' + B.fmt(base.netPay) + '</td><td>' + B.fmt(cmp.netPay) + '</td></tr>';
    rows += '<tr><td>실질 시급 원가 (사장님 부담)</td><td>' + B.fmt(base.effectiveHourlyCost) + '</td><td>' + B.fmt(cmp.effectiveHourlyCost) + '</td></tr>';
    rows += '<tr class="is-current"><td>' + cmpLbl + ' − ' + baseLbl + ' 차이</td><td class="muted">기준</td><td class="' + (diffMonth > 0 ? 'neg' : diffMonth < 0 ? 'pos' : '') + '">' + signed(diffMonth) + '</td></tr>';
    B.setHTML($('#compareTableBody'), rows);
    B.setText($('#thBase'), baseLbl);
    B.setText($('#thCompare'), cmpLbl);

    /* 안내 박스 */
    var notices = '';
    if (!base.eligible15) {
      notices +=
        '<div class="callout is-warn"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>' +
        '<div><b>' + baseLbl + '은 초단시간(주 15시간 미만):</b> 주휴수당·연차유급휴가·퇴직금 대상이 아니고, 국민연금·건강보험도 직장가입 대상에서 제외됩니다. 산재보험은 적용되고, 고용보험은 ' +
        (base.employIns ? (base.meetsIncome ? '월 보수 ' + B.won(base.gross) + '이 2027년 소득기준(월 80만원) 이상이므로 적용됩니다.' : '3개월 이상 계속 근로 중이므로 적용됩니다.') : '월 보수 ' + B.won(base.gross) + '이 기준(월 80만원) 미만이고 3개월 미만이므로 제외됩니다.') + '</div></div>';
    }
    if (!cmp.eligible15) {
      notices +=
        '<div class="callout is-warn"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>' +
        '<div><b>' + cmpLbl + '도 초단시간(주 15시간 미만):</b> 주휴수당·연차·퇴직금 대상이 아닙니다. ' +
        (cmp.employIns ? (cmp.meetsIncome ? '월 보수 ' + B.won(cmp.gross) + '이 2027년 소득기준(월 80만원) 이상이므로 고용보험·산재보험이 적용됩니다.' : '3개월 이상 계속 근로이므로 고용보험·산재보험이 적용됩니다.') : '월 보수 ' + B.won(cmp.gross) + '이 기준(월 80만원) 미만이고 3개월 미만이므로 산재보험만 적용됩니다.') + '</div></div>';
    }
    if (base.eligible15 && cmp.eligible15) {
      notices +=
        '<div class="callout is-info"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg>' +
        '<div><b>두 시간 모두 주 15시간 이상:</b> 주휴수당·퇴직금 충당(1년 이상 근속 시)·4대보험이 모두 적용됩니다. 주휴 경계선(15시간)과 비교하려면 한쪽을 15시간 미만으로 바꿔 보세요.</div></div>';
    }
    if (s.duration === 'over3') {
      notices +=
        '<div class="callout is-info"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg>' +
        '<div><b>3개월 이상 계속 근로 선택:</b> 2027년 1월 1일부터 고용보험은 월 보수 기준(월 80만원, 2027.1.1 시행)으로 바뀌지만, 기준 미만이어도 3개월 이상 계속 근로하면 고용보험(사업주 1.25% + 알바 1.0%)이 적용됩니다. 국민연금·건강보험은 월 60시간 미만이면 여전히 제외됩니다.</div></div>';
    } else {
      notices +=
        '<div class="callout is-info"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg>' +
        '<div><b>3개월 미만 근로 선택:</b> 2027년 기준 고용보험은 <b>월 보수 80만원 미만</b>이면 제외됩니다. 월 보수가 80만원 이상이면 3개월 미만이어도 고용보험이 적용되고, 국민연금·건강보험은 월 60시간 미만이면 제외됩니다. 산재보험은 항상 적용됩니다.</div></div>';
    }
    B.setHTML($('#underNotice'), notices);

    /* 모바일 요약 바 */
    B.setText($('#mbMain'), baseLbl + ' → ' + cmpLbl + ' ' + signed(diffMonth) + '/월');
    B.setText($('#mbSub'), baseLbl + ' ' + B.won(base.totalCost) + ' · ' + cmpLbl + ' ' + B.won(cmp.totalCost));
  }

  function renderVsCard(sel, r, lbl, tag, highlight) {
    var el = $(sel);
    if (!el) return;
    el.classList.toggle('is-highlight', !!highlight);
    var stateText = r.eligible15 ? '주휴수당·퇴직금 대상 (소정근로일 개근·1년 이상)' : '초단시간: 주휴·연차·퇴직금 대상 아님';
    var empText = r.employIns ? (r.meetsIncome ? '적용 (월 보수 80만원 이상)' : '적용 (3개월 이상)') : '제외 (월 보수 80만원 미만·3개월 미만)';
    var html =
      '<div class="vs-title">' + lbl + ' · ' + tag + '</div>' +
      '<div class="vs-big">' + B.fmt(r.totalCost) + '<span class="unit">원</span><span style="font-size:12px;font-weight:700;color:var(--muted)"> /월</span></div>' +
      '<div class="vs-sub">사장님 월 총 인건비 · 월 ' + B.fmt(r.monthlyHours) + '시간 · 실질 시급 원가 ' + B.won(r.effectiveHourlyCost) + '</div>' +
      '<ul>' +
      '<li><span>기본급 (월)</span><b>' + B.won(r.monthBase) + '</b></li>' +
      '<li class="' + (r.monthHoliday > 0 ? '' : 'is-off') + '"><span>주휴수당 (월)</span><b>' + (r.monthHoliday > 0 ? B.won(r.monthHoliday) : '0원 (대상 아님)') + '</b></li>' +
      '<li><span>세전 월급</span><b>' + B.won(r.gross) + '</b></li>' +
      '<li><span>알바 예상 실수령액</span><b>' + B.won(r.netPay) + '</b></li>' +
      '<li><span>국민연금·건강보험 (사업주)</span><b>' + (r.insured4 ? B.won(r.emprNP + r.emprHI + r.emprLTC) : '제외') + '</b></li>' +
      '<li><span>고용보험 (사업주)</span><b>' + (r.emprUI + r.emprStable > 0 ? B.won(r.emprUI + r.emprStable) : '제외') + '</b></li>' +
      '<li><span>산재보험 (사업주)</span><b>' + B.won(r.injury) + '</b></li>' +
      '<li class="' + (r.severance > 0 ? '' : 'is-off') + '"><span>퇴직금 월 충당금</span><b>' + (r.severance > 0 ? B.won(r.severance) : '0원') + '</b></li>' +
      '<li><span>사업주 추가 부담 합계</span><b>' + B.won(r.emprExtra) + '</b></li>' +
      '</ul>' +
      '<p class="vs-sub" style="margin-top:8px">' + stateText + ' · 고용보험 ' + empText + '</p>';
    el.innerHTML = html;
  }

  /* ---------- 저장/복원 ---------- */
  function save() {
    var s = {};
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
    return true;
  }

  function buildSummary() {
    if (!last) return '';
    var s = last.s;
    var base = last.base;
    var cmp = last.cmp;
    var diff = cmp.totalCost - base.totalCost;
    return [
      '[주 15시간 미만 알바 주휴수당·4대보험 계산 결과]',
      '시급 ' + B.won(s.hourlyWage) + ' · ' + hoursLabel(s.baseHours) + ' vs ' + hoursLabel(s.compareHours) +
      ' · ' + (s.duration === 'over3' ? '3개월 이상 근무' : '3개월 미만 근무') + ' · ' + (s.size === 'over5' ? '5인 이상' : '5인 미만'),
      hoursLabel(s.baseHours) + ': 세전 월급 ' + B.won(base.gross) + ' + 사업주 부담 ' + B.won(base.emprExtra) + ' = 총 인건비 ' + B.won(base.totalCost),
      hoursLabel(s.compareHours) + ': 세전 월급 ' + B.won(cmp.gross) + ' + 사업주 부담 ' + B.won(cmp.emprExtra) + ' = 총 인건비 ' + B.won(cmp.totalCost),
      '→ 월 차이 ' + signed(diff) + ' · 연간 차이 ' + signed(diff * 12),
      '→ 주휴수당 차이 ' + signed(cmp.monthHoliday - base.monthHoliday) + ' · 사업주 4대보험·퇴직금 차이 ' + signed(cmp.emprExtra - base.emprExtra),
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

    var minBtn = $('#btnMinWage');
    if (minBtn) {
      minBtn.addEventListener('click', function () {
        $('#hourlyWage').value = B.fmt(10700);
        render();
        save();
        B.toast('2027년 최저시급 10,700원을 적용했습니다');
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

    /* 빠른 비교 칩: 입력칸의 시간을 채움 */
    B.$$('.chip[data-base]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        $('#baseHours').value = chip.dataset.base;
        $('#compareHours').value = chip.dataset.compare;
        render();
        save();
        B.toast('주 ' + chip.dataset.base + '시간 vs 주 ' + chip.dataset.compare + '시간으로 비교합니다');
      });
    });

    FIELDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      var evt = el.tagName === 'SELECT' ? 'change' : 'input';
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
