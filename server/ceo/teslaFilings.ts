import { createHash } from 'node:crypto';
import { CURATED_PAGES } from './officialPages';
import { CEO_SCHEMA_VERSION, type CeoSourceReport, type CeoStatement } from '../../src/ceo/types';
import { ceoUrlHash } from './urlHash';

// Tesla's own DEFA14A transcripts on EDGAR. These are read-time excerpts, not
// successful rechecks of Tesla's website. Keep the speaking and filing dates separate.
const filings = [
  {
    spoken: '2025-10-31', filed: '2025-11-03', dateText: 'October 31, 2025', speaker: 'Elon Musk:',
    source: 'Tesla · SEC DEFA14A · Exhibit 1 · All-In 인터뷰',
    url: 'https://www.sec.gov/Archives/edgar/data/1318605/000110465925105632/tm252289d47_defa14a.htm',
    sha256: '0724c4777ec9077e852f7d20feb2105f9018681a1633b95583084be58ae2c516',
    quote: 'I’m not going to build a robot army if I can be easily kicked out by activist investors.',
    summary: '행동주의 투자자들이 자신을 쉽게 해임할 수 있는 상황에서는 로봇을 대규모로 개발하지 않겠다고 밝혔습니다.',
    scope: ['테슬라 로봇 사업 추진 조건', 'Conditions for Tesla’s robotics programme'], level: 0,
  },
  {
    spoken: '2024-04-23', filed: '2024-04-25', dateText: 'April 23, 2024', speaker: 'Answer by Elon Musk:',
    source: 'Tesla · SEC DEFA14A · 2024년 1분기 실적 발표 질의응답',
    url: 'https://www.sec.gov/Archives/edgar/data/1318605/000110465924051405/tm2326076d20_defa14a.htm',
    sha256: '55d5fdbb6b084567618dfd2689333c7d3ecbf4d79884687d133e20c51f6ab543',
    quote: "there's enough momentum for Tesla to solve autonomy even if I disappeared, for vehicles.",
    summary: '자신이 자리를 비우더라도 테슬라가 차량 자율주행을 구현할 역량을 갖췄다고 봤습니다.',
    scope: ['테슬라 차량 자율주행 개발', 'Tesla vehicle autonomy'], level: 1,
  },
] as const;

export const teslaFilings = filings.map(row => {
  const { spoken, filed, dateText, speaker, source, url, sha256, quote, summary, scope, level } = row;
  return {
    statementId: 'executive_tsla_' + filed, personId: 'elon-musk', companyId: 'tsla',
    roleTitleAtTime: 'CEO', roleStatusAtTime: 'current', roleDateBasis: 'spoken',
    topicId: scope[0], kind: 'direct_quote', quoteText: quote, quoteLanguage: 'en',
    summaryKo: summary, curatedSummaryKo: summary, sourceType: 'filed_transcript',
    executiveReview: { level, scope },
    referenceDate: { value: spoken, basis: 'spoken', precision: 'day' },
    spokenAt: { value: spoken, precision: 'day', basisType: 'explicit_in_text',
      basis: '테슬라 제출 문서에 명시된 행사 날짜', basisExcerpt: dateText },
    evidence: [{ articleId: ceoUrlHash(url), articleContentHash: sha256, sourceName: source,
      url, excerpt: quote, articlePublishedAt: filed }],
    provenance: [{ label: '공시 원문 화자 표기', excerpt: speaker }],
    extractor: { name: 'verifiedExecutiveUpdates', version: '1', schemaVersion: CEO_SCHEMA_VERSION },
    isExample: false,
  } satisfies CeoStatement & { curatedSummaryKo: string; executiveReview: { level: number; scope: readonly [string, string] } };
});

