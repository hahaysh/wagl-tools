/* 세금 계산기 — 부가세 · 납부세액 · 원천징수 · 마진 */
(function () {
  'use strict';
  var C = window.WaglCalc;
  var $ = function (id) { return document.getElementById(id); };
  var T = {};

  function txt(id, v) { var el = $(id); if (el) el.textContent = v; }
  function cls(id, name, on) {
    var el = $(id);
    if (el && el.classList) { if (on) el.classList.add(name); else el.classList.remove(name); }
  }
  function val(id) { var el = $(id); return el ? el.value : ''; }
  function num(id) { return C.toNumber(val(id)); }
  function checked(id) { var el = $(id); return !!(el && el.checked); }
  function radio(name) {
    var els = document.querySelectorAll('input[name="' + name + '"]');
    for (var i = 0; i < els.length; i++) if (els[i].checked) return els[i].value;
    return '';
  }

  /* ---------------- 부가세 금액 변환 ---------------- */
  T.computeVat = function () {
    var mode = radio('vat-mode') || 'supply';
    var amount = num('vat-amount');
    var rate = C.toNumber(val('vat-rate'));
    var r;
    if (mode === 'total') r = C.vatFromTotal(amount, rate);
    else if (mode === 'vat') r = C.vatFromVat(amount, rate);
    else r = C.vatFromSupply(amount, rate);

    txt('vat-supply', C.won(r.supply));
    txt('vat-vat', C.won(r.vat));
    txt('vat-total', C.won(r.total));
    txt('vat-main', C.comma(r.total) + '원');
    txt('vat-main-label', rate === 0 ? '합계금액 (영세율 0%)' : '합계금액 (부가세 포함)');
    txt('vat-note', amount <= 0
      ? '금액을 입력하면 공급가액·부가세·합계가 바로 바뀝니다.'
      : '부가세는 원 미만 절사, 합계에서 역산할 때는 공급가액을 반올림해 합계와 1원 단위까지 맞춥니다.');
    return r;
  };

  /* ---------------- 납부세액 ---------------- */
  T.computeReturn = function () {
    var type = radio('ret-type') || 'general';
    var general = $('panel-general');
    var simple = $('panel-simple');
    if (general) general.hidden = type !== 'general';
    if (simple) simple.hidden = type !== 'simple';

    if (type === 'general') {
      var g = C.generalVat({
        salesSupply: num('ret-sales'),
        purchaseSupply: num('ret-purchase'),
        cardSales: num('ret-card-sales'),
        useCardDeduction: checked('ret-use-card'),
        useEFileDeduction: checked('ret-use-efile')
      });
      txt('ret-sales-tax', C.won(g.salesTax));
      txt('ret-purchase-tax', C.won(g.purchaseTax));
      txt('ret-base', C.won(g.base));
      txt('ret-card-ded', C.won(g.cardDeduction));
      txt('ret-efile-ded', C.won(g.eFileDeduction));
      txt('ret-payable', C.comma(Math.abs(g.payable)) + '원');
      txt('ret-payable-label', g.payable < 0 ? '환급 예상세액' : '납부 예상세액');
      cls('ret-payable', 'neg', false);
      txt('ret-note', g.payable < 0
        ? '매입세액이 매출세액보다 커서 환급이 발생하는 계산입니다. 실제 환급은 신고·검증 절차를 거칩니다.'
        : '공제(신용카드 발행·전자신고)는 납부세액을 넘지 않는 범위에서 반영했습니다. 가산세·불공제 매입·의제매입세액공제는 반영되지 않은 추정치입니다.');
      return g;
    }

    var s = C.simplifiedVat({
      supplyTotal: num('ret-simple-supply'),
      industryKey: val('ret-simple-industry'),
      purchaseTotal: num('ret-simple-purchase')
    });
    txt('ret-simple-tax', C.won(s.taxWithoutExemption));
    txt('ret-simple-deduction', C.won(s.purchaseDeduction));
    txt('ret-simple-payable', C.comma(s.tax) + '원');
    var msg;
    if (s.exempt) {
      msg = '연 공급대가 4,800만원 미만이라 납부세액이 면제되는 구간입니다(신고는 해야 합니다).';
    } else if (s.overSimplifiedLimit) {
      msg = '공급대가가 1억 400만원을 넘습니다. 간이과세 기준을 넘으면 일반과세로 전환될 수 있으니 세무서 확인이 필요합니다.';
    } else {
      msg = '업종별 부가가치율 ' + s.valueRatePct + '%를 적용한 추정치입니다. 신용카드 발행공제·전자신고공제는 반영하지 않았습니다.';
    }
    txt('ret-simple-note', msg);
    return s;
  };

  /* ---------------- 원천징수 ---------------- */
  T.computeWithhold = function () {
    var type = val('wh-type') === 'other' ? 'other' : 'business';
    var row = $('wh-expense-row');
    if (row) row.hidden = type !== 'other';
    var w = C.withholding({
      amount: num('wh-amount'),
      type: type,
      basis: radio('wh-basis') || 'gross',
      expenseRatePct: num('wh-expense')
    });
    txt('wh-net', C.comma(w.net) + '원');
    txt('wh-net-label', w.basis === 'net' ? '실수령액 (입력값)' : '실제 입금액 (세후)');
    txt('wh-income', C.won(w.incomeTax));
    txt('wh-local', C.won(w.localTax));
    txt('wh-total', C.won(w.totalTax));
    txt('wh-gross', C.won(w.gross));
    txt('wh-rate', w.effectiveRatePct + '%');
    var note = type === 'other'
      ? '기타소득은 필요경비 ' + w.expenseRatePct + '%를 인정한 경우의 실효세율입니다. 필요경비율이 0%면 22%가 원천징수됩니다.'
      : '사업소득 3.3%(소득세 3% + 지방소득세 0.3%) 기준입니다. 다음 해 5월 종합소득세 신고에서 정산됩니다.';
    txt('wh-note', note);
    return w;
  };

  /* ---------------- 마진 ---------------- */
  T.computeMargin = function () {
    var m = C.margin({
      price: num('mg-price'),
      cost: num('mg-cost'),
      shipping: num('mg-shipping'),
      feePct: num('mg-fee'),
      vatIncluded: checked('mg-vat-included')
    });
    txt('mg-profit', C.comma(m.profit) + '원');
    cls('mg-profit', 'neg', false);
    txt('mg-margin', m.marginRatePct + '%');
    txt('mg-markup', m.markupRatePct + '%');
    txt('mg-supply', C.won(m.supply));
    txt('mg-fee-amount', C.won(m.fee));
    txt('mg-note', m.profit < 0
      ? '지금 조건에서는 팔수록 손해입니다. 판매가를 올리거나 수수료·원가를 다시 확인하세요.'
      : '마진율은 공급가액(부가세 제외) 대비, 마크업률은 원가 대비 비율입니다.');

    var rate = num('mg-target-rate');
    if (rate > 0) {
      var p = C.priceForMarginRate({ cost: num('mg-cost'), shipping: num('mg-shipping'), feePct: num('mg-fee'), targetMarginRatePct: rate, vatIncluded: checked('mg-vat-included') });
      txt('mg-target-price', p.feasible ? C.comma(p.price) + '원' : '수수료+목표마진이 100%를 넘어 계산 불가');
    } else {
      txt('mg-target-price', '-');
    }
    var profit = num('mg-target-profit');
    if (profit > 0) {
      var q = C.priceForMarginAmount({ cost: num('mg-cost'), shipping: num('mg-shipping'), feePct: num('mg-fee'), targetProfit: profit, vatIncluded: checked('mg-vat-included') });
      txt('mg-target-price2', q.feasible ? C.comma(q.price) + '원' : '계산 불가');
    } else {
      txt('mg-target-price2', '-');
    }
    return m;
  };

  T.computeAll = function () {
    T.computeVat();
    T.computeReturn();
    T.computeWithhold();
    T.computeMargin();
  };

  function init() {
    var inputs = document.querySelectorAll('[data-tax-input]');
    for (var i = 0; i < inputs.length; i++) {
      inputs[i].addEventListener('input', function () { T.computeAll(); });
      inputs[i].addEventListener('change', function () { T.computeAll(); });
      inputs[i].addEventListener('click', function () { T.computeAll(); });
    }
    var quick = document.querySelectorAll('[data-quick]');
    for (var j = 0; j < quick.length; j++) {
      quick[j].addEventListener('click', function () {
        var el = $('vat-amount');
        if (el) {
          el.value = C.comma(C.toNumber(this.getAttribute('data-quick')));
          T.computeVat();
        }
      });
    }
    T.computeAll();
  }

  window.WNTax = T;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
