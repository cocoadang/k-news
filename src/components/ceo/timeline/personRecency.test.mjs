import test from 'node:test';
import assert from 'node:assert/strict';
import { sortPeopleByLatestOutlookUpdate, sortStatementTimeline } from './statementStance.mjs';
test('recent dated CEO and creator statements lead; ties and no dates keep fallback order', () => {
  const people = ['older-ceo','tie-ceo','tie-creator','no-date','empty','new-creator','same-day'].map(id=>({id}));
  const rows = [
    {personId:'no-date',date:null},
    {personId:'older-ceo',date:'2026-11-01'},
    {personId:'tie-creator',date:'2026-12-14'},
    {personId:'tie-ceo',date:'2026-12-14'},
    {personId:'new-creator',date:'2026-12-16',publishedAt:'2026-12-16T08:30:00Z'},
    {personId:'new-creator',date:'2025-01-01'},
    {personId:'same-day',date:'2026-12-16',publishedAt:'2026-12-16T01:00:00Z'},
  ];
  const before = people.map(p=>p.id);
  assert.deepEqual(sortPeopleByLatestOutlookUpdate(people,rows).map(p=>p.id),
    ['new-creator','same-day','tie-ceo','tie-creator','older-ceo','no-date','empty']);
  assert.deepEqual(people.map(p=>p.id),before);
});
test('the person picker ranks newly verified visible updates independently from statement dates', () => {
  const people = ['no-date','fallback','old-rechecked','backfilled','same-day','tie'].map(id=>({id}));
  const rows = [
    {personId:'backfilled',date:'2020-02-01',firstVerifiedAt:'2026-12-18T11:00:00Z'},
    {personId:'old-rechecked',date:'2026-10-01',firstVerifiedAt:'2026-11-10T20:00:00Z',lastVerifiedAt:'2026-12-20T20:00:00Z'},
    {personId:'backfilled',date:'2026-12-13',firstVerifiedAt:'2026-12-13T11:00:00Z'},
    {personId:'no-date',date:null,firstVerifiedAt:'2026-12-19T12:00:00Z'},
    {personId:'tie',date:'2026-12-18',firstVerifiedAt:'invalid'},
    {personId:'fallback',date:'2026-12-18'},
    {personId:'same-day',date:'2026-12-18',publishedAt:'2026-12-18T20:00:00+09:00'},
  ];
  assert.deepEqual(sortPeopleByLatestOutlookUpdate(people, rows).map(p=>p.id),
    ['backfilled','same-day','fallback','tie','old-rechecked','no-date']);
  assert.deepEqual(sortStatementTimeline(rows.filter(r=>r.personId==='backfilled')).map(r=>r.date),
    ['2026-12-13','2020-02-01']);
});
