import { NasdaqNetChart } from './components/NasdaqPositioning';
import { fetchNasdaqCot, parseNasdaqCot } from '../server/nasdaqCot';
import test from 'node:test';
import assert from 'node:assert/strict';
import { startVisiblePolling } from './screenPolling';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import App from './App';
import { NewsFeed } from './components/NewsFeed';
import { CeoNewsStatement } from './components/ceo/timeline/CeoTimelineCandidate';
import { marketCapLeaders } from '../shared/marketCapLeaders';
import { US_MARKET_CAP_SNAPSHOT } from '../shared/marketCapCompanies';
import { marketCapReleases } from '../server/ceo/marketCapReleases';
import { withFounderArchive } from '../server/ceo/founderArchive';
import { filterFounderProfiles, marketCapFounders } from '../shared/marketCapFounders';
import { ceoSearchDocuments, searchDocuments } from './globalSearch';
import type { CeoDataset } from './ceo/types';
import { EventCard } from './components/EventCard';
import { EventDetailModal } from './components/EventDetailModal';
import { CompanyTabs } from './components/CompanyTabs';
import { MarketScheduleCalendar } from './components/MarketScheduleCalendar';
import { mergeHealthResponse, SystemHealthMenu } from './components/SystemHealthMenu';
import { INVESTING_CHANNELS } from '../server/wallstreet/programmes.mjs';
import { groupNewsFeed, isNewsForCompany, orderNewsCompanies } from './newsFeed';
import type { CompanyProfile, NewsEvent } from './types';

