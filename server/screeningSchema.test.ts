import test from 'node:test';import assert from 'node:assert/strict';
import {parseScreeningBatch,screeningResponseSchema} from './geminiAnalyzer';
import {responseSchema} from './openaiClient';
const events=['one','two'].map(id=>({id,primarySource:{snippet:'x'.repeat(60)},originalTitle:id,title:id})) as any;
test('strict schema binds all article IDs and prevents omissions, duplicate IDs and invalid scores',()=>{
 const schema=responseSchema(screeningResponseSchema(events));
 assert.deepEqual(schema.properties.items.required,['one','two']);
 assert.equal(schema.properties.items.additionalProperties,false);
 assert.deepEqual(schema.properties.items.properties.one.properties.score.enum,[1,2,3,4,5]);
 assert.equal(schema.properties.items.properties.one.properties.reason.maxLength,240);
 const score={score:4,impact:'neutral',reason:'자료 확인 필요',uncertain:true};
 assert.equal(parseScreeningBatch(JSON.stringify({items:{one:score,two:score}}),events).size,2);
 assert.throws(()=>parseScreeningBatch(JSON.stringify({items:{one:score,alien:score}}),events));
 assert.throws(()=>parseScreeningBatch(JSON.stringify({items:{one:score}}),events));
 assert.throws(()=>parseScreeningBatch(JSON.stringify({items:{one:{...score,score:6},two:score}}),events));
});

test('one screen requires a reason and an exact direction for each distinct company', () => {
 const story = { ...events[0], originalTitle: 'Apple shifts orders to NVIDIA' };
 const schema = responseSchema(screeningResponseSchema([story]));
 const fields = schema.properties.items.properties.one.properties;
 assert.deepEqual(fields.impacts.required, ['aapl','nvda']);
 assert.deepEqual(fields.impacts.properties.aapl.properties.impact.enum, ['positive','negative','neutral']);
 const score = {score:3, reason:'납품 계약 변경', uncertain:false};
 const aapl = {impact:'negative',rationale:'전환 비용이 발생합니다.'};
 const nvda = {impact:'positive',rationale:'신규 수주로 매출이 늘어납니다.'};
 const parse = (impacts: unknown) => parseScreeningBatch(JSON.stringify({items:{one:{...score,impacts}}}),[story]).get('one')!;
 const result = parse({nvda,aapl});
 assert.deepEqual(result.companyImpacts?.map(c => [c.companyId,c.impact,c.rationale]),
   [['aapl','negative',aapl.rationale],['nvda','positive',nvda.rationale]]);
 for(const bad of [{aapl},{aapl,other:nvda},{aapl,nvda,other:nvda},{aapl,nvda:{...nvda,rationale:' '}},
   {aapl,nvda:{...nvda,impact:'unknown'}},{aapl,nvda:{...nvda,rationale:'분석 대기'}}]) {
   assert.throws(()=>parse(bad),/screening_invalid_results/);
 }
});

test('a missing or invalid direction cannot silently become neutral', () => {
 for(const impact of [null,'unknown','',undefined]) {
   const row = {score:2,reason:'단순 논평',uncertain:true,impact};
   assert.throws(()=>parseScreeningBatch(JSON.stringify({items:{one:row}}),[events[0]]),/screening_invalid_results/);
 }
});
