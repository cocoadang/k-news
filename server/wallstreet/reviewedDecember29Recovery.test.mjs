import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewedDecember29Recovery as episodes } from './reviewedDecember29Recovery.mjs';
import { reviewedVideoIds, reviewedVideoSummaries } from './reviewedVideoLibrary.mjs';
import { publicSummaryLibrary } from './library.mjs';
import { buildOpsHealth } from '../opsHealth.mjs';
import { PROGRAMMES } from './programmes.mjs';

// Start of the last caption cue seen on each complete transcript, in seconds.
const lastCue =
{
  "-6K11y3bMe8": 1709,
  "_fGEVSQFpBM": 1826,
  "Q0KpJqBa1tE": 1357,
  "vFflXgb1yww": 787,
  "Zyvu917Q5pA": 1278,
  "Arx0faB1i2k": 1181,
  "UoE8msLo1mo": 1277,
  "N6rP8n2GDWA": 1433,
  "yseKnWTs3mk": 1685,
  "yXA0jh5f8z4": 1312,
  "qwWyRsJ7HYc": 982,
  "2hcFnH_f2aA": 1382,
  "n8UsXd_WaVU": 1003,
  "QS09VIU4_X0": 984,
  "-sk0HO-9t7Y": 1347,
  "XK8Fa41W2nY": 1237,
  "ZLVa4q1PEMg": 2844,
  "F2kdbnf7gL8": 1631,
  "RaZF--iPGxs": 1275,
  "zYzbxgN2qec": 2238,
  "QoEob1f5uw8": 861,
  "O_40dhmnvW0": 1451,
  "xuP3AizYPtk": 749,
  "0miVPr9cwQs": 513,
  "SN_DEmlmIpA": 1815,
  "HcIUKl2uQ1U": 667,
  "MsXeg6ze_gs": 1711,
  "hXzBQ8OvPok": 1346,
  "Pt-AqOpdWd8": 1354,
  "47DxM3Ob8ps": 1098,
  "sqF5Lg2oo6Y": 6041,
  "ed2-2uu0w1Y": 1605,
  "tPJ8Hn21tK8": 507,
  "ntAQtAC3-Z4": 447
};

test('Dec 29 transcript reviews cover the exact outstanding set once and link to the source seconds',()=>{
  assert.equal(episodes.length,34);
  assert.deepEqual(episodes.map(v=>v.id).sort(),Object.keys(lastCue).sort());
  assert.equal(new Set(reviewedVideoIds).size,reviewedVideoIds.length);
  const videos=publicSummaryLibrary({videos:{}},reviewedVideoSummaries()).videos;
  assert.equal(new Set(videos.map(v=>v.id)).size,videos.length);
  for(const row of episodes){
    const v=videos.find(v=>v.id===row.id);
    assert.equal(v.source,'transcript_review');
    assert.equal(v.status,'ready');
    assert.ok(PROGRAMMES.some(p=>p.id===row.programme));
    assert.deepEqual(v.programmes,[row.programme]);
    assert.equal(v.publishedAt,row.publishedAt);
    assert.ok(row.topics.length>=5);
    let last=-1;
    for(const [second,heading,body] of row.topics){
      assert.ok(Number.isInteger(second)&&second>last&&second<=lastCue[row.id]);
      assert.ok(heading.trim()&&body.trim());
      assert.ok(v.summary.includes('https://www.youtube.com/watch?v='+row.id+'&t='+second+'s'));
      last=second;
    }
  }
});

test('web recovery supersedes stale holds without touching records or replacing a finished publication',()=>{
  const now=Date.parse('2026-12-29T07:42:00+09:00');
  const videos=Object.fromEntries(episodes.map(({id,title,programme,publishedAt},i)=>[id,
    {video:{id,title,publishedAt},programmes:[programme],firstSeen:publishedAt+60000,
      stage:i<2?'text_review_required':'text_waiting',hold:i<2?'summary_failed_or_uncertain':'speech_budget_or_limit'}]));
  const before=structuredClone(videos);
  const h=buildOpsHealth({now,lastPollTime:new Date(now).toISOString(),youtube:{videos},config:{captionPipeline:true}});
  assert.equal(h.youtube.counts.done,34);
  assert.equal(h.youtube.captionPipeline.reviewedCount,34);
  assert.equal(h.youtube.captionPipeline.automaticPending,0);
  assert.equal(h.youtube.captionPipeline.overdue,0);
  assert.deepEqual(videos,before);
  const prior=Object.values(videos).find(r=>r.programmes.includes('bullbear'));
  prior.stage='sent';
  prior.parts=[{text:'기존 발행 내용'}];
  const published=publicSummaryLibrary({videos},reviewedVideoSummaries()).videos.filter(v=>v.id===prior.video.id);
  assert.equal(published.length,1);
  assert.equal(published[0].summary,'기존 발행 내용');
});
