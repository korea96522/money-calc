/* 올인원 머니 계산기 — UI 바인딩 */
(function () {
  'use strict';

  var E = window.MC_ENGINE;
  var D = window.MC_DATA;
  var CFG = window.MC_CONFIG || {};
  var STORAGE_KEY = 'money-calc-state-v1';

  var TITLES = {
    salary: '연봉 실수령액 계산기 | 올인원 머니 계산기',
    health: '건강보험 피부양자 판정기 | 올인원 머니 계산기',
    rent: '전월세 전환율·월세 손익 계산기 | 올인원 머니 계산기'
  };

  var state = {
    year: 2027,
    tab: 'salary',
    salary: { mode: 'annual', amount: 5000, meal: 20, dependents: 0, sme: false, smeType: 'youth', empAlt: false },
    ye: { credit: 0, debit: 0, market: 0, transit: 0, culture: 0, kids: 0, monthlyRent: 0, rentEligible: true, youth: false, pension: 0, irp: 0 },
    health: { wage: 0, registered: false, biz: 0, finance: 0, pension: 0, rental: false, hasProperty: false, taxBase: 0, revenue: 0 },
    rent: { mode: 'convert', baseRate: 3.25, curDep: 30000, curRent: 0, newDep: 10000, newRent: 0 },
    cmp: { jeonse: 30000, loan: 20000, loanRate: 3.5, monthlyDeposit: 1000, monthlyRent: 70, totalSalary: 0, youth: true, rentEligible: true }
  };
  var last = { salary: null, ye: null, health: null, rent: null, cmp: null };

  /* ───────────── 유틸 ───────────── */
  function $(id) { return document.getElementById(id); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function setText(id, text) { var el = $(id); if (el) el.textContent = text; }
  function setHTML(id, html) { var el = $(id); if (el) el.innerHTML = html; }
  function fmt(n) { return Math.round(Number(n) || 0).toLocaleString('ko-KR'); }
  function wonTxt(n) { return fmt(n) + '원'; }
  function signedWon(n) {
    var r = Math.round(Number(n) || 0);
    if (r === 0) return '0원';
    return (r > 0 ? '+' : '−') + fmt(Math.abs(r)) + '원';
  }
  function parseDigits(str) { return parseInt(String(str).replace(/[^0-9]/g, ''), 10) || 0; }
  function parseDecimal(str) {
    var v = parseFloat(String(str).replace(/[^0-9.\-]/g, ''));
    return isFinite(v) ? v : 0;
  }
  function putVal(id, v) { var el = $(id); if (el) el.value = fmt(v); }
  function clampInt(v, lo, hi) { v = Math.round(v); return Math.max(lo, Math.min(hi, v)); }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-show'); }, 2200);
  }

  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg || '복사했습니다.'); }, function () { fallbackCopy(text, okMsg); });
    } else {
      fallbackCopy(text, okMsg);
    }
  }
  function fallbackCopy(text, okMsg) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      toast(okMsg || '복사했습니다.');
    } catch (e) {
      toast('복사에 실패했습니다. 길게 눌러 복사해 주세요.');
    }
  }
  function shareLink(title, text) {
    var url = window.location.href.split('#')[0] + '#' + state.tab;
    if (navigator.share) {
      navigator.share({ title: title, text: text, url: url }).catch(function () { /* 사용자가 취소 */ });
    } else {
      copyText(url, '링크를 복사했습니다.');
    }
  }

  /* ───────────── 상태 저장 ───────────── */
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }
  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var saved = JSON.parse(raw);
      if (saved.year === 2026 || saved.year === 2027) state.year = saved.year;
      ['salary', 'ye', 'health', 'rent', 'cmp'].forEach(function (k) {
        if (!saved[k] || typeof saved[k] !== 'object') return;
        Object.keys(state[k]).forEach(function (key) {
          if (saved[k][key] !== undefined && typeof saved[k][key] === typeof state[k][key]) state[k][key] = saved[k][key];
        });
      });
      if (['annual', 'monthly'].indexOf(state.salary.mode) === -1) state.salary.mode = 'annual';
      if (['convert', 'compare'].indexOf(state.rent.mode) === -1) state.rent.mode = 'convert';
      if (state.salary.smeType !== 'other') state.salary.smeType = 'youth';
    } catch (e) { /* ignore */ }
  }

  /* ───────────── 공통 입력 바인딩 ───────────── */
  function bindAmountField(id, onChange) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', function () {
      var raw = el.value.replace(/[^0-9]/g, '');
      if (raw !== el.value) el.value = raw;
      onChange(raw === '' ? 0 : parseInt(raw, 10));
    });
    el.addEventListener('blur', function () {
      var n = parseDigits(el.value);
      el.value = fmt(n);
      onChange(n);
    });
    el.addEventListener('focus', function () { el.select(); });
  }
  function bindDecimalField(id, onChange) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', function () {
      var raw = el.value.replace(/[^0-9.]/g, '');
      if (raw !== el.value) el.value = raw;
      onChange(parseDecimal(raw));
    });
    el.addEventListener('blur', function () {
      var v = parseDecimal(el.value);
      el.value = String(v);
      onChange(v);
    });
    el.addEventListener('focus', function () { el.select(); });
  }

  /* ───────────── 1. 연봉 렌더 ───────────── */
  function salaryInput() {
    return {
      mode: state.salary.mode,
      amount: state.salary.amount,
      meal: state.salary.meal,
      dependents: state.salary.dependents,
      sme: state.salary.sme,
      smeType: state.salary.smeType,
      empAlt: state.salary.empAlt
    };
  }
  function yeInput() {
    return {
      credit: state.ye.credit * 10000,
      debit: state.ye.debit * 10000,
      market: state.ye.market * 10000,
      transit: state.ye.transit * 10000,
      culture: state.ye.culture * 10000,
      kids: state.ye.kids,
      monthlyRent: state.ye.monthlyRent * 10000,
      rentEligible: state.ye.rentEligible,
      youth: state.ye.youth,
      pension: state.ye.pension * 10000,
      irp: state.ye.irp * 10000
    };
  }
  function healthInput() {
    var h = state.health;
    return {
      wage: h.wage * 10000,
      registered: h.registered,
      biz: h.biz * 10000,
      finance: h.finance * 10000,
      pension: h.pension * 10000,
      rental: h.rental,
      hasProperty: h.hasProperty,
      taxBase: h.taxBase * 10000,
      revenue: h.revenue * 10000
    };
  }
  function rentConvertInput() {
    var r = state.rent;
    return {
      baseRate: r.baseRate,
      curDep: r.curDep * 10000,
      curRent: r.curRent * 10000,
      newDep: r.newDep * 10000,
      newRent: r.newRent * 10000
    };
  }
  function rentCompareInput() {
    var c = state.cmp;
    return {
      loanAmount: c.loan * 10000,
      loanRate: c.loanRate,
      monthlyRent: c.monthlyRent * 10000,
      totalSalary: c.totalSalary * 10000,
      youth: c.youth,
      rentEligible: c.rentEligible
    };
  }

  function renderSalary() {
    var y = state.year, r = D.YEARS[y];
    var res = E.calcSalary(salaryInput(), y);
    last.salary = res;
    var m = res.monthly;

    setHTML('salary-net', fmt(m.net) + '<span class="won">원</span>');
    setText('salary-gross-month', wonTxt(Math.round(res.monthlyPay)));
    setText('salary-net-year', wonTxt(res.annualNet));
    setText('salary-basis', y + '년 기준 · 비과세 식대 ' + wonTxt(res.mealExempt) + ' 반영');
    setText('salary-ded-sum', wonTxt(m.total));
    var dedRate = res.monthlyPay > 0 ? (m.total / res.monthlyPay * 100) : 0;
    setText('salary-ded-rate', dedRate.toFixed(1) + '%');
    $('salary-ded-bar').style.width = Math.min(100, Math.max(0, dedRate)).toFixed(1) + '%';

    setText('salary-rate-pension', (r.pensionEmployee * 100).toFixed(2).replace(/\.?0+$/, '') + '%');
    setText('salary-rate-health', (r.healthRate / 2 * 100).toFixed(3).replace(/\.?0+$/, '') + '%');
    setText('salary-rate-ltc', '건강보험료의 ' + (r.ltcIncomeRate / r.healthRate * 100).toFixed(2) + '%');
    setText('salary-rate-emp', (res.insurance.empRate * 100).toFixed(1) + '%');

    setText('salary-pension-m', wonTxt(m.pension)); setText('salary-pension-y', wonTxt(m.pension * 12));
    setText('salary-health-m', wonTxt(m.health)); setText('salary-health-y', wonTxt(m.health * 12));
    setText('salary-ltc-m', wonTxt(m.ltc)); setText('salary-ltc-y', wonTxt(m.ltc * 12));
    setText('salary-emp-m', wonTxt(m.employment)); setText('salary-emp-y', wonTxt(m.employment * 12));
    setText('salary-tax-m', wonTxt(m.incomeTax)); setText('salary-tax-y', wonTxt(res.decisionTax));
    setText('salary-local-m', wonTxt(m.localTax)); setText('salary-local-y', wonTxt(res.localTaxAnnual));
    setText('salary-ded-m', wonTxt(m.total)); setText('salary-ded-y', wonTxt(res.annualInsurance + res.annualTaxTotal));
    setText('salary-net-m', wonTxt(m.net)); setText('salary-net-y', wonTxt(res.annualNet));

    // 입력 힌트
    if (state.salary.mode === 'annual') {
      setText('salary-amount-hint', '세전 연봉 ' + fmt(state.salary.amount) + '만원 = 월 ' + wonTxt(Math.round(res.monthlyPay)));
    } else {
      setText('salary-amount-hint', '세전 월급 ' + fmt(state.salary.amount) + '만원 = 연 ' + wonTxt(Math.round(res.annualPay)));
    }
    if (res.mealExcess > 0) {
      setText('salary-meal-hint', '식대 20만원 초과분(월 ' + wonTxt(res.mealExcess) + ')은 과세됩니다.');
    } else {
      setText('salary-meal-hint', '월 20만원까지 소득세·4대보험 비과세. 초과분은 과세됩니다.');
    }
    setText('salary-dependents-val', state.salary.dependents + '명');

    var smeNote = $('salary-sme-note');
    if (smeNote) {
      if (res.smeDiscount > 0) {
        smeNote.hidden = false;
        smeNote.textContent = '중소기업 취업자 소득세 감면 반영: 연 ' + wonTxt(res.smeDiscount) + ' 감면 (' + Math.round(res.smeRate * 100) + '%) · 연 200만원 한도';
      } else {
        smeNote.hidden = true;
      }
    }

    var steps = [
      ['총급여 (비과세 제외)', wonTxt(res.annualGrossTaxable)],
      ['근로소득공제', wonTxt(res.earnedDeduction)],
      ['근로소득금액', wonTxt(res.earnedIncome)],
      ['4대보험료 공제 (근로자 부담)', wonTxt(res.annualInsurance)],
      ['인적공제 (본인 + ' + res.dependents + '명)', wonTxt(res.personalDeduction)],
      ['과세표준', wonTxt(res.taxableBase)],
      ['산출세액', wonTxt(res.grossTax)],
      ['근로소득세액공제 (한도 ' + wonTxt(res.earnedCreditCap) + ')', '−' + wonTxt(res.earnedCredit)],
      ['표준세액공제', '−' + wonTxt(res.standardCredit)],
      ['중소기업 취업자 감면', '−' + wonTxt(res.smeDiscount)],
      ['결정세액 (소득세)', wonTxt(res.decisionTax)],
      ['지방소득세 (10%)', wonTxt(res.localTaxAnnual)]
    ];
    setHTML('salary-steps', steps.map(function (s) { return '<dt>' + s[0] + '</dt><dd>' + s[1] + '</dd>'; }).join(''));
  }

  function renderYearEnd() {
    var y = state.year, r = D.YEARS[y];
    var res = E.calcYearEnd(salaryInput(), yeInput(), y);
    last.ye = res;

    setHTML('ye-saving', fmt(res.totalSaving) + '<span class="won">원</span>');
    setText('ye-after-net', wonTxt(res.afterMonthlyNet));

    var card = res.card;
    var cardNote = '총급여의 25%(' + wonTxt(card.threshold) + ') 초과분부터';
    if (card.totalUsage > 0 && card.deduction === 0) cardNote = '사용액 ' + wonTxt(card.totalUsage) + ' — 문턱 미달로 공제 0원';
    setText('ye-card-note', cardNote);
    setText('ye-card-ded', wonTxt(card.deduction));
    setText('ye-card-saving', wonTxt(res.cardSaving));

    if (res.rent.eligible) {
      setText('ye-rent-note', Math.round(res.rent.rate * 100) + '% · 한도 연 ' + fmt(res.rent.limit) + '원 · 월세 연 ' + wonTxt(res.rent.annualRent));
    } else {
      setText('ye-rent-note', res.rent.reason);
    }
    setText('ye-rent-credit', wonTxt(res.rent.credit));
    setText('ye-rent-saving', wonTxt(res.rentSaving));

    var pen = res.pension;
    var penNote = '공제율 ' + Math.round(pen.rateP * 100) + '%';
    if (pen.rateI !== pen.rateP) penNote += ' (IRP ' + Math.round(pen.rateI * 100) + '%)';
    penNote += ' · 연금저축 600 + IRP 합산 900만원 한도';
    setText('ye-pension-note', penNote);
    setText('ye-pension-credit', wonTxt(pen.credit));
    setText('ye-pension-saving', wonTxt(res.pensionSaving));

    setText('ye-total-saving', wonTxt(res.totalSaving));
    setText('ye-new-tax', '소득세 ' + wonTxt(res.newTotal.decisionTax) + ' + 지방소득세 ' + wonTxt(res.newTotal.localTax) + ' = ' + wonTxt(res.newTotal.total));

    var sumInd = res.cardSaving + res.rentSaving + res.pensionSaving;
    var capNote = $('ye-cap-note');
    if (capNote) {
      if (sumInd > res.totalSaving + 1) {
        capNote.hidden = false;
        capNote.textContent = '항목별 절세 효과 합계(' + wonTxt(sumInd) + ')는 산출세액 한도 때문에 실제 반영액 ' + wonTxt(res.totalSaving) + '으로 조정됩니다.';
      } else if (res.totalSaving === 0 && (state.ye.credit + state.ye.debit + state.ye.market + state.ye.transit + state.ye.culture + state.ye.monthlyRent + state.ye.pension + state.ye.irp) > 0) {
        capNote.hidden = false;
        capNote.textContent = '반영할 공제가 없거나 산출세액이 0원이라 줄어드는 세금이 없습니다.';
      } else {
        capNote.hidden = true;
      }
    }

    var tLabel = $('ye-transit-label');
    if (tLabel) tLabel.textContent = y === 2026 ? '(40%)' : '(15% · 2027년 우대 폐지)';
  }

  /* ───────────── 2. 피부양자 렌더 ───────────── */
  function renderHealth() {
    var y = state.year, r = D.YEARS[y];
    var res = E.judgeDependent(healthInput(), y);
    last.health = res;

    var verdict = $('health-verdict');
    verdict.classList.remove('is-ok', 'is-bad', 'is-neutral');
    verdict.classList.add(res.eligible ? 'is-ok' : 'is-bad');
    setText('health-verdict-title', res.eligible ? '피부양자 유지 가능' : '피부양자 탈락');
    if (res.eligible) {
      setText('health-verdict-sub', '소득·사업·재산 요건을 모두 충족합니다. 유지 중에는 건보료가 0원입니다.');
    } else {
      var sub = res.fails[0].text;
      if (res.fails.length > 1) sub += ' 외 ' + (res.fails.length - 1) + '건';
      setText('health-verdict-sub', sub);
    }

    var rows = res.checks.map(function (c) {
      var val = wonTxt(c.value);
      return '<tr><th scope="row">' + c.label + '<small>' + c.detail + '</small></th>' +
        '<td class="col-val">' + val + '</td>' +
        '<td class="col-res"><span class="status ' + (c.ok ? 'is-ok' : 'is-bad') + '">' + (c.ok ? '통과' : '탈락') + '</span></td></tr>';
    }).join('');
    setHTML('health-checks', rows);

    // 지역가입자 예상 부담 — 탈락 시 표시
    var localBox = $('health-local');
    localBox.hidden = res.eligible;
    var L = res.local;
    if (!res.eligible) {
      setHTML('health-local-total', fmt(L.total) + '<span class="won">원</span><span class="per">/월</span>');
      setText('health-local-annual', wonTxt(L.annual));
      setText('health-local-income-base', L.incomeMonth <= 280000
        ? '소득월액 ' + wonTxt(Math.round(L.incomeMonth)) + ' → 최저보험료 적용'
        : '소득월액 ' + wonTxt(Math.round(L.incomeMonth)) + ' × 7.19%');
      setText('health-local-income-prem', wonTxt(L.incomePremium));
      setText('health-local-prop-base', L.propertyScore > 0
        ? '과표 − 1억 = ' + wonTxt(L.propertyNet) + ' → ' + fmt(L.propertyScore) + '점 × 211.5원'
        : '재산 과세표준 1억원 이하 (0점)');
      setText('health-local-prop-prem', wonTxt(L.propertyPremium));
      setText('health-local-health', wonTxt(L.health));
      setText('health-local-ltc-base', '건강보험료 × ' + (r.ltcIncomeRate / r.healthRate * 100).toFixed(2) + '%');
      setText('health-local-ltc', wonTxt(L.ltc));
      setText('health-local-total-cell', wonTxt(L.total));
    }

    // 직장가입자 부업 추가 건보료
    var extraBox = $('health-extra');
    var ex = res.extraPremium;
    extraBox.hidden = !ex.applies;
    if (ex.applies) {
      setText('health-extra-side', wonTxt(ex.sideIncome));
      setText('health-extra-total', wonTxt(ex.total));
      setText('health-extra-detail', '(건강보험료 ' + wonTxt(ex.health) + ' + 장기요양보험료 ' + wonTxt(ex.ltc) + ')');
    }

    // 부업 세금
    var st = res.sideTax;
    var emptyBox = $('health-side-empty');
    var bodyBox = $('health-side-body');
    if (st.hasSide) {
      emptyBox.hidden = true;
      bodyBox.hidden = false;
      setText('health-side-tax', wonTxt(st.addTotal));
      setText('health-side-withheld', wonTxt(st.withheld));
      var settleLabel, settleVal;
      if (st.settle > 0) { settleLabel = '예상 추가 납부'; settleVal = wonTxt(st.settle); }
      else if (st.settle < 0) { settleLabel = '예상 환급'; settleVal = wonTxt(Math.abs(st.settle)); }
      else { settleLabel = '예상 정산액'; settleVal = '0원'; }
      setText('health-side-settle-label', settleLabel);
      setText('health-side-settle', settleVal);
      setText('health-side-marginal', Math.round(st.marginalRate * 100) + '%');
      var note = '3.3%는 최종 세금이 아니라 미리 낸 세금입니다. 다음 해 5월 1~31일에 종합소득세 확정신고로 정산합니다. 위 금액은 근로소득공제·기본공제·보험료 공제만 단순 반영한 참고용 추정치입니다.';
      if (st.revenue <= 0) note += ' 3.3% 원천징수된 사업 수입을 입력하면 기납부 세액과 정산액이 채워집니다.';
      setText('health-side-note', note);
    } else {
      emptyBox.hidden = false;
      bodyBox.hidden = true;
    }
  }

  /* ───────────── 3. 전월세 렌더 ───────────── */
  function renderRentConvert() {
    var res = E.calcRentConversion(rentConvertInput());
    last.rent = res;
    setText('rent-cap-hint', res.cap.toFixed(2) + '%');
    setText('rent-stat-cap', res.cap.toFixed(2) + '%');

    var v = $('rent-verdict');
    v.classList.remove('is-ok', 'is-bad', 'is-neutral');
    var title, sub, cls;
    if (res.direction === 'toRent' && res.impliedRate !== null) {
      if (res.over) {
        cls = 'is-bad'; title = '법정 전환율 상한 초과';
        sub = '제시 전환율 ' + res.impliedRate.toFixed(2) + '% > 법정 상한 ' + res.cap.toFixed(2) + '% · 월 ' + wonTxt(res.excessMonthly) + ' (연 ' + wonTxt(res.excessAnnual) + ') 초과';
      } else {
        cls = 'is-ok'; title = '법정 전환율 상한 이내';
        sub = '제시 전환율 ' + res.impliedRate.toFixed(2) + '% ≤ 법정 상한 ' + res.cap.toFixed(2) + '%';
      }
    } else if (res.direction === 'toDeposit' && res.impliedRate !== null) {
      if (res.over) {
        cls = 'is-bad'; title = '보증금 과다 (전환율 상한 초과)';
        sub = '제시 전환율 ' + res.impliedRate.toFixed(2) + '% < 법정 상한 ' + res.cap.toFixed(2) + '% · 법정 기준보다 보증금 ' + wonTxt(res.excessDeposit) + ' 많음';
      } else {
        cls = 'is-ok'; title = '법정 전환율 상한 이내';
        sub = '제시 전환율 ' + res.impliedRate.toFixed(2) + '% (법정 상한 ' + res.cap.toFixed(2) + '% 이하)';
      }
    } else {
      cls = 'is-neutral'; title = res.direction === 'same' ? '보증금 변동 없음' : '전환 계산 불가';
      sub = res.message || '보증금과 월세를 입력하세요.';
    }
    v.classList.add(cls);
    setText('rent-verdict-title', title);
    setText('rent-verdict-sub', sub);

    var curDep = state.rent.curDep * 10000, curRent = state.rent.curRent * 10000;
    var newDep = state.rent.newDep * 10000, newRent = state.rent.newRent * 10000;
    var rows = [];
    rows.push(['기준금리', res.baseRate.toFixed(2) + '%']);
    rows.push(['법정 전환율 상한 (기준금리 + 2.0%p)', res.cap.toFixed(2) + '%']);
    if (res.direction === 'toRent' && res.impliedRate !== null) {
      rows.push(['보증금 낮춤 (월세로 전환된 금액)', wonTxt(res.converted)]);
      rows.push(['제시 월세', wonTxt(newRent)]);
      rows.push(['제시 전환율 (= 월세 × 12 ÷ 전환금액)', res.impliedRate.toFixed(2) + '%']);
      rows.push(['법정 상한 기준 월세 상한', wonTxt(res.legalMonthly)]);
      rows.push(['초과 월세', wonTxt(res.excessMonthly) + ' / 연 ' + wonTxt(res.excessAnnual)]);
    } else if (res.direction === 'toDeposit' && res.impliedRate !== null) {
      rows.push(['보증금 올림 (월세에서 전환된 금액)', wonTxt(res.converted)]);
      rows.push(['줄어든 월세', wonTxt(res.offeredMonthly)]);
      rows.push(['제시 전환율 (= 줄어든 월세 × 12 ÷ 전환금액)', res.impliedRate.toFixed(2) + '%']);
      rows.push(['법정 상한 기준 보증금', wonTxt(res.legalDeposit)]);
      rows.push(['법정 기준보다 많은 보증금', wonTxt(res.excessDeposit)]);
    } else {
      rows.push(['현재 보증금 / 월세', wonTxt(curDep) + ' / ' + wonTxt(curRent)]);
      rows.push(['변경 보증금 / 월세', wonTxt(newDep) + ' / ' + wonTxt(newRent)]);
    }
    setHTML('rent-conv-rows', rows.map(function (r) {
      return '<tr><th scope="row">' + r[0] + '</th><td>' + r[1] + '</td></tr>';
    }).join(''));

    setText('rent-stat-dep', signedWon(newDep - curDep));
    setText('rent-stat-rent', signedWon(newRent - curRent));
    setText('rent-stat-rent-year', signedWon((newRent - curRent) * 12));

    // 입력 힌트 (억/원 변환)
    setHint('rent-cur-dep-hint', '= ' + wonTxt(curDep));
    setHint('rent-cur-rent-hint', '= 월 ' + wonTxt(curRent));
    setHint('rent-new-dep-hint', '= ' + wonTxt(newDep));
    setHint('rent-new-rent-hint', '= 월 ' + wonTxt(newRent));
  }
  function setHint(id, text) { var el = $(id); if (el) el.textContent = text; }

  function renderRentCompare() {
    var y = state.year;
    var res = E.calcJeonseVsRent(rentCompareInput(), y);
    last.cmp = res;

    var v = $('cmp-verdict');
    v.classList.remove('is-ok', 'is-bad', 'is-neutral');
    var title, sub;
    if (res.cheaper === 'rent') {
      v.classList.add('is-ok');
      title = '월세가 유리';
      sub = '월세 실부담이 전세대출 이자보다 월 ' + wonTxt(Math.abs(res.monthlyDiff)) + ' 저렴합니다.';
    } else if (res.cheaper === 'jeonse') {
      v.classList.add('is-ok');
      title = '전세대출이 유리';
      sub = '전세대출 이자가 월세 실부담보다 월 ' + wonTxt(Math.abs(res.monthlyDiff)) + ' 저렴합니다.';
    } else {
      v.classList.add('is-neutral');
      title = '비슷합니다';
      sub = '전세대출 이자와 월세 실부담이 같습니다.';
    }
    setText('cmp-verdict-title', title);
    setText('cmp-verdict-sub', sub);
    setHTML('cmp-diff', fmt(Math.abs(res.monthlyDiff)) + '<span class="won">원</span>');
    setText('cmp-diff-sub', '월 비용 차이 · ' + (res.cheaper === 'rent' ? '월세가 저렴' : res.cheaper === 'jeonse' ? '전세대출이 저렴' : '차이 없음') + ' (연 ' + wonTxt(Math.abs(res.annualDiff)) + ')');

    setText('cmp-jeonse-fixed', wonTxt(res.monthlyInterest));
    setText('cmp-rent-fixed', wonTxt(res.monthlyRent));
    setText('cmp-rent-credit', '−' + wonTxt(res.creditMonthly));
    setText('cmp-jeonse-net', wonTxt(res.monthlyInterest));
    setText('cmp-rent-net', wonTxt(res.monthlyRentNet));
    setText('cmp-jeonse-year', wonTxt(res.annualInterest));
    setText('cmp-rent-year', wonTxt(res.monthlyRentNet * 12));

    setText('cmp-stat-interest', wonTxt(res.monthlyInterest));
    setText('cmp-stat-rentnet', wonTxt(res.monthlyRentNet));
    setText('cmp-stat-credit', wonTxt(res.rentCredit.credit));
    setText('cmp-stat-breakeven', res.breakevenRent === null ? '—' : wonTxt(res.breakevenRent));

    if (res.rentCredit.eligible) {
      setText('cmp-credit-note', '월세 세액공제: 총급여 ' + wonTxt(state.cmp.totalSalary * 10000) + ' · 공제율 ' + Math.round(res.rentCredit.rate * 100) + '% · 공제대상 월세 한도 연 ' + fmt(res.rentCredit.limit) + '원 → 연 ' + wonTxt(res.rentCredit.credit) + ' 공제. 손익분기 월세는 세액공제 반영 전 월세 기준입니다.');
    } else {
      setText('cmp-credit-note', '월세 세액공제 미반영: ' + (res.rentCredit.reason || '조건 미충족') + '. 총급여를 입력하고 무주택 세대주를 체크하면 세액공제를 반영합니다.');
    }

    setHint('cmp-jeonse-hint', '= ' + wonTxt(state.cmp.jeonse * 10000));
    setHint('cmp-loan-hint', '= ' + wonTxt(state.cmp.loan * 10000));
    setHint('cmp-mdep-hint', '= ' + wonTxt(state.cmp.monthlyDeposit * 10000));
    setHint('cmp-mrent-hint', '= 월 ' + wonTxt(state.cmp.monthlyRent * 10000));
  }

  function renderAll() {
    renderSalary();
    renderYearEnd();
    renderHealth();
    renderRentConvert();
    renderRentCompare();
  }

  /* ───────────── 탭·연도 ───────────── */
  function setYear(y) {
    state.year = y;
    applyYearUI();
    renderAll();
    saveState();
  }
  function applyYearUI() {
    document.body.setAttribute('data-year', String(state.year));
    qsa('.year-btn').forEach(function (b) {
      var on = parseInt(b.dataset.year, 10) === state.year;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    qsa('[data-year-label]').forEach(function (el) { el.textContent = state.year + '년'; });
  }

  function setTab(tab, initial) {
    if (['salary', 'health', 'rent'].indexOf(tab) === -1) tab = 'salary';
    state.tab = tab;
    qsa('.panel').forEach(function (p) { p.hidden = p.dataset.panel !== tab; });
    qsa('.tab').forEach(function (a) {
      var on = a.dataset.tab === tab;
      a.classList.toggle('is-active', on);
      a.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.title = TITLES[tab];
    if (!initial) window.scrollTo(0, 0);
    if (window.location.hash !== '#' + tab) {
      try { history.replaceState(null, '', '#' + tab); } catch (e) { window.location.hash = tab; }
    }
  }

  /* ───────────── 입력 동기화 ───────────── */
  function syncInputs() {
    // 연봉
    putVal('salary-amount', state.salary.amount);
    putVal('salary-meal', state.salary.meal);
    $('salary-sme').checked = !!state.salary.sme;
    $('salary-emp-alt').checked = !!state.salary.empAlt;
    $('salary-sme-type').hidden = !state.salary.sme;
    qsa('[data-salary-mode]').forEach(function (b) { b.classList.toggle('is-active', b.dataset.salaryMode === state.salary.mode); });
    qsa('[data-sme-type]').forEach(function (b) { b.classList.toggle('is-active', b.dataset.smeType === state.salary.smeType); });
    updateSalaryModeUI();

    // 연말정산
    ['credit', 'debit', 'market', 'transit', 'culture', 'monthlyRent', 'pension', 'irp'].forEach(function (k) {
      var idMap = { credit: 'ye-credit', debit: 'ye-debit', market: 'ye-market', transit: 'ye-transit', culture: 'ye-culture', monthlyRent: 'ye-rent', pension: 'ye-pension', irp: 'ye-irp' };
      putVal(idMap[k], state.ye[k]);
    });
    $('ye-rent-eligible').checked = !!state.ye.rentEligible;
    $('ye-youth').checked = !!state.ye.youth;
    setText('ye-kids-val', state.ye.kids + '명');

    // 피부양자
    putVal('health-wage', state.health.wage);
    putVal('health-biz', state.health.biz);
    putVal('health-finance', state.health.finance);
    putVal('health-pension', state.health.pension);
    putVal('health-taxbase', state.health.taxBase);
    putVal('health-revenue', state.health.revenue);
    $('health-registered').checked = !!state.health.registered;
    $('health-rental').checked = !!state.health.rental;
    $('health-property').checked = !!state.health.hasProperty;
    $('health-taxbase-field').hidden = !state.health.hasProperty;

    // 전월세
    $('rent-baserate').value = String(state.rent.baseRate);
    putVal('rent-cur-dep', state.rent.curDep);
    putVal('rent-cur-rent', state.rent.curRent);
    putVal('rent-new-dep', state.rent.newDep);
    putVal('rent-new-rent', state.rent.newRent);
    qsa('[data-rent-mode]').forEach(function (b) {
      var on = b.dataset.rentMode === state.rent.mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $('rent-convert').hidden = state.rent.mode !== 'convert';
    $('rent-compare').hidden = state.rent.mode !== 'compare';

    // 전세대출 vs 월세
    putVal('cmp-jeonse', state.cmp.jeonse);
    putVal('cmp-loan', state.cmp.loan);
    $('cmp-rate').value = String(state.cmp.loanRate);
    putVal('cmp-mdep', state.cmp.monthlyDeposit);
    putVal('cmp-mrent', state.cmp.monthlyRent);
    putVal('cmp-salary', state.cmp.totalSalary);
    $('cmp-eligible').checked = !!state.cmp.rentEligible;
    $('cmp-youth').checked = !!state.cmp.youth;
  }

  function updateSalaryModeUI() {
    var monthly = state.salary.mode === 'monthly';
    setText('salary-amount-label', monthly ? '세전 월급' : '세전 연봉');
    var addBtns = qsa('[data-salary-add]');
    var labels = monthly ? ['+10만', '+50만', '+100만'] : ['+100만', '+500만', '+1,000만'];
    var values = monthly ? ['10', '50', '100'] : ['100', '500', '1000'];
    addBtns.forEach(function (b, i) {
      if (labels[i]) b.textContent = labels[i];
      if (values[i]) b.dataset.salaryAdd = values[i];
    });
    qsa('.quick-presets').forEach(function (el) { el.hidden = monthly; });
  }

  /* ───────────── 이벤트 바인딩 ───────────── */
  function bindAll() {
    // 년도
    qsa('.year-btn').forEach(function (b) {
      b.addEventListener('click', function () { setYear(parseInt(b.dataset.year, 10)); });
    });

    // 탭
    qsa('.tab').forEach(function (a) {
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        var t = a.dataset.tab;
        if (window.location.hash !== '#' + t) window.location.hash = t;
        else setTab(t);
      });
    });
    window.addEventListener('hashchange', function () {
      var t = (window.location.hash || '#salary').slice(1);
      if (['salary', 'health', 'rent'].indexOf(t) !== -1) setTab(t);
    });

    /* ── 연봉 ── */
    bindAmountField('salary-amount', function (v) {
      state.salary.amount = v; renderSalary(); renderYearEnd(); saveState();
    });
    qsa('[data-salary-mode]').forEach(function (b) {
      b.addEventListener('click', function () {
        var mode = b.dataset.salaryMode;
        if (mode === state.salary.mode) return;
        if (mode === 'monthly') state.salary.amount = Math.round(state.salary.amount / 12);
        else state.salary.amount = state.salary.amount * 12;
        state.salary.mode = mode;
        qsa('[data-salary-mode]').forEach(function (x) { x.classList.toggle('is-active', x === b); });
        updateSalaryModeUI();
        putVal('salary-amount', state.salary.amount);
        renderSalary(); renderYearEnd(); saveState();
      });
    });
    qsa('[data-salary-add]').forEach(function (b) {
      b.addEventListener('click', function () {
        var add = parseInt(b.dataset.salaryAdd, 10) || 0;
        state.salary.amount = Math.max(0, state.salary.amount + add);
        putVal('salary-amount', state.salary.amount);
        renderSalary(); renderYearEnd(); saveState();
      });
    });
    qsa('[data-salary-preset]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.salary.amount = parseInt(b.dataset.salaryPreset, 10) || 0;
        state.salary.mode = 'annual';
        qsa('[data-salary-mode]').forEach(function (x) { x.classList.toggle('is-active', x.dataset.salaryMode === 'annual'); });
        updateSalaryModeUI();
        putVal('salary-amount', state.salary.amount);
        renderSalary(); renderYearEnd(); saveState();
      });
    });
    bindAmountField('salary-meal', function (v) {
      state.salary.meal = v; renderSalary(); renderYearEnd(); saveState();
    });
    qsa('[data-meal-set]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.salary.meal = parseInt(b.dataset.mealSet, 10) || 0;
        putVal('salary-meal', state.salary.meal);
        renderSalary(); renderYearEnd(); saveState();
      });
    });
    qsa('[data-step="dependents"]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.salary.dependents = clampInt(state.salary.dependents + parseInt(b.dataset.delta, 10), 0, 10);
        renderSalary(); saveState();
      });
    });
    $('salary-sme').addEventListener('change', function () {
      state.salary.sme = $('salary-sme').checked;
      $('salary-sme-type').hidden = !state.salary.sme;
      renderSalary(); renderYearEnd(); saveState();
    });
    qsa('[data-sme-type]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.salary.smeType = b.dataset.smeType;
        qsa('[data-sme-type]').forEach(function (x) { x.classList.toggle('is-active', x === b); });
        renderSalary(); renderYearEnd(); saveState();
      });
    });
    $('salary-emp-alt').addEventListener('change', function () {
      state.salary.empAlt = $('salary-emp-alt').checked;
      renderSalary(); saveState();
    });

    /* ── 연말정산 ── */
    [['ye-credit', 'credit'], ['ye-debit', 'debit'], ['ye-market', 'market'], ['ye-transit', 'transit'], ['ye-culture', 'culture'], ['ye-rent', 'monthlyRent'], ['ye-pension', 'pension'], ['ye-irp', 'irp']].forEach(function (pair) {
      bindAmountField(pair[0], function (v) {
        state.ye[pair[1]] = v; renderYearEnd(); saveState();
      });
    });
    qsa('[data-rent-set]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.ye.monthlyRent = parseInt(b.dataset.rentSet, 10) || 0;
        putVal('ye-rent', state.ye.monthlyRent);
        renderYearEnd(); saveState();
      });
    });
    qsa('[data-step="kids"]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.ye.kids = clampInt(state.ye.kids + parseInt(b.dataset.delta, 10), 0, 5);
        setText('ye-kids-val', state.ye.kids + '명');
        renderYearEnd(); saveState();
      });
    });
    $('ye-rent-eligible').addEventListener('change', function () {
      state.ye.rentEligible = $('ye-rent-eligible').checked; renderYearEnd(); saveState();
    });
    $('ye-youth').addEventListener('change', function () {
      state.ye.youth = $('ye-youth').checked; renderYearEnd(); saveState();
    });
    qsa('[data-pension-fill]').forEach(function (b) {
      b.addEventListener('click', function () {
        var mode = b.dataset.pensionFill;
        if (mode === 'max') { state.ye.pension = 600; state.ye.irp = 300; }
        else if (mode === '600') { state.ye.pension = 600; }
        else { state.ye.pension = 0; state.ye.irp = 0; }
        putVal('ye-pension', state.ye.pension);
        putVal('ye-irp', state.ye.irp);
        renderYearEnd(); saveState();
      });
    });

    /* ── 피부양자 ── */
    [['health-wage', 'wage'], ['health-biz', 'biz'], ['health-finance', 'finance'], ['health-pension', 'pension'], ['health-taxbase', 'taxBase'], ['health-revenue', 'revenue']].forEach(function (pair) {
      bindAmountField(pair[0], function (v) {
        state.health[pair[1]] = v; renderHealth(); saveState();
      });
    });
    $('health-registered').addEventListener('change', function () {
      state.health.registered = $('health-registered').checked; renderHealth(); saveState();
    });
    $('health-rental').addEventListener('change', function () {
      state.health.rental = $('health-rental').checked; renderHealth(); saveState();
    });
    $('health-property').addEventListener('change', function () {
      state.health.hasProperty = $('health-property').checked;
      $('health-taxbase-field').hidden = !state.health.hasProperty;
      renderHealth(); saveState();
    });

    /* ── 전월세 전환 ── */
    qsa('[data-rent-mode]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.rent.mode = b.dataset.rentMode;
        qsa('[data-rent-mode]').forEach(function (x) {
          var on = x === b;
          x.classList.toggle('is-active', on);
          x.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        $('rent-convert').hidden = state.rent.mode !== 'convert';
        $('rent-compare').hidden = state.rent.mode !== 'compare';
        saveState();
      });
    });
    bindDecimalField('rent-baserate', function (v) {
      state.rent.baseRate = v; renderRentConvert(); saveState();
    });
    qsa('[data-baserate-set]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.rent.baseRate = parseFloat(b.dataset.baserateSet) || 0;
        $('rent-baserate').value = String(state.rent.baseRate);
        renderRentConvert(); saveState();
      });
    });
    [['rent-cur-dep', 'curDep'], ['rent-cur-rent', 'curRent'], ['rent-new-dep', 'newDep'], ['rent-new-rent', 'newRent']].forEach(function (pair) {
      bindAmountField(pair[0], function (v) {
        state.rent[pair[1]] = v; renderRentConvert(); saveState();
      });
    });
    qsa('[data-curdep-set]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.rent.curDep = parseInt(b.dataset.curdepSet, 10) || 0;
        putVal('rent-cur-dep', state.rent.curDep); renderRentConvert(); saveState();
      });
    });
    qsa('[data-current-set]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.rent.curRent = parseInt(b.dataset.currentSet, 10) || 0;
        putVal('rent-cur-rent', state.rent.curRent); renderRentConvert(); saveState();
      });
    });
    qsa('[data-newdep-add]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.rent.newDep = Math.max(0, state.rent.newDep + (parseInt(b.dataset.newdepAdd, 10) || 0));
        putVal('rent-new-dep', state.rent.newDep); renderRentConvert(); saveState();
      });
    });
    qsa('[data-newrent-add]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.rent.newRent = Math.max(0, state.rent.newRent + (parseInt(b.dataset.newrentAdd, 10) || 0));
        putVal('rent-new-rent', state.rent.newRent); renderRentConvert(); saveState();
      });
    });
    qsa('[data-newrent-set]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.rent.newRent = parseInt(b.dataset.newrentSet, 10) || 0;
        putVal('rent-new-rent', state.rent.newRent); renderRentConvert(); saveState();
      });
    });

    /* ── 전세대출 vs 월세 ── */
    [['cmp-jeonse', 'jeonse'], ['cmp-loan', 'loan'], ['cmp-mdep', 'monthlyDeposit'], ['cmp-mrent', 'monthlyRent'], ['cmp-salary', 'totalSalary']].forEach(function (pair) {
      bindAmountField(pair[0], function (v) {
        state.cmp[pair[1]] = v; renderRentCompare(); saveState();
      });
    });
    bindDecimalField('cmp-rate', function (v) {
      state.cmp.loanRate = v; renderRentCompare(); saveState();
    });
    qsa('[data-jeonse-set]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.cmp.jeonse = parseInt(b.dataset.jeonseSet, 10) || 0;
        putVal('cmp-jeonse', state.cmp.jeonse); renderRentCompare(); saveState();
      });
    });
    qsa('[data-loan-add]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.cmp.loan = Math.max(0, state.cmp.loan + (parseInt(b.dataset.loanAdd, 10) || 0));
        putVal('cmp-loan', state.cmp.loan); renderRentCompare(); saveState();
      });
    });
    qsa('[data-loan-full]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.cmp.loan = state.cmp.jeonse;
        putVal('cmp-loan', state.cmp.loan); renderRentCompare(); saveState();
      });
    });
    qsa('[data-rate-set]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.cmp.loanRate = parseFloat(b.dataset.rateSet) || 0;
        $('cmp-rate').value = String(state.cmp.loanRate);
        renderRentCompare(); saveState();
      });
    });
    qsa('[data-mrent-set]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.cmp.monthlyRent = parseInt(b.dataset.mrentSet, 10) || 0;
        putVal('cmp-mrent', state.cmp.monthlyRent); renderRentCompare(); saveState();
      });
    });
    $('cmp-eligible').addEventListener('change', function () {
      state.cmp.rentEligible = $('cmp-eligible').checked; renderRentCompare(); saveState();
    });
    $('cmp-youth').addEventListener('change', function () {
      state.cmp.youth = $('cmp-youth').checked; renderRentCompare(); saveState();
    });
    $('cmp-load-salary').addEventListener('click', function () {
      var res = E.calcSalary(salaryInput(), state.year);
      var grossMan = Math.round(res.annualGrossTaxable / 10000);
      state.cmp.totalSalary = grossMan;
      putVal('cmp-salary', state.cmp.totalSalary);
      renderRentCompare(); saveState();
      toast('총급여 ' + fmt(grossMan) + '만원을 불러왔습니다.');
    });

    /* ── 복사·공유 ── */
    $('salary-copy').addEventListener('click', function () { copyText(salarySummary(), '실수령액 요약을 복사했습니다.'); });
    $('salary-share').addEventListener('click', function () { shareLink(TITLES.salary, '연봉 실수령액을 계산해 보세요'); });
    $('ye-copy').addEventListener('click', function () { copyText(yearEndSummary(), '연말정산 요약을 복사했습니다.'); });
    $('ye-share').addEventListener('click', function () { shareLink(TITLES.salary, '연말정산 환급액을 계산해 보세요'); });
    $('health-copy').addEventListener('click', function () { copyText(healthSummary(), '피부양자 판정 결과를 복사했습니다.'); });
    $('health-share').addEventListener('click', function () { shareLink(TITLES.health, '건강보험 피부양자 자격을 확인해 보세요'); });
    $('rent-copy').addEventListener('click', function () { copyText(rentConvertSummary(), '전월세 전환 결과를 복사했습니다.'); });
    $('rent-share').addEventListener('click', function () { shareLink(TITLES.rent, '법정 전월세 전환율을 확인해 보세요'); });
    $('cmp-copy').addEventListener('click', function () { copyText(rentCompareSummary(), '전세대출·월세 비교를 복사했습니다.'); });
    $('cmp-share').addEventListener('click', function () { shareLink(TITLES.rent, '전세대출과 월세를 비교해 보세요'); });
  }

  /* ───────────── 요약 문구 ───────────── */
  function pageUrl() { return window.location.href.split('#')[0]; }

  function salarySummary() {
    var res = last.salary; if (!res) return '';
    var y = state.year;
    var amt = state.salary.mode === 'annual' ? '세전 연봉 ' + fmt(state.salary.amount) + '만원' : '세전 월급 ' + fmt(state.salary.amount) + '만원';
    return '[연봉 실수령액 · ' + y + '년 기준]\n' +
      amt + ' (월 ' + wonTxt(Math.round(res.monthlyPay)) + ')\n' +
      '월 실수령액 ' + wonTxt(res.monthly.net) + ' / 연 ' + wonTxt(res.annualNet) + '\n' +
      '공제: 국민연금 ' + wonTxt(res.monthly.pension) + ' · 건강보험 ' + wonTxt(res.monthly.health) + ' · 장기요양 ' + wonTxt(res.monthly.ltc) + ' · 고용보험 ' + wonTxt(res.monthly.employment) + ' · 소득세 ' + wonTxt(res.monthly.incomeTax) + ' · 지방소득세 ' + wonTxt(res.monthly.localTax) + '\n' +
      '※ 모의 계산 · 올인원 머니 계산기 ' + pageUrl() + '#salary';
  }
  function yearEndSummary() {
    var res = last.ye; if (!res) return '';
    return '[연말정산 환급 시뮬레이션 · ' + state.year + '년 기준]\n' +
      '예상 절세 효과 ' + wonTxt(res.totalSaving) + ' (지방세 포함)\n' +
      '카드 소득공제 ' + wonTxt(res.card.deduction) + ' → 절세 ' + wonTxt(res.cardSaving) + '\n' +
      '월세 세액공제 ' + wonTxt(res.rent.credit) + ' → 절세 ' + wonTxt(res.rentSaving) + '\n' +
      '연금저축·IRP 세액공제 ' + wonTxt(res.pension.credit) + ' → 절세 ' + wonTxt(res.pensionSaving) + '\n' +
      '반영 후 결정세액 ' + wonTxt(res.newTotal.total) + ' / 반영 후 월 실수령 ' + wonTxt(res.afterMonthlyNet) + '\n' +
      '※ 모의 계산 · 올인원 머니 계산기 ' + pageUrl() + '#salary';
  }
  function healthSummary() {
    var res = last.health; if (!res) return '';
    var out = '[건강보험 피부양자 판정 · ' + state.year + '년 기준]\n' +
      '판정: ' + (res.eligible ? '피부양자 유지 가능' : '피부양자 탈락') + '\n' +
      '합산소득 ' + wonTxt(res.incomeSum) + '\n';
    res.checks.forEach(function (c) { out += '· ' + c.label + ': ' + (c.ok ? '통과' : '탈락') + ' (' + c.detail + ')\n'; });
    if (!res.eligible) out += '탈락 시 지역가입자 예상 보험료: 월 ' + wonTxt(res.local.total) + ' (연 ' + wonTxt(res.local.annual) + ')\n';
    if (res.extraPremium.applies) out += '직장가입자 부업 추가 건보료: 월 ' + wonTxt(res.extraPremium.total) + '\n';
    if (res.sideTax.hasSide) out += '부업 예상 추가 종합소득세(지방세 포함): ' + wonTxt(res.sideTax.addTotal) + ' · 3.3% 기납부 ' + wonTxt(res.sideTax.withheld) + '\n';
    out += '※ 모의 계산 · 올인원 머니 계산기 ' + pageUrl() + '#health';
    return out;
  }
  function rentConvertSummary() {
    var res = last.rent; if (!res) return '';
    var out = '[전월세 전환율 계산 · ' + state.year + '년 기준]\n' +
      '기준금리 ' + res.baseRate.toFixed(2) + '% → 법정 상한 ' + res.cap.toFixed(2) + '%\n';
    if (res.impliedRate !== null) {
      out += '제시 전환율 ' + res.impliedRate.toFixed(2) + '% → ' + (res.over ? '법정 상한 초과' : '법정 상한 이내') + '\n';
      if (res.direction === 'toRent') out += '법정 상한 기준 월세 ' + wonTxt(res.legalMonthly) + ' · 초과 월세 ' + wonTxt(res.excessMonthly) + '\n';
      else out += '법정 상한 기준 보증금 ' + wonTxt(res.legalDeposit) + ' · 초과 보증금 ' + wonTxt(res.excessDeposit) + '\n';
    }
    out += '보증금 변화 ' + signedWon(res.depositDelta) + ' · 월세 변화 ' + signedWon(res.rentDelta) + '\n';
    out += '※ 모의 계산 · 올인원 머니 계산기 ' + pageUrl() + '#rent';
    return out;
  }
  function rentCompareSummary() {
    var res = last.cmp; if (!res) return '';
    return '[전세대출 vs 월세 · ' + state.year + '년 기준]\n' +
      '전세대출 월 이자 ' + wonTxt(res.monthlyInterest) + ' / 월세 ' + wonTxt(res.monthlyRent) + '\n' +
      '월세 세액공제(월 환산) −' + wonTxt(res.creditMonthly) + ' → 월세 실부담 ' + wonTxt(res.monthlyRentNet) + '\n' +
      '판정: ' + (res.cheaper === 'rent' ? '월세가 유리' : res.cheaper === 'jeonse' ? '전세대출이 유리' : '비슷') + ' (월 차이 ' + wonTxt(Math.abs(res.monthlyDiff)) + ')\n' +
      '※ 모의 계산 · 올인원 머니 계산기 ' + pageUrl() + '#rent';
  }

  /* ───────────── 참고 글·광고 슬롯 ───────────── */
  function fillRefs() {
    qsa('[data-refs]').forEach(function (ul) {
      var key = ul.dataset.refs;
      var list = (D.ARTICLE_LIST && D.ARTICLE_LIST[key]) || [];
      ul.innerHTML = list.map(function (a) {
        return '<li><a href="' + a.url + '" target="_blank" rel="noopener noreferrer">' + a.title + '<span>' + a.url + '</span></a></li>';
      }).join('');
    });
  }

  function initAds() {
    var slots = qsa('.ad-slot');
    var hasAdsense = !!(CFG.adsenseClient && CFG.adSlots);
    if (hasAdsense) {
      var any = slots.some(function (s) { return !!(CFG.adSlots[s.dataset.adSlot]); });
      if (any) {
        var sc = document.createElement('script');
        sc.async = true;
        sc.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(CFG.adsenseClient);
        sc.crossOrigin = 'anonymous';
        document.head.appendChild(sc);
        slots.forEach(function (s) {
          var slot = CFG.adSlots[s.dataset.adSlot];
          if (!slot) return;
          s.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + CFG.adsenseClient + '" data-ad-slot="' + slot + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
          try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* ignore */ }
        });
      }
    } else if (CFG.showAdPlaceholders) {
      slots.forEach(function (s) {
        s.classList.add('is-placeholder');
        s.textContent = '광고·제휴 배너 자리';
      });
    }
  }

  /* ───────────── 초기화 ───────────── */
  function init() {
    loadState();
    fillRefs();
    bindAll();
    initAds();
    applyYearUI();
    syncInputs();
    var tab = (window.location.hash || '#salary').slice(1);
    if (['salary', 'health', 'rent'].indexOf(tab) === -1) tab = 'salary';
    setTab(tab, true);
    renderAll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
