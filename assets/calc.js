/*!
 * waglnet-calc.js — 와글넷(WaglNet) 계산 엔진
 * ------------------------------------------------------------------
 * 브라우저와 테스트(QuickJS)가 같은 코드를 쓴다. DOM·네트워크 의존 없음.
 * 모든 금액은 원(KRW) 단위 정수로 다룬다.
 *
 * 기준 자료(2026-12 확인)
 *  - 4대보험료율: 4대사회보험 정보연계센터 모의계산(2026년 기준)
 *       국민연금 9.5%(근로자 4.75%), 건강보험 7.19%(근로자 3.595%),
 *       장기요양 = 근로자 건강보험료 × 13.14%, 고용보험 0.9%(근로자)
 *       국민연금 기준소득월액 2026.7~2027.6: 하한 41만 / 상한 659만
 *  - 간이과세 부가가치율: 부가가치세법 시행령 제111조 제2항 (소매·음식점 15% … 부동산임대 40%)
 *  - 근로소득공제·기본세율: 소득세법 제47조·제55조 (2026년 현행)
 *  - 퇴직금: 근로자퇴직급여보장법 — 평균임금 × 30일 × (재직일수/365)
 * ------------------------------------------------------------------
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.WaglCalc = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ============================================================
   * 0. 공통 유틸
   * ============================================================ */

  /** 숫자 변환. 콤마·공백·원 표기를 허용하고, 비면 0. */
  function toNumber(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var s = String(v).replace(/[,₩\s]/g, '').replace(/원$/, '');
    if (s === '' || s === '-') return 0;
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }

  /** unit 단위로 내림(절사). floorTo(12345, 10) → 12340 */
  function floorTo(n, unit) {
    unit = unit || 1;
    return Math.floor(n / unit + 1e-9) * unit;
  }

  /** unit 단위로 반올림. */
  function roundTo(n, unit) {
    unit = unit || 1;
    return Math.round(n / unit + 1e-9) * unit;
  }

  function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  }

  /** 1234567 → "1,234,567" */
  function comma(n) {
    var neg = n < 0;
    var s = String(Math.abs(Math.round(n)));
    s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + s;
  }

  /** 1234567 → "1,234,567원" */
  function won(n) {
    return comma(n) + '원';
  }

  /** 1536 → "1.5KB" (이미지 도구 표시용) */
  function formatBytes(bytes) {
    var b = Number(bytes) || 0;
    if (b < 1024) return b + 'B';
    var kb = b / 1024;
    if (kb < 1024) return (Math.round(kb * 10) / 10) + 'KB';
    return (Math.round((kb / 1024) * 10) / 10) + 'MB';
  }

  /* ============================================================
   * 1. 부가가치세
   * ============================================================ */

  var VAT_RATE = 10;

  /** 공급가액 → 부가세·합계. 부가세는 원 미만 절사(세금계산서 관행). */
  function vatFromSupply(supply, ratePct) {
    var s = Math.round(toNumber(supply));
    var r = ratePct === undefined ? VAT_RATE : toNumber(ratePct);
    var vat = r === 0 ? 0 : floorTo(s * r / 100, 1);
    return { supply: s, vat: vat, total: s + vat, rate: r };
  }

  /** 합계금액(부가세 포함) → 공급가액·부가세. 공급가액을 반올림해 합계와 일치시킨다. */
  function vatFromTotal(total, ratePct) {
    var t = Math.round(toNumber(total));
    var r = ratePct === undefined ? VAT_RATE : toNumber(ratePct);
    if (r === 0) return { supply: t, vat: 0, total: t, rate: 0 };
    var supply = Math.round(t / (1 + r / 100));
    return { supply: supply, vat: t - supply, total: t, rate: r };
  }

  /** 부가세액 → 공급가액·합계. */
  function vatFromVat(vat, ratePct) {
    var v = Math.round(toNumber(vat));
    var r = ratePct === undefined ? VAT_RATE : toNumber(ratePct);
    if (r === 0) return { supply: 0, vat: 0, total: 0, rate: 0 };
    var supply = Math.round(v / (r / 100));
    return { supply: supply, vat: v, total: supply + v, rate: r };
  }

  /**
   * 일반과세자 부가세 납부(환급)세액 추정.
   * 납부세액 = 매출세액 − 매입세액 − 신용카드발행세액공제 − 전자신고세액공제
   *  - 신용카드 등 발행공제: 카드·현금영수증 매출 × 1.3%, 연 1,000만원 한도(과세기간 기준 500만원)
   *  - 전자신고세액공제: 5,000원 (개인 일반과세자, 신고 1건당)
   *  - 공제는 납부세액을 넘을 수 없다.
   */
  function generalVat(o) {
    o = o || {};
    var salesSupply = Math.round(toNumber(o.salesSupply));
    var purchaseSupply = Math.round(toNumber(o.purchaseSupply));
    var salesTax = floorTo(salesSupply * VAT_RATE / 100, 1);
    var purchaseTax = floorTo(purchaseSupply * VAT_RATE / 100, 1);
    var base = salesTax - purchaseTax;

    var cardSales = Math.round(toNumber(o.cardSales));
    var cardLimit = o.cardLimit === undefined ? 5000000 : Math.round(toNumber(o.cardLimit));
    var cardDed = 0;
    if (o.useCardDeduction !== false && cardSales > 0) {
      cardDed = Math.min(floorTo(cardSales * 0.013, 1), cardLimit);
    }    var eFileDed = o.useEFileDeduction === false ? 0 : 5000;

    var payablePos = Math.max(base, 0);
    var cardUsed = Math.min(cardDed, payablePos);
    var eFileUsed = Math.min(eFileDed, payablePos - cardUsed);
    var payable = base - cardUsed - eFileUsed;

    return {
      salesTax: salesTax,
      purchaseTax: purchaseTax,
      base: base,
      cardDeduction: cardUsed,
      cardDeductionRaw: cardDed,
      eFileDeduction: eFileUsed,
      payable: payable,
      refund: payable < 0 ? -payable : 0
    };
  }

  /** 간이과세자 업종과 부가가치율 (부가가치세법 시행령 §111②). */
  var SIMPLE_INDUSTRIES = [
    { key: 'retail', label: '소매업·음식점업·재생용 재료 수집 및 판매업', rate: 15 },
    { key: 'manufacture', label: '제조업·농업·임업·어업·소화물 전문 운송업', rate: 20 },
    { key: 'lodging', label: '숙박업', rate: 25 },
    { key: 'construction', label: '건설업·운수 및 창고업·정보통신업', rate: 30 },
    { key: 'finance', label: '금융·보험, 전문·과학·기술서비스, 부동산임대업 등', rate: 40 },
    { key: 'etc', label: '그 밖의 서비스업', rate: 30 }
  ];

  var SIMPLE_SALES_LIMIT = 104000000;   // 간이과세 기준: 직전연도 공급대가 1억 400만원 미만
  var SIMPLE_EXEMPT_LIMIT = 48000000;   // 연 공급대가 4,800만원 미만: 납부세액 면제(신고는 필요)

  /**
   * 간이과세자 납부세액 추정.
   * 납부세액 = 공급대가 × 업종별 부가가치율 × 10% − (세금계산서·카드 매입 공급대가 × 0.5%)
   * 업종별 부가가치율을 직접 넣으면 그 값을 쓴다.
   */
  function simplifiedVat(o) {
    o = o || {};
    var supplyTotal = Math.round(toNumber(o.supplyTotal));
    var valueRate = toNumber(o.valueRatePct);
    if (!valueRate && o.industryKey) {
      for (var i = 0; i < SIMPLE_INDUSTRIES.length; i++) {
        if (SIMPLE_INDUSTRIES[i].key === o.industryKey) valueRate = SIMPLE_INDUSTRIES[i].rate;
      }
    }
    if (!valueRate) valueRate = 15;

    var taxBefore = floorTo(supplyTotal * (valueRate / 100) * VAT_RATE / 100, 1);
    var purchaseTotal = Math.round(toNumber(o.purchaseTotal));
    var purchaseDed = Math.min(floorTo(purchaseTotal * 0.005, 1), taxBefore);
    var tax = taxBefore - purchaseDed;
    var exempt = supplyTotal > 0 && supplyTotal < SIMPLE_EXEMPT_LIMIT;
    return {
      supplyTotal: supplyTotal,
      valueRatePct: valueRate,
      taxBefore: taxBefore,
      purchaseDeduction: purchaseDed,
      tax: exempt ? 0 : tax,
      taxWithoutExemption: tax,
      exempt: exempt,
      overSimplifiedLimit: supplyTotal >= SIMPLE_SALES_LIMIT
    };
  }

  /* ============================================================
   * 2. 원천징수 (사업소득 3.3% / 기타소득 8.8%)
   * ============================================================ */

  var WITHHOLDING = {
    business: { incomeTaxRate: 3, localRate: 10, label: '사업소득(프리랜서) 3.3%' },
    other: { incomeTaxRate: 20, localRate: 10, label: '기타소득 20%(필요경비 반영 시 8.8%)' }
  };

  /**
   * 원천징수 계산.
   *  - type 'business': 소득세 = 지급액 × 3%, 지방소득세 = 소득세 × 10% → 합계 3.3%
   *  - type 'other': 과세대상 = 지급액 × (1 − 필요경비율), 소득세 = 과세대상 × 20%,
   *                  지방소득세 = 소득세 × 10% → 필요경비 60%면 실효 8.8%
   *  - basis 'net': 세후 금액에서 지급액을 역산(원 단위 반올림)
   *  - 각 세액은 원 미만 절사
   */
  function withholding(o) {
    o = o || {};
    var type = o.type === 'other' ? 'other' : 'business';
    var cfg = WITHHOLDING[type];
    var amount = Math.round(toNumber(o.amount));
    var basis = o.basis === 'net' ? 'net' : 'gross';
    var expenseRate = type === 'other'
      ? clamp(o.expenseRatePct === undefined ? 60 : toNumber(o.expenseRatePct), 0, 100)
      : 0;

    function calc(gross) {
      var taxable;
      if (type === 'other') taxable = Math.round(gross * (1 - expenseRate / 100));
      else taxable = gross;
      var incomeTax = floorTo(taxable * cfg.incomeTaxRate / 100, 1);
      var localTax = floorTo(incomeTax * cfg.localRate / 100, 1);
      return {
        gross: gross,
        taxable: taxable,
        incomeTax: incomeTax,
        localTax: localTax,
        totalTax: incomeTax + localTax,
        net: gross - incomeTax - localTax
      };
    }

    var gross = amount;
    if (basis === 'net') {
      // 세후 → 세전 역산. 실효세율로 나눈 뒤 1원 단위 보정.
      var effRate;
      if (type === 'other') {
        effRate = (1 - expenseRate / 100) * cfg.incomeTaxRate / 100 * (1 + cfg.localRate / 100);
      } else {
        effRate = cfg.incomeTaxRate / 100 * (1 + cfg.localRate / 100);
      }
      gross = Math.round(amount / (1 - effRate));
      // 보정: 계산 결과 net이 입력값과 1~2원 어긋날 수 있으므로 위아래로 맞춘다.
      var guard = 0;
      while (calc(gross).net < amount && guard < 5) { gross += 1; guard++; }
      guard = 0;
      while (calc(gross).net > amount && guard < 5) { gross -= 1; guard++; }
    }

    var r = calc(gross);
    r.type = type;
    r.basis = basis;
    r.expenseRatePct = expenseRate;
    r.effectiveRatePct = r.gross > 0 ? Math.round((r.totalTax / r.gross) * 10000) / 100 : 0;
    return r;
  }

  /* ============================================================
   * 3. 판매 마진
   * ============================================================ */

  /**
   * 판매 마진 계산.
   *  - price: 판매가(고객이 내는 금액)
   *  - vatIncluded: 판매가에 부가세가 포함되어 있으면 공급가액으로 되돌려 계산
   *  - feePct: 오픈마켓·플랫폼 수수료율(공급가액 기준)
   *  - shipping: 내가 부담하는 배송·포장비
   */
  function margin(o) {
    o = o || {};
    var price = Math.round(toNumber(o.price));
    var cost = Math.round(toNumber(o.cost));
    var shipping = Math.round(toNumber(o.shipping));
    var feePct = toNumber(o.feePct);
    var vatRate = o.vatRatePct === undefined ? VAT_RATE : toNumber(o.vatRatePct);
    var vatIncluded = o.vatIncluded !== false;
    var supply = vatIncluded ? Math.round(price / (1 + vatRate / 100)) : price;
    var vat = price - supply;
    var fee = floorTo(supply * feePct / 100, 1);
    var costTotal = cost + shipping;
    var profit = supply - fee - costTotal;
    return {
      price: price,
      supply: supply,
      vat: vat,
      fee: fee,
      costTotal: costTotal,
      profit: profit,
      marginRatePct: supply > 0 ? round1(profit / supply * 100) : 0,
      markupRatePct: costTotal > 0 ? round1(profit / costTotal * 100) : 0
    };
  }

  function round1(n) { return Math.round(n * 10) / 10; }

  /**
   * 목표 마진율을 만족하는 판매가(부가세 포함 기준).
   * 마진율 = (공급가액 × (1 − 수수료율) − 원가) / 공급가액
   *  → 공급가액 = 원가 / (1 − 수수료율 − 목표 마진율)
   */
  function priceForMarginRate(o) {
    o = o || {};
    var costTotal = Math.round(toNumber(o.cost)) + Math.round(toNumber(o.shipping));
    var feePct = toNumber(o.feePct);
    var target = toNumber(o.targetMarginRatePct);
    var vatRate = o.vatRatePct === undefined ? VAT_RATE : toNumber(o.vatRatePct);
    var denom = 1 - feePct / 100 - target / 100;
    if (denom <= 0.0001) return { feasible: false, supply: 0, price: 0, vat: 0 };
    var supply = Math.ceil(costTotal / denom);
    var price = o.vatIncluded === false ? supply : Math.round(supply * (1 + vatRate / 100));
    return { feasible: true, supply: supply, price: price, vat: price - supply };
  }

  /** 목표 마진액(원)을 만족하는 판매가. */
  function priceForMarginAmount(o) {
    o = o || {};
    var costTotal = Math.round(toNumber(o.cost)) + Math.round(toNumber(o.shipping));
    var feePct = toNumber(o.feePct);
    var target = Math.round(toNumber(o.targetProfit));
    var vatRate = o.vatRatePct === undefined ? VAT_RATE : toNumber(o.vatRatePct);
    var denom = 1 - feePct / 100;
    if (denom <= 0.0001) return { feasible: false, supply: 0, price: 0, vat: 0 };
    var supply = Math.ceil((costTotal + target) / denom);
    var price = o.vatIncluded === false ? supply : Math.round(supply * (1 + vatRate / 100));
    return { feasible: true, supply: supply, price: price, vat: price - supply };
  }

  /* ============================================================
   * 4. 4대보험 (2026년 근로자 부담)
   * ============================================================ */

  var RATES_2026 = {
    year: 2026,
    pension: 0.0475,          // 국민연금 근로자 4.75% (총 9.5%)
    health: 0.03595,          // 건강보험 근로자 3.595% (총 7.19%)
    careOfHealth: 0.1314,     // 장기요양 = 근로자 건강보험료 × 13.14%
    employment: 0.009,        // 고용보험 실업급여 0.9%
    pensionMin: 410000,       // 기준소득월액 하한 (2026.7~2027.6)
    pensionMax: 6590000       // 기준소득월액 상한
  };

  /**
   * 4대보험료(근로자 부담) 계산.
   * 절사: 국민연금·고용보험은 10원 미만, 건강보험·장기요양은 원 미만.
   */
  function fourInsurance(o) {
    o = o || {};
    var rate = o.rates || RATES_2026;
    var monthly = Math.round(toNumber(o.monthlyGross));
    var nonTaxable = Math.round(toNumber(o.nonTaxable));
    var base = Math.max(monthly - nonTaxable, 0);

    if (base <= 0) {
      return {
        base: 0, pension: 0, health: 0, care: 0, employment: 0, total: 0,
        employerPension: 0, employerHealth: 0, employerCare: 0, employerEmployment: 0, employerTotal: 0
      };
    }

    var pensionBase = clamp(base, rate.pensionMin, rate.pensionMax);
    var pension = floorTo(pensionBase * rate.pension, 10);
    var health = floorTo(base * rate.health, 1);
    var care = floorTo(health * rate.careOfHealth, 1);
    var employment = floorTo(base * rate.employment, 10);
    var total = pension + health + care + employment;

    return {
      base: base,
      pension: pension,
      health: health,
      care: care,
      employment: employment,
      total: total,
      employerPension: pension,
      employerHealth: health,
      employerCare: care,
      employerEmployment: floorTo(base * rate.employment, 10),
      employerTotal: pension + health + care + floorTo(base * rate.employment, 10)
    };
  }

  /* ============================================================
   * 5. 근로소득세 (연말정산 기준 추정)
   * ============================================================ */

  /** 근로소득공제 (소득세법 §47). */
  function earnedIncomeDeduction(gross) {
    var g = Math.max(toNumber(gross), 0);
    if (g <= 5000000) return g * 0.7;
    if (g <= 15000000) return 3500000 + (g - 5000000) * 0.4;
    if (g <= 45000000) return 7500000 + (g - 15000000) * 0.15;
    if (g <= 100000000) return 12000000 + (g - 45000000) * 0.05;
    return Math.min(14750000 + (g - 100000000) * 0.02, 20000000);
  }

  /** 기본세율 (소득세법 §55, 2023 개정 이후 현행). */
  var TAX_BRACKETS = [
    { upTo: 14000000, rate: 0.06, deduction: 0 },
    { upTo: 50000000, rate: 0.15, deduction: 1260000 },
    { upTo: 88000000, rate: 0.24, deduction: 5760000 },
    { upTo: 150000000, rate: 0.35, deduction: 15440000 },
    { upTo: 300000000, rate: 0.38, deduction: 19940000 },
    { upTo: 500000000, rate: 0.40, deduction: 25940000 },
    { upTo: 1000000000, rate: 0.42, deduction: 35940000 },
    { upTo: Infinity, rate: 0.45, deduction: 65940000 }
  ];

  /** 산출세액 = 과세표준 × 세율 − 누진공제. */
  function taxFromBase(base) {
    var b = Math.max(toNumber(base), 0);
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (b <= TAX_BRACKETS[i].upTo) {
        return Math.max(floorTo(b * TAX_BRACKETS[i].rate - TAX_BRACKETS[i].deduction, 1), 0);
      }
    }
    return 0;
  }

  /** 근로소득세액공제 (소득세법 §59). */
  function earnedIncomeTaxCredit(gross, calculatedTax) {
    var g = Math.max(toNumber(gross), 0);
    var t = Math.max(toNumber(calculatedTax), 0);
    var limit, credit;
    if (g <= 33000000) {
      limit = 740000;
      credit = t * 0.55;
    } else if (g <= 70000000) {
      limit = Math.max(740000 - (g - 33000000) * 0.008, 660000);
      credit = Math.min(t * 0.55, limit);
    } else if (g <= 120000000) {
      limit = Math.max(660000 - (g - 70000000) * 0.025, 500000);
      credit = Math.min(t * 0.55, limit);
    } else {
      limit = Math.max(500000 - (g - 120000000) * 0.025, 200000);
      credit = Math.min(t * 0.55, limit);
    }
    return floorTo(Math.min(credit, limit, t), 1);
  }

  /**
   * 근로소득세 추정 (연 단위).
   *  - 과세표준 = 총급여 − 근로소득공제 − 인적공제(1인 150만, 본인 포함) − 국민연금 소득공제
   *  - 산출세액 → 근로소득세액공제 → 결정세액, 지방소득세 10%
   *  - 부양가족 수는 본인 포함. 20세 이하 자녀는 추가공제(1인 15만) 대상이지만
   *    여기서는 인적공제에 포함해 단순 계산한다.
   *  - 연말정산의 의료비·연금계좌·월세·기부금 등은 반영하지 않는다(추정).
   */
  function incomeTax(o) {
    o = o || {};
    var gross = Math.max(Math.round(toNumber(o.annualGross)), 0);
    var dependents = Math.max(Math.round(toNumber(o.dependents === undefined ? 1 : o.dependents)), 1);
    var pensionDeduction = Math.max(Math.round(toNumber(o.pensionDeduction)), 0);

    var earned = floorTo(earnedIncomeDeduction(gross), 1);
    var personal = dependents * 1500000;
    var base = Math.max(gross - earned - personal - pensionDeduction, 0);
    var calculated = taxFromBase(base);
    var credit = earnedIncomeTaxCredit(gross, calculated);
    var determined = Math.max(calculated - credit, 0);
    var local = floorTo(determined * 0.1, 1);
    return {
      annualGross: gross,
      earnedDeduction: earned,
      personalDeduction: personal,
      pensionDeduction: pensionDeduction,
      taxBase: base,
      calculatedTax: calculated,
      taxCredit: credit,
      determinedTax: determined,
      localTax: local,
      totalTax: determined + local,
      monthlyTax: Math.round((determined + local) / 12)
    };
  }

  /**
   * 연봉 → 월 실수령액 추정.
   *  - monthlyGross: 월 세전 급여(연봉/12 또는 직접 입력)
   *  - nonTaxable: 월 비과세액(식대 등). 4대보험·소득세 산정에서 제외
   *  - dependents: 부양가족 수(본인 포함)
   */
  function netPay(o) {
    o = o || {};
    var annualGross = Math.max(Math.round(toNumber(o.annualGross)), 0);
    var monthlyGross = o.monthlyGross !== undefined && toNumber(o.monthlyGross) > 0
      ? Math.round(toNumber(o.monthlyGross))
      : Math.round(annualGross / 12);
    var nonTaxable = Math.max(Math.round(toNumber(o.nonTaxable)), 0);
    if (nonTaxable >= monthlyGross) nonTaxable = 0;
    var dependents = Math.max(Math.round(toNumber(o.dependents === undefined ? 1 : o.dependents)), 1);

    var ins = fourInsurance({ monthlyGross: monthlyGross, nonTaxable: nonTaxable });
    var annualTaxable = Math.max((monthlyGross - nonTaxable) * 12, 0);
    var tax = incomeTax({
      annualGross: annualTaxable,
      dependents: dependents,
      pensionDeduction: ins.pension * 12
    });

    var monthlyTax = Math.round(tax.totalTax / 12);
    var net = monthlyGross - ins.total - monthlyTax;
    return {
      monthlyGross: monthlyGross,
      annualGross: monthlyGross * 12,
      nonTaxable: nonTaxable,
      insurance: ins,
      tax: tax,
      monthlyTax: monthlyTax,
      monthlyNet: net,
      annualNet: net * 12,
      deductionTotal: ins.total + monthlyTax
    };
  }

  /* ============================================================
   * 6. 퇴직금
   * ============================================================ */

  function parseDate(s) {
    if (s instanceof Date) return s;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }

  function diffDays(a, b) {
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function daysInMonth(y, mZeroBased) {
    return new Date(Date.UTC(y, mZeroBased + 1, 0)).getUTCDate();
  }

  /** 퇴직일이 속한 달을 포함한 직전 3개월 구간(평균임금 산정 기간). */
  function threeMonthWindow(endDateStr) {
    var end = parseDate(endDateStr);
    if (!end) return null;
    var y = end.getUTCFullYear();
    var m = end.getUTCMonth();
    var startMonth = m - 2;
    var sy = y, sm = startMonth;
    while (sm < 0) { sm += 12; sy -= 1; }
    var start = new Date(Date.UTC(sy, sm, 1));
    return { start: start, end: end, days: diffDays(start, end) + 1 };
  }

  function isoDate(d) {
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
  }

  /**
   * 퇴직금 계산.
   *  1일 평균임금 = (3개월 임금총액 + 연간 상여금×3/12 + 연간 연차수당×3/12) / 3개월 총일수
   *  퇴직금 = 1일 평균임금 × 30 × (재직일수 / 365)
   *  - 재직일수는 입사일부터 퇴사일까지(양일 포함)
   *  - 1년 미만은 법정 퇴직금 대상이 아니다(사용자 약정은 별도).
   */
  function severance(o) {
    o = o || {};
    var start = parseDate(o.startDate);
    var end = parseDate(o.endDate);
    if (!start || !end) return { valid: false, reason: 'date' };
    var workDays = diffDays(start, end) + 1;
    if (workDays <= 0) return { valid: false, reason: 'order' };

    var monthlyWage = Math.round(toNumber(o.monthlyWage));
    var threeMonthTotal = o.threeMonthTotal !== undefined && toNumber(o.threeMonthTotal) > 0
      ? Math.round(toNumber(o.threeMonthTotal))
      : monthlyWage * 3;
    var annualBonus = Math.round(toNumber(o.annualBonus));
    var annualLeave = Math.round(toNumber(o.annualLeaveAllowance));

    var win = threeMonthWindow(isoDate(end));
    var winDays = win ? win.days : 91;
    var bonusPart = annualBonus * 3 / 12;
    var leavePart = annualLeave * 3 / 12;
    var totalWage = threeMonthTotal + bonusPart + leavePart;
    var dailyWage = Math.floor(totalWage / winDays);
    var pay = Math.floor(dailyWage * 30 * (workDays / 365));

    return {
      valid: true,
      workDays: workDays,
      workYears: Math.round((workDays / 365) * 100) / 100,
      windowStart: win ? isoDate(win.start) : '',
      windowEnd: win ? isoDate(win.end) : '',
      windowDays: winDays,
      threeMonthTotal: threeMonthTotal,
      bonusPart: Math.floor(bonusPart),
      leavePart: Math.floor(leavePart),
      totalWage: Math.floor(totalWage),
      dailyWage: dailyWage,
      pay: pay,
      eligible: workDays >= 365
    };
  }

  /* ============================================================
   * 7. 글자수·바이트
   * ============================================================ */

  function isHangul(cp) {
    return (cp >= 0xAC00 && cp <= 0xD7A3) ||   // 한글 음절
      (cp >= 0x1100 && cp <= 0x11FF) ||        // 한글 자모
      (cp >= 0x3130 && cp <= 0x318F) ||        // 호환 자모
      (cp >= 0x4E00 && cp <= 0x9FFF) ||        // 한자(CP949 일부)
      (cp >= 0xA960 && cp <= 0xA97F) ||
      (cp >= 0xD7B0 && cp <= 0xD7FF);
  }

  /**
   * EUC-KR/CP949 바이트 수 추정.
   *  - ASCII 1바이트, 한글·한자 2바이트
   *  - CP949에 없는 문자(이모지 등)는 2바이트로 세고 unrepresentable로 표시
   */
  function eucKrBytes(text) {
    var s = String(text || '');
    var bytes = 0, unrepresentable = 0;
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code < 0x80) { bytes += 1; continue; }
      if (isHangul(code)) { bytes += 2; continue; }
      if (code >= 0x2000 && code <= 0x206F) { bytes += 2; continue; }  // 일반 구두점
      if (code >= 0x3000 && code <= 0x303F) { bytes += 2; continue; }  // CJK 구두점
      if (code >= 0xFF00 && code <= 0xFFEF) { bytes += 2; continue; }  // 전각 문자
      // 서로게이트 쌍(이모지 등)
      if (code >= 0xD800 && code <= 0xDFFF) {
        if (code <= 0xDBFF && i + 1 < s.length) {
          var next = s.charCodeAt(i + 1);
          if (next >= 0xDC00 && next <= 0xDFFF) i += 1;
        }
        bytes += 2;
        unrepresentable += 1;
        continue;
      }
      bytes += 2;
      unrepresentable += 1;
    }
    return { bytes: bytes, unrepresentable: unrepresentable };
  }

  function utf8Bytes(text) {
    var s = String(text || '');
    if (typeof TextEncoder !== 'undefined') {
      try { return new TextEncoder().encode(s).length; } catch (e) { /* fall through */ }
    }
    var bytes = 0;
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code < 0x80) bytes += 1;
      else if (code < 0x800) bytes += 2;
      else if (code >= 0xD800 && code <= 0xDBFF) { bytes += 4; i += 1; }
      else bytes += 3;
    }
    return bytes;
  }

  /** 글자수·단어·줄·문장·바이트·원고지 매수 등 통계. */
  function textStats(text) {
    var s = String(text || '');
    var normalized = s.replace(/\r\n?/g, '\n');
    var chars = Array.from ? Array.from(normalized).length : normalized.length;
    var charsNoSpace = Array.from(normalized.replace(/\s/g, '')).length;
    var noNewline = normalized.replace(/\n/g, ' ');
    var words = noNewline.trim() === '' ? 0 : noNewline.trim().split(/\s+/).length;
    var lines = normalized === '' ? 0 : normalized.split('\n').length;
    var lineCount = normalized === '' ? 0 : normalized.replace(/\n+$/, '').split('\n').length;
    var sentences = (noNewline.match(/[^.!?。？！\n]+[.!?。？！]+/g) || []).length;
    if (sentences === 0 && noNewline.trim() !== '') sentences = 1;
    var utf8 = utf8Bytes(normalized);
    var euc = eucKrBytes(normalized);
    var englishWords = (noNewline.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) || []).length;
    return {
      chars: chars,
      charsNoSpace: charsNoSpace,
      words: words,
      lines: lineCount,
      rawLines: lines,
      sentences: sentences,
      paragraphs: normalized.trim() === '' ? 0 : normalized.trim().split(/\n\s*\n/).filter(function (p) { return p.trim() !== ''; }).length,
      utf8Bytes: utf8,
      eucKrBytes: euc.bytes,
      eucKrUnrepresentable: euc.unrepresentable,
      wonGoJi: Math.ceil(chars / 200),
      readingMinutes: charsNoSpace === 0 ? 0 : Math.max(1, Math.ceil(charsNoSpace / 500)),
      englishWords: englishWords
    };
  }

  /**
   * 글 정리. 켜진 항목만 적용한다.
   *  - collapseSpaces: 연속 공백 1칸
   *  - trimLines: 줄 앞뒤 공백 제거
   *  - removeEmptyLines: 빈 줄 제거
   *  - unifyQuotes: 곧은/굽은 따옴표·줄표 통일
   *  - removeZeroWidth: 제로폭·BOM 제거
   *  - stripEmoji: 이모지 제거
   */
  function normalizeText(text, opts) {
    opts = opts || {};
    var s = String(text || '').replace(/\r\n?/g, '\n');
    if (opts.removeZeroWidth !== false) s = s.replace(/[\u200B-\u200D\uFEFF]/g, '');
    if (opts.stripEmoji) s = s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '');
    if (opts.unifyQuotes !== false) {
      s = s.replace(/[\u2018\u2019\u201B]/g, "'").replace(/[\u201C\u201D\u201F]/g, '"')
        .replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...');
    }
    if (opts.trimLines !== false) s = s.split('\n').map(function (line) { return line.replace(/[ \t]+$/g, '').replace(/^[ \t]+/g, ''); }).join('\n');
    if (opts.collapseSpaces !== false) s = s.replace(/[ \t]{2,}/g, ' ');
    if (opts.removeEmptyLines) s = s.split('\n').filter(function (line) { return line.trim() !== ''; }).join('\n');
    if (opts.trim !== false) s = s.replace(/^\s+|\s+$/g, '');
    return s;
  }

  /* ============================================================
   * 8. 이미지 (용량 계산·품질 탐색)
   * ============================================================ */

  /** 비율을 유지하며 maxW×maxH 안에 들어가게 축소. 확대는 하지 않는다. */
  function fitWithin(w, h, maxW, maxH) {
    var width = Math.max(1, Math.round(toNumber(w)));
    var height = Math.max(1, Math.round(toNumber(h)));
    var mw = Math.max(0, Math.round(toNumber(maxW)));
    var mh = Math.max(0, Math.round(toNumber(maxH)));
    if (!mw && !mh) return { width: width, height: height, scale: 1, resized: false };
    var scale = 1;
    if (mw) scale = Math.min(scale, mw / width);
    if (mh) scale = Math.min(scale, mh / height);
    if (scale >= 1) return { width: width, height: height, scale: 1, resized: false };
    return {
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
      scale: scale,
      resized: true
    };
  }

  /**
   * 목표 용량(바이트) 이하가 되는 품질을 이진 탐색으로 찾는다.
   *  encode(quality) → { size } 를 돌려주는 함수를 받는다(브라우저에서는 캔버스 인코딩).
   *  결과: { ok, quality, size, attempts }
   */
  function pickQuality(encode, targetBytes, opts) {
    opts = opts || {};
    var minQ = opts.minQ === undefined ? 0.2 : opts.minQ;
    var maxQ = opts.maxQ === undefined ? 0.95 : opts.maxQ;
    var tolerance = opts.tolerance === undefined ? 0.02 : opts.tolerance;
    var attempts = 0;
    var target = Math.max(1, Math.round(toNumber(targetBytes)));

    var top = encode(maxQ); attempts++;
    if (top.size <= target) return { ok: true, quality: maxQ, size: top.size, attempts: attempts };
    var bottom = encode(minQ); attempts++;
    if (bottom.size > target) return { ok: false, quality: minQ, size: bottom.size, attempts: attempts };

    var lo = minQ, hi = maxQ, best = bottom;
    while (hi - lo > tolerance && attempts < 12) {
      var mid = (lo + hi) / 2;
      var r = encode(mid); attempts++;
      if (r.size <= target) { best = r; lo = mid; }
      else { hi = mid; }
    }
    return { ok: true, quality: Math.round(lo * 100) / 100, size: best.size, attempts: attempts };
  }

  /**
   * 미리 잰 품질별 용량(steps: [{q, size}], 품질 높은 순)에서 목표 이하가 되는 최고 품질을 고른다.
   * 캔버스 인코딩이 비동기인 브라우저에서 쓰도록 동기 함수로 둔다.
   */
  function chooseStepQuality(steps, targetBytes) {
    var list = (steps || []).slice().sort(function (a, b) { return b.q - a.q; });
    var target = Math.max(1, Math.round(toNumber(targetBytes)));
    if (!list.length) return { ok: false, quality: 0, size: 0 };
    for (var i = 0; i < list.length; i++) {
      if (list[i].size <= target) return { ok: true, quality: list[i].q, size: list[i].size };
    }
    var lowest = list[list.length - 1];
    return { ok: false, quality: lowest.q, size: lowest.size };
  }

  var IMAGE_FORMATS = {
    jpeg: { mime: 'image/jpeg', ext: 'jpg', label: 'JPG', supportsAlpha: false },
    png: { mime: 'image/png', ext: 'png', label: 'PNG', supportsAlpha: true },
    webp: { mime: 'image/webp', ext: 'webp', label: 'WebP', supportsAlpha: true }
  };

  /** 결과 파일 이름. photo.PNG → photo_waglnet.jpg */
  function outputName(originalName, formatKey, suffix) {
    var base = String(originalName || 'image').replace(/\.[^.]+$/, '');
    var f = IMAGE_FORMATS[formatKey] || IMAGE_FORMATS.jpeg;
    var tail = suffix === undefined ? '_waglnet' : suffix;
    return base + tail + '.' + f.ext;
  }

  /* ============================================================
   * 9. ZIP (무압축 저장 방식 — 서버·라이브러리 없이 여러 장 묶기)
   * ============================================================ */

  var CRC_TABLE = (function () {
    var table = new Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) {
      crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]) & 0xFF];
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function utf8BytesArray(str) {
    if (typeof TextEncoder !== 'undefined') {
      try { return new TextEncoder().encode(str); } catch (e) { /* fall through */ }
    }
    var s = unescape(encodeURIComponent(str));
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  /**
   * ZIP(저장 방식) 만들기. files: [{name, data: Uint8Array}]
   * 반환: Uint8Array
   */
  function zipStore(files) {
    var entries = files || [];
    var chunks = [];
    var central = [];
    var offset = 0;
    var enc = utf8BytesArray;

    for (var i = 0; i < entries.length; i++) {
      var nameBytes = enc(entries[i].name);
      var data = entries[i].data;
      var crc = crc32(data);
      var local = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(local.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);      // version needed
      dv.setUint16(6, 0x0800, true);  // UTF-8 flag
      dv.setUint16(8, 0, true);       // store
      dv.setUint16(10, 0, true);      // time
      dv.setUint16(12, 0, true);      // date
      dv.setUint32(14, crc, true);
      dv.setUint32(18, data.length, true);
      dv.setUint32(22, data.length, true);
      dv.setUint16(26, nameBytes.length, true);
      dv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      chunks.push(local);
      chunks.push(data);

      var cd = new Uint8Array(46 + nameBytes.length);
      var cdv = new DataView(cd.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true);
      cdv.setUint16(6, 20, true);
      cdv.setUint16(8, 0x0800, true);
      cdv.setUint16(10, 0, true);
      cdv.setUint16(12, 0, true);
      cdv.setUint16(14, 0, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, data.length, true);
      cdv.setUint32(24, data.length, true);
      cdv.setUint16(28, nameBytes.length, true);
      cdv.setUint16(30, 0, true);
      cdv.setUint16(32, 0, true);
      cdv.setUint16(34, 0, true);
      cdv.setUint16(36, 0, true);
      cdv.setUint32(38, 0, true);
      cdv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      central.push(cd);

      offset += local.length + data.length;
    }

    var centralSize = 0;
    for (var j = 0; j < central.length; j++) centralSize += central[j].length;

    var end = new Uint8Array(22);
    var edv = new DataView(end.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(8, entries.length, true);
    edv.setUint16(10, entries.length, true);
    edv.setUint32(12, centralSize, true);
    edv.setUint32(16, offset, true);

    var total = offset + centralSize + end.length;
    var out = new Uint8Array(total);
    var pos = 0;
    for (var a = 0; a < chunks.length; a++) { out.set(chunks[a], pos); pos += chunks[a].length; }
    for (var b = 0; b < central.length; b++) { out.set(central[b], pos); pos += central[b].length; }
    out.set(end, pos);
    return out;
  }

  return {
    version: '1.0',
    // 공통
    toNumber: toNumber, floorTo: floorTo, roundTo: roundTo, clamp: clamp,
    comma: comma, won: won, formatBytes: formatBytes,
    // 부가세
    VAT_RATE: VAT_RATE,
    vatFromSupply: vatFromSupply, vatFromTotal: vatFromTotal, vatFromVat: vatFromVat,
    generalVat: generalVat, simplifiedVat: simplifiedVat,
    SIMPLE_INDUSTRIES: SIMPLE_INDUSTRIES,
    SIMPLE_SALES_LIMIT: SIMPLE_SALES_LIMIT, SIMPLE_EXEMPT_LIMIT: SIMPLE_EXEMPT_LIMIT,
    // 원천징수
    WITHHOLDING: WITHHOLDING, withholding: withholding,
    // 마진
    margin: margin, priceForMarginRate: priceForMarginRate, priceForMarginAmount: priceForMarginAmount,
    // 급여
    RATES_2026: RATES_2026, fourInsurance: fourInsurance,
    earnedIncomeDeduction: earnedIncomeDeduction, taxFromBase: taxFromBase,
    earnedIncomeTaxCredit: earnedIncomeTaxCredit, incomeTax: incomeTax, netPay: netPay,
    TAX_BRACKETS: TAX_BRACKETS,
    // 퇴직금
    parseDate: parseDate, diffDays: diffDays, daysInMonth: daysInMonth,
    threeMonthWindow: threeMonthWindow, isoDate: isoDate, severance: severance,
    // 텍스트
    textStats: textStats, normalizeText: normalizeText, eucKrBytes: eucKrBytes, utf8Bytes: utf8Bytes,
    // 이미지
    fitWithin: fitWithin, pickQuality: pickQuality, chooseStepQuality: chooseStepQuality,
    IMAGE_FORMATS: IMAGE_FORMATS, outputName: outputName,
    // ZIP
    crc32: crc32, zipStore: zipStore
  };
});
