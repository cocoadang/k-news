import json,os,subprocess,time,urllib.request,urllib.error,re
from urllib.parse import urlsplit
P='gen-lang-client-0064554427';R='asia-south1';S='spacex-intelligence-news-monitor'
sha=os.environ['GITHUB_SHA'];revision=S+'-gh-'+sha[:12];image=R+'-docker.pkg.dev/'+P+'/knews-images/k-news:'+sha
if os.environ.get('GITHUB_REPOSITORY')!='cocoadang/k-news' or os.environ.get('GITHUB_REF')!='refs/heads/main' or os.environ.get('GITHUB_EVENT_NAME')!='workflow_dispatch':raise SystemExit('Unapproved execution context')
def run(args,payload=None):
 r=subprocess.run(['gcloud','--project='+P,'--quiet',*args],input=payload,capture_output=True,text=True)
 if r.returncode:
  # Only the CLI ERROR line; never response bodies or runtime environment values.
  line=next((x for x in r.stderr.splitlines() if x.startswith('ERROR:')),'CLI returned no error classification')
  line=re.sub(r'(AIza[\w-]+|ya29\.[\w.-]+|Bearer\s+\S+)', '[REDACTED]',line)[:800]
  raise RuntimeError('gcloud '+args[0]+' '+args[1]+': '+line)
 return r.stdout
def service():return json.loads(run(['run','services','describe',S,'--region='+R,'--format=json']))
def request(url):
 try:
  with urllib.request.urlopen(url,timeout=30) as r:return r.status,json.load(r)
 except urllib.error.HTTPError as e:return e.code,None
def verify_migwajang_portrait(candidate):
 try:
  status,body=request(candidate+'/api/youtube/channel-portrait/migwajang')
  portrait=body.get('portrait') if isinstance(body,dict) else None
  value=portrait.get('thumbnailUrl') if isinstance(portrait,dict) else None
  url=urlsplit(value) if isinstance(value,str) and value else None
  approved=(status==200 and url is not None and url.scheme=='https' and
             url.netloc.lower() in ('yt3.googleusercontent.com','yt3.ggpht.com') and bool(url.path.strip('/')))
 except Exception:
  approved=False
 if not approved:raise RuntimeError('Candidate Migwajang portrait verification failed; stable traffic unchanged') from None
 print('Candidate Migwajang portrait verified')

fast_action=os.environ.get('KNEWS_FAST_DEPLOY_ACTION','none')
fast_flag='KNEWS_YOUTUBE_FAST_LANE_ENABLED'
fast_deadline='KNEWS_YOUTUBE_FAST_PILOT_ENDS_AT_MS'
fast_keys={fast_flag,fast_deadline}
pilot_ends_at=None
if fast_action not in ('none','activate','disable'):raise SystemExit('Invalid optional rollout action')
if fast_action!='none':
 run_id=os.environ.get('GITHUB_RUN_ID','')
 if not re.fullmatch(r'[0-9]{1,12}',run_id):raise SystemExit('Invalid workflow run ID')
 revision=f"{revision}-{fast_action[0]}{run_id}"
 if len(revision)>63:raise SystemExit('Pilot revision name is too long')
