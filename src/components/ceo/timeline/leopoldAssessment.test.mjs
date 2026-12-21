import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { tsImport } from 'tsx/esm/api';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { assessStatementStance, latestStatementOutlook, outlookAvailabilityDate, sortStatementTimeline, statementOutlookHistory } from './statementStance.mjs';

const source = readFileSync(new URL('./InvestorHistory.tsx', import.meta.url), 'utf8');
const timeline = readFileSync(new URL('./CeoTimelineCandidate.tsx', import.meta.url), 'utf8');

test('creator outlook cards open the matching summary and other sourced cards keep their original link', async () => {
  const { SourcedInvestorEntry } = await tsImport('./InvestorHistory.tsx', import.meta.url);
  const entry = {
    date: '2026-12-16',
    headline: ['한 줄 전망', 'One-line outlook'],
    text: ['자세한 설명', 'Full explanation'],
    source: '유튜브 영상',
    url: 'https://www.youtube.com/watch?v=QW1zCVFDtcM&t=2s',
  };
  const assessment = createElement('strong', null, '긍정');
  const render = (videoId) => renderToStaticMarkup(createElement(SourcedInvestorEntry, { entry, assessment, videoId }));
  const compact = render('QW1zCVFDtcM');
  assert.match(compact, /<time dateTime="2026-12-16">2026\.12\.16<\/time>/);
  assert.match(compact, /<a class="tl-card tl-summary-card" href="\/\?video=QW1zCVFDtcM">.*긍정.*한 줄 전망.*<\/a>/);
  assert.doesNotMatch(compact, /자세한 설명|유튜브 영상|www\.youtube\.com/);
  const sourced = render();
  assert.match(sourced, /자세한 설명/);
  assert.match(sourced, /QW1zCVFDtcM&amp;t=2s/);
});

test('the outlook timeline shows the latest assessment first and filters unrelated statements', async () => {
  assert.match(source, /evidence\?\.date === entry\.date && evidence\.url === entry\.url && evidence\.text\[1\] === entry\.text\[1\]/);
  assert.match(timeline, /reviewedStanceForEntry\(entry.personId, entry.sourced\)/);
  assert.match(timeline, /<CeoProfileDialog person=\{profilePerson\}/);
  assert.doesNotMatch(source, /isLeopold|긍정 · 연구·생산성|부정 · 일자리·AI 통제 위험/);

  const { CeoTimeline, CeoNewsStatement, findCeoNewsStatement } = await tsImport('./CeoTimelineCandidate.tsx', import.meta.url);
  const personId = 'fixture-person';
  const statements = [
    ['notice', '2026-12-30', 'Tesla Christmas/Holiday Update'],
    ['latest', '2026-12-29', 'We launched a new app. Tesla expects revenue to rise next quarter.'],
    ['older', '2026-12-28', 'Tesla expects revenue to decline next quarter.'],
  ].map(([statementId, day, quoteText]) => ({
    statementId, personId, kind: 'social_post', quoteText, quoteLanguage: 'en',
    referenceDate: { value: day, precision: 'day', basis: 'written' },
    evidence: [{ url: `https://example.com/${statementId}`, sourceName: 'Fixture' }],
  }));
  const dataset = {
    persons: [{ personId, displayName: 'Forecast fixture' }],
    roles: [{ personId, companyName: 'Tesla' }], statements,
  };
  const markup = renderToStaticMarkup(createElement(CeoTimeline, { dataset, onOpenNewsStatement() {} }));
  assert.match(markup, /data-person="fixture-person"[^>]*aria-pressed="true"/);
  assert.match(markup, /aria-label="최근 전망".*aria-label="전망 발언".*Tesla expects revenue to rise next quarter\..*부정/s);
  assert.equal(markup.match(/Tesla expects revenue to rise next quarter\./g)?.length, 1);
  assert.match(markup, /role="meter"[^>]*aria-valuemin="-2"[^>]*aria-valuemax="2"[^>]*aria-valuenow="1"[^>]*aria-valuetext="긍정"[^>]*>.*left:75%/s);
  assert.match(markup, /aria-label="뉴스피드에서 발언 보기"/);
  assert.doesNotMatch(markup, /Christmas|new app|전망 미확인|판단 근거|https:\/\/example\.com/);
  const row = findCeoNewsStatement(dataset, personId, 'latest');
  assert.ok(row);
  const news = renderToStaticMarkup(createElement(CeoNewsStatement, { row, personName: 'Forecast fixture' }));
  assert.match(news, /We launched a new app\. Tesla expects revenue to rise next quarter\./);
  assert.match(news, /href="https:\/\/example\.com\/latest"/);
  assert.doesNotMatch(news, /최근 전망|role="meter"/);
});

