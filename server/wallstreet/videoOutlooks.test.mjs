import test from 'node:test';
import assert from 'node:assert/strict';
import { videoOutlooks } from './videoOutlooks.mjs';

const video = (text, patch = {}) => ({
  id: 'aB1234dcEFg', status: 'ready', publishedAt: Date.parse('2026-01-01T23:30:00Z'),
  programmes: ['hsacademy'], title: '주가가 오를까?', summary: '1. 시장 전망\n' + text, ...patch,
});
const outlook = (text, patch) => videoOutlooks([video(text, patch)]).rows[0];

test('a new episode uses the host claim, Seoul publication date and the exact supporting chapter', () => {
  const v = video('진행자는 최근 주가가 상승했다고 설명했다.\n2. 다음 분기 수요\n이효석은 반도체 수요가 늘어날 것으로 전망했다.\nhttps://www.youtube.com/watch?v=aB1234dcEFg&t=325s');
  const result = videoOutlooks([v, v]);
  assert.equal(result.rows.length, 1);
  assert.equal(result.times[v.id], v.publishedAt);
  const row = result.rows[0];
  assert.equal(row.date, '2026-01-02');
  assert.equal(row.level, 1);
  assert.equal(row.speakerId, 'hsacademy');
  assert.equal(row.topicIndex, 1);
  assert.match(row.url, /t=325s$/);
  const caution = outlook('진행자는 증시가 불안해 당분간 관망할 것으로 전망했다.');
  assert.equal(caution.level, 0);
  assert.ok(!caution.url.includes('&t='));
  assert.equal(outlook('진행자는 매출이 감소할 것으로 예상했다.').level, -1);
});

test('guest, roundup, duplicate archive, past move, contradiction and unsupported sources are not host ratings', () => {
  const up = '진행자는 주가가 상승할 것으로 전망했다.';
  for (const v of [
    video('출연자는 주가가 상승할 것으로 전망했다.'), video('이효석은 주가가 상승할 것이라는 전망을 반박했다.'),
    video('진행자는 과거 주가가 상승했다고 설명했다.'), video('진행자는 전문가들이 주가가 상승할 것으로 전망했다고 전했다.'),
    video(up, {programmes: ['wallstreet']}), video(up, {title:'인터뷰 feat. 외부 연사'}),
    video(up, {summary: '▌주가\n• [방송에서 소개한 내용] ' + up}),
    video(up, {id:'HjV-YjowYfk', programmes:['songteamjang']}), video(up,{publishedAt:null}),
    video(up, {status:'pending'}), video(up,{publishedAt:Date.parse('2019-01-01')}),
    video(up + '\n2. 반대\n진행자는 주가가 하락할 것으로 전망했다.'),
  ]) assert.deepEqual(videoOutlooks([v]).rows, []);
});

test('a reviewed panel forecast is bound to speaker, episode and exact source passage', () => {
  const patch = { id:'DqMNB6fNKkI', programmes:['wallstreet'] };
  const passage = ' 큐레이터는 당장은 연준의 피벗을 기대하기 이르며 기다려야 한다고 봤다.';
  assert.equal(outlook('박명석' + passage, patch).speakerId,'park-myeongseok');
  assert.equal(outlook('게스트' + passage, patch), undefined);
  assert.equal(outlook('박명석 큐레이터는 금리를 설명했다.', patch), undefined);
});