// Do not conflate access denials with missing articles, or obscure other failures.
export function teslaAccessMessage(sources: CeoSourceReport[]) {
  const failed = sources.filter(s => !s.ok);
  if (!failed.length || !failed.every(s => s.error === 'HTTP 403' &&
    /^https:\/\/(?:www|ir)\.tesla\.com\//.test(s.feedUrl))) return;
  const indexes = failed.filter(s => s.kind === 'discovery').length;
  const affected = [failed.length - indexes && `원문 ${failed.length - indexes}건`, indexes && `자료 목록 ${indexes}건`].filter(Boolean).join(', ');
  return `테슬라 사이트가 접근을 거부했습니다(HTTP 403). 이번에 확인하지 못한 자료는 ${affected}입니다. 이전에 확인한 발언은 계속 표시합니다.`;
}

// Only previously denied URLs. A skipped pass retains the original timestamp
// so that frequent refreshes cannot extend the cooldown indefinitely.
export function teslaCooldown(url:string, previous:{sources:CeoSourceReport[]; refreshedAt:string}|null|undefined, now:number) {
  if(!/^https:\/\/(?:www|ir)\.tesla\.com\//.test(url))return;
  const denied=previous?.sources.find(s=>s.feedUrl===url&&!s.ok&&s.error==='HTTP 403');
  if(!denied)return;
  const since=denied.held?.since??previous!.refreshedAt;
  const age=now-Date.parse(since);
  if(age>=0&&age<86400000)return {since,reason:'이전 HTTP 403 응답 후 24시간 대기'};
}

// Independently matched on the public Tesla pages. Only the public timeline
// may use these dated excerpts. Never promote them into fresh DB records.
const reviews:Record<string,string>={
  'tsla-master-plan-2006':'전기차 개발과 함께 배출가스 없는 전력 생산 수단도 제공하겠다고 썼습니다.',
  'tsla-master-plan-2016':'배터리 저장 장치를 일체형으로 통합한 태양광 지붕을 만들겠다고 썼습니다.',
  'tsla-model-s-autobahn-2012':'안전성·주행거리·디자인·성능에서 새로운 기준을 세우는 것이 목표였다고 밝혔습니다.',
  'tsla-model-s-award-2012':'모터트렌드 심사위원들의 만장일치 수상을 모델 S의 경쟁력을 보여 주는 사례로 들었습니다.',
};
const checkedAt='2027-01-01T00:16:00+09:00';
export function reviewedTeslaPages(sources:CeoSourceReport[],known:Set<string>):CeoStatement[]{
  const results:CeoStatement[]=[];
  for(const page of CURATED_PAGES){
    const summary=reviews[page.sourceId], articleId=ceoUrlHash(page.url);
    if(page.companyId!=='tsla'||page.speakerName!=='Elon Musk'||!summary||page.hold||known.has(articleId)||
       !sources.some(s=>s.kind==='page'&&s.feedUrl===page.url&&!s.ok&&s.error==='HTTP 403'))continue;
    const written=page.kind==='authored_post',basis=written?'written':'released';
    const before=page.date<'2008-10', quote=page.quotes[0];
    const record={
      statementId:'archive_'+page.sourceId, personId:'elon-musk',companyId:'tsla',
      roleTitleAtTime:before?'이사회 멤버':'CEO',roleStatusAtTime:'current',roleDateBasis:basis,
      ...(before?{roleNoteAtTime:'테슬라 CEO 취임 전'}:{}), topicId:page.topicId,kind:'direct_quote',
      quoteText:quote,quoteLanguage:'en',summaryKo:summary,curatedSummaryKo:summary,sourceType:page.kind,
      referenceDate:{value:page.date,basis,precision:'day'},spokenAt:{value:null,precision:'unknown',basisType:'none'},
      evidence:[{articleId,sourceName:page.orgName+' · 별도 확인본 (2027-01-01)',url:page.url,
        articleContentHash:createHash('sha256').update(quote).digest('hex'),excerpt:quote,articlePublishedAt:page.date}],
      provenance:[{label:written?'작성자':'발언자',excerpt:page.attribution||page.bylineExcerpt},{label:'게시일',excerpt:page.dateExcerpt}],
      verification:{status:'not_rechecked',firstVerifiedAt:checkedAt,lastVerifiedAt:checkedAt},
      extractor:{name:'reviewedTeslaPages',version:'1',schemaVersion:CEO_SCHEMA_VERSION},isExample:false,
    } satisfies CeoStatement & {curatedSummaryKo:string};
    results.push(record);
  }
  return results;
}
