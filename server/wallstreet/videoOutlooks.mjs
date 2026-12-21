import { parseSummary } from '../../src/components/youtubeSummary.mjs';
import { creatorOutlookEntries, creatorProfiles } from '../../src/components/ceo/timeline/creatorVideoOutlooks.mjs';
import { hostReviewsA } from '../../src/components/ceo/timeline/hostReviewsA.mjs';
import { hostReviewsB } from '../../src/components/ceo/timeline/hostReviewsB.mjs';
import { videoSpeakers } from '../../shared/videoSpeakers.mjs';

const seoulDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short' });
const priorVideos = new Set([...creatorProfiles.values()].flatMap(p => creatorOutlookEntries(p.id).map(row => row.videoId)));

// A panel has no shared position. Match the named speaker in the cited passage.
const panelReviews = {
  DqMNB6fNKkI: [0, '당장은 연준의 피벗을 기대하기 이르며', 0, '연준의 정책 전환', 'Fed policy pivot'],
  clPa21dNYXo: [0, '분위기 전환을 기대하기보다 수급과 거시경제 이벤트', 0, '비트코인 수급과 반등', 'Bitcoin flows and recovery'],
};
const reviews = new Map(Object.entries({ ...hostReviewsA, ...hostReviewsB, ...panelReviews }));

function passages(video) {
  const topics = [];
  for (const block of parseSummary(video.summary, video.id)) {
    if (block.kind === 'heading') topics.push({ title: block.text, badge: block.badge, text: '' });
    const topic = topics.at(-1);
    if (!topic) continue;
    if (block.kind === 'paragraph') topic.text = (topic.text + ' ' + block.text).trim();
    if (block.kind === 'link' && block.url.includes('&t=')) topic.url ??= block.url;
  }
  return topics;
}

const views = [
  [/코스피|나스닥|증시|주가|주식|S&P|지수|강세장|약세장|산타\s?랠리/i, '증시 흐름', 'Equity markets'],
  [/비트코인|이더리움|가상자산|디지털자산|코인/, '디지털자산 전망', 'Digital assets'],
  [/반도체|메모리|HBM|파운드리|GPU/i, '반도체 업황', 'Semiconductor outlook'],
  [/인공지능|\bAI|로봇|데이터센터/i, 'AI 투자와 수요', 'AI investment and demand'],
  [/매출|실적|영업이익|수익성|수요|마진/, '수요·실적 전망', 'Demand and earnings'],
  [/경기|성장률|경제|소비|고용|침체/, '경기 전망', 'Economic outlook'],
  [/금리|연준|물가|통화정책|긴축|인플레이션/, '금리·물가 전망', 'Rates and inflation'],
  [/부동산|주택|집값|아파트/, '부동산 시장', 'Property market'],
];
const outlook = /전망(?:했|한|하|입)|예상(?:했|한|하|됩)|내다봤|관망|판단.{0,8}이르|낙관|비관|우려했|경고했|(?:을|를|할|될|질|날|들|길|칠|설|갈|일|줄|클|볼|릴)\s*(?:수 있|가능성|전망|것|여지)|예측했/;
const positive = /상승세.{0,10}이어|상승(?:할|하리| 여력| 가능성)|오를|반등할|회복(?:할|될|세가 이어)|강세.{0,8}(?:이어|보일)|개선될|성장할|낙관|수요.{0,18}(?:늘|증가|견조|확대)|(?:실적|매출|이익|생산성).{0,15}(?:증가|늘어|성장|개선)/;
const negative = /침체.{0,10}(?:가능성|위험|빠질|올)|하락(?:할| 위험|세가 이어| 가능성)|떨어질|둔화(?:할|될|될 가능성)|위축될|악화(?:할|될)|약세.{0,10}이어|약화시킬|급락 위험|거품.{0,6}꺼질|비관|(?:수요|실적|이익|매출).{0,15}(?:줄어|감소|부진|둔화|위축)/;
const cautious = /관망|아직.{0,15}이르|예단하기 어렵|판단하기 어렵|방향.{0,12}불확실|전망.{0,12}엇갈/;
const reported = /인용|소개했|보도했|전했|전망치|전망을 (?:소개|전)|에 따르면|전문가|출연자|게스트|인터뷰이|전략가|다른 사람|백테스트|과거 사례|시뮬레이션|과거에는|당시에|전망했었다|[?？]/;
const denied = /않[을는았고다]|아니[라라고다]|없[을다고]|못할|어렵다고|반박|부인|루머/;