test('the reviewed Ackman wording appears in the news story with its original source', async () => {
  const { CeoNewsStatement, findCeoNewsStatement } = await tsImport('./CeoTimelineCandidate.tsx', import.meta.url);
  const url = 'https://x.com/BillAckman/status/2132179476377129026';
  const statement = {
    statementId: 'xp_f8b986aea795ba6f', personId: 'bill-ackman', kind: 'social_post',
    quoteText: 'Why individual and corporate flight is a real risk to NY.', quoteLanguage: 'en',
    aiTranslationKo: '개인 및 기업 항공편이 뉴욕에 실질적인 위험인 이유.',
    evidence: [{ url, sourceName: 'X @BillAckman' }],
  };
  const row = findCeoNewsStatement({ statements: [statement] }, statement.personId, statement.statementId);
  assert.ok(row);
  const news = renderToStaticMarkup(createElement(CeoNewsStatement, { row, personName: '빌 애크먼' }));
  assert.match(news, /개인과 기업이 뉴욕을 떠나는 현상/);
  assert.match(news, /Why individual and corporate flight/);
  assert.ok(news.includes(url));
  assert.doesNotMatch(news, /항공편/);
});

test('the reviewed Trump and Leopold outlooks are attached to their existing timeline cards', async () => {
  const [{ investorArchive }, { trumpPolicyEntries }, { reviewedStanceForEntry }] = await Promise.all([
    tsImport('./investorArchive.ts', import.meta.url),
    tsImport('./TrumpPolicyHistory.tsx', import.meta.url),
    tsImport('./InvestorHistory.tsx', import.meta.url),
  ]);
  const examples = [
    { id: 'leopold-aschenbrenner', level: 2, host: 'www.newyorker.com', entries: investorArchive['leopold-aschenbrenner'] },
    { id: 'donald-trump', level: 1, host: 'pressroom.versantmedia.com', entries: trumpPolicyEntries.map(entry => ({ ...entry, source: entry.source[0] })) },
  ];
  for (const { id, entries, level, host } of examples) {
    const outlook = latestStatementOutlook(sortStatementTimeline([...entries]), entry => {
      const reviewed = reviewedStanceForEntry(id, entry);
      return { original: entry.text[1], translation: entry.text[0], scope: reviewed?.scope, reviewedLevel: reviewed?.level };
    });
    assert.equal(outlook?.date, '2026-11-23', id);
    assert.equal(outlook?.stance.level, level, id);
    assert.equal(new URL(outlook.entry.url).hostname, host);
  }
});

test('the source-reviewed 2020 Griffin warning displays as conditional inflation risk', async () => {
  const [{ investorArchive }, { reviewedStanceForEntry }] = await Promise.all([
    tsImport('./investorArchive.ts', import.meta.url),
    tsImport('./InvestorHistory.tsx', import.meta.url),
  ]);
  const id = 'ken-griffin';
  const outlook = latestStatementOutlook(
    investorArchive[id].filter(entry => entry.date === '2020-02-06'),
    entry => {
      const reviewed = reviewedStanceForEntry(id, entry);
      return { original: entry.text[1], translation: entry.text[0], scope: reviewed?.scope, reviewedLevel: reviewed?.level };
    },
  );
  assert.equal(outlook?.date, '2020-02-06');
  assert.equal(outlook.stance.level, -1);
  assert.equal(outlook.stance.scope[1], 'Market risk if inflation occurs');
  assert.match(outlook.entry.text[1], /could catch markets entirely unprepared/);
  assert.equal(outlook.entry.url, 'https://www.econclubny.org/documents/10184/109144/2020GriffinTranscript.pdf#page=21');
});

