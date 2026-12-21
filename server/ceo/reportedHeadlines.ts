/**
 * 공식 원문을 보완하는 '언론 보도' 자료. K-news가 이미 수집한 기사에서 CEO 발언을 보도한 부분만 고릅니다.
 * - 수집 기사는 헤드라인과 짧은 요약(snippet)만 저장하고 본문은 저장하지 않습니다. 그래서
 *   (1) 헤드라인에 'CEO가 말했다'가 명시된 경우, (2) 요약문 안에 CEO 이름과 따옴표 인용이 함께 있는 경우만 씁니다.
 * - 직접 인용(공식 원문)이 아닙니다. kind='reported_headline' | 'reported_excerpt'로 구분해 화면에 표시합니다.
 * - 모델 호출·외부 요청·DB 쓰기 없음. 조회 응답을 만들 때 계산만 합니다.
 * - 같은 헤드라인이 여러 매체에 실리면 하나로 묶고 가장 이른 보도일을 씁니다.
 */
import crypto from 'node:crypto';
import { marketCapLeaders } from '../../shared/marketCapLeaders';
import { marketCapFounders } from '../../shared/marketCapFounders';

export interface HeadlineEvent {
  id?: string;
  sourceTier?: string;
  primarySource?: { name?: string; url?: string; title?: string; publishedAt?: string; snippet?: string };
}

const VERBS = '(?:says|said|confirms|hints|warns|predicts|expects|tells|told|claims|admits|reveals|calls|sees|touts|insists|vows|urges|argues)';
const KO_VERBS = '(?:말했|밝혔|밝혀|강조|언급|예고|전망|자신|경고|발언|답했|"|“|‘)';

interface Speaker { personId: string; names: string; koNames: string; company: (text: string) => string | null; since?: string; founder?: boolean }

const leaders = new Set(Object.values(marketCapLeaders).map(p => p.id));
const ambiguousNames = new Set(['ian-wright', 'jack-clark', 'tom-brown', 'chris-hughes', 'henry-nicholas', 'jared-kaplan']);
const founderSpeakers: Speaker[] = [...marketCapFounders.values()].filter(p => !leaders.has(p.id)).map(person => {
  const company = person.companies[0];
  const context = new RegExp([company.name, company.ko, ...(company.id === 'meta' ? ['Facebook', '페이스북'] : [])].join('|'), 'i');
  return {
    personId: person.id, founder: true, since: company.year > '2020' ? company.year + '-01-01' : '2020-01-01',
    names: person.en.replaceAll(' ', '\\s+'), koNames: person.ko.replaceAll(' ', '\\s*'),
    company: text => ambiguousNames.has(person.id) && !context.test(text) ? null : company.id,
  };
});

const TESLA = /\b(?:Tesla|Optimus|Cybercab|Robotaxi|FSD|Full Self-Driving|Megapacks?|Cybertruck)\b|테슬라|로보택시|옵티머스/i;
const SPACEX = /\b(?:SpaceX|Starship|Starlink|Starshield|xAI|Grok)\b|스페이스X|스타링크|스타십/i;

export const SPEAKERS: Speaker[] = [
  { personId: 'elon-musk', names: '(?:Elon\\s+)?Musk', koNames: '(?:일론\\s*)?머스크', company: t => (TESLA.test(t) ? 'tsla' : SPACEX.test(t) ? 'spacex' : null) },
  { personId: 'jensen-huang', names: '(?:Jensen\\s+)?Huang', koNames: '젠슨\\s*황', company: t => (/\bNvidia\b|엔비디아|\bJensen\b|젠슨/i.test(t) ? 'nvda' : null) },
  { personId: 'satya-nadella', names: '(?:Satya\\s+)?Nadella', koNames: '(?:사티아\\s*)?나델라', company: () => 'msft' },
  { personId: 'sundar-pichai', names: '(?:Sundar\\s+)?Pichai', koNames: '(?:순다르\\s*)?피차이', company: () => 'googl' },
  { personId: marketCapLeaders.aapl.id, names: '(?:John\\s+)?Ternus', koNames: '(?:존\\s*)?터너스', since: '2026-09-01',
    company: t => /\b(?:Apple|iPhone|John Ternus)\b|애플|존\s*터너스/i.test(t) ? 'aapl' : null },
  { personId: marketCapLeaders.amzn.id, names: '(?:Andy\\s+)?Jassy', koNames: '앤디\\s*(?:재시|제시)',
    company: t => /\b(?:Amazon|AWS|Andy Jassy)\b|아마존|앤디\s*[재제]시/i.test(t) ? 'amzn' : null },
  { personId: marketCapLeaders.avgo.id, names: 'Hock\\s+(?:E\\.?\\s+)?Tan', koNames: '혹\\s*탄', company: () => 'avgo' },
  { personId: marketCapLeaders.meta.id, names: '(?:Mark\\s+)?Zuckerberg', koNames: '(?:마크\\s*)?저커버그',
    company: t => /\b(?:Meta|Facebook|Mark Zuckerberg)\b|메타|페이스북|마크\s*저커버그/i.test(t) ? 'meta' : null },
  { personId: marketCapLeaders.ant.id, names: 'Dario\\s+Amodei', koNames: '다리오\\s*아모데이', company: () => 'anthropic' },
  ...founderSpeakers,
];

