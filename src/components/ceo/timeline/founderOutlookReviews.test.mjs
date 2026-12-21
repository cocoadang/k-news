import assert from 'node:assert/strict';
import test from 'node:test';
import { tsImport } from 'tsx/esm/api';

const { withFounderArchive } = await tsImport('../../../../server/ceo/founderArchive.ts', import.meta.url);
const { reviewedFounderOutlook, hasFounderReview } = await tsImport('./founderOutlookReviews.ts', import.meta.url);
const { statements } = withFounderArchive({ persons: [], roles: [], statements: [] });
const record = (person, date) => statements.find(s => s.personId === person && s.referenceDate.value === date);

test('founder forecasts retain the speaker, direction, uncertainty and source wording', () => {
  const positive = record('elon-musk', '2021-04-27');
  const optimistic = reviewedFounderOutlook(positive);
  assert.equal(optimistic.level, 1);
  assert.equal(optimistic.basis.original, positive.quoteText);
  assert.match(optimistic.basis.translation, /모델 Y/);
  assert.equal(reviewedFounderOutlook(record('bill-gates', '2022-05-09')).level, -1);
  assert.equal(reviewedFounderOutlook(record('jeff-bezos', '2025-10-03')).level, 0);
  const reported = reviewedFounderOutlook(record('dario-amodei', '2025-05-28'));
  assert.equal(reported.level, -1);
  assert.match(reported.basis.translation, /악시오스에 따르면/);
  assert.equal(reported.basis.original, '');
});

test('ownership filings, past results and personal moves do not create a neutral outlook', () => {
  for (const filing of statements.filter(s => s.kind === 'disclosure')) {
    assert.equal(reviewedFounderOutlook(filing), undefined);
  }
  for (const s of [record('larry-page', '2026-01-06'), record('mark-zuckerberg', '2021-01-27')]) {
    assert.ok(hasFounderReview(s));
    assert.equal(reviewedFounderOutlook(s), undefined);
  }
});

test('new or changed records cannot inherit a different source’s review', () => {
  const s = record('bill-gates', '2022-05-09');
  for (const patch of [
    { personId: 'jeff-bezos' },
    { sourceType: 'press_release' },
    { evidence: [{ ...s.evidence[0], url: 'https://example.org/other' }] },
    { summaryKo: '경제가 성장할 것으로 봤습니다.' },
    { quoteText: 'The opposite conclusion.' },
  ]) {
    assert.equal(hasFounderReview({ ...s, ...patch }), false);
    assert.equal(reviewedFounderOutlook({ ...s, ...patch }), undefined);
  }
});
