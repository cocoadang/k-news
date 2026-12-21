import test from 'node:test';
import assert from 'node:assert/strict';
import { companyQuestions, effectiveDate, literalMetrics, isComparableClaim, displayText, displaySummary, groupedCeoTopics, matchesSourcedEntry } from './companyQuestions.mjs';

// Synthetic, clearly fictional fixtures. No production data.
const st = (id, companyId, quoteText, extra = {}) => ({ statementId: id, personId: 'p', companyId, kind: 'direct_quote', quoteText, ...extra });
const rel = v => ({ referenceDate: { value: v, basis: 'released', precision: 'day' } });

test('a topic with curated entries is available even without collected statements', () => {
  const topics = groupedCeoTopics([], 'ray-dalio', ['bridgewater'], undefined, [{ topic: 'rates' }, { topic: 'portfolio' }]);
  assert.deepEqual(topics.map(topic => topic.id), ['rates', 'portfolio']);
});

test('same-source duplicates are merged without dropping distinct interview excerpts', () => {
  const entry = { url: 'https://example.com/interview/', headline: ['금리 전망', 'Rate outlook'], text: ['금리가 오를 수 있다.', 'Rates may rise.'] };
  const evidence = [{ url: 'https://www.example.com/interview?utm_source=feed' }];
  assert.equal(matchesSourcedEntry({ evidence, quoteText: 'Rates may rise!' }, entry), true);
  assert.equal(matchesSourcedEntry({ evidence, quoteText: 'Our capacity increased.' }, entry), false);
  assert.equal(matchesSourcedEntry({ evidence: [], quoteText: 'Rates may rise.' }, entry), false);
});

test('interview summaries show the body when available and preserve reviewed translations', () => {
  const quote = { sourceType: 'interview', koSummary: { status: 'ready', title: '짧은 제목', summary: ' 자세한 내용 ' } };
  assert.deepEqual(displaySummary(quote), { title: '짧은 제목', summary: '자세한 내용', reviewed: false });
  assert.equal(displaySummary({ ...quote, translationKo: { status: 'reviewed', text: '검토된 번역' } }), null);
  assert.equal(displaySummary({ ...quote, koSummary: { ...quote.koSummary, summary: '짧은 제목' } }), null);
});

test('reviewed scaling summary applies only to the matching interview excerpt', () => {
  const quote = {
    personId: 'dario-amodei',
    quoteText: "The scaling laws are a line on a piece of paper.",
    evidence: [{ url: 'https://pressroom.versantmedia.com/cnbc/press-releases/cnbc-exclusive-transcript-anthropic-co-founders-dario-and-daniela-amodei-speak' }],
  };
  assert.equal(displaySummary(quote)?.reviewed, true);
  assert.equal(displaySummary({ ...quote, quoteText: 'The scaling laws predict certain capabilities.' }), null);
  assert.equal(displaySummary({ ...quote, evidence: [] }), null);
});

test('company-specific questions, oldest first, isolated by company', () => {
  const data = [
    st('b', 'nvda', 'Demand for Blackwell is amazing', rel('2025-02-26')),
    st('a', 'nvda', 'Hopper demand remains strong', rel('2024-08-28')),
    st('x', 'msft', 'Demand is strong', rel('2025-01-01')),
  ];
  const r = companyQuestions(data, 'p', 'nvda');
  const demand = r.questions.find(q => q.id === 'demand');
  assert.deepEqual(demand.items.map(x => x.statement.statementId), ['a', 'b']);
  assert.deepEqual(demand.range, ['2024-08-28', '2025-02-26']);
  assert.equal(demand.comparable, true);
  assert.ok(r.questions.find(q => q.id === 'platform'));
  assert.equal(r.total, 2);
});

test('editor notes and greetings are excluded, never classified', () => {
  const data = [
    st('n', 'googl', 'Editor’s note: Today the CEO spoke about Search.'),
    st('g', 'googl', 'Mr. Secretary-General, it is a privilege to join you.'),
    st('t', 'googl', 'President Macron, thank you for the invitation.'),
    st('c', 'googl', 'Search has strong momentum.', { referenceDate: { value: '2026-10-28', basis: 'written', precision: 'day' } }),
  ];
  const r = companyQuestions(data, 'p', 'googl');
  assert.equal(r.excludedCount, 3);
  assert.deepEqual(r.questions.map(q => q.id), ['search']);
  assert.equal(r.questions[0].comparable, false);
  assert.equal(isComparableClaim({ kind: 'paraphrase', quoteText: 'Search' }), false);
});

test('effective date keeps its basis; spoken beats release; invalid dates are unknown', () => {
  assert.deepEqual(effectiveDate({ spokenAt: { precision: 'day', value: '2026-06-04' }, ...rel('2026-06-05') }), { value: '2026-06-04', basis: 'spoken', label: '발언일' });
  assert.equal(effectiveDate(rel('2025-05-28')).basis, 'released');
  assert.equal(effectiveDate({ referenceDate: { value: '2025-02-30', basis: 'released', precision: 'day' } }).value, null);
  assert.equal(effectiveDate({}).basis, 'unknown');
});

