import test from 'node:test';
import assert from 'node:assert/strict';
import {ownInterviewQuotes} from './interviewTurns.mjs';
test('CNBC sibling interview keeps target speaker and excludes host and Daniela',()=>{
 const text='INTERVIEW\nDARIO AMODEI: We intend to fund our future growth through several different sources of capital.\nDANIELA AMODEI: We are going to triple our revenue over the coming year.\nSORKIN: Are you planning to list the company on the stock market?';
 const q=ownInterviewQuotes(text,['Dario Amodei']);
 assert.equal(q.length,1);assert.match(q[0].quote,/fund/);assert.ok(!q.some(x=>/triple|planning/.test(x.quote)));
});
test('heading and timestamp labels; unknown speakers end the previous turn',()=>{
 for(const tag of ['Dario Amodei','Dario Amodei (00:03:22)']) {
 const q=ownInterviewQuotes(tag+'\nOur research strategy continues to emphasize measurable improvements in safety and reliability.\nGuest Expert\nThis is a different speaker and must never be attributed to Dario.', ['Dario Amodei']);
 assert.equal(q.length,1);assert.match(q[0].quote,/research/);
 }
});
test('no labels fails closed; quoted third party text and long reproductions excluded',()=>{
 assert.deepEqual(ownInterviewQuotes('A host mentions Dario Amodei in ordinary prose.', ['Dario Amodei']),[]);
 const q=ownInterviewQuotes('DARIO AMODEI: '+('We expect continued progress in safety and technology over the next several years. '.repeat(20)),['Dario Amodei']);
 assert.ok(q.reduce((n,x)=>n+x.quote.split(/\s+/).length,0)<=25);
});

test('inline timestamp speaker markers end at the timestamp, including other guests',()=>{
 const text='Dario Amodei (00:03:22) Our research strategy emphasizes measurable improvements in safety and reliability.\nLex Fridman (00:04:12) What will happen to the next generation of these models?\nAmanda Askell (02:42:53) This answer belongs to another guest and must never be assigned to Dario.';
 const q=ownInterviewQuotes(text,['Dario Amodei']);
 assert.equal(q.length,1);assert.match(q[0].quote,/research/);
 assert.ok(!q.some(x=>/generation|another guest/.test(x.quote)));
});

test('timestamps on speaker lines delimit the host and the guest', () => {
  const text = [
    'Dwarkesh Patel 00:00:00',
    'These introductory remarks are the host speaking about the topic.',
    'Leopold Aschenbrenner 00:00:38',
    'Power matters when building larger clusters to train AI models.',
    'Dwarkesh Patel 00:00:48',
    'This follow-up belongs only to the host and must stay separate.',
  ].join('\n');
  const quotes = ownInterviewQuotes(text, ['Leopold Aschenbrenner']);
  assert.deepEqual(quotes.map(q => q.quote), ['Power matters when building larger clusters to train AI models.']);
  assert.equal(quotes[0].label, 'Leopold Aschenbrenner 00:00:38');
});