const attribution = (sp: Speaker) => new RegExp(
  `\\b${sp.names}\\s+${VERBS}\\b|\\b${sp.names}:\\s|\\b(?:says|said)(?:\\s+CEO)?\\s+${sp.names}\\b|\\bas\\s+${sp.names}\\s+${VERBS}\\b|${sp.koNames}[^.]{0,12}${KO_VERBS}`, 'i');
// "After Musk said ..."처럼 다른 사람의 반응을 다룬 기사는 제외
const REACTION = new RegExp(String.raw`\b(?:after|when|since)\s+(?:${SPEAKERS.map(sp => sp.names).join('|')})\s+(?:said|says)\b`, 'i');
const BLOCKED_TIERS = new Set(['blocked', 'spam']);
const matchers = SPEAKERS.map(speaker => ({ speaker, says: attribution(speaker) }));

// Verified publisher URLs for Google News feed links that readers could not open.
const publisherArticles = new Map([
  [
    'https://news.google.com/rss/articles/CBMilAFBVV95cUxQVEtTSzFFV2NCM2hUWkhIWFRRNEFINXAwTGpaQnRDQlhXMXpSelRTempZNjBqWW9ISUVxNzRVNVhJdFVyaHlzVDVYX29ObTFvdUs0RlY2ZFFSalpmWkU1X2hOX0VfLVlvQ25iQ1Vtb09Mb21HZjdXa3hEcFd3ZDJiUExlZXJxbXg3Zm9VVFQxZHpIQTlv',
    { name: 'TIKR', url: 'https://www.tikr.com/blog/musk-sees-little-hope-for-junk-rated-ai-builders-spacex-wins-from-nscales-pause' },
  ],
]);

/** "Title - Outlet" 꼬리를 떼고 공백을 정리 */
export function cleanHeadline(title: string): string {
  return String(title || '').replace(/\s+[-–—]\s+[^-–—]{2,60}$/, '').replace(/\s+/g, ' ').trim();
}
const key = (t: string) => cleanHeadline(t).toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9가-힣' ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** 요약문에서 화자 이름 근처(앞뒤 120자)의 따옴표 인용 하나 */
function snippetQuote(snippet: string, title: string, sp: Speaker): string | null {
  const s = String(snippet || '').replace(/\s+/g, ' ').trim();
  if (!s || key(s).startsWith(key(title))) return null; // 헤드라인만 반복된 요약은 본문 정보가 아님
  const name = new RegExp(`\\b${sp.names}\\b|${sp.koNames}`, 'i');
  const m = name.exec(s);
  if (!m) return null;
  const window = s.slice(Math.max(0, m.index - 120), m.index + 240);
  const q = /[“"]([^”"]{25,300})[”"]/.exec(window);
  return q ? q[1].trim() : null;
}

