/* 올인원 머니 계산기 — 기준 데이터 (2026-12-18 확인)
   모든 금액 단위는 '원'이며, 재산등급표만 '만원' 단위입니다. */
(function (global) {
  'use strict';

  // 소득세법 제55조 종합소득 기본세율 (2026·2027년 동일)
  var BRACKETS = [
    { limit: 14000000, rate: 0.06, deduction: 0 },
    { limit: 50000000, rate: 0.15, deduction: 1260000 },
    { limit: 88000000, rate: 0.24, deduction: 5760000 },
    { limit: 150000000, rate: 0.35, deduction: 15440000 },
    { limit: 300000000, rate: 0.38, deduction: 19940000 },
    { limit: 500000000, rate: 0.40, deduction: 25940000 },
    { limit: 1000000000, rate: 0.42, deduction: 35940000 },
    { limit: Infinity, rate: 0.45, deduction: 65940000 }
  ];

  var YEARS = {
    2026: {
      label: '2026년',
      // 4대보험 (근로자 부담)
      pensionEmployee: 0.0475,      // 국민연금 9.5%의 절반
      pensionCap: 6590000,          // 기준소득월액 상한 (2026.7~2027.6)
      pensionFloor: 410000,         // 기준소득월액 하한
      healthRate: 0.0719,           // 건강보험 7.19% (근로자 3.595%)
      ltcIncomeRate: 0.009448,      // 장기요양 0.9448% (건강보험료의 13.14%)
      employmentEmployee: 0.009,    // 고용보험(실업급여) 1.8%의 절반
      mealExempt: 200000,           // 비과세 식대 월 20만원
      // 연말정산 — 신용카드 등 소득공제
      card: {
        credit: 0.15, debit: 0.30, market: 0.40, transit: 0.40, culture: 0.30,
        transitEnabled: true,       // 대중교통 40% 우대 (2026년 사용분까지)
        cultureAll: false,          // 문화체육 30%는 총급여 7,000만원 이하만
        addlCapLow: 3000000,        // 추가공제 한도 (총급여 7,000만원 이하)
        addlCapHigh: 2000000        // 추가공제 한도 (총급여 7,000만원 초과)
      },
      rentCredit: { limit: 10000000, youthBoost: false },   // 월세 세액공제 한도 연 1,000만원
      pensionCredit: { youthIrpBoost: false },
      health: { pointValue: 211.5, minPremium: 20160, maxPremium: 4591740 },
      baseRate: 3.25                // 한국은행 기준금리 (2026-11-26 이후)
    },
    2027: {
      label: '2027년',
      pensionEmployee: 0.05,        // 국민연금 10.0%의 절반 (연금개혁 일정)
      pensionCap: 6590000,
      pensionFloor: 410000,
      healthRate: 0.0719,           // 건강보험 7.19% 동결 (2026-09-08 의결)
      ltcIncomeRate: 0.009994,      // 장기요양 0.9994% (건강보험료의 13.90%) — 의결·입법예고, 공포 전
      employmentEmployee: 0.009,    // 고용보험 1.8% 현행 유지 (2.0% 인상안은 공포 전)
      employmentEmployeeAlt: 0.010, // 2.0% 인상안 반영 시 근로자 1.0%
      mealExempt: 200000,
      card: {
        credit: 0.15, debit: 0.30, market: 0.40, transit: 0.15, culture: 0.30,
        transitEnabled: false,      // 2027년 사용분부터 대중교통 40% 우대 폐지 (2026-12-02 국회 통과)
        cultureAll: true,           // 문화체육 30% 총급여 요건 폐지
        addlCapLow: 2000000,
        addlCapHigh: 1000000
      },
      rentCredit: { limit: 14000000, youthBoost: true },    // 2027.1.1 이후 지급 월세부터 연 1,400만원
      pensionCredit: { youthIrpBoost: true },               // 청년 IRP 15% (2027년 납입분부터)
      health: { pointValue: 211.5, minPremium: 20160, maxPremium: 4591740 },
      baseRate: 3.25                // 한국은행 기준금리 (2026-11-26)
    }
  };

  // 국민건강보험법 시행령 별표4 재산보험료부과점수 (60등급, 재산금액 단위: 만원)
  var PROPERTY_SCORES = [
    [450, 22], [900, 44], [1350, 66], [1800, 97], [2250, 122], [2700, 146],
    [3150, 171], [3600, 195], [4050, 219], [4500, 244], [5020, 268], [5590, 294],
    [6220, 320], [6930, 344], [7710, 365], [8590, 386], [9570, 412], [10700, 439],
    [11900, 465], [13300, 490], [14800, 516], [16400, 535], [18300, 559], [20400, 586],
    [22700, 611], [25300, 637], [28100, 659], [31300, 681], [34900, 706], [38800, 731],
    [43200, 757], [48100, 785], [53600, 812], [59700, 841], [66500, 881], [74000, 921],
    [82400, 961], [91800, 1001], [103000, 1041], [114000, 1091], [127000, 1141], [142000, 1191],
    [158000, 1241], [176000, 1291], [196000, 1341], [218000, 1391], [242000, 1451], [270000, 1511],
    [300000, 1571], [330000, 1641], [363000, 1711], [399300, 1781], [439230, 1851], [483153, 1921],
    [531468, 1991], [584615, 2061], [643077, 2131], [707385, 2201], [778124, 2271], [Infinity, 2341]
  ];

  // 참고 글 (실제 발행 확인된 티스토리 글만 사용)
  var ARTICLES = {
    salary: [
      { url: 'https://smart-univ-info.tistory.com/17', title: '연금저축·IRP 세액공제 12월 31일 마감 | 900만 원 채우면 최대 148만 5천 원' },
      { url: 'https://smart-univ-info.tistory.com/2', title: '2026 연말정산 미리보기 | 알바·인턴 대학생이 지금 챙길 공제' },
      { url: 'https://smart-univ-info.tistory.com/13', title: '제미나이 대학생 1년 무료 12월 31일 마감 | 조건·인증·자동결제 막는 법' }
    ],
    health: [
      { url: 'https://smart-univ-info.tistory.com/12', title: 'K-패스 시차시간 환급 12월 31일까지' },
      { url: 'https://smart-univ-info.tistory.com/15', title: '청년월세 지원 2027 확정 | 소득기준·나이·주거안정장학금 통합' },
      { url: 'https://smart-univ-info.tistory.com/8', title: '청년미래적금 3차 모집은 언제? 가입조건·기여금 6%·12% 정리' }
    ],
    rent: [
      { url: 'https://smart-univ-info.tistory.com/15', title: '청년월세 지원 2027 확정 | 소득기준·나이·주거안정장학금 통합' },
      { url: 'https://smart-univ-info.tistory.com/17', title: '연금저축·IRP 세액공제 12월 31일 마감 | 900만 원 채우면 최대 148만 5천 원' },
      { url: 'https://smart-univ-info.tistory.com/2', title: '2026 연말정산 미리보기 | 알바·인턴 대학생이 지금 챙길 공제' }
    ]
  };

  var DATA = { BRACKETS: BRACKETS, YEARS: YEARS, PROPERTY_SCORES: PROPERTY_SCORES, ARTICLE_LIST: ARTICLES };

  global.MC_DATA = DATA;
  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
