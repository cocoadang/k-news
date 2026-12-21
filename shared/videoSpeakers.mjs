import { INVESTING_CHANNELS } from '../server/wallstreet/programmes.mjs';

// Multi-host shows require a named speaker. A show cannot inherit a guest's opinion.
export const videoSpeakers = [
  ...INVESTING_CHANNELS.map(c => ({ ...c, programme: c.id, speaker: ({
    hsacademy: '이효석', economyreader: '김광석', kpunch: '박종훈', jeoningu: '전인구',
  })[c.id] ?? c.name })),
  { id: 'bullbear', name: '홍장원', speaker: '홍장원', nameEn: 'Hong Jang-won', programme: 'bullbear' },
  { id: 'park-myeongseok', name: '박명석', speaker: '박명석', nameEn: 'Park Myeong-seok', programme: 'wallstreet', requireName: true },
  { id: 'yeo-doeun', name: '여도은', speaker: '여도은', nameEn: 'Yeo Do-eun', programme: 'wallstreet', requireName: true },
  { id: 'park-sanghyuk', name: '박상혁', speaker: '박상혁', nameEn: 'Park Sang-hyuk', programme: 'crypto', requireName: true },
  { id: 'choi-yunyoung', name: '최윤영', speaker: '최윤영', nameEn: 'Choi Yun-young', programme: 'crypto', requireName: true },
];
