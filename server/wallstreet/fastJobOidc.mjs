import {createRemoteJWKSet,jwtVerify} from 'jose';

export const FAST_JOB_ISSUER='https://token.actions.githubusercontent.com';
export const FAST_JOB_AUDIENCE='https://news.dsoom.com/api/jobs/youtube-fast';
const REPO='cocoadang/k-news';
const SUBJECTS=new Set([
  'repo:cocoadang/k-news:ref:refs/heads/main',
  'repo:cocoadang@191457380/k-news@1438422736:ref:refs/heads/main',
]);
const WORKFLOW=REPO+'/.github/workflows/youtube-fast-clock.yml@refs/heads/main';
const JWKS=createRemoteJWKSet(new URL(FAST_JOB_ISSUER+'/.well-known/jwks'),{timeoutDuration:3500});

export function createFastJobVerifier(keys=JWKS) {
  return async function authenticateFastJob(req,res,next) {
    res.setHeader('Cache-Control','no-store');
    try {
      const bearer=req.get('authorization')||'';
      if(bearer.length>12000||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer))throw Error('invalid_token');
      const {payload:p}=await jwtVerify(bearer.slice(7),keys,{
        algorithms:['RS256'],issuer:FAST_JOB_ISSUER,audience:FAST_JOB_AUDIENCE,
        requiredClaims:['exp','iat','nbf','sub'],maxTokenAge:'5 min',
      });
      const probe=req.get('X-Knews-Fast-Probe')==='1';
      if(p.aud!==FAST_JOB_AUDIENCE||p.repository_id!=='1438422736'||p.repository_owner_id!=='191457380'||p.repository!==REPO||
         p.workflow_ref!==WORKFLOW||p.ref!=='refs/heads/main'||!SUBJECTS.has(p.sub)||
         (p.job_workflow_ref!==undefined&&p.job_workflow_ref!==WORKFLOW)||
         typeof p.run_id!=='string'||!/^\d{1,20}$/.test(p.run_id)||p.run_attempt!=='1'||
         (p.event_name!=='schedule'&&!(p.event_name==='workflow_dispatch'&&probe)))throw Error('invalid_claims');
      res.locals.fastJob=Object.freeze({probe,runId:p.run_id});
      return next();
    } catch {
      return res.status(401).json({status:'unauthorized'});
    }
  };
}
