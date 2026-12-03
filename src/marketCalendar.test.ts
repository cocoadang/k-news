import {deepStrictEqual} from 'node:assert';
import {test} from 'node:test';
import {calendarMonth, koreanMarketDateTime, koreanMarketSchedule} from './marketCalendar';

test('a US afternoon release appears on the following Korean calendar date', () => {
  deepStrictEqual(koreanMarketDateTime('2026-12-09T14:00:00-05:00'), {date: '2026-12-10', time: '04:00'});
});

test('calendar uses Sunday-first padding and correct month lengths', () => {
  deepStrictEqual(calendarMonth('2026-12'), {firstWeekday: 2, days: 31});
  deepStrictEqual(calendarMonth('2028-02'), {firstWeekday: 2, days: 29});
});

test('the same Korean day includes events from different categories in time order', () => {
  const events = koreanMarketSchedule.filter(event => event.date === '2026-12-04');
  deepStrictEqual(events.map(({category, time}) => [category, time]), [
    ['activity', '00:00'],
    ['activity', '06:00'],
    ['macro', '22:30'],
  ]);
});
