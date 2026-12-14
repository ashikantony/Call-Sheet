const test = require('node:test');
const assert = require('node:assert');
const AI = require('../ai.js');
const M = require('../model.js');

const day = M.cleanDay({
  call: '06:00',
  cast: [{ id: 'a', name: 'Anu', role: 'Meera', time: '05:30', phone: '9876543210' }],
  scenes: [{ no: '12', time: '07:30', desc: 'Tea shop', cast: ['a'] }],
});
const answer = (data) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] } }] }) });

test('phone numbers are not sent', () => {
  assert.doesNotMatch(JSON.stringify(AI.buildRequest(day, 'hi')), /9876543210/);
});

test('a change keeps phone numbers and untouched lists, and is described', () => {
  const next = AI.merge(day, { scenes: [{ ...day.scenes[0], time: '09:00' }] });
  assert.strictEqual(next.cast[0].phone, '9876543210');
  assert.deepStrictEqual(AI.describe(day, next), ['Scene 12: time 07:30 → 09:00']);
});

test('tries the next model when one is missing', async () => {
  const seen = [];
  const fetcher = async (url) => { seen.push(url); return seen.length === 1 ? { ok: false, status: 404 } : answer({ reply: 'ok', day: null }); };
  assert.strictEqual((await AI.ask({ keys: ['k'], day, request: 'x', fetcher })).reply, 'ok');
  assert.strictEqual(seen.length, 2);
});

test('a bad key gives a clear message', async () => {
  const fetcher = async () => ({ ok: false, status: 403 });
  await assert.rejects(AI.ask({ keys: ['k'], day, request: 'x', fetcher }), /key was not accepted/);
});

test('pasted keys are split and not repeated', () => {
  assert.deepStrictEqual(AI.parseKeys(' a1\nb2, a1 '), ['a1', 'b2']);
});

test('uses the second key when the first is refused', async () => {
  const fetcher = async (url, options) => (options.headers['x-goog-api-key'] === 'bad' ? { ok: false, status: 403 } : answer({ reply: 'ok', day: null }));
  assert.strictEqual((await AI.ask({ keys: ['bad', 'good'], day, request: 'x', fetcher })).reply, 'ok');
});

test('testKey reports the result', async () => {
  assert.strictEqual(await AI.testKey('k', async () => ({ ok: true })), 'Working');
  assert.match(await AI.testKey('k', async () => ({ ok: false, status: 403 })), /not accepted/);
});
