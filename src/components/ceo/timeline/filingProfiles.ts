export const leopoldProfile = {
  id: 'leopold-aschenbrenner',
  name: ['레오폴드 아셴브레너', 'Leopold Aschenbrenner'],
  company: 'Situational Awareness LP',
  description: [
    '레오폴드 아셴브레너가 설립한 투자운용사로, 인공지능 분야에 투자합니다.',
    'Founded by Leopold Aschenbrenner, the investment firm focuses on artificial intelligence.',
  ],
} as const;

export const portfolioIdByPerson: Readonly<Partial<Record<string, string>>> = {
  'stanley-druckenmiller': 'duquesne',
  [leopoldProfile.id]: 'situational-awareness',
  'bill-ackman': 'pershing-square',
  'ray-dalio': 'bridgewater',
};