test('company and programme filters show labeled logos and use a no-wrap scroll row', () => {
  const companies = [
    { id: 'spacex', name: 'SpaceX', enabled: true, color: '#fff' },
    { id: 'tsla', name: 'Tesla', enabled: true, color: '#c33' },
    { id: 'googl', name: 'Alphabet / Google', enabled: true, color: '#38bdf8' },
  ] as CompanyProfile[];
  const news = renderToStaticMarkup(createElement(CompanyTabs, {
    companies, selectedCompany: 'tsla', onSelectCompany: () => {},
  }));
  assert.match(news, /aria-pressed="false"[^>]*>[\s\S]*?src="\/company-logos\/spacex.webp"/);
  assert.match(news, /aria-pressed="true"[^>]*>[\s\S]*?src="\/company-logos\/tesla.webp"/);
  assert.match(news, /src="\/company-logos\/google.webp"[^>]*\/><\/span><span class="tl-person-name">Google<\/span>/);
  assert.doesNotMatch(news, /Alphabet \/ Google/);
  assert.match(news, /class="tl-people"/);
  assert.match(news, /class="tl-person-avatar/);
  const youtube = readFileSync(new URL('./components/YoutubeMenu.tsx', import.meta.url), 'utf-8');
  assert.ok(youtube.includes("<ProfileFilters label={t('프로그램 필터','Programme filter')} selected={filter} onSelect={setFilter}"));
  assert.ok(youtube.includes('/ceo-portraits/youtube-${programmeProfiles[id]}.webp'));
  for (const id of ['sampro', 'bullbear', ...INVESTING_CHANNELS.map(channel => channel.id)]) {
    assert.ok(readFileSync(new URL(`../public/ceo-portraits/youtube-${id}.webp`, import.meta.url)).length > 0);
  }
});

test('profile strips keep long names on one line and share the same content gap across tabs', () => {
  const css = readFileSync(new URL('./components/ceo/timeline/timeline.css', import.meta.url), 'utf-8');
  const news = readFileSync(new URL('./components/NewsFeed.tsx', import.meta.url), 'utf-8');
  const youtube = readFileSync(new URL('./components/YoutubeMenu.tsx', import.meta.url), 'utf-8');
  assert.match(css, /\.tl-people>li\{[^}]*width:max-content;min-width:96px/);
  assert.match(css, /\.tl-person-name\{[^}]*white-space:nowrap/);
  assert.deepEqual([...css.matchAll(/\.tl-person-picker\.tl-head\{[^}]*margin-bottom:(\d+)px/g)].map(match => match[1]), ['16']);
  assert.match(news, /className="space-y-4" aria-label=\{t\('뉴스 피드'/);
  assert.match(youtube, /className="min-w-0 space-y-4 text-slate-200"/);
});

test('company profiles follow their newest visible story and retain their order on ties', () => {
  const companyIds = ['spacex', 'tsla', 'googl', 'nvda', 'msft'];
  const companies: CompanyProfile[] = companyIds.map(id => ({
    id, name: id, color: '', enabled: true, searchKeywords: [], coreBusinesses: [],
    importantKeywords: [], lowImportanceKeywords: [],
  }));
  const story = (publishedAt: string, company: string): NewsEvent => ({
    id: publishedAt, title: company, category: '기타', importance: 1, impact: 'neutral', impactRationale: '',
    summaryBulletPoints: [], whyItMatters: '', relatedBusinesses: [], relatedCompanies: [company],
    primarySource: { name: 'News', url: 'https://example.com', title: company, publishedAt },
    relatedSources: [], articleCount: 1, firstSeenAt: publishedAt, isSentToTelegram: false,
  });
  const older = story('2026-12-19T23:30:00-08:00', 'Alphabet / Google');
  const newest = story('2026-12-20T16:45:00+09:00', 'NVIDIA');
  newest.companyImpacts = [{ companyId: 'TSLA', companyName: 'Tesla', impact: 'neutral', rationale: '' }];
  const feed = groupNewsFeed([older, newest]);
  const ordered = orderNewsCompanies(companies, feed);
  const news = renderToStaticMarkup(createElement(CompanyTabs, {
    companies: ordered, selectedCompany: 'tsla', onSelectCompany: () => {},
  }));

  const labels = [...news.matchAll(/<span class="tl-person-name">([^<]+)<\/span>/g)].map(([, label]) => label);
  assert.deepEqual(labels, ['전체', 'tsla', 'nvda', 'googl', 'spacex', 'msft']);
  assert.deepEqual(companies.map(({ id }) => id), companyIds);
  assert.deepEqual(feed.filter(event => isNewsForCompany(event, 'googl')), [older]);
});

test('market-cap companies match issuer names without confusing Anthropic with Ant Group', () => {
  const investment = { relatedCompanies: ['AWS', 'Anthropic', 'Broadcom Inc.', 'Apple', 'Meta Platforms'] };
  assert.deepEqual(['amzn', 'ant', 'avgo', 'aapl', 'meta'].filter(id => isNewsForCompany(investment, id)),
    ['amzn', 'ant', 'avgo', 'aapl', 'meta']);
  assert.equal(isNewsForCompany({ relatedCompanies: ['Ant Group', 'ANT Group', 'Pineapple'] }, 'ant'), false);
  assert.equal(isNewsForCompany({ relatedCompanies: ['Pineapple'] }, 'aapl'), false);
  assert.equal(isNewsForCompany({ relatedCompanies: ['Meta Platforms', 'Metadata'] }, 'meta'), true);
  assert.equal(isNewsForCompany({ relatedCompanies: ['Metadata'] }, 'meta'), false);
  assert.equal(isNewsForCompany({ relatedCompanies: ['Claude maker (NASDAQ: ANT)'] }, 'ant'), true);
});

test('calendar highlights the current KST date without selecting the next event or adding a badge', t => {
  t.mock.timers.enable({apis: ['Date'], now: new Date('2026-12-19T14:59:59Z')});
  const renderCalendar = () => renderToStaticMarkup(createElement(MarketScheduleCalendar));
  const before = renderCalendar();
  assert.match(before, /aria-current="date"[^>]*bg-cyan-950[^>]*>19<\/span>/);
  assert.match(before, /<button[^>]*aria-label="2026-12-23[^"]*"[^>]*aria-pressed="false"/);
  assert.doesNotMatch(before, /오늘|Today|<time /);
  t.mock.timers.setTime(Date.parse('2026-12-19T15:00:00Z'));
  const after = renderCalendar();
  assert.match(after, /aria-current="date"[^>]*bg-cyan-950[^>]*>20<\/span>/);
  assert.match(after, /<button[^>]*aria-label="2026-12-23[^"]*"[^>]*aria-pressed="false"/);
  assert.equal((after.match(/aria-current="date"/g) ?? []).length, 1);
  t.mock.timers.setTime(Date.parse('2026-12-23T00:00:00Z'));
  const eventToday = renderCalendar();
  assert.match(eventToday, /<button[^>]*aria-label="2026-12-23[^"]*"[^>]*aria-pressed="true" aria-current="date"[^>]*bg-cyan-950[^>]*>23/);
  assert.match(eventToday, /<time[^>]*>2026-12-23 /);
});

test('visible screen refreshes each minute, pauses hidden, resumes immediately, and cleans up', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const visibility = Object.assign(new EventTarget(), { hidden: false });
  let calls = 0;
  const stop = startVisiblePolling(() => { calls++; }, visibility);
  assert.equal(calls, 1);
  t.mock.timers.tick(59_999); assert.equal(calls, 1);
  t.mock.timers.tick(1); assert.equal(calls, 2);
  visibility.hidden = true; visibility.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(600_000); assert.equal(calls, 2);
  visibility.hidden = false; visibility.dispatchEvent(new Event('visibilitychange'));
  assert.equal(calls, 3);
  t.mock.timers.tick(60_000); assert.equal(calls, 4);
  stop();
  visibility.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(60_000); assert.equal(calls, 4);
});

test('a screen mounted in a hidden tab waits until it becomes visible', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const visibility = Object.assign(new EventTarget(), { hidden: true });
  let calls = 0;
  const stop = startVisiblePolling(() => { calls++; }, visibility);
  t.mock.timers.tick(600_000); assert.equal(calls, 0);
  visibility.hidden = false; visibility.dispatchEvent(new Event('visibilitychange'));
  assert.equal(calls, 1);
  stop();
});

test('market polling uses its own three-minute interval', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const visibility = Object.assign(new EventTarget(), { hidden: false });
  let calls = 0;
  const stop = startVisiblePolling(() => { calls++; }, visibility, 180_000);
  t.mock.timers.tick(179_999);
  assert.equal(calls, 1);
  t.mock.timers.tick(1);
  assert.equal(calls, 2);
  stop();
});

