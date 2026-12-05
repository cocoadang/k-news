export const filingOnlyProfiles = [
  {
    id: 'leopold-aschenbrenner',
    name: ['레오폴드 아셴브레너', 'Leopold Aschenbrenner'],
    company: 'Situational Awareness LP',
    description: [
      '레오폴드 아셴브레너가 설립한 투자운용사로, 인공지능 분야에 투자합니다.',
      'Founded by Leopold Aschenbrenner, the investment firm focuses on artificial intelligence.',
    ],
  },
  {
    id: 'warren-buffett',
    name: ['워런 버핏', 'Warren Buffett'],
    company: 'Berkshire Hathaway',
    description: [
      '버크셔 해서웨이는 보험·철도·에너지 등 여러 사업을 운영하고 상장사 지분을 보유한 지주회사입니다.',
      'Berkshire Hathaway is a holding company with insurance, rail and energy businesses and equity investments.',
    ],
  },
] as const;

export const portfolioIdByPerson: Readonly<Partial<Record<string, string>>> = {
  'stanley-druckenmiller': 'duquesne',
  'leopold-aschenbrenner': 'situational-awareness',
  'warren-buffett': 'berkshire',
  'bill-ackman': 'pershing-square',
  'ray-dalio': 'bridgewater',
};
