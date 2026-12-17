/* 급여 계산기 — 실수령액 · 퇴직금 */
(function () {
  'use strict';
  var C = window.WaglCalc;
  var $ = function (id) { return document.getElementById(id); };
  var P = {};

  function txt(id, v) { var el = $(id); if (el) el.textContent = v; }
  function val(id) { var el = $(id); return el ? el.value : ''; }
  function num(id) { return C.toNumber(val(id)); }
  function radio(name) {
    var els = document.querySelectorAll('input[name="' + name + '"]');
    for (var i = 0; i < els.length; i++) if (els[i].checked) return els[i].value;
    return '';
  }

  /* ---------------- 실수령액 ---------------- */
  P.computePay = function () {
    var mode = radio('pay-mode') || 'annual';
    if ($('pay-amount-label')) {
      $('pay-amount-label').textContent = mode === 'monthly' ? '월 급여 (세전)' : '연봉 (세전)';
    }
    var amount = num('pay-amount');
    var opts = {
      nonTaxable: num('pay-nontax'),
      dependents: Math.max(1, Math.round(num('pay-dependents') || 1))
    };
    if (mode === 'monthly') {
      opts.monthlyGross = amount;
      opts.annualGross = amount * 12;
    } else {
      opts.annualGross = amount;
    }
    var n = C.netPay(opts);

    txt('pay-net', C.comma(n.monthlyNet) + '원');
    txt('pay-net-year', C.comma(n.annualNet) + '원');
    txt('pay-gross-month', C.won(n.monthlyGross));
    txt('pay-pension', C.won(n.insurance.pension));
    txt('pay-health', C.won(n.insurance.health));
    txt('pay-care', C.won(n.insurance.care));
    txt('pay-emp', C.won(n.insurance.employment));
    txt('pay-ins-total', C.won(n.insurance.total));
    txt('pay-income-tax', C.won(n.tax.determinedTax / 12));
    txt('pay-local-tax', C.won(n.tax.localTax / 12));
    txt('pay-tax-total', C.won(n.monthlyTax));
    txt('pay-deduct-total', C.won(n.deductionTotal));
    txt('pay-rate', (n.monthlyGross > 0 ? Math.round((n.deductionTotal / n.monthlyGross) * 1000) / 10 : 0) + '%');
    txt('pay-note', amount <= 0
      ? '연봉이나 월급을 넣으면 4대보험·소득세를 뺀 실수령액이 바로 나옵니다.'
      : '2026년 요율 기준 추정치입니다. 실제 금액은 회사 급여 규정, 부양가족, 연말정산 공제·감면에 따라 달라집니다.');
    return n;
  };

  /* ---------------- 퇴직금 ---------------- */
  P.computeSeverance = function () {
    var s = C.severance({
      startDate: val('sev-start'),
      endDate: val('sev-end'),
      monthlyWage: num('sev-wage'),
      annualBonus: num('sev-bonus'),
      annualLeaveAllowance: num('sev-leave')
    });
    if (!s.valid) {
      txt('sev-pay', '-');
      txt('sev-days', '-');
      txt('sev-years', '-');
      txt('sev-window', '-');
      txt('sev-avg', '-');
      txt('sev-total-wage', '-');
      txt('sev-note', s.reason === 'order'
        ? '퇴사일이 입사일보다 앞섭니다. 날짜를 확인해 주세요.'
        : '입사일과 퇴사일을 넣으면 퇴직금이 바로 계산됩니다.');
      return s;
    }
    txt('sev-pay', C.comma(s.pay) + '원');
    txt('sev-days', C.comma(s.workDays) + '일');
    txt('sev-years', s.workYears + '년');
    txt('sev-window', s.windowStart + ' ~ ' + s.windowEnd + ' (' + s.windowDays + '일)');
    txt('sev-avg', C.won(s.dailyWage));
    txt('sev-total-wage', C.won(s.totalWage));
    txt('sev-note', s.eligible
      ? '평균임금 × 30일 × (재직일수 ÷ 365)로 계산했습니다. 상여금·연차수당은 연간 금액의 3/12을 더했습니다.'
      : '재직 1년 미만이라 법정 퇴직금 대상이 아닙니다(계산값은 참고용).');
    return s;
  };

  P.computeAll = function () { P.computePay(); P.computeSeverance(); };

  function init() {
    var inputs = document.querySelectorAll('[data-pay-input]');
    for (var i = 0; i < inputs.length; i++) {
      inputs[i].addEventListener('input', function () { P.computeAll(); });
      inputs[i].addEventListener('change', function () { P.computeAll(); });
      inputs[i].addEventListener('click', function () { P.computeAll(); });
    }
    P.computeAll();
  }

  window.WNPay = P;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
