import assert from 'node:assert/strict';
import test from 'node:test';
import {reviewedDecember30Recovery as episodes} from './reviewedDecember30Recovery.mjs';
import {reviewedVideoSummaries} from './reviewedVideoLibrary.mjs';
import {publicSummaryLibrary} from './library.mjs';
import {monitorCaptionQueue} from '../statusReport.mjs';

test('Dec 30 web recovery covers nine pending uploads exactly once, without changing the queue',()=>{
  const durations={'vQYYJl-vueE':2684,HkGYpGF4bgI:520,gNIx4QpH3ig:1283,r3C6El4E20A:872,
    uNZa3ZU1W5Y:939,'pD0zWm5di-Y':1627,uVk5n04aYFI:558,EHwWraIsLTM:1157, '7GI1ohqEr9A':1030};
  assert.deepEqual(episodes.map(e=>e.id).sort(),Object.keys(durations).sort());
  const videos=Object.fromEntries(episodes.map(({id,title,programme,publishedAt})=>[id,
    {video:{id,title,publishedAt},firstSeen:publishedAt+60000,programmes:[programme],stage:'text_waiting'}]));
  const original=structuredClone(videos);
  const library=publicSummaryLibrary({videos},reviewedVideoSummaries());
  for(const {id,topics} of episodes){
    const matches=library.videos.filter(x=>x.id===id);
    assert.equal(matches.length,1);
    assert.equal(matches[0].source,'transcript_review');
    assert.ok(topics.length>=5);
    for(const [i,[second,heading,body]] of topics.entries()){
      assert.ok(Number.isInteger(second)&&second>(topics[i-1]?.[0]??-1)&&second<durations[id]);
      assert.ok(heading.trim()&&body.trim());
      assert.ok(matches[0].summary.includes('watch?v='+id+'&t='+second+'s'));
    }
  }
  const stats=monitorCaptionQueue({videos},{captionPipeline:true},Date.parse('2026-12-30T11:30:00+09:00'));
  assert.equal(stats.captionPipeline.reviewedCount,9);
  assert.equal(stats.captionPipeline.automaticPending,0);
  assert.deepEqual(videos,original);
});
