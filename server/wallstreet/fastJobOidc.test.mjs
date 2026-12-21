import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {createLocalJWKSet,exportJWK,generateKeyPair,SignJWT} from 'jose';

const require=createRequire(import.meta.url);
const built=buildSync({entryPoints:[fileURLToPath(new URL('./fastJobOidc.mjs',import.meta.url))],bundle:true,platform:'node',format:'cjs',packages:'external',write:false});
const cjs={exports:{}};
new Function('require','module','exports',built.outputFiles[0].text)(require,cjs,cjs.exports);
const {FAST_JOB_AUDIENCE,FAST_JOB_ISSUER,createFastJobVerifier}=cjs.exports;

test('production-format CJS fast auth verifies signature, fixed claims and probe-only manual dispatch',async()=>{
 const {privateKey,publicKey}=await generateKeyPair('RS256');
 const other=(await generateKeyPair('RS256')).privateKey;
 const keys=createLocalJWKSet({keys:[{...await exportJWK(publicKey),kid:'good',alg:'RS256'}]});
 const now=Math.floor(Date.now()/1000);
 const claims={repository_id:'1438422736',repository_owner_id:'191457380',repository:'cocoadang/k-news',ref:'refs/heads/main',run_id:'123',run_attempt:'1',
   workflow_ref:'cocoadang/k-news/.github/workflows/youtube-fast-clock.yml@refs/heads/main',event_name:'schedule',
   iss:FAST_JOB_ISSUER,aud:FAST_JOB_AUDIENCE,sub:'repo:cocoadang/k-news:ref:refs/heads/main',iat:now,nbf:now-1,exp:now+180};
 const verify=createFastJobVerifier(keys);
 const call=async (patch={},probe=false,key=privateKey)=>{
   const token=await new SignJWT({...claims,...patch}).setProtectedHeader({alg:'RS256',kid:'good'}).sign(key);
   const res={locals:{},code:200,setHeader(){},status(n){this.code=n;return this;},json(){}};
   let next=false;
   await verify({get:n=>n==='authorization'?'Bearer '+token:probe?'1':undefined},res,()=>{next=true;});
   return [res.code,next,res.locals.fastJob];
 };
 assert.deepEqual(await call(),[200,true,{probe:false,runId:'123'}]);
 assert.deepEqual(await call({sub:'repo:cocoadang@191457380/k-news@1438422736:ref:refs/heads/main'}),[200,true,{probe:false,runId:'123'}]);
 assert.deepEqual(await call({event_name:'workflow_dispatch'},true),[200,true,{probe:true,runId:'123'}]);
 for(const patch of [{event_name:'workflow_dispatch'},{event_name:'pull_request'},{run_attempt:'2'},{repository_id:'1'},{repository_owner_id:'1'},{sub:'repo:cocoadang@1/k-news@1438422736:ref:refs/heads/main'},
  {ref:'refs/heads/branch'},{workflow_ref:'wrong'},{job_workflow_ref:'wrong'},{iss:'https://example.test'},{aud:'other'},
  {aud:[FAST_JOB_AUDIENCE,'other']},{exp:now-1},{iat:now-500},{nbf:now+30},{sub:'arbitrary'}]){
   assert.deepEqual(await call(patch),[401,false,undefined]);
 }
 assert.deepEqual(await call({},false,other),[401,false,undefined]);
});