before=service();oldTraffic=[t for t in before['status']['traffic'] if t.get('percent',0)>0]
if len(oldTraffic)!=1 or oldTraffic[0]['percent']!=100:raise SystemExit('Expected one stable traffic revision')
old=oldTraffic[0]['revisionName'];oldspec=before['spec']['template']['spec'];promoted=False
try:
 # Preserve the full runtime spec in memory. Stale source-overlay annotations
 # cannot accompany a standalone image; never write environment values to disk.
 candidateDoc={'apiVersion':'serving.knative.dev/v1','kind':'Service','metadata':{k:v for k,v in before.get('metadata',{}).items() if k in ['name','namespace','labels','annotations']},'spec':json.loads(json.dumps(before['spec']))}
 candidateDoc['metadata'].setdefault('name',S)
 template=candidateDoc['spec']['template'];template.setdefault('metadata',{})['name']=revision
 for key in ['run.googleapis.com/sources','run.googleapis.com/base-images']:
  template['metadata'].setdefault('annotations',{}).pop(key,None)
 candidateDoc['metadata'].setdefault('annotations',{}).pop('run.googleapis.com/build-enable-automatic-updates',None)
 assert len(template['spec']['containers'])==1 and template['spec']['containers'][0]['name']=='app-container'
 template['spec']['containers'][0]['image']=image
 if fast_action!='none':
  env=template['spec']['containers'][0].setdefault('env',[])
  existing=[e for e in env if e.get('name') in fast_keys]
  if len({e.get('name') for e in existing})!=len(existing) or any('valueFrom' in e for e in existing):raise RuntimeError('Unexpected existing pilot binding')
  flag=next((e.get('value') for e in existing if e.get('name')==fast_flag),None)
  if flag not in (None,'true','false'):raise RuntimeError('Unexpected pilot flag')
  if fast_action=='activate' and flag=='true':raise RuntimeError('Previously activated pilot must first be explicitly disabled')
  target=[{'name':fast_flag,'value':'true' if fast_action=='activate' else 'false'}]
  if fast_action=='activate':
   selected=os.environ.get('KNEWS_GITHUB_FAST_CLOCK_ENDS_AT_MS','')
   now=round(time.time()*1000)
   if not re.fullmatch(r'[0-9]{13}',selected) or not 150_000<=int(selected)-now<=48*60*60*1000:
    raise RuntimeError('Expected an explicit non-secret clock expiry no more than 48 hours ahead')
   pilot_ends_at=int(selected)
   target.append({'name':fast_deadline,'value':str(pilot_ends_at)})
  env[:]=[e for e in env if e.get('name') not in fast_keys]+target
 if template['spec'].get('runtimeClassName')=='run.googleapis.com/linux-base-image-update':
  template['spec'].pop('runtimeClassName') # Source base-image update mode cannot apply to a standalone image.
 candidateDoc['spec']['traffic']=[{'revisionName':old,'percent':100},{'revisionName':revision,'percent':0,'tag':'ci-preview'}]
 payload=json.dumps(candidateDoc)
 run(['run','services','replace','/dev/stdin','--region='+R,'--dry-run'],payload)
 run(['run','services','replace','/dev/stdin','--region='+R],payload)
 after=service();new=after['spec']['template']['spec']
 # Only image and image-build annotations may differ; runtime configuration stays exact.
 a=json.loads(json.dumps(oldspec));b=json.loads(json.dumps(new))
 if a.get('runtimeClassName')=='run.googleapis.com/linux-base-image-update' and 'runtimeClassName' not in b:a.pop('runtimeClassName')
 for spec in [a,b]:
  for c in spec['containers']:c.pop('image',None)
 if fast_action!='none':
  env=b['containers'][0].get('env',[])
  if [e for e in env if e.get('name') in fast_keys]!=target:raise RuntimeError('Fast flag was not set exactly')
  for spec in (a,b):
   c=spec['containers'][0]
   if 'env' in c:c['env']=[e for e in c['env'] if e.get('name') not in fast_keys]
  if not a['containers'][0].get('env') and 'env' not in a['containers'][0]:b['containers'][0].pop('env',None)
 if a!=b:raise RuntimeError('Runtime configuration changed; old traffic retained')
 rev=json.loads(run(['run','revisions','describe',revision,'--region='+R,'--format=json']))
 if not any(c.get('type')=='Ready' and c.get('status')=='True' for c in rev['status'].get('conditions',[])):raise RuntimeError('Candidate not Ready')
 candidate=next(t['url'] for t in after['status']['traffic'] if t.get('tag')=='ci-preview' and t.get('revisionName')==revision)
 def smoke(base):
  c,d=request(base+'/api/ceo/dataset');assert c==200 and isinstance(d.get('dataset',{}).get('statements'),list)
  c,d=request(base+'/api/youtube/summaries');assert c==200 and isinstance(d.get('videos'),list) and len(d['videos'])>=3
  assert sum('crypto' in v.get('programmes',[]) and v.get('status')=='ready' and bool(v.get('summary')) for v in d['videos'])>=2
  c,d=request(base+'/api/events');assert c==200 and isinstance(d,list) and len(d)>0
  assert request(base+'/api/admin/wallstreet/status')[0]==401
 smoke(candidate)
 if os.environ.get('KNEWS_VERIFY_MIGWAJANG_PORTRAIT')=='true':verify_migwajang_portrait(candidate)
 if fast_action=='activate':
  from youtube_fast_clock import CloudRead, find_poll, probe
  pilot_target=find_poll(CloudRead(),before)
  probe(candidate,pilot_target,expected='ready_read_only')
 promoted=True # Restore stable traffic even when the promotion response is uncertain.
 run(['run','services','update-traffic',S,'--region='+R,'--to-revisions='+revision+'=100'])
 final=service();smoke(final['status']['url'])
 assert any(t.get('revisionName')==revision and t.get('percent')==100 for t in final['status']['traffic'])
 print(json.dumps({'status':'verified','commit':sha,'revision':revision,'previousRevision':old,'trafficPercent':100,'runtimeConfigUnchanged':fast_action=='none','fastLaneAction':fast_action,'fastPilotEndsAtMs':pilot_ends_at}))
except Exception as e:
 if promoted:run(['run','services','update-traffic',S,'--region='+R,'--to-revisions='+old+'=100'])
 print(json.dumps({'status':'failed_old_revision_retained','errorType':type(e).__name__,'reason':str(e),'previousRevision':old}))
 raise SystemExit(1)
