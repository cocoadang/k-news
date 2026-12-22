import test from 'node:test';import assert from 'node:assert/strict';
import {buildStatusReport,statusHasIssue} from './statusReport.mjs';
const now=Date.parse('2026-10-31T22:05:00Z');
test('daily status report summarises news, YouTube, CEO and cost; warns on failures',()=>{
 const youtube={videos:{a:{video:{title:'월가 뉴스레터'},programmes:['wallstreet'],stage:'sent',firstSeen:now-3600_000},b:{video:{title:'불앤베어 <특집>'},programmes:['bullbear'],stage:'text_review_required',summaryFailure:'insufficient_context_reviewed_items',firstSeen:now-7200_000},c:{video:{title:'크립토'},programmes:['crypto'],stage:'text_review_required',firstSeen:now}},budgets:{'text:2026-10-31':40000},supadata:{used:7}};
 const t=buildStatusReport({date:'11/01',now,poll:{articles:143,events:20,elapsed:180,telegram:0},analysis:{screened:48,detailed:3,unassessed:900,awaitingDetail:300,failed:0},ceoStatus:'수집 완료',headline:{translated:27,pending:27},ko:{spentUsd:0.02,limitUsd:1},youtube});
 assert.match(t,/새 기사 143/);assert.match(t,/상세 3/);assert.match(t,/요약 완료 1 · 대기 0 · 실패\/보류 1/);
 assert.match(t,/불앤베어 &lt;특집&gt;/);assert.ok(!t.includes('크립토'));assert.match(t,/⚠️ 유튜브 요약 실패\/보류 1건/);
 assert.match(t,/\$0\.020 \/ \$1\.000/);
});
test('all clear',()=>{
 assert.match(buildStatusReport({date:'11/01',now,poll:{articles:1,events:1,elapsed:10,telegram:0},analysis:{screened:1,detailed:1,unassessed:0,awaitingDetail:0,failed:0}}),/✅ 이상 없음/);
});

test('only reports with a warning are sent',()=>{
 assert.equal(statusHasIssue(buildStatusReport({date:'x',now,poll:{articles:1},analysis:{screened:1,detailed:1,failed:0}})),false);
 assert.equal(statusHasIssue(buildStatusReport({date:'x',now,poll:{error:'boom'}})),true);
});

test('reviewed uploads supersede stale failures and waiting records once in the 36-hour report', () => {
  const now = Date.parse('2026-12-21T22:00:00Z');
  const row = (id, programme, stage) => ({video: {id}, programmes: [programme], stage, firstSeen: now - 12 * 3600_000});
  const youtube = {videos: {
    '71U-_scdVkk': {...row('71U-_scdVkk', 'bullbear', 'text_review_required'), summaryFailure: 'stale_failure'},
    'Q9oeO6mPsfs': row('Q9oeO6mPsfs', 'jeoningu', 'text_waiting'),
    '3LxcIXj8KYw': row('3LxcIXj8KYw', 'crypto', 'text_caption_expired'),
    '4QqNlfc4wK0': row('4QqNlfc4wK0', 'songteamjang', 'sent'),
    historical: row('historical', 'crypto', 'historical_complete'),
  }};
  const before = structuredClone(youtube);
  const text = buildStatusReport({date: '12/22', now, youtube});
  assert.match(text, /요약 완료 5 · 대기 0 · 실패\/보류 0/);
  assert.doesNotMatch(text, /stale_failure|수동 자막 보류/);
  assert.equal(statusHasIssue(text), false);
  assert.deepEqual(youtube, before);
});

test('unpublished UI captions are visible without triggering an automatic failure warning', () => {
  const cutoff = now - 36 * 3600_000;
  const youtube = {videos: {
    pending: {firstSeen: cutoff, programmes: ['crypto'], stage: 'text_waiting', hold: 'youtube_ui_transcript_pending'},
    busy: {firstSeen: now, programmes: ['wallstreet'], stage: 'caption_inflight'},
    held: {firstSeen: now, programmes: ['hsacademy'], stage: 'text_review_required'},
    old: {firstSeen: cutoff - 1, programmes: ['bullbear'], stage: 'text_review_required'},
  }};
  const text = buildStatusReport({date: '11/01', now, youtube});
  assert.match(text, /요약 완료 0 · 대기 2 · 실패\/보류 0 · 수동 자막 보류 1/);
  assert.equal(statusHasIssue(text), false);
});

test('seven-day morning report flags formerly manual channels and delayed automatic collection', () => {
  const H = 3600_000;
  const row = (id, age, stage) => ({video:{id,title:'private_title'},programmes:['crypto'],firstSeen:now-age*H,
    stage,summaryFailure:'private_failure',hold:'private_hold',capture:{jobId:'private_native',nextAt:now+30*60000}});
  const youtube = {videos:{
    expired:row('12345678900',100,'text_caption_expired'),
    pending:row('12345678901',168,'text_waiting'),
    manual:{...row('12345678902',1,'text_review_required'),source:{method:'youtube_ui'}},
    checked:row('3yGgf4cMaJM',120,'text_waiting'),
    old:row('12345678903',169,'text_waiting'),
    disabled:{...row('12345678904',10,'text_review_required'),programmes:['wsaj']},
  }};
  const report = () => buildStatusReport({date:'11/01',now,youtube,config:{captionPipeline:true,disabledProgrammes:['wsaj']}});
  const text = report();
  assert.equal(statusHasIssue(text),true);
  assert.match(text,/요약 완료 1 · 대기 1 · 실패\/보류 2/);
  assert.match(text,/자동 자막 대기 1 · 수동 자막 등록 1 · 재시도 예정 11-01 07:35 KST/);
  assert.match(text,/⚠️ 유튜브 요약 실패\/보류 2건/);
  assert.match(text,/6시간 초과 미게시 2건 \(크립토 PLUS 2\)/);
  assert.doesNotMatch(text,/private_|수동 자막 보류/);
  youtube.videos.expired.stage = 'historical_complete';
  youtube.videos.manual.stage = 'sent';
  youtube.videos.pending.firstSeen = now - 6*H;
  assert.equal(statusHasIssue(report()),false);
});
