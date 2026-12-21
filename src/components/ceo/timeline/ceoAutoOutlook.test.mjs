import test from 'node:test';
import assert from 'node:assert/strict';
import { autoCeoOutlook } from './ceoAutoOutlook.mjs';

const post = (quoteText, fields) => autoCeoOutlook({ personId: 'elon-musk', kind: 'social_post', quoteText, ...fields });

test('additional speaker forecasts use topic-specific evidence, not article polarity', () => {
  const example = post('We released the model. We will see exponentially more demand.', {
    kind: 'direct_quote',
    translationKo: { status: 'reviewed', text: '모델을 출시했습니다. 기하급수적으로 더 많은 수요를 보게 될 것입니다.' },
  });
  assert.equal(example.level, 1);
  assert.equal(example.scope[0], '수요 증가');
  assert.equal(example.basis.original, 'We will see exponentially more demand.');
  assert.equal(example.basis.translation, '기하급수적으로 더 많은 수요를 보게 될 것입니다.');
  assert.equal(post('We expect earnings to rebound next quarter.').level, 1);
  assert.equal(post('This policy could trigger a recession.').level, -1);
  assert.equal(post('It is too early to provide guidance.').level, 0);
  assert.equal(post('AI will spread across industries.', { kind: 'video_quote' }).level, 1);
  assert.equal(post('Pace of automation will cost 5,000 jobs.').level, -1);
});

test('only the speaker’s clause is considered for a reported headline', () => {
  const fields = { kind: 'reported_headline' };
  const claim = 'Musk Says Assembly Will Be “Fully Automated” in 2027.';
  const example = post(claim + ' Analysts Expect Lower Demand.', fields);
  assert.equal(example.level, 1);
  assert.equal(example.basis.original, claim);
  assert.equal(post('Baron Says Musk Will See Higher Demand.', fields), undefined);
  assert.equal(post('Tesla Expects Higher Demand.', fields), undefined);
  assert.equal(post('Musk says the product launched. Analysts expect higher demand.', fields), undefined);
  assert.equal(post(claim, { ...fields, personId: 'bill-gates' }), undefined);
});

test('no forecast inferred from a filing, wish, joke, retrospective, or unattributed/contradicted remark', () => {
  const forecast = 'We expect more demand.';
  for (const fields of [{ kind: 'disclosure' }, { kind: 'paraphrase' }, { personId: '' },
    { personId: 'anonymous' }, { isExample: true }, { kind: 'company_news' }]) {
    assert.equal(post(forecast, fields), undefined);
  }
  for (const text of [
    'We are seeing more demand.', 'We hope there will be more demand.', 'We do not expect more demand.',
    'If prices decline, we will see more demand.', 'Do you expect more demand?', 'They expect more demand.',
    'Our CEO said: “We expect more demand.”', 'Just kidding, sales will double.',
    'The market believes this will trigger a recession.', 'We previously predicted sales would double.',
    'We expect more demand. We expect lower earnings.', 'Demand was higher and we will talk next week.',
    'AI will slow productivity growth.', 'We expect more demand will be unlikely.',
  ]) assert.equal(post(text), undefined, text);
  assert.equal(post(forecast, { translationKo: { status: 'reviewed', text: '수요가 감소할 것으로 봅니다.' } }), undefined);
  assert.equal(post(forecast, { aiTranslationKo: '수요는 증가하지 않을 예정입니다.' }), undefined);
  assert.equal(post('Meeting tomorrow.', { aiTranslationKo: '수요가 늘어날 것입니다.' }), undefined);
});

test('automatic display text retains the condition and its immediate subject', () => {
  const statement = post('Consider their shares. Assuming a public listing, we estimate $100 million of share value will be created.', {
    aiTranslationKo: '그 회사의 지분을 생각해 보세요. 상장을 가정하면, 지분 가치가 1억 달러 창출될 것으로 추산합니다.',
  });
  assert.match(statement.basis.original, /^Consider .*Assuming a public listing/);
  assert.match(statement.basis.translation, /^그 회사.*상장을 가정하면/);
});
