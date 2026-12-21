import { marketCapLeaders } from './marketCapLeaders';
import type { CeoDataset } from '../src/ceo/types';

type CompanyId = keyof typeof marketCapLeaders;
type Founder = { id: string; ko: string; en: string };
type Company = { id: CompanyId; name: string; ko: string; year: string };
type Profile = Founder & { companies: Company[] };

// The news archive starts in 2020. Founding a company does not imply any
// current executive role. Google, Facebook and Broadcom Corp. use the feed's IDs.
const roster: Record<CompanyId, [string, string, string, Founder[]]> = {
  googl: ['Google', '구글', '1998', [
    { id: 'larry-page', ko: '래리 페이지', en: 'Larry Page' },
    { id: 'sergey-brin', ko: '세르게이 브린', en: 'Sergey Brin' },
  ]],
  amzn: ['Amazon', '아마존', '1994', [
    { id: 'jeff-bezos', ko: '제프 베조스', en: 'Jeff Bezos' },
  ]],
  msft: ['Microsoft', '마이크로소프트', '1975', [
    { id: 'bill-gates', ko: '빌 게이츠', en: 'Bill Gates' },
  ]],
  aapl: ['Apple', '애플', '1976', [
    { id: 'steve-wozniak', ko: '스티브 워즈니악', en: 'Steve Wozniak' },
    { id: 'ronald-wayne', ko: '로널드 웨인', en: 'Ronald Wayne' },
  ]],
  nvda: ['NVIDIA', '엔비디아', '1993', [
    marketCapLeaders.nvda,
    { id: 'chris-malachowsky', ko: '크리스 말라코스키', en: 'Chris Malachowsky' },
    { id: 'curtis-priem', ko: '커티스 프리엠', en: 'Curtis Priem' },
  ]],
  spacex: ['SpaceX', '스페이스X', '2002', [marketCapLeaders.spacex]],
  tsla: ['Tesla', '테슬라', '2003', [
    marketCapLeaders.tsla,
    { id: 'martin-eberhard', ko: '마틴 에버하드', en: 'Martin Eberhard' },
    { id: 'marc-tarpenning', ko: '마크 타페닝', en: 'Marc Tarpenning' },
    { id: 'jb-straubel', ko: 'JB 스트라우벨', en: 'JB Straubel' },
    { id: 'ian-wright', ko: '이언 라이트', en: 'Ian Wright' },
  ]],
  avgo: ['Broadcom', '브로드컴', '1991', [
    { id: 'henry-samueli', ko: '헨리 새뮤얼리', en: 'Henry Samueli' },
    { id: 'henry-nicholas', ko: '헨리 니컬러스', en: 'Henry Nicholas' },
  ]],
  meta: ['Meta', '메타', '2004', [
    marketCapLeaders.meta,
    { id: 'dustin-moskovitz', ko: '더스틴 모스코비츠', en: 'Dustin Moskovitz' },
    { id: 'chris-hughes', ko: '크리스 휴스', en: 'Chris Hughes' },
    { id: 'eduardo-saverin', ko: '에두아르도 세버린', en: 'Eduardo Saverin' },
    { id: 'andrew-mccollum', ko: '앤드루 매컬럼', en: 'Andrew McCollum' },
  ]],
  ant: ['Anthropic', '앤트로픽', '2021', [
    marketCapLeaders.ant,
    { id: 'daniela-amodei', ko: '다니엘라 아모데이', en: 'Daniela Amodei' },
    { id: 'jack-clark', ko: '잭 클라크', en: 'Jack Clark' },
    { id: 'jared-kaplan', ko: '재러드 캐플런', en: 'Jared Kaplan' },
    { id: 'chris-olah', ko: '크리스 올라', en: 'Chris Olah' },
    { id: 'sam-mccandlish', ko: '샘 맥캔들리시', en: 'Sam McCandlish' },
    { id: 'tom-brown', ko: '톰 브라운', en: 'Tom Brown' },
  ]],
};

// Keep the source archive intact. Only the active roster is used for the
// public profiles, historical statements and new headline attribution.
const excludedFounders = new Set([
  'steve-wozniak', 'ronald-wayne',
  'chris-malachowsky', 'curtis-priem',
  'martin-eberhard', 'marc-tarpenning', 'jb-straubel', 'ian-wright',
  'henry-samueli', 'henry-nicholas',
  'dustin-moskovitz', 'chris-hughes', 'eduardo-saverin', 'andrew-mccollum',
  'daniela-amodei', 'jack-clark', 'jared-kaplan', 'chris-olah', 'sam-mccandlish', 'tom-brown',
]);

export const marketCapFounders = new Map<string, Profile>();
for (const id of Object.keys(roster) as CompanyId[]) {
  const [name, ko, year, people] = roster[id];
  for (const person of people) {
    if (excludedFounders.has(person.id)) continue;
    const profile = marketCapFounders.get(person.id) ?? { ...person, companies: [] };
    profile.companies.push({ id, name, ko, year });
    marketCapFounders.set(person.id, profile);
  }
}

// A cached response may still include the previous roster.
export function filterFounderProfiles(dataset: CeoDataset): CeoDataset {
  const visible = ({ personId }: { personId: string }) => !excludedFounders.has(personId);
  return {
    ...dataset,
    persons: dataset.persons.filter(visible),
    roles: dataset.roles.filter(visible),
    statements: dataset.statements.filter(visible),
  };
}

export function founderLabel(id: string, lang: 'ko' | 'en') {
  const profile = marketCapFounders.get(id);
  if (!profile) return;
  const names = profile.companies.map(c => lang === 'ko' ? c.ko : c.name);
  return names.join(' · ') + (lang === 'ko' ? ' 창업자' : ' founder');
}