test('the 2021 Aschenbrenner interview displays as a technology outlook, not a market call', async () => {
  const [{ investorArchive }, { reviewedStanceForEntry }] = await Promise.all([
    tsImport('./investorArchive.ts', import.meta.url),
    tsImport('./InvestorHistory.tsx', import.meta.url),
  ]);
  const id = 'leopold-aschenbrenner';
  const outlook = latestStatementOutlook(
    investorArchive[id].filter(entry => entry.date === '2021-06-23'),
    entry => {
      const reviewed = reviewedStanceForEntry(id, entry);
      return { original: entry.text[1], translation: entry.text[0], scope: reviewed?.scope, reviewedLevel: reviewed?.level };
    },
  );
  assert.equal(outlook?.date, '2021-06-23');
  assert.equal(outlook.stance.level, 1);
  assert.equal(outlook.stance.scope[1], 'Development and use of language models');
  assert.match(outlook.entry.text[1], /could plausibly arrive within five to ten years/);
  assert.match(outlook.entry.text[1], /stressed uncertainty/);
  assert.doesNotMatch(outlook.entry.text[1], /\\bAGI\\b/);
  assert.equal(new URL(outlook.entry.url).hostname, 'www.thendobetter.com');
});

test('the timeline uses the newest dated, timed statement before earlier or undated entries', () => {
  const rows = sortStatementTimeline([
    { id: 'undated', date: null },
    { id: 'earlier-today', date: '2026-12-14', publishedAt: '2026-12-14T01:00:00Z' },
    { id: 'yesterday', date: '2026-12-13', publishedAt: '2026-12-13T23:00:00Z' },
    { id: 'date-only', date: '2026-12-14' },
    { id: 'latest', date: '2026-12-14', publishedAt: '2026-12-14T04:00:00Z' },
  ]);
  assert.deepEqual(rows.map(row => row.id), ['latest', 'earlier-today', 'date-only', 'yesterday', 'undated']);
});

test('only a directional outlook on a relevant subject receives a score', () => {
  const evaluate = (original, translation) => assessStatementStance({ original, translation }).level;
  assert.equal(evaluate('Nvidia’s revenue grew 18% and demand remains strong.'), null);
  assert.equal(evaluate('Nvidia’s revenue grew 18% last quarter.'), null);
  assert.equal(evaluate('Nvidia expects revenue to rise next quarter.'), 1);
  assert.equal(evaluate('Nvidia expects revenue to decline next quarter.'), -1);
  assert.equal(evaluate('In equity markets, the need for cash can trigger selling and burst a bubble.'), -1);
  assert.equal(evaluate('회사는 다음 분기 매출 하향을 예상했습니다.'), -1);
  assert.equal(evaluate('Stocks have upside potential, but the downside risk is meaningful.'), 0);
  assert.equal(evaluate('The economy is hard to predict, so I favor capital preservation.'), 0);
  assert.equal(evaluate('Great to meet the CEO today!'), null);
  assert.equal(evaluate('I never said Nvidia expects strong demand.', '엔비디아 수요는 견조할 것으로 예상했습니다.'), null);
  assert.equal(evaluate('Nvidia expects weak demand.', '엔비디아 수요가 늘어날 것으로 전망했습니다.'), null);
  assert.equal(evaluate('Tesla Christmas/Holiday Update https://t.co/example'), null);
  assert.equal(evaluate('Access the Grok bot in Tesla!'), null);
  assert.equal(evaluate('All vehicles produced with AI4 can be robotaxis.'), null);
  assert.equal(evaluate('Tesla will release the software update next month.'), null);
  assert.equal(evaluate('We’re starting to see AI safety bills. It’s too early for us to take a position.'), 0);
  assert.equal(evaluate('6.3 Astra can create complex software systems.'), null);
});

