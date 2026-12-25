import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewedDecember25Recovery as rows} from './reviewedDecember25Recovery.mjs';
import {reviewedVideoIds,reviewedVideoSummaries} from './reviewedVideoLibrary.mjs';
import {publicSummaryLibrary} from './library.mjs';

test('two original-script reviewed videos are public web-only archive items with unique IDs',()=>{
 assert.deepEqual(rows.map(x=>x.id),['E0ZgaFpLCQA','hDgvp1P5IMY']);
 assert.deepEqual(rows.map(x=>x.publishedAt),[Date.parse('2026-12-22T00:00:00+09:00'),Date.parse('2026-12-24T00:00:00+09:00')]);
 const published=publicSummaryLibrary({videos:{}},reviewedVideoSummaries()).videos;
 assert.equal(new Set(reviewedVideoIds).size,reviewedVideoIds.length);
 assert.equal(new Set(published.map(v=>v.id)).size,published.length);
 const durations=[1267,2748];
 for(const [index,row] of rows.entries()){
  const v=published.find(x=>x.id===row.id);
  assert.equal(v.source,'transcript_review');
  assert.equal(v.status,'ready');
  assert.equal(v.publishedDateOnly,true);
  assert.equal(v.url,'https://www.youtube.com/watch?v='+row.id);
  assert.deepEqual(v.programmes,[row.programme]);
  assert(row.topics.length>=5);
  assert(row.topics.every(([time],i)=>Number.isInteger(time)&&time>=0&&time<durations[index]&&(!i||time>row.topics[i-1][0])));
  assert(row.topics.every(([time])=>v.summary.includes('https://www.youtube.com/watch?v='+row.id+'&t='+time+'s')));
 }
 const choose=id=>published.find(x=>x.id===id).summary;
 assert.match(choose(rows[0].id),/확정된 투자 계획이 아닌 토론자의 전망/);
 assert.match(choose(rows[1].id),/확정된 연준 결정은 아니다/);
 assert.match(choose(rows[1].id),/실제 비트코인 보안 업그레이드로 적용됐다는 뜻은 아니다/);
 assert.doesNotMatch(choose(rows[1].id),/11월 PCE/);
});
