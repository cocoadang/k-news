import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,SignJWT} from 'jose';
import {validRetryClock,captionRetryJob} from './captionRetryJob.mjs';

test('only the manually dispatched signed production retry workflow can claim a due slot',async()=>{
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const ref='refs/heads/main',repository='cocoadang/k-news';
  const now=Math.floor(Date.now()/1000);
  const claims={iss:'https://token.actions.githubusercontent.com',
    aud:'https://news.dsoom.com/api/jobs/caption-retry',sub:'repo:'+repository+':ref:'+ref,
    repository,ref,repository_id:'1438422736',repository_owner_id:'191457380',
    workflow_ref:repository+'/.github/workflows/caption-retry.yml@'+ref,runner_environment:'github-hosted',
    event_name:'workflow_dispatch',iat:now,exp:now+300};
  const check=async changes=>validRetryClock('Bearer '+await new SignJWT({...claims,...changes})
    .setProtectedHeader({alg:'RS256'}).sign(privateKey),publicKey);
  assert.equal(await check({}),true);
  const signed=async p=>'Bearer '+await new SignJWT({...claims,run_id:'54213765000',...p})
    .setProtectedHeader({alg:'RS256'}).sign(privateKey);
  const ids=[];
  await validRetryClock(await signed({repository_id:'2'}),publicKey,id=>ids.push(id));
  await validRetryClock(await signed({}),publicKey,id=>ids.push(id));
  assert.deepEqual(ids,[54213765000]);
  assert.equal(await check({event_name:'schedule'}),false);
  for(const change of [{event_name:'pull_request'},{repository_id:'2'},{repository_owner_id:'3'},
    {repository:'other/k-news'},{ref:'refs/heads/other'},{workflow_ref:'other'},{job_workflow_ref:'other'},
    {aud:'other'},{iss:'other'},{iat:now-400},{exp:now-10},{runner_environment:'self-hosted'}])
    assert.equal(await check(change),false);
  assert.equal(await validRetryClock(undefined),false);
});
test('the clock accepts no job options and exposes only the receipt',async()=>{
  let calls=0,invalidations=0;
  const fn=captionRetryJob({run:async options=>{
    calls++;assert.deepEqual(options,{retryOnly:true});
    return {status:'caption_retry_processed',captures:2,summaries:1,published:1,secret:'never export'};
  }},()=>invalidations++,async value=>value==='approved');
  const res={setHeader(){},status(code){this.code=code;return this;},json:body=>body};
  await fn({get:()=>null},res);
  assert.equal(res.code,401);assert.equal(calls,0);
  const receipt=await fn({get:()=>'approved',body:{manualRunId:'forced',retryOnly:false}},res);
  assert.deepEqual(receipt,{status:'caption_retry_processed',captures:2,summaries:1,published:1});
  assert.equal(invalidations,1);assert.equal(calls,1);
});