test('reported positions and observed results are not personal forecasts', async () => {
  const { investorProfiles, reviewedStanceForEntry } = await tsImport('./InvestorHistory.tsx', import.meta.url);
  const burry = investorProfiles['michael-burry'].topics.flatMap(topic => topic.entries)
    .find(entry => entry.date === '2026-11-23' && entry.headline[1] === 'Cut his Nasdaq-100 downside position in half');
  assert.ok(burry);
  assert.equal(reviewedStanceForEntry('michael-burry', burry), null);
  assert.equal(assessStatementStance({ original: burry.text[1], translation: burry.text[0] }).level, null);
  assert.equal(assessStatementStance({ original: 'He reportedly bought calls, positioning for a stock market rebound.' }).level, null);
  assert.equal(assessStatementStance({ original: 'Hopper demand remains strong, and the anticipation for Blackwell is incredible.' }).level, null);
  assert.equal(assessStatementStance({ original: 'Sales in the past quarter were better than expected.' }).level, null);
  const { reviewedCollectedOutlook } = await tsImport('./collectedOutlookReviews.ts', import.meta.url);
  assert.equal(reviewedCollectedOutlook({ statementId: 'st_d100a9844f896ee7', personId: 'jensen-huang',
    quoteText: 'Demand is extraordinary. Capacity is the constraint' }), undefined);
  assert.equal(assessStatementStance({ original: 'Our 13F reflects a share sale. We remain bullish on Microsoft and believe the stock remains undervalued.' }).level, 1);
  assert.equal(assessStatementStance({ original: 'Nvidia expects revenue to grow next quarter.' }).level, 1);
});

test('Rubin economics use the dated source and USD per GW, not the December re-report', async () => {
  const [{ investorArchive }, { reviewedStanceForEntry }, { isSupersededCollectedOutlook }] = await Promise.all([
    tsImport('./investorArchive.ts', import.meta.url),
    tsImport('./InvestorHistory.tsx', import.meta.url),
    tsImport('./collectedOutlookReviews.ts', import.meta.url),
  ]);
  const id = 'jensen-huang';
  const archived = investorArchive[id].find(row => row.url.endsWith('5_00-PM-ET.pdf#page=10'));
  assert.ok(archived);
  const stance = reviewedStanceForEntry(id, archived);
  assert.equal(archived.date, '2026-08-26');
  assert.equal(assessStatementStance({ original: archived.text[1], scope: stance?.scope, reviewedLevel: stance?.level }).level, 1);
  assert.match(archived.text[1], /USD 25 billion per GW.*USD 40 billion per GW/);
  assert.match(archived.text[1], /not realized sales/);
  const echo = { statementId: 'rh_e53ea80ee53383b3', personId: id, kind: 'reported_headline',
    quoteText: 'Will Generate $40 Billion in Revenue Per Gigawatt, Up From $25 Billion for Grace Blackwell' };
  assert.equal(isSupersededCollectedOutlook(echo), true);
  assert.equal(isSupersededCollectedOutlook({ ...echo, statementId: 'distinct-source' }), false);
  assert.equal(isSupersededCollectedOutlook({ ...echo, quoteText: 'New independently dated evidence' }), false);
});

test('assessment evidence preserves both directions for a mixed outlook', () => {
  const stance = assessStatementStance({
    original: 'We shipped an app. Stocks have upside potential. The downside risk is meaningful.',
    translation: '앱을 출시했습니다. 증시에 상승 여력이 있습니다. 하락 위험도 있습니다.',
  });
  assert.equal(stance.level, 0);
  assert.equal(stance.basis.original, 'Stocks have upside potential. The downside risk is meaningful.');
  assert.equal(stance.basis.translation, '증시에 상승 여력이 있습니다. 하락 위험도 있습니다.');
});

test('pessimism about junk-rated AI builders is scoped to financing', () => {
  const headline = 'Musk Sees “Little Hope” for Junk-Rated AI Builders.';
  const stance = assessStatementStance({ original: headline });
  assert.equal(stance.level, -1);
  assert.equal(stance.scope[0], 'AI 인프라 자금 조달');
  assert.equal(stance.basis.original, headline);
});

