import assert from 'node:assert/strict';
import test from 'node:test';
import { readLocalSnapshot, writeLocalSnapshot } from './localDatabaseSnapshot';

test('failed serialization preserves the previous local database snapshot', () => {
  assert.equal(readLocalSnapshot(), null);
  const valid = {events: [], settings: {lastPollTime: '2026-11-27T01:00:00.000Z'}};
  writeLocalSnapshot(valid);
  const invalid: Record<string, unknown> = {};
  invalid.self = invalid;
  assert.throws(() => writeLocalSnapshot(invalid), /circular/i);
  assert.deepEqual(readLocalSnapshot(), valid);
  writeLocalSnapshot({events: [], settings: {}});
  assert.deepEqual(readLocalSnapshot(), {events: [], settings: {}});
});
