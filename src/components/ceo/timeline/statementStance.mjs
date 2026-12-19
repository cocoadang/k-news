/** @type {{label:readonly [string,string],pattern:RegExp}[]} */
const topics = [
  { label: ['AI 안전·규제', 'AI safety and regulation'], pattern: /\bAI safety\b|\bAI\b[^.\n]{0,45}\b(?:guardrails|regulation|safety bills?)\b|AI.{0,12}(?:안전|규제|통제)/iu },
  { label: ['AI 인프라 자금 조달', 'AI infrastructure financing'], pattern: /^(?=[^.!?\n]*(?:\bAI\s+(?:infrastructure|builders?|data cent(?:er|re)s?)\b|AI.{0,8}(?:인프라|데이터센터)))(?=[^.!?\n]*(?:\b(?:junk[- ]rated|funding|financing|fundraising|debt|credit ratings?|borrowing costs?)\b|자금\s*조달|차입|신용등급|부채))/iu },
  { label: ['수요·실적 전망', 'Demand and business outlook'], pattern: /\b(?:earnings|revenue|profits?|margins?|demand|sales|guidance|cash flows?)\b|매출|실적|이익|수요|현금흐름/iu },
  { label: ['시장·투자 전망', 'Market and investment outlook'], pattern: /\b(?:stocks?|valuations?|equities|recession|markets?|downside|upside|nasdaq|s&p 500)\b|주식|증시|시장|밸류에이션|경기침체/iu },
  { label: ['경제·정책 전망', 'Economic and policy outlook'], pattern: /\b(?:economic|economy|inflation|tariffs?|corporate flight|interest rates?|exports?)\b|경기|경제|물가|관세|금리|수출/iu },
  { label: ['AI 기술·생산성', 'AI technology and productivity'], pattern: /\b(?:AI|ChatGPT|Grok|Claude|Astra|Gemini|GPT|frontier models?|robotics?|productivity)\b|인공지능|생산성|AI.{0,10}(?:모델|기술)|로봇/iu },
  { label: ['사업·제품 전망', 'Business and product outlook'], pattern: /\b(?:Tesla|Nvidia|Google|Microsoft|Anthropic|OpenAI|partnership|competition|production|robotaxis?)\b|테슬라|엔비디아|구글|마이크로소프트|앤트로픽|오픈AI|자율주행|사업|제품/iu },
];

