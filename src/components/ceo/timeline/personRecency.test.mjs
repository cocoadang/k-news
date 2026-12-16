import test from 'node:test';
import assert from 'node:assert/strict';
import { sortPeopleByLatestStatement, sortStatementTimeline } from './statementStance.mjs';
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
  assert.deepEqual(sortPeopleByLatestStatement(people,sortStatementTimeline(rows)).map(p=>p.id),
    ['new-creator','same-day','tie-ceo','tie-creator','older-ceo','no-date','empty']);
  assert.deepEqual(people.map(p=>p.id),before);
});