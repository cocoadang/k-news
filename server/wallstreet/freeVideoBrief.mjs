import {evidenceBlocks, SUMMARY_ID_INSTRUCTION, filterGroundedCandidates, verificationPrompt,
  conservativeClassification, acceptVerification, renderGroundedBrief} from './groundedSummary.mjs';
import {applyCounterEvidence,counterEvidencePrompt} from './counterEvidence.mjs';
import {parseSummaryJson} from './summaryClient.mjs';

// Rebuild evidence from the verified transcript on every resume. Persist only
// compact drafts and accepted block selections, never model-provided times.
function screened(r,draft){
  const blocks=evidenceBlocks(r.transcript);
  const {items}=filterGroundedCandidates(draft,blocks,{contextRadius:1,topicContext:true});
  if(items.length<3)throw Error('insufficient_grounded_items');
  // A long broadcast cannot be represented solely by the introduction.
  if(!items.some(x=>x.start>=r.video.durationSeconds/3))throw Error('intro_only');
  return items;
}
const compact=items=>({items:items.map(({text,title,kind,evidenceIds})=>({text,kind,evidenceIds,...(title?{title}:{})}))});
export function briefStep(r){
  const p=r.freeBrief;
  if(!p.draft){
    return {step:'draft',prompt:SUMMARY_ID_INSTRUCTION+' Cover substantive material beyond the opening third, including later developments.'+'\n'+JSON.stringify({title:r.video.title,
      blocks:evidenceBlocks(r.transcript).map(({id,text})=>({id,text}))}),
      accept(raw){p.draft=compact(screened(r,parseSummaryJson(raw)));}};
  }
  const items=screened(r,p.draft);
  if(!p.checked){
    return {step:'counter',prompt:counterEvidencePrompt(items.map(x=>({...x,text:[x.title,x.text].filter(Boolean).join(' — ')}))),accept(raw){
      const kept=applyCounterEvidence(items,parseSummaryJson(raw)).items;
      if(kept.length<3)throw Error('counter_hold');
      p.draft=compact(kept);p.checked=true;
    }};
  }
  return {step:'audit',prompt:'Also evaluate each title against the same evidence. Include titleSupported boolean in each check. Assess body support separately. '+verificationPrompt(items.map(x=>({...x,text:JSON.stringify({title:x.title||'',body:x.text})}))),accept(raw){
    const {items:reviewed,audit}=conservativeClassification(items,parseSummaryJson(raw));
    if(!Array.isArray(audit?.checks)||audit.checks.length!==items.length||
       audit.checks.some((c,i)=>c?.index!==i))throw Error('audit_shape');
    const accepted=[],checks=[];
    reviewed.forEach((item,i)=>{
      const c=audit.checks[i];
      if(c.supported===true && c.classificationCorrect===true && c.recommendedKind===item.kind){
        // Drop a heading when the auditor saw insufficient evidence or omitted its flag.
        accepted.push(c.titleSupported===true?item:{...item,title:undefined});checks.push({...c,index:checks.length});
      }
    });
    if(accepted.length<3 || !accepted.some(x=>x.start>=r.video.durationSeconds/3))throw Error('audit_hold');
    return renderGroundedBrief(r.video,acceptVerification(accepted,{checks}));
  }};
}