test('public app keeps five navigation destinations and ignores the former admin URL flag', () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true, value: { location: { search: '?admin=1' } },
  });
  try {
    const markup = renderToStaticMarkup(createElement(App));
    for (const publicLabel of ['전망', '유튜브 요약', '뉴스 피드', '전략', '미국 시스템']) {
      assert.match(markup, new RegExp(publicLabel));
    }
    assert.match(markup, /https:\/\/t\.me\/dsoom_news/);
    assert.doesNotMatch(markup, /CEO 발언|관리자|Admin settings|로그인|Manual poll|aria-label="설정"/i);
  } finally {
    if (prior) Object.defineProperty(globalThis, 'window', prior);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('public news detail retains summary and sources without disclosing operational diagnostics', () => {
  const event = {
    id: 'visible-1', title: '공개 뉴스 제목: Alphabet / Google', originalTitle: 'Public article', category: '기타',
    importance: 0, primarySource: { name: '공개 출처', url: 'https://example.com/story' },
    relatedSources: [], relatedCompanies: ['Alphabet / Google'], summaryBulletPoints: ['공개 뉴스 요약'],
    impact: 'neutral', firstSeenAt: '2026-12-17T10:00:00Z', analysisStatus: 'failed',
    analysisError: 'private-diagnostic-sentinel', skipReason: 'private-skip-sentinel',
    analysisDeferredReason: 'private-retry-sentinel', analysisRetryCount: 2,
    isSentToTelegram: true,
  } as NewsEvent;
  const markup = renderToStaticMarkup(createElement(EventDetailModal, { event, onClose: () => {} }));
  assert.match(markup, /공개 뉴스 요약/);
  assert.doesNotMatch(markup, /#Google|최초 발견|First seen/);
  assert.match(markup, /<h2[^>]*>\s*<a [^>]*href="https:\/\/example\.com\/story"[^>]*>공개 뉴스 제목: Alphabet \/ Google/);
  const card = renderToStaticMarkup(createElement(EventCard, { event, onOpenDetail: () => {} }));
  assert.match(card, />Google<\/p>/);
  assert.match(card, />공개 뉴스 제목: Alphabet \/ Google<\/h2>/);
  assert.match(markup, /https:\/\/example\.com\/story/);
  assert.doesNotMatch(markup, /private-.*?-sentinel|Telegram|관리자|재분석|재시도 횟수/i);
});

test('system panels show dated economic readings, currencies and changes in place of descriptions', () => {
  const html = renderToStaticMarkup(createElement(SystemHealthMenu));
  assert.equal(html.match(/data-open-from-search="[^"]*" aria-haspopup="dialog"/g)?.length, 5);
  assert.doesNotMatch(html, /id="us-metric-detail"|aria-expanded/);
  assert.match(html, /4\.42조 달러.*2026년 3분기/s);
  assert.match(html, /4,175억 달러.*자사주 매입.*배당.*잠정 482개사/s);
  assert.match(html, /56\.33%.*-0\.48%p.*IMF COFER/s);
  assert.match(html, /-1\.294.*\+0\.023.*OFR FSI/s);
  assert.match(html, /R&amp;D 지출 \/ GDP · 2023년.*3\.44%.*경상수지/s);
  assert.match(html, /-291억 달러.*2026년 10월.*미국 재무부 TIC/s);
  assert.match(html, /103\.6조 달러.*IMF PIP.*8\.07조 달러.*-232\.2억 달러.*ICI/s);
  assert.doesNotMatch(html, /확인할 수 있습니다|차지하는 비중입니다|공식 출처|원문/);
});

test('supplementary sources retain the latest valid point and reject incorrect periods or units', () => {
  const next = mergeHealthResponse({additional: {
    cofer: [{date: '2026-Q4', value: 56}, {date: '2026-Q5', value: 54}, {date: '2027-Q1', value: 103}],
    ofr: [{date: '2026-12-17', value: 0}, {date: '2027-02-30', value: 1}],
    mmf: [{date: '2026-12-23', value: -1}], tic: [null, {date: '2026-11', value: -10}],
  }});
  assert.equal(next.additional.cofer.current.value, 56);
  assert.equal(next.additional.ofr.current.value, 0);
  assert.equal(next.additional.mmf, undefined);
  assert.equal(next.additional.tic.current.value, -10);
  const stale = mergeHealthResponse({additional: {cofer: [{date: '2026-Q3', value: 45}], ofr: 'invalid'}}, next);
  assert.equal(stale.additional.cofer.current.value, 56);
  assert.equal(stale.additional.ofr.current.value, 0);
  assert.match(stale.additional.tic.note, /이전 조회값/);
});

test('the public entry and menu modules do not reference admin controls or diagnostics', () => {
  const modules = ['./App.tsx', './components/Header.tsx', './components/EventDetailModal.tsx',
    './components/YoutubeMenu.tsx', './components/ceo/CeoMenu.tsx',
    './components/StrategyMenu.tsx', './components/SystemHealthMenu.tsx'];
  for (const module of modules) {
    const source = readFileSync(new URL(module, import.meta.url), 'utf-8');
    assert.doesNotMatch(source, /\/api\/(?:admin|auth|settings|ops\/health)|AdminLoginModal|AdminSettings|AdminOperations|CeoKoAdmin|requestCeoRefresh/, module);
  }
});

test('official CFTC positions preserve report dates and compute net and prior change', () => {
  const row = (date: string, a: number, b: number, c: number, d: number) => ({
    cftc_contract_market_code: '209742', futonly_or_combined: 'FutOnly', report_date_as_yyyy_mm_dd: date,
    asset_mgr_positions_long: a, asset_mgr_positions_short: b, lev_money_positions_long: c, lev_money_positions_short: d,
  });
  const latest = row('2026-12-14T00:00:00.000',112414,33554,51381,54554);
  const prior = row('2026-12-08T00:00:00.000',114430,32786,49340,50170);
  const result = parseNasdaqCot([prior, latest]);
  assert.deepEqual(result.history.map(row => row.date), ['2026-12-08', '2026-12-14']);
  assert.equal(result.latest.assetManagers.net, 78860);
  assert.equal(result.latest.leveragedFunds.net, -3173);
  assert.deepEqual(result.change, { assetManagers: -2784, leveragedFunds: -2343 });
  assert.throws(() => parseNasdaqCot([latest, {...prior, cftc_contract_market_code:'209747'}]));
  assert.throws(() => parseNasdaqCot([latest, {...prior, futonly_or_combined:'Combined'}]));
  assert.throws(() => parseNasdaqCot([latest, {...prior, lev_money_positions_short:''}]));
  assert.throws(() => parseNasdaqCot([latest, latest]));
});

test('twice-weekly CFTC history keeps all dated observations beyond the old 70-row cap', async t => {
  const fixture = Array.from({ length: 104 }, (_, index) => ({
    cftc_contract_market_code: '209742', futonly_or_combined: 'FutOnly',
    report_date_as_yyyy_mm_dd: new Date(Date.UTC(2026, 11, 14 - Math.floor(index / 2) * 7 - (index % 2) * 3)).toISOString().slice(0, 23),
    asset_mgr_positions_long: '7', asset_mgr_positions_short: '3', lev_money_positions_long: '5', lev_money_positions_short: '6',
  }));
  const stub = t.mock.method(globalThis, 'fetch', async (request: URL) => {
    assert.equal(request.searchParams.get('futonly_or_combined'), 'FutOnly');
    const limit = Number(request.searchParams.get('$limit'));
    if (limit > 1) assert.equal(request.searchParams.get('$where'),
      "report_date_as_yyyy_mm_dd between '2025-12-14T00:00:00.000' and '2026-12-14T00:00:00.000'");
    return Response.json(fixture.slice(0, limit));
  });
  const result = await fetchNasdaqCot();
  assert.equal(stub.mock.callCount(), 2);
  assert.equal(result.history.length, fixture.length);
  assert.equal(result.history[0].date, fixture[fixture.length - 1].report_date_as_yyyy_mm_dd.slice(0, 10));
});

test('strategy positioning shows just the open net chart with two labeled series', () => {
  const row = (date: string) => ({
    cftc_contract_market_code: '209742', futonly_or_combined: 'FutOnly',
    report_date_as_yyyy_mm_dd: date, asset_mgr_positions_long: 12, asset_mgr_positions_short: 4,
    lev_money_positions_long: 6, lev_money_positions_short: 9,
  });
  const data = parseNasdaqCot([row('2026-12-08'), row('2026-12-14')]);
  const markup = renderToStaticMarkup(createElement(NasdaqNetChart, { data }));
  assert.match(markup, /<svg.*role="img"/);
  assert.match(markup, /<svg[^>]*class="[^"]*w-full[^"]*"[^>]*viewBox="0 0 360 176"/);
  assert.doesNotMatch(markup, /max-w-/);
  assert.match(markup, /자산운용사·기관/);
  assert.match(markup, /레버리지 펀드/);
  assert.doesNotMatch(markup, /CFTC 신고대상 합계|CFTC reportable positions|원자료|href=/);
  assert.equal((markup.match(/<circle /g) ?? []).length, 4);
  assert.doesNotMatch(markup, /<(?:table|dl|details)\b|직전 대비|기준일별 값/);
});

test('missing US feeds retain dated saved history until each live series is available', () => {
  const missing = mergeHealthResponse({ us: { growth: null }, usHistory: { growth: [] } });
  for (const series of Object.values(missing.metrics)) {
    assert.match(series.note, /저장값/);
    assert.ok(series.history.length >= 4);
    assert.deepEqual(series.history.at(-1), series.current);
    assert.ok(series.history.every((point, i) => !i || point.date > series.history[i - 1].date));
  }
  const growth = { date: '2026-10-01', value: 3 };
  const live = mergeHealthResponse({ us: { growth }, usHistory: { growth: [growth] } }, missing);
  assert.equal(live.metrics.growth.note, '');
  assert.deepEqual(live.metrics.growth.history, [growth]);
  const failed = mergeHealthResponse({}, mergeHealthResponse({}, live));
  assert.match(failed.metrics.growth.note, /이전 조회값/);
  assert.deepEqual(failed.metrics.growth.current, growth);
  assert.match(failed.metrics.profits.note, /저장값/);
});

test('system keeps complete comparison rows and valid readings across bad and partial refreshes', () => {
  const initial = mergeHealthResponse(null);
  const worldBank = Object.fromEntries(['USA', 'CHN', 'EUU', 'JPN', 'IND', 'KOR', 'WLD']
    .map(code => [code, [[100, 2, null, 0, -10]]]));
  const growth = { date: '2025-10-01', value: 0 };
  const payload = { years: [2025], latestYear: 2025, worldBank, us: { growth }, usHistory: { growth: [null, growth] } };
  const valid = mergeHealthResponse(payload, initial);
  assert.equal(valid.comparison.worldBank, worldBank);
  assert.deepEqual(valid.metrics.growth.history, [growth]);
  assert.equal(valid.metrics.growth.current.value, 0);
  for (const invalid of [
    null, {}, { error: 'unavailable' }, { ...payload, latestYear: 2026 },
    { ...payload, years: [] }, { ...payload, worldBank: { ...worldBank, WLD: [] } },
    { ...payload, worldBank: { ...worldBank, USA: [[1, 'bad', null, 4, 1]] } },
  ]) {
    assert.equal(mergeHealthResponse(invalid).comparison, initial.comparison);
    assert.equal(mergeHealthResponse(invalid, valid).comparison, valid.comparison);
  }
  const partial = mergeHealthResponse({ us: { growth: { date: null, value: 50 }, debt: { date: '2024', value: 112 } } }, valid);
  assert.equal(partial.metrics.growth.current, growth);
  assert.match(partial.metrics.growth.note, /이전 조회값/);
  assert.equal(partial.metrics.debt.note, '');
  assert.equal(partial.metrics.debt.current.value, 112);
  assert.equal(mergeHealthResponse(payload, partial).metrics.growth.note, '');
});

test('article detail uses one native dialog and keeps sources without repeated placeholder lines', () => {
  const event = {
    id: 'short', title: 'A news headline', originalTitle: 'A news headline', category: '기타',
    primarySource: { name: 'Publisher', url: 'https://example.org/a', publishedAt: '2026-12-20T22:00:00Z' },
    relatedSources: [{ name: 'Wire', title: 'Related headline', url: 'https://example.org/b' }],
    summaryBulletPoints: ['A news headline   Publisher', '출처: Publisher [TIER3] (2026. 12. 20.)'],
    importance: 0, analysisStatus: 'skipped', relatedCompanies: ['Google'], firstSeenAt: '2026-12-20T23:00:00Z',
  } as NewsEvent;
  const html = renderToStaticMarkup(createElement(EventDetailModal, { event, onClose() {} }));
  assert.match(html, /<dialog[^>]+detail-dialog.*<header.*Publisher.*2026년 12월 21일.*method="dialog".*<h2/s);
  assert.equal(html.match(/A news headline/g)?.length, 1);
  assert.doesNotMatch(html, /출처: Publisher|뉴스 상세|\[TIER3\]/);
  assert.match(html, /<h2[^>]*><a [^>]*href="https:\/\/example.org\/a"[^>]*>A news headline/);
  assert.match(html, /<section[^>]*><h3>기사 정보<\/h3>/);
  assert.equal(html.match(/<a /g)?.length, 1);
  assert.doesNotMatch(html, /Related headline|example\.org\/b/);
  assert.doesNotMatch(html, /<footer|원문 보기/);
});

test('article rating is visible without a disclosure, hashtags or discovery time', () => {
  const event = {
    title: 'Senate passes AI chip export controls amid Nvidia scandal', category: '기타',
    primarySource: { name: 'Quartz', url: 'https://example.org/story', publishedAt: '2026-12-20T21:32:00Z' },
    analysisStatus: 'screened', screening: {score: 3}, sourceTier: 'tier3',
    relatedCompanies: ['NVIDIA'], firstSeenAt: '2026-12-20T22:05:00Z',
  } as NewsEvent;
  const html = renderToStaticMarkup(createElement(EventDetailModal, { event, onClose() {} }));
  assert.match(html, /Quartz.*오전 6:32.*<h3>기사 정보<\/h3><p>기타 · 간단 평가 3★ · Tier 3 일반매체<\/p>/s);
  assert.doesNotMatch(html, /<details|<summary|#NVIDIA|최초 발견|오전 7:05/);
});

test('both backtest tables are permanent sections with searchable headings', async () => {
  const { BacktestSection } = await import('./components/StrategyMenu');
  const html = renderToStaticMarkup(createElement(BacktestSection, {
    variant: 'sample', setVariant() {},
    bt: {
      monthly: 1_000_000, dataEnd: '2026-11-06', order: ['qqq'],
      variants: { sample: { name: '예시', label: 'Sample', period: ['2008-11-20', '2026-11-06'],
        strategies: { qqq: { label: 'QQQ', note: '', curve: [['2008-11-20', 100, 0]] } } } },
      startRange: [2008, 2023], fiveRange: [2008, 2021], summary: {},
      startYears: [{year: 2008, qqq: [12, -23]}], fiveYear: [{year: 2021, qqq: 15}],
    },
  }));
  assert.doesNotMatch(html, /<details|<summary|data-open-from-search/);
  assert.match(html, /<h3 id="strategy-start-years"[^>]*>매년 1월 시작 결과 \(2008–2023\)<\/h3>.*?12\.00%/s);
  assert.match(html, /<h3 id="strategy-five-year"[^>]*>5년 보유 구간별 결과 \(2008~2021년 시작\)<\/h3>.*?2021~2026.*?15\.00%/s);
});

test('strategy values overlay the chart without adding a row below it', async () => {
  const { LineChart } = await import('./components/StrategyLineChart');
  const html = renderToStaticMarkup(createElement(LineChart, {
    lines: [{key: 'qqq', label: 'QQQ', color: 'blue', points: [{ t: 1000, y: 1 }, { t: 2000, y: 3 }]}],
    ariaLabel: 'Example chart', yFormat: String,
  }));
  assert.match(html, /QQQ.*<polyline/);
  assert.match(html, /<div class="relative isolate"><svg.*<\/svg><div aria-live="polite"[^>]*class="pointer-events-none absolute /s);
  assert.doesNotMatch(html, /그래프 위를 누르거나|Tap or hover/);
});

test('global search separates an unassessed post from a supported outlook', async () => {
  const { ceoSearchDocuments, searchMenuLabels } = await import('./globalSearch');
  const personId = 'fixture';
  const results = ceoSearchDocuments({
    persons: [{personId, displayName: '테스트'}], roles: [{personId, companyName: 'Tesla'}],
    statements: ['We have launched an app.', 'Tesla expects revenue to rise next quarter.'].map((quoteText, index) => ({
      personId, statementId: String(index), quoteText, kind: 'social_post', evidence: [{url: 'https://example.org/news'}],
    })),
  } as unknown as import('./ceo/types').CeoDataset, 'ko').map(d => d.result);
  assert.deepEqual(searchMenuLabels.ceo, ['전망', 'Outlook']);
  assert.equal(results.find(d => d.id === '0')?.menu, 'news');
  assert.equal(results.find(d => d.id === '1')?.menu, 'ceo');
});

test('a missing or invalid source keeps the title readable without a clickable URL', async () => {
  const { DetailDialog } = await import('./components/DetailDialog');
  for (const href of [undefined, 'javascript:void(0)', 'bad link']) {
    const html = renderToStaticMarkup(createElement(DetailDialog, { source: 'Fixture', date: null, title: 'A headline', href, onClose() {} }));
    assert.match(html, /<h2[^>]*>A headline<\/h2>/);
    assert.doesNotMatch(html, /href=|<footer/);
  }
});

test('a syndicated wire story links once to the verified original and omits headline-only snippets', () => {
  const title = 'Congress rushes to tighten AI export controls in aftermath of Nvidia investigations - cbs19.tv';
  const primarySource = { title, name: 'Wire', url: 'https://news.google.com/rss/articles/example', publishedAt: '2026-12-20T20:49:16Z' };
  const event = { title, primarySource, originalTitle: title, category: '기타', sourceTier: 'tier3',
    relatedSources: [{ name: 'Herald Bulletin', url: 'https://www.heraldbulletin.com/news/example', title }],
    summaryBulletPoints: [title.replace(' - ', ' ')], analysisStatus: 'screened', screening: { score: 2 },
  } as NewsEvent;
  const detail = (event: NewsEvent) => renderToStaticMarkup(createElement(EventDetailModal, { event, onClose() {} }));
  const html = detail(event);
  assert.match(html, /Associated Press.*<h2[^>]*><a [^>]*href="https:\/\/apnews.com\/article\/nvidia-.*154d0d0aa1d72b540fdd49ca5e1e7cac"/s);
  assert.equal(html.match(/Congress rushes/g)?.length, 1);
  assert.equal(html.match(/<a /g)?.length, 1);
  assert.doesNotMatch(html, /heraldbulletin|cbs19|news\.google/);
  assert.match(html, /간단 평가 2★/);
  const later = detail({ ...event, primarySource: { ...primarySource, publishedAt: '2026-12-22T11:00:00Z' } });
  assert.match(later, /news\.google/);
  const mirror = { ...primarySource, url: 'https://heraldbulletin.com/limited', title: 'A second article' };
  const alt = detail({ ...event, title: mirror.title, primarySource: mirror, relatedSources: [
    { ...mirror, title: 'A different article', url: 'https://example.org/different' },
    { ...mirror, url: 'javascript:void(0)' }, { ...mirror, url: 'https://example.org/correct' },
  ] });
  assert.match(alt, /https:\/\/example.org\/correct/);
  assert.doesNotMatch(alt, /limited|different|javascript:/);
});

test('the ten companies have nine distinct CEO profiles even before any statements arrive', () => {
  const companies = US_MARKET_CAP_SNAPSHOT.companyIds.map(id => ({ id, name: id, enabled: true })) as CompanyProfile[];
  const html = renderToStaticMarkup(createElement(NewsFeed, { companies, events: [], selection: {kind:'all'},
    onSelect() {}, onOpenEvent() {} }));
  const names = [...html.matchAll(/class="tl-person-name">([^<]+)</g)].map(m => m[1]);
  const ids = new Set<string>();
  for (const id of US_MARKET_CAP_SNAPSHOT.companyIds) {
    const leader = marketCapLeaders[id];
    ids.add(leader.id);
    assert.equal(names.filter(n => n === leader.ko).length, 1);
    assert.ok(html.includes('/ceo-portraits/' + leader.id + '.webp'));
    assert.ok(readFileSync(new URL('../public/ceo-portraits/' + leader.id + '.webp', import.meta.url)).length);
  }
  assert.equal(ids.size, 9);
  assert.match(html, /spacex · tsla CEO/);
});

test('selecting a founder keeps the profile strip without a duplicate header or year selector', () => {
  for (const { id, ko } of marketCapFounders.values()) {
    const html = renderToStaticMarkup(createElement(NewsFeed, {
      companies: [], events: [], selection: { kind: 'person', id }, onSelect() {}, onOpenEvent() {},
    }));
    assert.ok(html.includes('class="tl-person-name">' + ko + '</span>'));
    assert.doesNotMatch(html, /<h2\b|<select\b/);
  }
});

test('excluded founders stay out of the feed and search even with a cached roster', () => {
  const excluded = [
    'steve-wozniak', 'jb-straubel', 'daniela-amodei', 'jack-clark',
    'ronald-wayne', 'chris-malachowsky', 'curtis-priem', 'martin-eberhard', 'marc-tarpenning',
    'ian-wright', 'henry-samueli', 'henry-nicholas', 'dustin-moskovitz', 'chris-hughes',
    'eduardo-saverin', 'andrew-mccollum', 'jared-kaplan', 'chris-olah', 'sam-mccandlish', 'tom-brown',
  ];
  const active = withFounderArchive({ persons: [], roles: [], statements: [] } as unknown as CeoDataset) as CeoDataset;
  const cached = {
    ...active,
    persons: [...active.persons, ...excluded.map(personId => ({ ...active.persons[0], personId, displayName: personId }))],
    roles: [...active.roles, ...excluded.map(personId => ({ ...active.roles[0], personId }))],
    statements: [...active.statements, ...excluded.map(personId => ({ ...active.statements[0], personId }))],
  };
  const visible = filterFounderProfiles(cached);
  assert.deepEqual(visible, active);
  assert.deepEqual(filterFounderProfiles({ ...cached, persons: active.persons }), active);
  assert.deepEqual(withFounderArchive(cached), active);
  assert.equal(cached.persons.length, active.persons.length + excluded.length);
  const html = renderToStaticMarkup(createElement(NewsFeed, { companies: [], events: [], selection: { kind: 'all' },
    onSelect() {}, onOpenEvent() {} }));
  const docs = ceoSearchDocuments(visible, 'ko');
  for (const id of excluded) {
    assert.ok(!marketCapFounders.has(id));
    assert.ok(!html.includes('/ceo-portraits/' + id + '.webp'));
    assert.ok(!docs.some(({ result }) => 'personId' in result && result.personId === id));
  }
  assert.deepEqual(new Set(marketCapFounders.keys()), new Set([
    'larry-page', 'sergey-brin', 'jeff-bezos', 'bill-gates',
    'jensen-huang', 'elon-musk', 'mark-zuckerberg', 'dario-amodei',
  ]));
});

test('the eight visible founders retain their affiliations and statements on repeat reads', () => {
  const empty = { roles: [], persons: [], statements: [] } as unknown as CeoDataset;
  const archive = withFounderArchive(empty) as CeoDataset;
  assert.deepEqual(new Set(archive.roles.map(role => role.companyId)),
    new Set(['googl', 'amzn', 'msft', 'nvda', 'spacex', 'tsla', 'meta', 'ant']));
  assert.deepEqual(new Set(archive.statements.map(s => s.personId)), new Set(marketCapFounders.keys()));
  assert.equal(archive.persons.length, marketCapFounders.size);
  assert.deepEqual(withFounderArchive(archive), archive);
  assert.equal(empty.statements.length, 0);
  assert.equal(new Set(archive.statements.map(s => s.statementId)).size, archive.statements.length);
  for (const s of archive.statements) {
    assert.ok(s.referenceDate.value >= '2020-01-01');
    assert.equal(s.evidence[0].articlePublishedAt, s.referenceDate.value);
    assert.match(s.evidence[0].url, /^https:\/\//);
    assert.equal(s.roleTitleAtTime, s.companyId === 'openai' ? '오픈AI 연구 담당 부사장' : '창업자');
    assert.equal(s.kind === 'direct_quote', !!s.quoteText);
  }
  const original = archive.statements[0];
  const existing = { ...original, statementId: 'original',
    evidence: original.evidence.map(e => ({ ...e, url: e.url.endsWith('/') ? e.url.slice(0, -1) : e.url + '/' })) };
  const merged = withFounderArchive({ ...empty, statements: [existing] });
  assert.equal(merged.statements.length, archive.statements.length);
  assert.equal(merged.statements[0], existing);
  const docs = ceoSearchDocuments(archive, 'ko');
  for (const [name, id] of [['래리페이지', 'larry-page'], ['제프베조스', 'jeff-bezos'], ['Jeff Bezos', 'jeff-bezos']]) {
    const [first] = searchDocuments(docs, name);
    assert.equal(first.menu, 'news');
    assert.equal(first.id, id);
  }
  assert.ok(searchDocuments(docs, '제프베조스 2020').length >= 2);
  const statement = archive.statements.find(s => s.personId === 'larry-page' && s.kind === 'paraphrase');
  const row = { entry: { key: 'founder', personId: statement.personId, statement, date: statement.referenceDate.value } };
  const html = renderToStaticMarkup(createElement(CeoNewsStatement, {
    row: row as unknown as Parameters<typeof CeoNewsStatement>[0]['row'], personName: '래리 페이지', onClose() {},
  }));
  assert.match(html, /게시일 .*보도 요약/s);
  assert.doesNotMatch(html, /<blockquote|원문 발췌|<details/);
  assert.equal(html.match(/<a /g)?.length, 1);
});

test('founder records cover 2020–2026 and distinguish historical roles and filings from speech', () => {
  const archive = withFounderArchive({ persons: [], roles: [], statements: [] } as unknown as CeoDataset) as CeoDataset;
  for (const id of marketCapFounders.keys()) {
    const years = new Set(archive.statements.filter(s => s.personId === id).map(s => s.referenceDate.value.slice(0, 4)));
    for (let year = 2020; year <= 2026; year++) assert.ok(years.has(String(year)), id + ' ' + year);
  }
  const departure = archive.statements.find(s => s.personId === 'dario-amodei' && s.referenceDate.value.startsWith('2020'));
  assert.equal(departure.companyId, 'openai');
  assert.equal(departure.kind, 'direct_quote');
  const filings = archive.statements.filter(s => s.kind === 'disclosure');
  assert.ok(filings.length);
  for (const s of filings) {
    assert.ok(!s.quoteText && !s.evidence[0].excerpt);
    assert.match(s.evidence[0].url, /^https:\/\/www\.sec\.gov\/Archives\//);
  }
  const statement = filings.find(s => s.personId === 'larry-page' && s.referenceDate.value.startsWith('2020'));
  const docs = ceoSearchDocuments(archive, 'ko');
  const doc = docs.find(d => d.result.id === statement.statementId);
  assert.equal(doc.result.menu, 'news');
  assert.match(doc.result.title, /지분 공시/);
  const row = { entry: { key: 'filing', personId: statement.personId, statement, date: statement.referenceDate.value } };
  const html = renderToStaticMarkup(createElement(CeoNewsStatement, {
    row: row as unknown as Parameters<typeof CeoNewsStatement>[0]['row'], personName: '래리 페이지', onClose() {},
  }));
  assert.match(html, /공시일 2020\.04\.24.*지분 공시.*의결권/s);
  assert.doesNotMatch(html, /발언|<blockquote|원문 발췌|<details/);
  assert.equal(html.match(/<a /g)?.length, 1);
});

test('attributed company releases and translated posts show original excerpts immediately and only once', () => {
  const dataset = { roles: [], persons: [], statements: [] } as unknown as CeoDataset;
  const additions = marketCapReleases(dataset);
  assert.equal(additions.statements.length, 4);
  assert.equal(additions.roles.length, 4);
  assert.equal(additions.persons.length, 4);
  assert.equal(dataset.statements.length, 0);
  assert.equal(marketCapReleases({ ...dataset, ...additions } as unknown as CeoDataset).statements.length, 0);
  for (const statement of [...additions.statements, {kind: 'social_post', personId: 'bill-ackman',
    quoteText: 'A thoughtful piece on cyber and frontier labs.', aiTranslationKo: '사이버 보안에 관한 글입니다.',
    evidence: [{url: 'https://example.org/statement'}] }]) {
    const row = { entry: { key: 'test', personId: statement.personId, statement, date: '2026-12-20' } };
    const html = renderToStaticMarkup(createElement(CeoNewsStatement, {
      row: row as unknown as Parameters<typeof CeoNewsStatement>[0]['row'], personName: statement.personId, onClose() {},
    }));
    assert.match(html, /<h3>원문 발췌<\/h3><blockquote/);
    assert.doesNotMatch(html, /<details|<summary/);
    assert.equal(html.split(statement.quoteText).length, 2);
    assert.equal(html.match(/<a /g)?.length, 1);
  }
});

test('video publication date is explicit when the actual interview day is unknown',()=>{
  const statement={kind:'video_quote',personId:'bill-gates',referenceDate:{value:'2026-12-11',precision:'day',basis:'video'},
    quoteText:'A statement about the year ahead.',evidence:[{url:'https://example.org/video'}]};
  const row={entry:{key:'video',personId:statement.personId,statement,date:statement.referenceDate.value}};
  const html=renderToStaticMarkup(createElement(CeoNewsStatement,{
    row:row as unknown as Parameters<typeof CeoNewsStatement>[0]['row'],personName:'빌 게이츠',onClose(){},
  }));
  assert.match(html,/영상 공개일 2026\.12\.11 · 발언일 미상/);
  assert.equal(html.match(/<a /g)?.length,1);
});