test('a reviewed collected outlook requires the associated person and the supporting phrase', async () => {
  const { reviewedCollectedOutlook } = await tsImport('./collectedOutlookReviews.ts', import.meta.url);
  const statement = { statementId: 'xp_024e5e5b0c5b9179', personId: 'sam-altman',
    quoteText: 'In the immediate term, the limiters on progress will be around monitorability and alignment.' };
  assert.equal(reviewedCollectedOutlook(statement)?.level, 0);
  assert.equal(reviewedCollectedOutlook({ ...statement, personId: 'different-speaker' }), undefined);
  assert.equal(reviewedCollectedOutlook({ ...statement, quoteText: 'A general product announcement.' }), undefined);
});

test('skip non-outlook updates and keep the most recent assessment with its own date and source', () => {
  const rows = sortStatementTimeline([
    { date: '2026-12-14', original: 'Tesla Christmas/Holiday Update', url: 'https://example.com/update' },
    { date: '2026-12-13', original: 'Tesla’s revenue grew last quarter.', url: 'https://example.com/results' },
    { date: '2026-12-12', original: 'Tesla’s outlook is hard to predict.', url: 'https://example.com/outlook' },
    { date: '2026-12-11', original: 'Tesla expects revenue to grow next quarter.', url: 'https://example.com/earlier' },
    { date: null, original: 'Tesla expects revenue to decline.', url: 'https://example.com/undated' },
  ]);
  const latest = latestStatementOutlook(rows, row => row);
  assert.equal(latest.date, '2026-12-12');
  assert.equal(latest.entry.url, 'https://example.com/outlook');
  assert.equal(latest.stance.level, 0);
  assert.equal(latestStatementOutlook(rows.slice(0, 2), row => row), null);
  assert.equal(latestStatementOutlook(rows.slice(-1), row => row), null);
});

test('historical outlooks stay within one subject and use dates when the evidence was public', () => {
  const entries = sortStatementTimeline([
    { date:'2026-12-10', original:'Nvidia expects revenue to grow.', companyId:'nvda', publishedAt:'2026-12-10T15:30:00Z' },
    { date:'2026-12-09', original:'Nvidia expects revenue to decline.', companyId:'nvda' },
    { date:'2026-12-08', original:'Nvidia expects revenue to rise.', companyId:'nvda', publishedAt:'2026-12-13T09:00:00Z' },
    { date:'2026-12-08', original:'Tesla expects revenue to decline.', companyId:'tsla' },
    { date:'2026-12-07', original:'Nvidia will release the software update next month.', companyId:'nvda' },
    { date:'2026-12-05', original:'AI safety bills are being discussed. It is too early to take a position.' },
    { date:'2026-11', original:'Nvidia expects revenue to fall.', companyId:'nvda' },
  ]);
  assert.equal(outlookAvailabilityDate('2026-12-10','2026-12-10T15:30:00Z'),'2026-12-11');
  assert.equal(outlookAvailabilityDate('2026-02-30'),null);
  const history = statementOutlookHistory(entries, entry=>entry, entry=>entry);
  const changes = history.find(group=>group.companyId==='nvda').points;
  assert.deepEqual(changes.map(({date,level})=>[date,level]),[['2026-12-09',-1],['2026-12-11',1]]);
  assert.equal(history.find(group=>group.companyId==='tsla').points.length,1);
  assert.equal(history.find(group=>group.scope[0]==='AI 안전·규제').points[0].level,0);
});

test('Aschenbrenner’s dated 2020 working paper remains a conditional mixed model result', async () => {
  const [{ investorArchive }, { reviewedStanceForEntry }] = await Promise.all([
    tsImport('./investorArchive.ts', import.meta.url),
    tsImport('./InvestorHistory.tsx', import.meta.url),
  ]);
  const id = 'leopold-aschenbrenner';
  const rows = investorArchive[id].filter(entry => entry.date === '2020-09-30');
  assert.equal(rows.length, 1);
  const [entry] = rows;
  assert.equal(reviewedStanceForEntry(id, entry)?.level, 0);
  assert.equal(reviewedStanceForEntry(id, entry)?.scope[1], 'Economic growth and existential risk (conditional model)');
  assert.match(entry.text[1], /Under moderate parameters/);
  assert.match(entry.text[1], /not an observed finding or a market forecast/);
  assert.doesNotMatch(entry.text[1], /\bAGI\b/);
  assert.equal(entry.url, 'https://philiptrammell.com/static/ERAG_old.pdf#page=2');
});

