import assert from 'node:assert/strict';
import test from 'node:test';
import { CEO_SCHEMA_VERSION, type CeoDataset, type CeoSourceReport } from '../../src/ceo/types';
import { statementOutlook } from '../../src/components/ceo/timeline/statementOutlook';
import { CEO_PERSONS, CEO_ROLES } from './registry';
import { withVerifiedExecutiveUpdates } from './verifiedExecutiveUpdates';
import { teslaAccessMessage } from './teslaFilings';

const dataset: CeoDataset = {
  schemaVersion: CEO_SCHEMA_VERSION, isExample: false,
  persons: CEO_PERSONS.filter(p => p.personId === 'elon-musk'),
  roles: CEO_ROLES.filter(r => r.personId === 'elon-musk'),
  statements: [], topics: [], comparisons: [], heldBackCount: 0, unavailableArticles: { pending: 0, failed: 0 },
};

test('Tesla EDGAR excerpts retain speaker, spoken date, later filing date and evidence', () => {
  const result = withVerifiedExecutiveUpdates(dataset);
  assert.equal(dataset.statements.length, 0);
  assert.equal(result.statements.length, 2);
  assert.deepEqual(result.statements.map(s => [s.spokenAt.value, s.evidence[0].articlePublishedAt, statementOutlook(s)?.level]), [
    ['2025-10-31', '2025-11-03', 0], ['2024-04-23', '2024-04-25', 1],
  ]);
  for (const s of result.statements) {
    assert.equal(s.companyId, 'tsla');
    assert.equal(s.personId, 'elon-musk');
    assert.equal(s.referenceDate.value, s.spokenAt.value);
    assert.equal(s.referenceDate.basis, 'spoken');
    assert.equal(s.sourceType, 'filed_transcript');
    assert.match(s.provenance[0].excerpt, /Elon Musk:/);
    assert.match(s.evidence[0].url, /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/1318605\//);
    assert.match(s.evidence[0].articleContentHash, /^[0-9a-f]{64}$/);
    assert.equal(s.evidence[0].excerpt, s.quoteText);
    assert.equal(statementOutlook({ ...s, quoteText: 'Thank you for the invitation' }), undefined);
    assert.equal(s.verification, undefined);
  }
  assert.strictEqual(withVerifiedExecutiveUpdates(result), result);
  const spacexOnly = { ...dataset, roles: dataset.roles.filter(role => role.companyId === 'spacex') };
  assert.strictEqual(withVerifiedExecutiveUpdates(spacexOnly), spacexOnly);
});

test('a longer transcript with straight quotes and line breaks supersedes the curated excerpt', () => {
  const [row] = withVerifiedExecutiveUpdates(dataset).statements;
  const live = { ...row, statementId: 'live', quoteText: 'Let’s just say ' + row.quoteText.replace('’', "'").replace('robot army', 'robot\narmy') };
  const result = withVerifiedExecutiveUpdates({ ...dataset, statements: [live] });
  assert.equal(result.statements.length, 2);
  assert.ok(result.statements.includes(live));
  assert.ok(!result.statements.includes(row));
});

test('explain only Tesla access denials and keep mixed failures visible', () => {
  const page: CeoSourceReport = { feedName: 'Tesla', feedUrl: 'https://www.tesla.com/secret-master-plan',
    kind: 'page', ok: false, error: 'HTTP 403', itemsInFeed: 1, matchedExisting: 0, withBody: 0 };
  const index = { ...page, feedUrl: 'https://ir.tesla.com/press', kind: 'discovery' as const };
  const reports = [page, index, { ...page, ok: true, error: undefined }];
  const original = structuredClone(reports);
  assert.match(teslaAccessMessage(reports), /HTTP 403.*원문 1건, 자료 목록 1건/);
  assert.deepEqual(reports, original);
  assert.equal(teslaAccessMessage([]), undefined);
  assert.equal(teslaAccessMessage([page, { ...index, error: 'HTTP 410' }]), undefined);
  assert.equal(teslaAccessMessage([page, { ...index, feedUrl: 'https://www.sec.gov/' }]), undefined);
});
