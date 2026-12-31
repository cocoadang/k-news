import {createRemoteJWKSet, jwtVerify} from 'jose';

const issuer='https://token.actions.githubusercontent.com';
const audience='https://news.dsoom.com/api/jobs/caption-retry';
const repo='cocoadang/k-news';
const ref='refs/heads/main';
const workflow=repo+'/.github/workflows/caption-retry.yml@'+ref;
const keys=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'),{timeoutDuration:5000});

// The manually dispatched recovery cannot invoke regular discovery, admin routes or delivery. An
// authenticated request has no input. The database lock protects each slot.
export async function validRetryClock(header,keySet=keys,onVerified){
  if(typeof header!=='string'||header.length>8192||!header.startsWith('Bearer '))return false;
  try{
    const {payload:p}=await jwtVerify(header.slice(7),keySet,{
      issuer,audience,algorithms:['RS256'],maxTokenAge:180,clockTolerance:5,requiredClaims:['exp','iat','sub']
    });
    const valid=p.aud===audience && p.repository===repo && p.repository_id==='1438422736' &&
      p.repository_owner_id==='191457380' && p.ref===ref && p.workflow_ref===workflow &&
      (!p.job_workflow_ref||p.job_workflow_ref===workflow) && p.runner_environment==='github-hosted' &&
      p.event_name==='workflow_dispatch';
    if(valid && /^[1-9]\d{0,14}$/.test(p.run_id))onVerified?.(Number(p.run_id));
    return valid;
  }catch{return false;}
}

export function captionRetryJob(runtime,invalidate,verify=validRetryClock){
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    let dispatchId;
    if(!await verify(req.get('Authorization'),undefined,id=>{dispatchId=id;}))return res.status(401).json({status:'unauthorized'});
    try{
      const result=await runtime.run({retryOnly:true,...(dispatchId?{dispatchId}:{})});
      if(!['caption_retry_idle','caption_retry_duplicate','caption_retry_processed'].includes(result.status))
        return res.status(503).json({status:'unavailable'});
      if(result.published>0)invalidate();
      const receipt={status:result.status};
      for(const k of ['captures','summaries','published']){
        if(Number.isSafeInteger(result[k])&&result[k]>=0)receipt[k]=result[k];
      }
      return res.json(receipt);
    }catch{return res.status(503).json({status:'unavailable'});}
  };
}
