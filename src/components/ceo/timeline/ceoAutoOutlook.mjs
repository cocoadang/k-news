// Fall back to a narrow, forward-looking assertion in the speaker's own words.
// The English evidence decides the direction. A local summary can only supply
// display text when the same assertion is identifiable there too.
/** @typedef {readonly [1|0|-1, readonly [string,string], RegExp, RegExp]} Rule */
/** @type {Rule[]} */
const rules = [
  [1, ['수요 증가', 'Demand growth'],
    /\b(?:more|higher|growing|increasing|rising) demand\b|\bdemand (?:to |will )(?:surge|double|triple|pick up)\b/i,
    /더 많은 수요|수요.{0,18}(?:늘|증가|상승|확대|급증|두 배|세 배)/],
  [-1, ['수요 둔화', 'Demand slowdown'],
    /\b(?:less|lower|decreasing|falling) demand\b|\bdemand (?:to |will )(?:weaken|drop|plunge|cool)\b/i,
    /수요.{0,18}(?:줄|감소|약화|하락|둔화)/],
  [1, ['매출·이익 성장', 'Revenue and earnings growth'],
    /\b(?:revenue|sales|profits?|earnings|EPS|margins?)\b.{0,30}\b(?:surge|double|triple|climb|rebound|outpace|strengthen)\b|\b(?:higher|rising|growing) (?:revenue|profits?|sales|earnings|margins?)\b/i,
    /(?:매출|수익|이익|실적|마진).{0,24}(?:늘|상승|증가|회복|반등|성장|두 배|세 배)/],
  [-1, ['매출·이익 위축', 'Revenue and earnings contraction'],
    /\b(?:revenue|sales|profits?|earnings|EPS|margins?)\b.{0,30}\b(?:drop|plunge|halve|weaken|erode|be lower)\b|\b(?:lower|falling|decreasing) (?:revenue|profits?|sales|earnings|margins?)\b/i,
    /(?:매출|수익|이익|실적|마진).{0,24}(?:줄|낮아|하락|감소|둔화|위축|악화)/],
  [1, ['기업가치·투자 수익', 'Business value and investment returns'],
    /\b(?:share|equity) value will be created\b|\b(?:increases?|growth) in (?:their |our )?(?:long[- ]term )?intrinsic values?\b|\bwell[- ]positioned to deliver strong future returns\b/i,
    /(?:지분|기업|내재)\s*가치.{0,30}(?:창출|상승|증가)|(?:강력|높은).{0,12}(?:수익|수익률)/],
  [-1, ['경기 하강 위험', 'Economic downside'],
    /\b(?:lead to|trigger|cause|result in|bring on|tip .{1,24} into) (?:a |an )?(?:economic slowdown|recession|downturn|financial crisis)\b/i,
    /(?:경기|경제)\s*(?:둔화|침체|하강)|금융\s*위기/],
  [-1, ['신용 긴축과 기업 실적', 'Credit tightening and earnings'],
    /\b(?:as|when) credit (?:tightens|becomes tighter)\b.{0,55}\b(?:less activity and profits|lower profits|profits decline)\b/i,
    /신용.{0,20}(?:경색|긴축).{0,34}(?:수익|이익).{0,10}(?:감소|줄)/],
  [-1, ['일자리 감소', 'Job losses'],
    /\b(?:cost|eliminate|destroy|displace) (?:over |about |up to |more than )?(?:[\d,.]+%? |millions? |thousands? |of |the |all |entry[- ]level |white[- ]collar ){1,6}jobs\b|\bunemployment (?:will |to )(?:rise|increase|surge)\b/i,
    /(?:일자리|직업|고용).{0,25}(?:사라|없어|감소|축소|잃)|실업률.{0,15}(?:증가|상승|오를)/],
  [1, ['제품 판매·수익 기여', 'Product sales and profitability'],
    /\b(?:will|could) (?:be|become) (?:the )?(?:best[- ]selling (?:car|vehicle|product)|(?:largest|main|most important) source of profitability|[5-9]\d% of [A-Z][\w’']{1,20} revenue)\b/i,
    /가장 많이 팔|판매량.{0,10}1위|(?:수익|이익).{0,15}(?:핵심|주요|가장 중요한)|매출.{0,9}[5-9]\d%/],
  [1, ['업무 생산성', 'Workplace productivity'],
    /\b(?:unlock .{0,18}productivity growth|accelerate productivity growth|reduce .{0,32}workloads?|more goods and services with less labor)\b/i,
    /생산성.{0,14}(?:성장|증가|높|향상)|업무량.{0,18}(?:줄|감소)/],
  [1, ['AI 활용 확대', 'AI adoption'],
    /\b(?:AI|artificial intelligence|ChatGPT|Gemini|Claude)\b.{0,55}\b(?:more users|spread (?:to|across)|seep into all areas)\b/i,
    /(?:AI|인공지능|챗GPT|제미나이|클로드).{0,66}(?:사용자.{0,21}(?:늘|많)|확산|스며|보급)/i],
  [1, ['AI와 과학기술의 발전', 'AI and scientific progress'],
    /\b(?:AI|superintelligent tools|artificial intelligence)\b.{0,50}\b(?:accelerate scientific (?:discovery|research)|contribute to .{0,20}advances in (?:biology|science|medicine))\b/i,
    /(?:AI|초지능|인공지능).{0,44}(?:과학|생물학|의학).{0,56}(?:가속|기여|진전)/i],
  [1, ['통신 수요·대역폭', 'Connectivity demand and bandwidth'],
    /\b(?:bandwidth requirements up|(?:times|x) the bandwidth|(?:good|strong) chance of carrying .{0,35}(?:internet|global) traffic)\b/i,
    /대역폭.{0,30}(?:늘|증가|향상|배)|트래픽.{0,36}가능성이 높/],
  [1, ['생산 자동화', 'Production automation'],
    /\b(?:production|manufacturing|assembly|stacking)\b.{0,45}\b(?:fully automated|automated end[- ]to[- ]end)\b/i,
    /(?:생산|제조|조립|적층).{0,30}완전\s*자동화/],
  [1, ['에너지 전환', 'Energy transition'],
    /\b(?:electric vehicles|solar|renewables|wind power) will (?:ultimately )?(?:dominate the market|supply (?:100%|all) of (?:our )?energy)/i,
    /(?:전기차|태양광|재생에너지|풍력).{0,46}(?:지배|주도|100%|전량)/],
  [0, ['실적 불확실성', 'Earnings uncertainty'],
    /\b(?:too early|too (?:uncertain|difficult)|unable) to (?:forecast|predict|estimate|provide) (?:our |future |any )?(?:earnings|revenues?|sales|margins?|guidance)\b/i,
    /(?:실적|매출|이익|마진|가이던스).{0,26}(?:이르|어렵|불확실|할 수 없)/],
];

// Reject negated, hypothetical, retrospective or third-party language rather
// than reviving an ambiguous statement rejected by the primary classifier.
const negated = /\b(?:no|not|never|without|unless|if|unlikely|skeptical|doubt|disagree|against|incorrect|wrong|unclear|unsure|whether)\b|n['’]t\b|[?]/i;
const speculation = /\b(?:might have|would have|used to|predicted|previously|humou?r|kidding|rumou?rs?|jok(?:e|ing)|sarcasm|wish|hopes?|hopefully|supposedly|hoped|back then|in the past|(?:I|we) thought)\b/i;
const thirdParty = /\b(?:RT|according to|reported(?:ly)?|(?:they|markets?|analysts?|experts?|economists?|executives?|companies|he|she) (?:say|think|believe|expect|predict)s?|said|says|claims?|suggested)\b/i;
const forecast = /\b(?:will|could|should|expects?|predicts?|forecasts?|anticipates?|estimates?|going to|there['’]ll|(?:as|when) credit (?:tightens|becomes tighter)|future|next (?:year|quarter)|(?:good|strong) chance of|too early to|unable to|too (?:difficult|uncertain) to)\b/i;
const koreanConflict = /(?:않(?:다|는|고|을|았|습니다)|아니(?:다|라|라고)|못할|못한다|부인|반박|소문|루머|전문가들?은)/;
const sentences = text => text.replace(/https?:\/\/\S+/gu, '').split(/\n+|(?<=[!?。！？])\s*|(?<!\b[A-Z]\.)(?<=\.[”"’]?)\s+/u)
  .map(part => part.trim()).filter(Boolean);

function headlineClaim(text, id) {
  // The second sentence or a trailing analyst comment is often editorial.
  const first = sentences(text)[0]?.split(/,\s*(?:analyst|broker|investor|trader)\b/i)[0];
  const attribution = first?.match(/^([A-Za-z. -]+?)(?:\s+(?:says|sees|predicts|expects|forecasts)\b|:)(.+)$/i);
  const lastName = id.split('-').at(-1);
  if (!attribution || !lastName || attribution[1].toLowerCase().split(/\s+/).at(-1) !== lastName ||
      /\b(?:says|believes|reports|investor|analyst)\b/i.test(attribution[1])) return;
  return first;
}

/**
 * @param {{personId:string, kind:string, quoteText?:string, isExample?:boolean,
 *  translationKo?:{status:string,text?:string}, aiTranslationKo?:string, curatedSummaryKo?:string,
 *  koSummary?:{status:string,summary?:string}}} statement
 * @returns {{level:-1|0|1,scope:readonly [string,string],basis:{original:string,translation:string}}|undefined}
 */
export function autoCeoOutlook(statement) {
  if (typeof statement?.personId !== 'string' || !statement.personId || statement.isExample ||
      /^(?:anonymous|unknown|company|corporate)(?:-|$)/.test(statement.personId) || typeof statement.quoteText !== 'string' ||
      !['direct_quote', 'reported_headline', 'reported_excerpt', 'video_quote', 'social_post'].includes(statement.kind)) return;
  const headline = statement.kind === 'reported_headline';
  const raw = headline ? headlineClaim(statement.quoteText, statement.personId) : statement.quoteText;
  if (!raw) return;
  const translated = statement.translationKo?.status === 'reviewed' ? statement.translationKo.text
    : statement.aiTranslationKo || (statement.koSummary?.status === 'ready' && statement.koSummary.summary) || statement.curatedSummaryKo;
  let korean = typeof translated === 'string' ? sentences(translated) : [];
  if (headline && korean.length) korean = [korean[0].split(/(?<=다”)\s+|,\s*(?:애널리스트|분석가|전문가)/u)[0]];
  let match;
  const source = sentences(raw);
  for (const [index, original] of source.entries()) {
    const claim = headline ? original.replace(/\bsays\b/i, '').replace(/[“”"‘’]/g, '') : original;
    const cue = claim.search(forecast);
    if (cue < 0 || negated.test(claim) || speculation.test(claim) || thirdParty.test(claim) ||
        (!headline && /["“”]/.test(claim))) continue;
    if (index && /\b(?:he|she|they|analysts?|experts?) (?:said|wrote|argued|say|predict)[:.]$/i.test(source[index - 1])) continue;
    for (const [level, scope, pattern, localized] of rules) {
      const signal = pattern.exec(claim);
      if (!signal || cue >= signal.index + signal[0].length) continue;
      if (match && match.level !== level) return;
      const koIndex = localized.test(korean[index] || '') ? index : korean.findIndex(part => localized.test(part));
      const translation = korean[koIndex] || '';
      if (koreanConflict.test(translation) || rules.some(([other, , , ko]) => level * other < 0 && ko.test(translation))) return;
      if (statement.translationKo?.status === 'reviewed' && korean.length && !translation) return;
      // Retain the immediate antecedent of a short dependent sentence.
      const context = /^(?:(?:plus )?it |assuming )/i.test(original);
      const excerpt = (lines, i) => context && i > 0 ? lines[i - 1] + ' ' + lines[i] : lines[i] || '';
      if (!match) match = { level, scope, basis: { original: excerpt(source, index), translation: excerpt(korean, koIndex) } };
    }
  }
  return match;
}
