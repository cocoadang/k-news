import test from 'node:test';
import assert from 'node:assert/strict';
import { reportedCeoStatements, cleanHeadline } from './reportedHeadlines';

// Fictional headlines for structure tests only.
const ev = (title: string, at: string, url: string, snippet = '', tier = 'tier2') => ({ sourceTier: tier, primarySource: { name: 'Wire', url, title, publishedAt: at, snippet } });

test('Musk headlines split by Tesla/SpaceX, deduplicated, earliest KST date kept', () => {
  const out = reportedCeoStatements([
    ev('Musk says Tesla robotaxi expands - Outlet A', '2026-10-22T11:00:00Z', 'https://a.example/1'),
    ev('Musk says Tesla robotaxi expands', '2026-10-21T23:30:00Z', 'https://b.example/2'),
    ev("Elon Musk's Tesla claims record demand", '2026-10-21T00:00:00Z', 'https://c.example/3'),
    ev('Musk says SpaceX rocket flies', '2026-10-21T00:00:00Z', 'https://d.example/4'),
    ev('Tesla sales fall in Europe', '2026-10-21T00:00:00Z', 'https://e.example/5'),
    ev('Musk says Tesla Optimus ready', '2026-10-21T00:00:00Z', 'https://f.example/6', '', 'blocked'),
    ev("Airline CEO responds after Elon Musk said he'd switch to Tesla", '2026-10-21T00:00:00Z', 'https://g.example/7'),
  ]);
  const tsla = out.filter(s => s.companyId === 'tsla'), spx = out.filter(s => s.companyId === 'spacex');
  assert.equal(tsla.length, 1); assert.equal(spx.length, 1);
  assert.equal(tsla[0].quoteText, 'Musk says Tesla robotaxi expands');
  assert.equal(tsla[0].referenceDate.value, '2026-10-22');
  assert.equal(tsla[0].reportedSourceCount, 2);
});

test('other CEOs and quotes inside article snippets', () => {
  const out = reportedCeoStatements([
    ev('Nvidia CEO Jensen Huang says demand is insane', '2026-10-01T00:00:00Z', 'https://h.example/1'),
    ev('Microsoft earnings beat', '2026-10-02T00:00:00Z', 'https://h.example/2', 'On the call, Satya Nadella told analysts “we are capacity constrained through the end of the fiscal year” as Azure grew.'),
    ev('Pichai to speak at summit', '2026-10-03T00:00:00Z', 'https://h.example/3', 'Pichai to speak at summit Outlet'),
  ]);
  assert.deepEqual(out.map(s => [s.personId, s.companyId, s.kind]).sort(), [['jensen-huang', 'nvda', 'reported_headline'], ['satya-nadella', 'msft', 'reported_excerpt']]);
  assert.equal(out.find(s => s.kind === 'reported_excerpt')!.quoteText, 'we are capacity constrained through the end of the fiscal year');
});

test('outlet suffix is stripped', () => {
  assert.equal(cleanHeadline('Musk says Tesla X - WHEC.com'), 'Musk says Tesla X');
});

test('the verified publisher article replaces its Google News redirect', () => {
  const title = 'Musk Sees “Little Hope” for Junk-Rated AI Builders. SpaceX Wins From Nscale’s Pause';
  const source = ev(title, '2026-12-10T16:35:49Z',
    'https://news.google.com/rss/articles/CBMilAFBVV95cUxQVEtTSzFFV2NCM2hUWkhIWFRRNEFINXAwTGpaQnRDQlhXMXpSelRTempZNjBqWW9ISUVxNzRVNVhJdFVyaHlzVDVYX29ObTFvdUs0RlY2ZFFSalpmWkU1X2hOX0VfLVlvQ25iQ1Vtb09Mb21HZjdXa3hEcFd3ZDJiUExlZXJxbXg3Zm9VVFQxZHpIQTlv?oc=5',
    'SpaceX and its AI infrastructure competitors');
  const [statement] = reportedCeoStatements([source]);
  assert.equal(statement.statementId, 'rh_dafc812d9c3e2105');
  assert.equal(statement.evidence[0].url, 'https://www.tikr.com/blog/musk-sees-little-hope-for-junk-rated-ai-builders-spacex-wins-from-nscales-pause');
  assert.equal(statement.evidence[0].sourceName, 'TIKR');
});

