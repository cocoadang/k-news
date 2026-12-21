import assert from 'node:assert/strict';
import test from 'node:test';
import { CEO_SCHEMA_VERSION, type CeoDataset } from '../../src/ceo/types';
import { reviewedCollectedOutlook } from '../../src/components/ceo/timeline/collectedOutlookReviews';
import { statementOutlook } from '../../src/components/ceo/timeline/statementOutlook';
import { marketCapReleases } from './marketCapReleases';
import { withVerifiedExecutiveUpdates } from './verifiedExecutiveUpdates';

const empty: CeoDataset = {
  schemaVersion: CEO_SCHEMA_VERSION, isExample: false, persons: [], roles: [], statements: [],
  topics: [], comparisons: [], heldBackCount: 0, unavailableArticles: { pending: 0, failed: 0 },
};
const releases = marketCapReleases(empty);
const base = { ...empty, persons: releases.persons, roles: releases.roles };
const result = withVerifiedExecutiveUpdates(base);

test('each covered leader gains dated, sourced, reviewed forecasts without changing the stored dataset', () => {
  assert.equal(base.statements.length, 0);
  for (const [id, count] of [['john-ternus', 4], ['andy-jassy', 8], ['hock-tan', 10]] as const) {
    const rows = result.statements.filter(s => s.personId === id);
    assert.equal(rows.length, count);
    for (const row of rows) {
      const evidence = row.evidence[0];
      assert.match(evidence.url, /^https:\/\//);
      assert.equal(evidence.excerpt, row.quoteText);
      assert.ok(evidence.excerpt.split(/\s+/).length <= 25);
      assert.ok(row.referenceDate.value >= result.roles.find(r => r.personId === id).start);
      assert.equal(statementOutlook(row)?.basis.translation, row.summaryKo);
      assert.equal(reviewedCollectedOutlook({ ...row, quoteText: 'changed' }), undefined);
    }
  }
  assert.equal(new Set(result.statements.map(s => s.statementId)).size, result.statements.length);
  assert.strictEqual(withVerifiedExecutiveUpdates(result), result);
  assert.strictEqual(withVerifiedExecutiveUpdates(empty), empty);
  assert.equal(withVerifiedExecutiveUpdates({ ...base, isExample: true }).statements.length, 0);
});

test('call day, article date and undated interview remain distinct', () => {
  const find = (id: string) => result.statements.find(s => s.statementId === id);
  const aws = find('executive_amzn_2026-10-30');
  assert.equal(aws.spokenAt.value, '2026-10-29');
  assert.equal(aws.evidence[0].articlePublishedAt, '2026-10-30');
  assert.equal(find('executive_aapl_2026-12-15').spokenAt.value, null);
  assert.equal(statementOutlook(find('executive_aapl_2026-11-02')).level, -1);
});

test('a longer live quote takes precedence while unrelated statements remain', () => {
  const quote = result.statements[0];
  const full = { ...quote, statementId: 'live', quoteText: 'Full transcript: ' + quote.quoteText };
  const rows = withVerifiedExecutiveUpdates({ ...base, statements: [full] }).statements;
  assert.equal(rows.length, result.statements.length);
  assert.ok(rows.includes(full));
  assert.ok(!rows.includes(quote));
});

test('video links open the relevant answer and keep the publisher transcript and upload date', () => {
  const withGates = withVerifiedExecutiveUpdates({ ...base, persons: [...base.persons,
    { personId: 'bill-gates', displayName: '빌 게이츠', nameVariants: ['Bill Gates'], isExample: false },
  ] });
  for (const [id, speaker, start, published, publisher, level] of [
    ['7mbi2VObQqg', 'john-ternus', 668, '2026-12-13', 'omr.podigee.io', 1],
    ['RuSoCiYpYUI', 'bill-gates', 2176, '2026-12-11', 'pressroom.versantmedia.com', -1],
  ] as const) {
    const row = withGates.statements.find(s => s.statementId === 'executive_video_' + id);
    assert.equal(row.personId, speaker);
    assert.equal(row.spokenAt.value, null);
    assert.deepEqual(row.referenceDate, { value: published, basis: 'video', precision: 'day' });
    assert.equal(row.evidence[0].url, 'https://www.youtube.com/watch?v=' + id + '&t=' + start + 's');
    assert.equal(new URL(row.evidence[1].url).hostname, publisher);
    assert.ok(row.evidence.every(e => e.excerpt === row.quoteText && e.articlePublishedAt === published));
    assert.ok(row.quoteText.split(/\s+/).length <= 20);
    assert.equal(statementOutlook(row)?.level, level);
    assert.equal(reviewedCollectedOutlook({ ...row, quoteText: 'changed' }), undefined);
  }
  assert.strictEqual(withVerifiedExecutiveUpdates(withGates), withGates);
});

test('a differently punctuated Siri caption wins without hiding the separate optimism answer', () => {
  const row = result.statements.find(s => s.statementId === 'executive_video_7mbi2VObQqg');
  const live = { ...row, statementId: 'live-video',
    quoteText: 'And so Siri AI is our approach to that. We’re super excited about it. More context.' };
  const rows = withVerifiedExecutiveUpdates({ ...base, statements: [live] }).statements;
  assert.ok(rows.includes(live));
  assert.ok(!rows.some(s => s.statementId === row.statementId));
  assert.ok(rows.some(s => s.statementId === 'executive_aapl_2026-12-14'));
  assert.equal(rows.length, result.statements.length);
});