const favorable = /\b(?:bullish on|optimistic about|upside potential|strong(?:er)? (?:consumer )?demand|demand (?:is |remains )?strong|robust (?:sales|demand|growth)|(?:raised|raising) (?:our |its )?(?:guidance|outlook|forecast)|(?:revenue|profits?|sales|margins?)\b[^.!?]{0,45}\b(?:grew|expanded|accelerated|increased|up from|beat|record high)|(?:rebounded|recovered|rallied)\b|(?:glad to see|welcom(?:e|es|ed)) (?:these|such|the) (?:efforts|rules|bills?|proposals?)|(?:models?|Astra|Claude|Gemini)\b[^.!?]{0,45}\b(?:advance|can create|improves? productivity))\b|(?:매출|이익|수요|실적)[^.?!]{0,24}(?:증가|성장|개선|늘었|늘어|상향|최고치)|(?:수요|성장세)가? (?:강|견조)|(?:증시|주식|수요)[^.?!]{0,20}(?:반등|회복)|(?:상승 여력|낙관|법안을? 환영|생산성[^.?!]{0,18}(?:높아|향상))/iu;
const unfavorable = /\b(?:bearish on|pessimistic about|downside risk|real risk|weak(?:er|ening)? demand|demand (?:is )?(?:weak|falling)|(?:cut|lowered|lowering) (?:our |its )?(?:guidance|outlook|forecast)|(?:revenue|profits?|sales|margins?)\b[^.!?]{0,35}\b(?:fell|declined|shrank|deteriorated|contracted)|risk of (?:a )?(?:recession|collapse|oversupply|job losses)|overvalued)\b|(?:매출|이익|수요|실적)[^.?!]{0,24}(?:감소|둔화|악화|급락|하향)|과대평가|하락 위험|거품이 꺼질|경기침체 (?:가능성|위험)|공급 과잉.{0,20}(?:우려|위험)/iu;
const cautious = /\b(?:too early (?:for (?:us|me|them) )?to (?:tell|take a position)|wait and see|hard to (?:call|predict|judge)|uncertain outlook|mixed outlook|capital preservation)\b|판단하기 어렵|아직 이르|관망|자본 보전|전망.{0,12}불확실/iu;
const contextNeedsReview = /\b(?:no longer|not|never|isn[’']?t|aren[’']?t|wasn[’']?t|won[’']?t|don[’']?t|doesn[’']?t|didn[’']?t|without|rumou?rs?)\b|않(?:다|는|고|을|았|습니다)|아니(?:다|라|라고|라는|라고요|고)|없(?:다|는|다고|을)|반박|루머|소문/iu;
const forwardLooking = /\b(?:expect(?:s|ed)?|forecast(?:s|ed)?|predict(?:s|ed)?|anticipat(?:e|es|ed)|project(?:s|ed)|guidance|outlook|will|could|next (?:month|year|quarter)|long[ -]term|future|prospects?|committed to leading)\b|전망|예상|예측|향후|앞으로|다음 분기|내년|장기적으로|(?:될|할|늘|줄|오를|떨어질) 것으로|가능성|위험 요인|기회/iu;
const outlookPosition = /\b(?:bullish|bearish|optimistic|pessimistic|upside potential|downside risk|real risk|risk of|risks|little hope|overvalued|can trigger|supports? US equities)\b|상승 여력|하락 위험|거품이 꺼질 수|과대평가|낙관|비관|우호적/iu;
const growthOutlook = /\b(?:revenue|profits?|sales|margins?|demand|productivity)\b[^.!?]{0,45}\b(?:rise|grow|increase|improve|accelerate|expand)\b|\b(?:grow|increase|improve|expand)\b[^.!?]{0,20}\b(?:revenue|sales|profits?|margins?|productivity)\b/iu;
const downsideOutlook = /\b(?:little hope|bearish|pessimistic|burst a bubble)\b|\b(?:revenue|profits?|sales|margins?|demand)\b[^.!?]{0,42}\b(?:fall|decline|shrink|deteriorate|contract|slow)\b|(?:시장|경기|수요|매출)[^.!?]{0,24}(?:하락|위축|둔화)/iu;

/** @param {string} text */
function outlookClaims(text) {
  return text.replace(/https?:\/\/\S+/g, '').split(/(?<=[!?。！？])|\n+|(?<=\.)\s+/u).map(claim => claim.trim())
    .filter(claim => forwardLooking.test(claim) || outlookPosition.test(claim) || cautious.test(claim));
}

/** @param {string} text @returns {{level:-1|0|1|null|'unclear',basis:string}} */
function classify(text) {
  const claims = outlookClaims(text);
  const directional = claims.flatMap(claim => {
    const positive = favorable.test(claim) || growthOutlook.test(claim);
    const negative = unfavorable.test(claim) || downsideOutlook.test(claim);
    return positive || negative ? [{ claim, positive, negative }] : [];
  });
  if (directional.some(({ claim }) => contextNeedsReview.test(claim))) return { level: 'unclear', basis: '' };
  const positive = directional.find(result => result.positive)?.claim;
  const negative = directional.find(result => result.negative)?.claim;
  const caution = claims.find(claim => cautious.test(claim));
  if (caution || (positive && negative)) {
    return { level: 0, basis: claims.filter(claim => claim === caution || claim === positive || claim === negative).join(' ') };
  }
  if (positive) return { level: 1, basis: positive };
  if (negative) return { level: -1, basis: negative };
  return { level: null, basis: '' };
}

/**
 * @param {{original:string,translation?:string,scope?:readonly [string,string],reviewedLevel?:-2|-1|0|1|2}} evidence
 * @returns {{level:-2|-1|0|1|2|null,scope:readonly [string,string]|null,basis?:{original:string,translation:string}}}
 */
export function assessStatementStance({ original, translation = '', scope, reviewedLevel }) {
  const topicFor = (a, b) => topics.find(({ pattern }) => pattern.test(a) || pattern.test(b))?.label;
  const topic = scope || topicFor(original, translation);
  if (!topic) return { level: null, scope: null };
  if (reviewedLevel !== undefined && (outlookClaims(original).length || outlookClaims(translation).length)) {
    return { level: reviewedLevel, scope: topic, basis: { original, translation } };
  }
  const first = classify(original);
  const second = classify(translation);
  if (first.level === 'unclear' || second.level === 'unclear') return { level: null, scope: topic };
  if (first.level !== null && second.level !== null && first.level !== second.level) return { level: null, scope: topic };
  const level = first.level ?? second.level;
  const basis = { original: first.basis, translation: second.basis };
  return { level, scope: scope || topicFor(basis.original, basis.translation) || topic, basis: level === null ? undefined : basis };
}

/**
 * @template {{date:string|null}} T
 * @param {T[]} entries Newest first, in the same order as the statement history.
 * @param {(entry:T)=>Parameters<typeof assessStatementStance>[0]} evidenceFor
 */
export function latestStatementOutlook(entries, evidenceFor) {
  for (const entry of entries) {
    if (!entry.date) continue;
    const { level, scope } = assessStatementStance(evidenceFor(entry));
    if (level !== null && scope) return { entry, date: entry.date, stance: { level, scope } };
  }
  return null;
}

const dateInSeoul = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit'});

/** @param {string|null} date @param {string|null} [publishedAt] */
export function outlookAvailabilityDate(date, publishedAt) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const day = Date.parse(date);
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0,10)!==date) return null;
  const publication = publishedAt ? Date.parse(publishedAt) : NaN;
  if (!Number.isFinite(publication)) return date;
  const publicDay = dateInSeoul.format(publication);
  return publicDay > date ? publicDay : date;
}

