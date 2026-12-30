import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { tsImport } from 'tsx/esm/api';

const { CeoTimeline, CeoNewsStatement, findCeoNewsStatement, statementPreview, useCeoTimeline } =
  await tsImport('./CeoTimelineCandidate.tsx', import.meta.url);
const { FeedCard } = await tsImport('../../EventCard.tsx', import.meta.url);
const { ceoSearchDocuments } = await tsImport('../../../globalSearch.ts', import.meta.url);
const { withFounderArchive } = await tsImport('../../../../server/ceo/founderArchive.ts', import.meta.url);
const dataset = withFounderArchive({ persons: [], roles: [], statements: [] });

test('a speaker’s verdict follows only the matching statement to the feed, deep link and dialog', () => {
  const personId = 'bill-ackman';
  const statements = [
    ['listing', 'Consider their shares. Assuming a public listing, we estimate $100 million of share value will be created.'],
    ['other', 'Interesting.'],
    ['down', 'This policy could trigger a recession.'],
    ['wait', 'It is too early to provide guidance.'],
  ].map(([statementId, quoteText]) => ({
    personId, statementId, kind: 'social_post', quoteText, quoteLanguage: 'en',
    referenceDate: { value: '2026-12-21', precision: 'day', basis: 'written' },
    evidence: [{ url: `https://example.com/${statementId}`, sourceName: 'X' }],
  }));
  const data = { persons: [{ personId, displayName: '빌 애크먼' }], roles: [{ personId, companyName: 'Pershing' }], statements };
  let timeline;
  function Capture() { timeline = useCeoTimeline(data); return null; }
  renderToStaticMarkup(createElement(Capture));
  for (const [id, label, english] of [['listing', '긍정', 'Positive'], ['down', '부정', 'Negative'],
    ['wait', '중립', 'Neutral'], ['other', undefined, undefined]]) {
    const key = personId + ':' + id;
    const row = timeline.newsByPerson.get(personId).find(r => r.entry.key === key);
    const outlook = timeline.outlookByPerson.get(personId).find(r => r.entry.key === key);
    assert.equal(row.assessment, outlook?.assessment);
    const direct = findCeoNewsStatement(data, personId, id);
    assert.deepEqual(direct.assessment, row.assessment);
    const preview = statementPreview(row, false);
    assert.equal(preview.badge?.label, label);
    assert.equal(statementPreview(row, true).badge?.label, english);
    const card = renderToStaticMarkup(createElement(FeedCard, { label: '빌 애크먼', ...preview, onClick() {} }));
    const dialog = renderToStaticMarkup(createElement(CeoNewsStatement, { row: direct, personName: '빌 애크먼', onClose() {} }));
    if (label) {
      assert.ok(card.includes(`aria-label="빌 애크먼 · ${label} · ${outlook.assessment.scope[0]}`));
      for (const html of [card, dialog]) {
        assert.ok(html.includes(`>${label}</strong>`));
        assert.ok(html.includes(outlook.assessment.scope[0]));
      }
    } else {
      assert.doesNotMatch(card + dialog, /긍정|부정|중립|평가 중/);
    }
  }
});

test('the latest dated video sets the meter, preserving previous views and the chapter link', () => {
  const videoFeed = { rows: [{
    speakerId: 'migwajang', videoId: 'mZ123456789', topicIndex: 2, level: -1,
    scope: ['반도체 수요', 'Chip demand'], text: '진행자는 반도체 수요가 줄어들 것으로 예상했습니다.',
    title: '반도체 전망', date: '2026-12-21', url: 'https://www.youtube.com/watch?v=mZ123456789&t=41s',
  }], times: {} };
  const selectedId = 'youtube-migwajang';
  const html = renderToStaticMarkup(createElement(CeoTimeline, { dataset, videoFeed, selectedId }));
  assert.match(html, /aria-valuenow="-1"/);
  assert.match(html, /2026\.12\.21/);
  assert.match(html, /2026\.12\.16/);
  assert.match(html, /\?video=mZ123456789#topic-mZ123456789-2/);
  assert.ok(ceoSearchDocuments(dataset, 'ko', videoFeed).some(({ result }) =>
    result.menu === 'ceo' && result.personId === selectedId && result.summary === videoFeed.rows[0].text));
});

test('founder outlooks are searchable with a path back to their news statements', () => {
  const selectedId = 'jeff-bezos';
  const html = renderToStaticMarkup(createElement(CeoTimeline, { dataset, selectedId, onOpenNewsStatement() {} }));
  assert.match(html, /뉴스피드에서 발언 보기/);
  const row = dataset.statements.find(s => s.personId === selectedId && s.referenceDate.value === '2025-10-03');
  assert.ok(ceoSearchDocuments(dataset, 'ko').some(({ result }) =>
    result.menu === 'ceo' && result.personId === selectedId && result.statementId === row.statementId));
});

test('founders without a dated forecast stay selectable and can reach their sourced records', () => {
  const selectedId = 'larry-page';
  const filings = dataset.statements.filter(s => s.personId === selectedId && s.kind === 'disclosure');
  assert.ok(filings.length);
  const data = { ...dataset, statements: filings };
  const html = renderToStaticMarkup(createElement(CeoTimeline, { dataset: data, selectedId, onOpenNewsStatement() {} }));
  assert.match(html, /data-person="larry-page"[^>]*aria-pressed="true"/);
  assert.ok(html.includes(`뉴스 피드에서 자료 ${filings.length}건 보기`));
  assert.doesNotMatch(html, /role="meter"|data-person="steve-wozniak"/);
  const docs = ceoSearchDocuments(data, 'ko').map(d => d.result).filter(r => r.personId === selectedId);
  assert.ok(docs.some(r => r.menu === 'ceo' && r.id === selectedId));
  assert.ok(docs.some(r => r.menu === 'news' && r.id === selectedId));
  assert.ok(docs.filter(r => r.statementId).every(r => r.menu === 'news'));
});

test('shared feed cards render Seoul dates without fabricating times or a neutral verdict',async()=>{
  const {outlookBadge} = await tsImport('../../EventCard.tsx',import.meta.url);
  const render=props=>renderToStaticMarkup(createElement(FeedCard,{label:'위즈덤투스',title:'제목',summary:'미리보기',...props}));
  const plain=render({date:'2026-12-29T23:10:00Z',onClick(){}});
  assert.match(plain,/2026\.12\.30 08:10/);
  assert.doesNotMatch(plain,/data-direction|중립/);
  const link=render({date:'2026-12-29',badge:outlookBadge({level:-2},false),link:{href:'/?video=abcdefghijk#topic-abcdefghijk-1'}});
  assert.match(link,/data-direction="-1"[^>]*>부정/);
  assert.match(link,/2026\.12\.29<\/time>/);
  assert.match(link,/href="\/\?video=abcdefghijk#topic-abcdefghijk-1"/);
  assert.doesNotMatch(link,/aria-haspopup|<button/);
  assert.doesNotMatch(render({date:null}),/<time|1970/);
});