function namedHost(text, speaker) {
  return text.startsWith(speaker.speaker) &&
    /^(?:\s*(?:큐레이터|기자|편집장|팀장|앵커|교수|대표|박사))?(?:은|는|이|가)\s/.test(text.slice(speaker.speaker.length));
}

// Only a speaker's own forward-looking sentence qualifies. A chapter title,
// reported market move, analyst target or guest forecast is insufficient.
function classify(topic, speaker, video) {
  if (topic.badge === '방송에서 소개') return;
  const solo = !speaker.requireName && !/대담|토론|초대|인터뷰|출연|게스트|함께한|with\b|feat\.|f\.\s/i.test(video.title);
  for (const sentence of topic.text.split(/(?<=[.!?。])\s+/u)) {
    const named = namedHost(sentence, speaker);
    if (!named && !(solo && /^진행자(?:는|가)\s/.test(sentence))) continue;
    if (reported.test(sentence) || !outlook.test(sentence)) continue;
    const view = views.find(([pattern]) => pattern.test(sentence));
    if (!view) continue;
    const wait = cautious.test(sentence);
    if (!wait && denied.test(sentence)) continue;
    const up = positive.test(sentence), down = negative.test(sentence);
    if (!up && !down && !wait) continue;
    return { speaker, topic, text: sentence, level: wait || (up && down) ? 0 : up ? 1 : -1,
      scope: view.slice(1), rank: Number(named) + Number(/전망했|예상했|내다봤/.test(sentence)) };
  }
}

function pick(video, topics, speakers) {
  const review = reviews.get(video.id);
  if (review) {
    const [index, phrase, level, ko, en] = review;
    const topic = topics[index];
    if (!topic?.text.includes(phrase)) return;
    const speaker = speakers.find(s => !s.requireName || namedHost(topic.text, s));
    if (!speaker) return;
    const sentences = topic.text.split(/(?<=[.!?。])\s+/u);
    const i = sentences.findIndex(t => t.includes(phrase));
    let text = topic.text;
    if (text.length > 165 && i >= 0) {
      // Keep a pronoun's antecedent and any qualification immediately following the claim.
      const previous = i > 0 && /^(?:그의|그는|이러한|이에 따라)/.test(sentences[i]);
      const start = previous ? i - 1 : i;
      const end = /전제|다만|조건/.test(sentences[i + 1] || '') ? i + 2 : i + 1;
      text = sentences.slice(start, end).join(' ');
      const host = text.indexOf('진행자는');
      if (host > 0 && text.indexOf(phrase) >= host) text = text.slice(host);
    }
    text = text.replace('젠슨왕의 복귀', '젠슨 황의 복귀');
    return { topic, speaker, text, scope: [ko, en], level };
  }
  const candidates = topics.flatMap(topic => speakers.map(s => classify(topic, s, video))).filter(Boolean)
    .sort((a, b) => b.rank - a.rank);
  const best = candidates[0];
  if (!best) return;
  // Do not pick one side of conflicting forecasts for the same subject.
  if (candidates.some(c => c.scope[0] === best.scope[0] && c.level * best.level < 0)) return;
  return best;
}

export function videoOutlooks(videos) {
  const rows = [], times = {}, seen = new Set();
  for (const video of videos) {
    if (!video || typeof video.id !== 'string' || video.status !== 'ready' || !/^[\w-]{11}$/.test(video.id) || seen.has(video.id) ||
        typeof video.summary !== 'string' || !video.summary.trim() || !Array.isArray(video.programmes) ||
        !Number.isFinite(video.publishedAt) || video.publishedAt < 0 || video.publishedAt > 8.64e15) continue;
    seen.add(video.id);
    const date = seoulDay.format(video.publishedAt);
    if (date < '2020-01-01') continue;
    // Include even reviewed exclusions (guest, historical example, backtest) in the deduplication set.
    if (priorVideos.has(video.id)) {
      if (!video.publishedDateOnly) times[video.id] = video.publishedAt;
      continue;
    }
    const speakers = videoSpeakers.filter(s => video.programmes.includes(s.programme));
    const topics = passages(video);
    const match = pick(video, topics, speakers);
    if (!match) continue;
    const { speaker, topic, text, scope, level } = match;
    rows.push({ videoId: video.id, speakerId: speaker.id, date, level, scope, text,
      title: topic.title, topicIndex: topics.indexOf(topic), url: topic.url ?? 'https://www.youtube.com/watch?v=' + video.id });
    if (!video.publishedDateOnly) times[video.id] = video.publishedAt;
  }
  return { rows, times };
}