test('differently worded headlines about the same story become one item', () => {
  const out = reportedCeoStatements([
    ev('Google CEO Sundar Pichai says company is giving up short-term cloud revenue to prioritise advanced AI', '2026-10-26T01:00:00Z', 'https://s.example/1'),
    ev('Google prioritizing AI research over cloud customers, Sundar Pichai reveals', '2026-10-26T05:00:00Z', 'https://s.example/2'),
    ev("Sundar Pichai: 'Google Cloud Is Forgoing Short-Term Revenue To Support Frontier AI Development'", '2026-10-26T07:00:00Z', 'https://s.example/3'),
    ev('Pichai says Gemini app passes 900 million users', '2026-10-26T08:00:00Z', 'https://s.example/4'),
  ]);
  assert.equal(out.length, 2);
  const cloud = out.find(s => /cloud/i.test(s.quoteText))!;
  assert.equal(cloud.reportedSourceCount, 3);
  assert.equal((cloud as any).relatedHeadlines.length, 2);
});

test('number formats are unified before grouping', () => {
  const out = reportedCeoStatements([
    ev('SpaceX secures $40B in financing for GPUs as Elon Musk warns of AI cloud industry consolidation', '2026-10-26T01:00:00Z', 'https://n.example/1'),
    ev('Musk says SpaceX raised $40 billion in debt for GPUs', '2026-10-26T03:00:00Z', 'https://n.example/2'),
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].reportedSourceCount, 2);
});

test('new market leaders are matched by attribution, not by company mentions or a predecessor', () => {
  const rows = ['Apple CEO John Ternus says sales rose', 'Andy Jassy expects AWS demand to grow',
    'Mark Zuckerberg says Meta launched a model', 'Hock E. Tan expects higher revenue',
    'Dario Amodei says AI will change work', 'Meta shares are higher', 'A trader reacts after John Ternus said sales rose',
    'Tim Cook says Apple has more work to do', 'Tan says something about AI', 'Daniela Amodei says the industry will grow',
    'Anthropic co-founder Jack Clark predicts change', 'Steve Wozniak says AI needs oversight', 'JB Straubel expects more batteries'];
  const results = reportedCeoStatements([...rows.map((line, i) => ev(line, '2026-12-01', 'https://example.org/' + i)),
    ev('John Ternus says the hardware team made progress', '2026-02-01', 'https://example.org/old')]);
  assert.deepEqual(results.map(r => r.personId + '/' + r.companyId).sort(), ['andy-jassy/amzn', 'dario-amodei/anthropic',
    'hock-tan/avgo', 'john-ternus/aapl', 'mark-zuckerberg/meta']);
});

test('founders require attributed headlines and are distinct from the current CEO', () => {
  const rows = ['Larry Page says the design is changing', 'Jeff Bezos expects lower costs', '래리 페이지가 밝혔다',
    'Page says sales rose', 'Amazon reported growth', 'Ian Wright says England will win', 'Tom Brown says sales rose',
    'Shares rose after Jeff Bezos said costs would fall', 'Jensen Huang says demand is strong',
    'Tesla founder Martin Eberhard predicts higher sales', 'Anthropic co-founder Tom Brown says demand will rise',
    'Broadcom co-founder Henry Samueli expects growth', 'Facebook co-founder Chris Hughes warns of risks'];
  const results = reportedCeoStatements([...rows.map((line, i) => ev(line, '2026-12-12', 'https://example.org/' + i)),
    ev('Larry Page says this predates the archive', '2019-12-01', 'https://example.org/past')]);
  assert.deepEqual(results.filter(r => r.roleTitleAtTime === '창업자').map(r => r.personId).sort(),
    ['jeff-bezos', 'larry-page', 'larry-page']);
  assert.equal(results.filter(r => r.personId === 'jensen-huang' && r.roleTitleAtTime === 'CEO').length, 1);
});