export function reportedCeoStatements(events: HeadlineEvent[], { limitPerScope = 40 } = {}) {
  type G = { personId: string; companyId: string; kind: 'reported_headline' | 'reported_excerpt'; text: string; context?: string; date: string; sources: { name: string; url: string; publishedAt: string }[] };
  const groups = new Map<string, G>();
  for (const e of events || []) {
    const ps = e.primarySource;
    const title = cleanHeadline(ps?.title || '');
    const at = ps?.publishedAt && !Number.isNaN(Date.parse(ps.publishedAt)) ? new Date(ps.publishedAt).toISOString() : null;
    if (!title || !at || !ps?.url || BLOCKED_TIERS.has(String(e.sourceTier || ''))) continue;
    for (const {speaker: sp, says} of matchers) {
      if (sp.since && at.slice(0, 10) < sp.since) continue;
      const companyId = sp.company(`${title} ${ps.snippet || ''}`);
      if (!companyId) continue;
      let kind: G['kind'] | null = null, text = '', context: string | undefined;
      if (says.test(title) && !REACTION.test(title)) { kind = 'reported_headline'; text = title; }
      else if (sp.founder) continue; // A nearby quotation may belong to another speaker.
      else { const q = snippetQuote(ps.snippet || '', title, sp); if (q) { kind = 'reported_excerpt'; text = q; context = title; } }
      if (!kind) continue;
      const k = `${sp.personId}|${companyId}|${key(text)}`;
      const g = groups.get(k) || { personId: sp.personId, companyId, kind, text, context, date: at, sources: [] };
      if (at < g.date) g.date = at;
      const article = publisherArticles.get(ps.url.split(/[?#]/, 1)[0]) ?? { name: String(ps.name || '언론 보도'), url: ps.url };
      if (!g.sources.some(s => s.url === article.url)) g.sources.push({ ...article, publishedAt: at });
      groups.set(k, g);
    }
  }
  // 같은 사건을 매체마다 다르게 쓴 헤드라인 묶기: 같은 CEO·회사, 보도일 2일 이내, 핵심 단어가 충분히 겹치면 한 건.
  type Story = G & { headlines: string[] };
  const stories: Story[] = [];
  for (const g of [...groups.values()].sort((a, b) => a.date.localeCompare(b.date))) {
    const toks = storyTokens(g.text);
    const hit = stories.find(st => st.personId === g.personId && st.companyId === g.companyId &&
      Math.abs(Date.parse(st.date) - Date.parse(g.date)) <= 2 * 86400_000 && similar(storyTokens(st.headlines.join(' ')), toks));
    if (hit) {
      hit.headlines.push(g.text);
      for (const src of g.sources) if (!hit.sources.some(x => x.url === src.url)) hit.sources.push(src);
    } else stories.push({ ...g, sources: [...g.sources], headlines: [g.text] });
  }
  const perScope = new Map<string, number>();
  return stories
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter(g => { const s = g.personId + '|' + g.companyId, n = perScope.get(s) || 0; perScope.set(s, n + 1); return n < limitPerScope; })
    .map(g => {
      const day = new Date(Date.parse(g.date) + 9 * 3600_000).toISOString().slice(0, 10); // 한국시간
      return {
        statementId: 'rh_' + crypto.createHash('sha256').update(`${g.personId}|${g.companyId}|${key(g.text)}`).digest('hex').slice(0, 16),
        personId: g.personId, companyId: g.companyId,
        roleTitleAtTime: leaders.has(g.personId) ? 'CEO' : '창업자', roleStatusAtTime: leaders.has(g.personId) ? 'current' : 'unknown',
        topicId: '기타', kind: g.kind, quoteText: g.text, quoteLanguage: /[가-힣]/.test(g.text) ? 'ko' : 'en',
        ...(g.context ? { context: g.context } : {}),
        sourceType: 'news_report',
        referenceDate: { value: day, basis: 'reported', precision: 'day' },
        evidence: g.sources.slice(0, 5).map(s => ({ url: s.url, sourceName: s.name, articlePublishedAt: s.publishedAt, excerpt: g.text })),
        reportedSourceCount: g.sources.length,
        ...(g.headlines.length > 1 ? { relatedHeadlines: g.headlines.filter(h => h !== g.text).slice(0, 10) } : {}),
        verification: { status: 'not_rechecked' },
        isExample: false,
      };
    });
}

const STOP = new Set(['the','and','for','with','that','this','from','says','said','will','its','his','has','have','are','was','but','not','into','over','after','as','of','to','in','on','at','by','a','an','is','it','be','ceo','elon','musk','jensen','huang','nvidia','nvidia\'s','satya','nadella','sundar','pichai','google','alphabet','microsoft','tesla','spacex','reveals','admits','confirms','hints','warns','claims','calls','tells','told','new','could','would','about','more','than','what','why','how','he','she','they','we','our','their','us','report','reports']);
/** 비교용 핵심 단어: 소문자, 3글자 이상, 흔한 단어·인명·회사명 제외, 영어는 앞 6글자로 어형 차이 흡수 */
export function storyTokens(text: string): Set<string> {
  // 숫자 표기 통일: $40B · 40 billion · $40 bn → n40b, 25% · 25 percent → n25p
  const normalized = String(text).toLowerCase()
    .replace(/\$?\s?(\d+(?:\.\d+)?)\s*(trillion|tn|t|billion|bn|b|million|mn|m)\b/g, (_m, n, u) => ` n${n}${u[0]} `)
    .replace(/(\d+(?:\.\d+)?)\s*(?:%|percent\b)/g, (_m, n) => ` n${n}p `);
  return new Set(normalized.replace(/[’']s\b/g, '').split(/[^a-z0-9가-힣]+/)
    .filter(w => w.length >= 3 && !STOP.has(w)).map(w => (/^[a-z]+$/.test(w) ? w.slice(0, 6) : w)).filter(w => w.length >= 3 || /^n\d/.test(w)));
}
function similar(a: Set<string>, b: Set<string>): boolean {
  let n = 0; for (const w of b) if (a.has(w)) n++;
  return n >= 3 || (n >= 2 && n / Math.min(a.size || 1, b.size || 1) >= 0.5);
}

/** 이전 이름 호환 */
export const reportedMuskTeslaStatements = (events: HeadlineEvent[]) => reportedCeoStatements(events).filter(s => s.personId === 'elon-musk' && s.companyId === 'tsla');
