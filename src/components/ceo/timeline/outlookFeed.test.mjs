import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { tsImport } from 'tsx/esm/api';

const { CeoTimeline } = await tsImport('./CeoTimelineCandidate.tsx', import.meta.url);
const { ceoSearchDocuments } = await tsImport('../../../globalSearch.ts', import.meta.url);
const { withFounderArchive } = await tsImport('../../../../server/ceo/founderArchive.ts', import.meta.url);
const dataset = withFounderArchive({ persons: [], roles: [], statements: [] });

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
