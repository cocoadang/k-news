import test from 'node:test';import assert from 'node:assert/strict';
import {reviewedDecember24Candidates as rows} from './reviewedDecember24Candidates.mjs';
import {reviewedVideoIds,reviewedVideoSummaries} from './reviewedVideoLibrary.mjs';
import {publicSummaryLibrary} from './library.mjs';
test('five new timestamp-linked source reviews with date-only precision, no duplicates',()=>{
 assert.deepEqual(rows.map(x=>x.id),['05KQDv69kpI','1ek8V-s9js4','l4tHSo0Ir3k','toxuZ1n0tE4','m-_Ibty_18s']);
 const library=reviewedVideoSummaries(),publicRows=publicSummaryLibrary({videos:{}},library).videos;
 assert.equal(new Set(reviewedVideoIds).size,reviewedVideoIds.length);
 assert.equal(new Set(publicRows.map(v=>v.id)).size,publicRows.length);
 for(const row of rows){
  const v=publicRows.find(x=>x.id===row.id);
  assert.equal(v.source,'transcript_review');assert.equal(v.publishedDateOnly,true);
  assert.deepEqual(v.programmes,[row.programme]);
  assert(row.topics.length>=4);
  assert(row.topics.every(([time],index)=>Number.isInteger(time)&&time>=0&&(!index||time>row.topics[index-1][0])));
  assert(row.topics.every(([time])=>v.summary.includes('https://www.youtube.com/watch?v='+row.id+'&t='+time+'s')));
 }
 const text=id=>publicRows.find(x=>x.id===id).summary;
 assert.match(text('05KQDv69kpI'),/FOMC가 확정한 결정은 아니다/);assert.match(text('l4tHSo0Ir3k'),/주사제/);
 assert.match(text('toxuZ1n0tE4'),/제품 시판 허가가 아니다/);assert.match(text('m-_Ibty_18s'),/상용 여객기가 아니다/);
 assert.match(text('1ek8V-s9js4'),/시가총액/);assert.match(text('1ek8V-s9js4'),/전체가 법 적용에서 제외된 것은 아니다/);
});