test('the top person order reacts only to updates on visible outlooks, not hidden newer notices', async () => {
  const { CeoTimeline } = await tsImport('./CeoTimelineCandidate.tsx', import.meta.url);
  const ids = ['newly-verified-forecast','recent-source-forecast','hidden-notice'];
  const make = (personId, statementId, date, quoteText, firstVerifiedAt) => ({
    personId, statementId, kind:'social_post', quoteText, quoteLanguage:'en',
    referenceDate:{value:date,precision:'day',basis:'written'},
    evidence:[{url:`https://example.com/${statementId}`,sourceName:'Fixture'}],
    verification:firstVerifiedAt ? {status:'verified',firstVerifiedAt,lastVerifiedAt:firstVerifiedAt} : undefined,
  });
  const markup = renderToStaticMarkup(createElement(CeoTimeline, {dataset:{
    persons:ids.map(personId=>({personId,displayName:personId})),
    roles:ids.map(personId=>({personId,companyName:'Fixture'})),
    statements:[
      make(ids[0],'old-backfill','2022-12-01','Tesla expects revenue to rise next quarter.','2026-12-27T10:00:00Z'),
      make(ids[0],'recent-visible','2026-12-23','Tesla expects revenue to decline next quarter.'),
      make(ids[1],'latest-source','2026-12-26','Tesla expects revenue to rise next quarter.'),
      make(ids[2],'latest-hidden','2026-12-29','Tesla Christmas/Holiday Update','2026-12-30T10:00:00Z'),
    ],
  }}));
  assert.deepEqual([...markup.matchAll(/data-person="([^"]+)"/g)].map(m=>m[1]).filter(id=>ids.includes(id)), ids);
  assert.match(markup, /data-person="newly-verified-forecast"[^>]*aria-pressed="true"/);
  assert.ok(markup.indexOf('2026.12.23') < markup.indexOf('2022.12.01'));
  assert.doesNotMatch(markup, /Christmas/);
});

test('creator cards lead to YouTube even when news navigation is also available', async () => {
  const { CeoTimeline } = await tsImport('./CeoTimelineCandidate.tsx', import.meta.url);
  const { YoutubeMenu } = await tsImport('../../YoutubeMenu.tsx', import.meta.url);
  const markup = renderToStaticMarkup(createElement(CeoTimeline, {
    dataset: { persons: [], roles: [], statements: [] }, selectedId: 'youtube-migwajang',
    onVideoClick() {}, onOpenNewsStatement() {},
  }));
  assert.match(markup, /href="\/\?video=QW1zCVFDtcM".*긍정.*유튜브 요약.*미과장은 큰 충격 없이/s);
  assert.match(markup, /중립/);
  assert.doesNotMatch(markup, /중립·신중|뉴스피드에서 발언 보기|유튜브 요약 보기/);
  const detail = renderToStaticMarkup(createElement(YoutubeMenu, { linkedVideoId: '6VNVFXXpGe8', onCloseLinkedVideo() {} }));
  assert.match(detail, /<h2[^>]*><a [^>]*href="https:\/\/www.youtube.com\/watch\?v=6VNVFXXpGe8&amp;t=1651s"/);
  assert.match(detail, /발언 요약/);
  assert.doesNotMatch(detail, /<footer|원본 영상 보기/);
});

test('a reported outlook keeps its attribution and is bound to the right person and evidence', async () => {
  const { reviewedCollectedOutlook } = await tsImport('./collectedOutlookReviews.ts', import.meta.url);
  const statement = {statementId: 'rh_dafc812d9c3e2105', personId: 'elon-musk',
    quoteText: 'Musk Sees “Little Hope” for Junk-Rated AI Builders. SpaceX Wins From Nscale’s Pause.'};
  const view = reviewedCollectedOutlook(statement);
  assert.equal(view.level, -1);
  assert.match(view.basis.translation, /투기등급.*비관한 것으로 보도/);
  assert.equal(reviewedCollectedOutlook({...statement, personId: 'another-person'}), undefined);
  assert.equal(reviewedCollectedOutlook({...statement, quoteText: 'Other report.'}), undefined);
});