test('metrics are copied literally from the quote, not computed', () => {
  assert.deepEqual(literalMetrics('Revenue grew 63%, exceeding $20 billion, backlog over $460 billion.'), ['63%', '$20 billion', '$460 billion']);
  assert.deepEqual(literalMetrics('Demand is strong.'), []);
});

test('display text prefers reviewed translation, then AI title, then original', () => {
  assert.equal(displayText({ quoteText: 'x', translationKo: { status: 'reviewed', text: '번역' } }).kind, 'translation');
  assert.equal(displayText({ quoteText: 'x', translationKo: { status: 'missing' }, koSummary: { status: 'ready', title: '제목' } }).kind, 'ai_title');
  assert.equal(displayText({ quoteText: 'x', koSummary: { status: 'failed' } }).kind, 'original');
});

test('unknown company falls back to generic questions; empty data invents nothing', () => {
  assert.equal(companyQuestions([], 'p', 'zzzz').questions.length, 0);
  const r = companyQuestions([st('z', 'zzzz', 'Capital expenditures will rise', rel('2026-01-01'))], 'p', 'zzzz');
  assert.deepEqual(r.questions.map(q => q.id), ['investment']);
});

test('reported headlines are comparable but labelled by report date', () => {
  const h = { statementId: 'r', personId: 'p', companyId: 'tsla', kind: 'reported_headline', quoteText: 'Elon Musk Says Tesla Megapacks Are Nearly Sold Out', referenceDate: { value: '2026-10-25', basis: 'reported', precision: 'day' } };
  const r = companyQuestions([h], 'p', 'tsla');
  assert.ok(r.questions.find(q => q.id === 'energy'));
  assert.equal(r.questions[0].items[0].date.label, '기사 보도일');
});

test('video quotes use AI translation and video date', () => {
  const q = { statementId: 'v', personId: 'p', companyId: 'nvda', kind: 'video_quote', quoteText: 'Demand for Blackwell is incredible right now and supply is tight', aiTranslationKo: '번역', referenceDate: { value: '2026-10-29', basis: 'video', precision: 'day' } };
  const r = companyQuestions([q], 'p', 'nvda');
  assert.equal(r.questions[0].items[0].date.label, '영상 게시일');
  assert.equal(displayText(q).kind, 'ai_translation');
});

test('one person across companies: each statement classified by its own company, labels prefixed', () => {
  const data = [
    st('t1', 'tsla', 'Robotaxis will expand next year', rel('2026-01-01')),
    st('s1', 'spacex', 'AI satellites are simpler than Starlink satellites', rel('2026-06-08')),
    st('x', 'nvda', 'Robotaxis and AI satellites', rel('2026-02-01')),
  ];
  const r = companyQuestions(data, 'p', ['tsla', 'spacex']);
  assert.equal(r.total, 2, 'other companies excluded');
  const ids = r.questions.map(q => q.id);
  assert.ok(ids.includes('tsla:autonomy') && ids.includes('spacex:space-ai'));
  assert.ok(!r.questions.find(q => q.id === 'tsla:autonomy').items.some(i => i.statement.companyId !== 'tsla'));
  assert.match(r.questions.find(q => q.id === 'spacex:space-ai').label, /^SpaceX · /);
  assert.equal(companyQuestions(data, 'p', 'tsla').questions[0].id, 'autonomy', 'single company keeps plain ids');
});

test('X posts are comparable claims and show AI translation', () => {
  const x = { statementId: 'x', personId: 'p', companyId: 'pershing', kind: 'social_post', quoteText: 'Interest rates will stay higher for longer', aiTranslationKo: '금리는 더 오래 높게 유지될 것', referenceDate: { value: '2026-11-01', basis: 'written', precision: 'day' } };
  assert.ok(isComparableClaim(x));
  assert.equal(displayText(x).kind, 'ai_translation');
  const r = companyQuestions([x], 'p', 'pershing');
  assert.equal(r.questions[0].id, 'rates');
  assert.equal(r.questions[0].items[0].date.label, '게시일');
});

test('a title used as a subject or an address in a social post does not hide the statement', () => {
  assert.ok(isComparableClaim({kind: 'direct_quote', quoteText: 'President Trump’s initiative supports new research.'}));
  assert.ok(isComparableClaim({kind: 'social_post', quoteText: 'Mr. President, our city needs your help.'}));
  assert.ok(isComparableClaim({kind: 'social_post', quoteText: 'A haircut with a chainsaw is not fine-tuning.'}));
  assert.equal(isComparableClaim({kind: 'social_post', quoteText: ' '}), false);
});
