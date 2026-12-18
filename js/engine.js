/* 올인원 머니 계산기 — 계산 엔진 (순수 함수, DOM 없음) */
(function (global) {
  'use strict';

  var D = global.MC_DATA || (typeof require !== 'undefined' ? require('./data.js') : null);
  var BRACKETS = D.BRACKETS;
  var YEARS = D.YEARS;
  var PROPERTY_SCORES = D.PROPERTY_SCORES;

  var WON = {
    MAN: 10000
  };

  function won(man) {
    var n = Number(man);
    if (!isFinite(n) || n < 0) return 0;
    return Math.round(n * WON.MAN);
  }
  function man(w) {
    return Math.round(Number(w || 0) / WON.MAN);
  }
  function floor10(x) {
    return Math.floor((x + 1e-9) / 10) * 10;
  }
  function round10(x) {
    return Math.round((x + 1e-9) / 10) * 10;
  }
  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }
  function safe(n) {
    n = Number(n);
    return isFinite(n) && n > 0 ? n : 0;
  }

  /* ───────────────────────── 공통 세금 계산 ───────────────────────── */

  // 근로소득공제 (소득세법 제47조)
  function earnedIncomeDeduction(gross) {
    if (gross <= 0) return 0;
    var d;
    if (gross <= 5000000) d = gross * 0.70;
    else if (gross <= 15000000) d = 3500000 + (gross - 5000000) * 0.40;
    else if (gross <= 45000000) d = 7500000 + (gross - 15000000) * 0.15;
    else if (gross <= 100000000) d = 12000000 + (gross - 45000000) * 0.05;
    else d = 14750000 + (gross - 100000000) * 0.02;
    return Math.min(d, 20000000);
  }

  // 과세표준 → 산출세액 (소득세법 제55조)
  function taxFromBase(taxable) {
    if (taxable <= 0) return 0;
    for (var i = 0; i < BRACKETS.length; i++) {
      var b = BRACKETS[i];
      if (taxable <= b.limit) return Math.max(0, taxable * b.rate - b.deduction);
    }
    return 0;
  }

  function marginalRate(taxable) {
    if (taxable <= 0) return 0.06;
    for (var i = 0; i < BRACKETS.length; i++) {
      if (taxable <= BRACKETS[i].limit) return BRACKETS[i].rate;
    }
    return 0.45;
  }

  // 근로소득세액공제 한도 (총급여 기준)
  function earnedCreditCap(gross) {
    if (gross <= 33000000) return 740000;
    if (gross <= 70000000) return 660000;
    if (gross <= 120000000) return 500000;
    return 200000;
  }

  function earnedCredit(grossTax, gross) {
    if (grossTax <= 0) return 0;
    var c = grossTax <= 1300000
      ? grossTax * 0.55
      : 715000 + (grossTax - 1300000) * 0.30;
    return Math.min(c, earnedCreditCap(gross));
  }

  /* ───────────────────────── 1. 연봉 실수령액 ───────────────────────── */

  function calcInsurance(year, monthlyTaxable, opt) {
    var r = YEARS[year];
    if (monthlyTaxable <= 0) {
      return { pension: 0, health: 0, ltc: 0, employment: 0, total: 0, empRate: r.employmentEmployee, empAltApplied: false, pensionBase: 0 };
    }
    var base = clamp(monthlyTaxable, r.pensionFloor, r.pensionCap);
    var pension = floor10(base * r.pensionEmployee);
    var health = floor10(monthlyTaxable * r.healthRate / 2);
    var ltc = floor10(health * r.ltcIncomeRate / r.healthRate);
    var empRate = r.employmentEmployee;
    var empAltApplied = false;
    if (opt && opt.empAlt && r.employmentEmployeeAlt) {
      empRate = r.employmentEmployeeAlt;
      empAltApplied = true;
    }
    var employment = floor10(monthlyTaxable * empRate);
    return {
      pension: pension,
      health: health,
      ltc: ltc,
      employment: employment,
      total: pension + health + ltc + employment,
      empRate: empRate,
      empAltApplied: empAltApplied,
      pensionBase: base
    };
  }

  function calcSalary(input, year) {
    year = year === 2026 ? 2026 : 2027;
    var r = YEARS[year];
    var amount = safe(input.amount); // 만원
    var monthlyPay = input.mode === 'monthly' ? amount * WON.MAN : amount * WON.MAN / 12;
    var annualPay = monthlyPay * 12;

    var mealInput = safe(input.meal) * WON.MAN; // 월 식대(원)
    var mealExempt = Math.min(mealInput, r.mealExempt);
    var mealExcess = Math.max(0, mealInput - r.mealExempt);

    var monthlyTaxable = Math.max(0, monthlyPay - mealExempt);
    var annualGrossTaxable = monthlyTaxable * 12;

    var ins = calcInsurance(year, monthlyTaxable, { empAlt: !!input.empAlt });
    var annualInsurance = ins.total * 12;

    var earnedDed = earnedIncomeDeduction(annualGrossTaxable);
    var earnedIncome = Math.max(0, annualGrossTaxable - earnedDed);

    var dependents = Math.floor(safe(input.dependents));
    var personalDeduction = 1500000 * (1 + dependents); // 본인 + 부양가족
    var totalIncomeDeduction = annualInsurance + personalDeduction;
    var taxableBase = Math.max(0, earnedIncome - totalIncomeDeduction);

    var grossTax = taxFromBase(taxableBase);
    var eCredit = earnedCredit(grossTax, annualGrossTaxable);
    var standardCredit = grossTax > 0 ? Math.min(130000, grossTax) : 0;

    var smeRate = 0;
    if (input.sme) smeRate = input.smeType === 'other' ? 0.70 : 0.90;
    var smeDiscount = input.sme ? Math.min(grossTax * smeRate, 2000000) : 0;

    var credits = Math.min(grossTax, smeDiscount + eCredit + standardCredit);
    var decisionTax = Math.max(0, grossTax - credits);
    var localTaxAnnual = floor10(decisionTax * 0.10);
    var annualTaxTotal = decisionTax + localTaxAnnual;

    var monthlyIncomeTax = floor10(decisionTax / 12);
    var monthlyLocalTax = floor10(localTaxAnnual / 12);
    var monthlyTotalDeduction = ins.total + monthlyIncomeTax + monthlyLocalTax;
    var monthlyNet = Math.round(monthlyPay) - monthlyTotalDeduction;
    var annualNet = Math.round(annualPay) - annualInsurance - annualTaxTotal;

    return {
      year: year,
      monthlyPay: monthlyPay,
      annualPay: annualPay,
      mealExempt: mealExempt,
      mealExcess: mealExcess,
      monthlyTaxable: monthlyTaxable,
      annualGrossTaxable: annualGrossTaxable,
      insurance: ins,
      annualInsurance: annualInsurance,
      earnedDeduction: earnedDed,
      earnedIncome: earnedIncome,
      dependents: dependents,
      personalDeduction: personalDeduction,
      totalIncomeDeduction: totalIncomeDeduction,
      taxableBase: taxableBase,
      grossTax: grossTax,
      earnedCredit: eCredit,
      earnedCreditCap: earnedCreditCap(annualGrossTaxable),
      standardCredit: standardCredit,
      smeRate: smeRate,
      smeDiscount: smeDiscount,
      credits: credits,
      decisionTax: decisionTax,
      localTaxAnnual: localTaxAnnual,
      annualTaxTotal: annualTaxTotal,
      monthly: {
        pension: ins.pension,
        health: ins.health,
        ltc: ins.ltc,
        employment: ins.employment,
        incomeTax: monthlyIncomeTax,
        localTax: monthlyLocalTax,
        total: monthlyTotalDeduction,
        net: monthlyNet
      },
      annualNet: annualNet
    };
  }

  /* ───────────────────────── 연말정산 시뮬레이터 ───────────────────────── */

  // 신용카드 등 소득공제 (조세특례제한법 제126조의2)
  function calcCardDeduction(gross, ye, year) {
    var r = YEARS[year].card;
    var credit = safe(ye.credit);
    var debit = safe(ye.debit);
    var market = safe(ye.market);
    var transit = safe(ye.transit);
    var cultureRaw = safe(ye.culture);
    var cultureApplies = r.cultureAll || gross <= 70000000;
    var culture = cultureApplies ? cultureRaw : 0;

    var threshold = gross * 0.25;
    // 2027년 사용분부터 대중교통 40% 우대 폐지 → 신용카드 15% 구간에 합산
    var creditBucket = credit + (r.transitEnabled ? 0 : transit);
    var transitBucket = r.transitEnabled ? transit : 0;
    var lowBucket = debit + culture;
    var highBucket = market + transitBucket;

    var total = creditBucket + lowBucket + highBucket;
    var res = {
      applies: cultureApplies,
      threshold: threshold,
      totalUsage: total,
      deduction: 0,
      baseLimit: 0,
      addl: 0,
      addlCap: 0,
      addlEligible: 0,
      overThreshold: 0
    };
    if (total <= threshold) return res;

    var remaining = threshold;
    var used = Math.min(creditBucket, remaining); remaining -= used;
    var creditLeft = creditBucket - used;
    used = Math.min(lowBucket, remaining); remaining -= used;
    var lowLeft = lowBucket - used;
    used = Math.min(highBucket, remaining); remaining -= used;
    var highLeft = highBucket - used;

    var D = creditLeft * r.credit + lowLeft * r.debit + highLeft * r.market;

    var kids = Math.floor(safe(ye.kids));
    var lowIncome = gross <= 70000000;
    var baseLimit = lowIncome
      ? (kids >= 2 ? 4000000 : kids === 1 ? 3500000 : 3000000)
      : (kids >= 2 ? 3000000 : kids === 1 ? 2750000 : 2500000);
    var addlCap = lowIncome ? r.addlCapLow : r.addlCapHigh;
    var addlEligible = market * r.market + (r.transitEnabled ? transit * r.transit : 0) + culture * r.culture;
    var addl = Math.min(Math.max(0, D - baseLimit), addlEligible, addlCap);

    res.overThreshold = total - threshold;
    res.baseLimit = baseLimit;
    res.addlCap = addlCap;
    res.addlEligible = addlEligible;
    res.addl = addl;
    res.deduction = Math.min(D, baseLimit) + Math.max(0, addl);
    return res;
  }

  // 월세 세액공제 (조세특례제한법 제95조의2)
  function calcRentTaxCredit(gross, annualRent, youth, eligible, year) {
    var cfg = YEARS[year].rentCredit;
    var out = {
      eligible: false,
      credit: 0,
      rate: 0,
      limit: cfg.limit,
      base: 0,
      annualRent: annualRent,
      reason: ''
    };
    if (!eligible) { out.reason = '무주택 세대주 요건 미선택'; return out; }
    if (annualRent <= 0) { out.reason = '월세 없음'; return out; }
    if (gross > 80000000) { out.reason = '총급여 8,000만원 초과로 대상 아님'; return out; }
    var rate;
    if (gross <= 55000000) rate = 0.17;
    else if (cfg.youthBoost && youth) rate = 0.17;
    else rate = 0.15;
    var base = Math.min(annualRent, cfg.limit);
    out.eligible = true;
    out.rate = rate;
    out.base = base;
    out.credit = base * rate;
    return out;
  }

  // 연금저축·IRP 세액공제 (소득세법 제59조의3)
  function calcPensionTaxCredit(gross, pension, irp, youth, year) {
    var cfg = YEARS[year].pensionCredit;
    var p = Math.min(safe(pension), 6000000);
    var i = Math.min(safe(irp), Math.max(0, 9000000 - p));
    var low = gross <= 55000000;
    var rateP = low ? 0.15 : 0.12;
    var rateI = rateP;
    if (!low && cfg.youthIrpBoost && youth) rateI = 0.15;
    var credit = p * rateP + i * rateI;
    return {
      pensionEligible: p,
      irpEligible: i,
      totalEligible: p + i,
      rateP: rateP,
      rateI: rateI,
      credit: credit,
      maxCredit: 9000000 * (low ? 0.15 : 0.12)
    };
  }

  function calcYearEnd(salaryInput, ye, year) {
    year = year === 2026 ? 2026 : 2027;
    var base = calcSalary(salaryInput, year);
    var gross = base.annualGrossTaxable;

    var card = calcCardDeduction(gross, ye, year);
    var monthlyRent = safe(ye.monthlyRent); // 원/월
    var annualRent = monthlyRent * 12;
    var rent = calcRentTaxCredit(gross, annualRent, !!ye.youth, !!ye.rentEligible, year);
    var pension = calcPensionTaxCredit(gross, ye.pension, ye.irp, !!ye.youth, year);

    function totalWith(opt) {
      var extraDed = opt.card ? card.deduction : 0;
      var taxable = Math.max(0, base.earnedIncome - (base.totalIncomeDeduction + extraDed));
      var gTax = taxFromBase(taxable);
      var eCred = earnedCredit(gTax, gross);
      var std = gTax > 0 ? Math.min(130000, gTax) : 0;
      var sme = salaryInput.sme ? Math.min(gTax * base.smeRate, 2000000) : 0;
      var rentC = opt.rent ? rent.credit : 0;
      var penC = opt.pension ? pension.credit : 0;
      var credits = Math.min(gTax, sme + eCred + std + rentC + penC);
      var decision = Math.max(0, gTax - credits);
      var local = floor10(decision * 0.10);
      return { taxable: taxable, grossTax: gTax, decisionTax: decision, localTax: local, total: decision + local };
    }

    var baseTotal = { taxable: base.taxableBase, grossTax: base.grossTax, decisionTax: base.decisionTax, localTax: base.localTaxAnnual, total: base.annualTaxTotal };
    var onlyCard = totalWith({ card: true });
    var onlyRent = totalWith({ rent: true });
    var onlyPension = totalWith({ pension: true });
    var all = totalWith({ card: true, rent: true, pension: true });

    return {
      base: base,
      baseTotal: baseTotal,
      card: card,
      rent: rent,
      pension: pension,
      cardSaving: Math.max(0, baseTotal.total - onlyCard.total),
      rentSaving: Math.max(0, baseTotal.total - onlyRent.total),
      pensionSaving: Math.max(0, baseTotal.total - onlyPension.total),
      newTotal: all,
      totalSaving: Math.max(0, baseTotal.total - all.total),
      afterMonthlyNet: Math.round(base.monthlyPay) - base.insurance.total - floor10(all.decisionTax / 12) - floor10(all.localTax / 12)
    };
  }

  /* ───────────────────────── 2. 건강보험 피부양자 ───────────────────────── */

  function propertyScore(taxBaseWon) {
    var net = taxBaseWon - 100000000; // 재산 기본공제 1억원
    if (net <= 0) return { net: 0, score: 0 };
    var m = Math.floor(net / 10000); // 만원 미만 절사
    for (var i = 0; i < PROPERTY_SCORES.length; i++) {
      if (m <= PROPERTY_SCORES[i][0]) return { net: net, score: PROPERTY_SCORES[i][1] };
    }
    return { net: net, score: 2341 };
  }

  function judgeDependent(inp, year) {
    year = year === 2026 ? 2026 : 2027;
    var r = YEARS[year];
    var biz = safe(inp.biz);
    var finance = safe(inp.finance);
    var wage = safe(inp.wage);
    var pension = safe(inp.pension);
    var taxBase = inp.hasProperty ? safe(inp.taxBase) : 0;
    var finIncluded = finance > 10000000 ? finance : 0; // 이자·배당 1,000만원 이하면 합산 제외
    var incomeSum = biz + wage + pension + finIncluded;

    var fails = [];
    var checks = [];

    var okIncome = incomeSum <= 20000000;
    checks.push({
      key: 'income',
      label: '연간 합산소득 2,000만원 이하',
      value: incomeSum,
      ok: okIncome,
      detail: '사업·근로·연금·금융·기타소득 합계'
    });
    if (!okIncome) fails.push({ key: 'income', text: '합산소득이 연 2,000만원을 넘습니다 (' + Math.round(incomeSum).toLocaleString('ko-KR') + '원)' });

    // 사업소득 요건
    var bizOk = true;
    var bizDetail;
    if (inp.rental) {
      bizOk = false;
      bizDetail = '주택임대소득이 있음';
      fails.push({ key: 'biz', text: '주택임대소득은 사업자등록 유무와 관계없이 피부양자 자격에서 제외됩니다' });
    } else if (biz > 0) {
      if (inp.registered) {
        bizOk = false;
        bizDetail = '사업자등록 + 사업소득 있음';
        fails.push({ key: 'biz', text: '사업자등록이 되어 있고 사업소득이 ' + Math.round(biz).toLocaleString('ko-KR') + '원 발생했습니다' });
      } else if (biz > 5000000) {
        bizOk = false;
        bizDetail = '미등록 사업소득 500만원 초과';
        fails.push({ key: 'biz', text: '사업자등록이 없어도 사업소득이 연 500만원을 넘으면 탈락입니다 (' + Math.round(biz).toLocaleString('ko-KR') + '원)' });
      } else {
        bizDetail = '사업자등록 없음 · 사업소득 500만원 이하 (인정)';
      }
    } else {
      bizDetail = inp.registered ? '사업자등록만 있고 사업소득 0원' : '사업소득 없음';
    }
    checks.push({ key: 'biz', label: '사업소득 요건', value: biz, ok: bizOk, detail: bizDetail, textOnly: true });

    // 재산 요건
    var propOk = true;
    var propDetail;
    if (taxBase > 900000000) {
      propOk = false;
      propDetail = '재산세 과세표준 9억원 초과';
      fails.push({ key: 'property', text: '재산세 과세표준이 9억원을 넘으면 소득과 관계없이 탈락입니다' });
    } else if (taxBase > 540000000) {
      if (incomeSum > 10000000) {
        propOk = false;
        propDetail = '과표 5.4억 초과 구간 · 소득 1,000만원 초과';
        fails.push({ key: 'property', text: '재산세 과세표준이 5.4억원을 넘는 구간에서는 연 소득이 1,000만원 이하여야 합니다 (' + Math.round(incomeSum).toLocaleString('ko-KR') + '원)' });
      } else {
        propDetail = '과표 5.4억~9억 구간 · 소득 1,000만원 이하 (인정)';
      }
    } else {
      propDetail = taxBase > 0 ? '재산세 과세표준 5.4억원 이하' : '보유 부동산 없음(과표 0원)';
    }
    checks.push({ key: 'property', label: '재산 요건', value: taxBase, ok: propOk, detail: propDetail, textOnly: true });

    var eligible = fails.length === 0;

    // 지역가입자 예상 부담 (탈락 시)
    var reflected = biz + finIncluded + wage * 0.5 + pension * 0.5;
    var incomeMonth = reflected / 12;
    var incomePremium = incomeMonth <= 280000 ? r.health.minPremium : floor10(incomeMonth * r.healthRate);
    var ps = propertyScore(taxBase);
    var propertyPremium = Math.floor(ps.score * r.health.pointValue);
    var health = clamp(incomePremium + propertyPremium, r.health.minPremium, r.health.maxPremium);
    health = floor10(health);
    var ltc = floor10(health * r.ltcIncomeRate / r.healthRate);
    var localTotal = health + ltc;

    // 직장가입자(근로소득 있음)의 부업 소득 추가 건보료: 보수 외 소득 2,000만원 초과 시
    var sideForExtra = biz + finIncluded + pension * 0.5;
    var extra = { applies: false, sideIncome: sideForExtra, health: 0, ltc: 0, total: 0 };
    if (wage > 0 && sideForExtra > 20000000) {
      var m = (sideForExtra - 20000000) / 12;
      var eh = floor10(m * r.healthRate);
      var el = floor10(eh * r.ltcIncomeRate / r.healthRate);
      extra = { applies: true, sideIncome: sideForExtra, health: eh, ltc: el, total: eh + el };
    }

    // 부업 소득세 간이 추정
    var insRate = year === 2027 ? 0.105 : 0.102;
    var baseNo, baseYes;
    if (wage > 0) {
      var wDed = earnedIncomeDeduction(wage);
      baseNo = Math.max(0, wage - wDed - 1500000 - wage * insRate);
      baseYes = baseNo + biz;
    } else {
      baseNo = 0;
      baseYes = Math.max(0, biz - 1500000);
    }
    var tNo = taxFromBase(baseNo);
    var tYes = taxFromBase(baseYes);
    var addIncomeTax = Math.max(0, tYes - tNo);
    var addLocal = floor10(addIncomeTax * 0.10);
    var revenue = safe(inp.revenue);
    var withheld = revenue * 0.033;
    var sideTax = {
      hasSide: biz > 0,
      baseNo: baseNo,
      baseYes: baseYes,
      marginalRate: marginalRate(baseYes),
      addIncomeTax: addIncomeTax,
      addLocal: addLocal,
      addTotal: addIncomeTax + addLocal,
      withheld: withheld,
      settle: addIncomeTax + addLocal - withheld,
      revenue: revenue
    };

    return {
      year: year,
      incomeSum: incomeSum,
      finIncluded: finIncluded,
      fails: fails,
      checks: checks,
      eligible: eligible,
      reflected: reflected,
      local: {
        incomeMonth: incomeMonth,
        incomePremium: incomePremium,
        propertyNet: ps.net,
        propertyScore: ps.score,
        propertyPremium: propertyPremium,
        health: health,
        ltc: ltc,
        total: localTotal,
        annual: localTotal * 12
      },
      extraPremium: extra,
      sideTax: sideTax
    };
  }

  /* ───────────────────────── 3. 전월세 전환 · 월세 손익 ───────────────────────── */

  function calcRentConversion(inp) {
    var baseRate = Number(inp.baseRate);
    if (!isFinite(baseRate) || baseRate < 0) baseRate = YEARS[2027].baseRate;
    var cap = Math.min(10, baseRate + 2.0); // 주택임대차보호법 제7조의2, 시행령 제9조
    var curDep = safe(inp.curDep);
    var curRent = safe(inp.curRent);
    var newDep = safe(inp.newDep);
    var newRent = safe(inp.newRent);

    var out = {
      baseRate: baseRate,
      cap: cap,
      direction: 'same',
      converted: 0,
      offeredMonthly: 0,
      impliedRate: null,
      legalMonthly: null,
      legalDeposit: null,
      over: false,
      excessMonthly: 0,
      excessAnnual: 0,
      excessDeposit: 0,
      depositDelta: newDep - curDep,
      rentDelta: newRent - curRent,
      annualRentDelta: (newRent - curRent) * 12,
      message: ''
    };

    if (newDep < curDep) {
      out.direction = 'toRent';
      out.converted = curDep - newDep;
      out.offeredMonthly = newRent;
      if (out.converted > 0) {
        out.impliedRate = (newRent * 12 / out.converted) * 100;
        out.legalMonthly = out.converted * (cap / 100) / 12;
        out.over = out.impliedRate > cap + 1e-9;
        out.excessMonthly = Math.max(0, newRent - out.legalMonthly);
        out.excessAnnual = out.excessMonthly * 12;
      }
    } else if (newDep > curDep) {
      out.direction = 'toDeposit';
      out.converted = newDep - curDep;
      out.offeredMonthly = curRent - newRent; // 줄어든 월세
      if (out.offeredMonthly > 0) {
        out.impliedRate = (out.offeredMonthly * 12 / out.converted) * 100;
        out.legalDeposit = out.offeredMonthly * 12 / (cap / 100);
        out.over = out.converted > out.legalDeposit + 1;
        out.excessDeposit = Math.max(0, out.converted - out.legalDeposit);
      } else if (out.offeredMonthly === 0) {
        out.message = '보증금만 올리고 월세는 그대로입니다. 전환 계산 대상이 아닙니다.';
      } else {
        out.message = '보증금과 월세가 함께 올라 전환 계산으로 볼 수 없습니다.';
      }
    } else {
      out.direction = 'same';
      out.message = newRent === curRent ? '보증금·월세 변동이 없습니다.' : '보증금 변동 없이 월세만 바뀐 경우입니다.';
    }
    return out;
  }

  function calcJeonseVsRent(inp, year) {
    year = year === 2026 ? 2026 : 2027;
    var loan = safe(inp.loanAmount);
    var rate = Number(inp.loanRate);
    if (!isFinite(rate) || rate < 0) rate = 0;
    var monthlyInterest = loan * (rate / 100) / 12;

    var monthlyRent = safe(inp.monthlyRent);
    var annualRent = monthlyRent * 12;
    var totalSalary = safe(inp.totalSalary);
    var rentCredit;
    if (totalSalary > 0) {
      rentCredit = calcRentTaxCredit(totalSalary, annualRent, !!inp.youth, !!inp.rentEligible, year);
    } else {
      rentCredit = { eligible: false, credit: 0, rate: 0, limit: YEARS[year].rentCredit.limit, base: 0, annualRent: annualRent, reason: '총급여 미입력' };
    }
    var creditMonthly = rentCredit.credit / 12;
    var monthlyRentNet = monthlyRent - creditMonthly;
    var monthlyDiff = monthlyInterest - monthlyRentNet; // > 0 이면 월세가 유리
    var effRate = rentCredit.eligible ? rentCredit.rate : 0;
    var breakevenRent = effRate < 1 ? monthlyInterest / (1 - effRate) : null;

    return {
      year: year,
      monthlyInterest: monthlyInterest,
      annualInterest: monthlyInterest * 12,
      monthlyRent: monthlyRent,
      annualRent: annualRent,
      rentCredit: rentCredit,
      creditMonthly: creditMonthly,
      monthlyRentNet: monthlyRentNet,
      monthlyDiff: monthlyDiff,
      annualDiff: monthlyDiff * 12,
      breakevenRent: breakevenRent,
      cheaper: monthlyDiff > 0 ? 'rent' : (monthlyDiff < 0 ? 'jeonse' : 'same')
    };
  }

  var ENGINE = {
    won: won,
    man: man,
    floor10: floor10,
    earnedIncomeDeduction: earnedIncomeDeduction,
    taxFromBase: taxFromBase,
    marginalRate: marginalRate,
    earnedCreditCap: earnedCreditCap,
    earnedCredit: earnedCredit,
    calcSalary: calcSalary,
    calcCardDeduction: calcCardDeduction,
    calcRentTaxCredit: calcRentTaxCredit,
    calcPensionTaxCredit: calcPensionTaxCredit,
    calcYearEnd: calcYearEnd,
    propertyScore: propertyScore,
    judgeDependent: judgeDependent,
    calcRentConversion: calcRentConversion,
    calcJeonseVsRent: calcJeonseVsRent
  };

  global.MC_ENGINE = ENGINE;
  if (typeof module !== 'undefined' && module.exports) module.exports = ENGINE;
})(typeof window !== 'undefined' ? window : globalThis);