/**
 * @template {{date:string|null}} T
 * @param {T[]} entries Newest first. A later same-day entry wins within its topic.
 * @param {(entry:T)=>Parameters<typeof assessStatementStance>[0]} evidenceFor
 * @param {(entry:T)=>{publishedAt?:string|null,companyId?:string}} contextFor
 */
export function statementOutlookHistory(entries, evidenceFor, contextFor) {
  /** @type {Map<string,{key:string,scope:readonly [string,string],companyId?:string,points:Map<string,{entry:T,date:string,level:-2|-1|0|1|2,rank:number}>}>} */
  const groups = new Map();
  for (const [rank,entry] of entries.entries()) {
    const { publishedAt, companyId } = contextFor(entry);
    const date = outlookAvailabilityDate(entry.date, publishedAt);
    if (!date) continue;
    const evidence = evidenceFor(entry);
    const { level, scope } = assessStatementStance(evidence);
    if (level===null || !scope) continue;
    const key = JSON.stringify([scope[1], evidence.scope ? null : companyId || null]);
    const group = groups.get(key) ?? { key, scope, companyId: evidence.scope ? undefined : companyId, points: new Map() };
    if (!group.points.has(date)) group.points.set(date, {entry,date,level,rank});
    groups.set(key, group);
  }
  return [...groups.values()].map(({key,scope,companyId,points})=>{
    let newestRank=Infinity;
    const history=[];
    for (const {rank,...point} of [...points.values()].sort((a,b)=>a.date.localeCompare(b.date))) {
      if (rank>=newestRank) continue;
      newestRank=rank;
      history.push(point);
    }
    return {key,scope,companyId,points:history};
  })
    .sort((a,b)=>b.points.at(-1).date.localeCompare(a.points.at(-1).date));
}

/** @param {{date:string|null, publishedAt?:string|null}} entry */
function publishedTime(entry) {
  if (!entry.publishedAt || /T00:00:00(?:\.0+)?(?:Z|\+00:00)$/.test(entry.publishedAt)) return null;
  const time = Date.parse(entry.publishedAt);
  return Number.isFinite(time) ? time : null;
}

/** @template {{date:string|null, publishedAt?:string|null}} T @param {T[]} entries */
export function sortStatementTimeline(entries) {
  return entries.sort((a, b) => {
    const day = (b.date ?? '').localeCompare(a.date ?? '');
    if (day !== 0) return day;
    return (publishedTime(b) ?? -Infinity) - (publishedTime(a) ?? -Infinity) || 0;
  });
}

/**
 * Rank the picker by new visible content, not routine source rechecks. Where
 * the original ingestion timestamp is unavailable, use the dated content.
 * @template {{id:string}} P
 * @param {P[]} people
 * @param {{personId:string,date:string|null,publishedAt?:string|null,firstVerifiedAt?:string|null}[]} entries
 */
export function sortPeopleByLatestOutlookUpdate(people, entries) {
  /** @type {Map<string, number>} */
  const latest = new Map();
  for (const entry of entries) {
    if (!entry.date) continue;
    const day = Date.parse(entry.date);
    if (!Number.isFinite(day)) continue;
    const firstVerifiedAt = entry.firstVerifiedAt && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(entry.firstVerifiedAt)
      ? Date.parse(entry.firstVerifiedAt) : NaN;
    const sourceTime = publishedTime(entry);
    const timestamp = Math.max(day, sourceTime ?? -Infinity,
      Number.isFinite(firstVerifiedAt) ? firstVerifiedAt : -Infinity);
    latest.set(entry.personId, Math.max(timestamp, latest.get(entry.personId) ?? -Infinity));
  }
  return [...people].sort((a,b) =>
    (latest.get(b.id) ?? -Infinity) - (latest.get(a.id) ?? -Infinity) || 0);
}
