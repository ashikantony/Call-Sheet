const test = require('node:test');
const assert = require('node:assert');
const L = require('../core.js');

test('sorts by time and puts rows without a time last', () => {
  const rows = [{ t: '' }, { t: '17:00' }, { t: '07:30' }];
  assert.deepStrictEqual(L.sortByTime(rows, 't', '06:00').map((r) => r.t), ['07:30', '17:00', '']);
});

test('night shoot: times after midnight come last', () => {
  const rows = [{ t: '01:00' }, { t: '23:00' }, { t: '18:30' }];
  assert.deepStrictEqual(L.sortByTime(rows, 't', '18:00').map((r) => r.t), ['18:30', '23:00', '01:00']);
});

test('an early make-up call before the general call stays first', () => {
  const rows = [{ t: '06:00' }, { t: '04:30' }];
  assert.deepStrictEqual(L.sortByTime(rows, 't', '06:00').map((r) => r.t), ['04:30', '06:00']);
});

test('formats 12-hour time', () => {
  assert.strictEqual(L.formatTime('00:05'), '12:05 AM');
  assert.strictEqual(L.formatTime('12:00'), '12:00 PM');
  assert.strictEqual(L.formatTime(''), '--');
});

test('reads a pasted list', () => {
  const out = L.parseList('Sc 12 - Tea shop meeting - 7:30 AM\n15A, ബോട്ട് ജെട്ടി, 14.00\nCast\nAnu Mathew as Meera 6am\nRahul, Sunny, 6:30 pm');
  assert.deepStrictEqual(out.scenes, [
    { no: '12', desc: 'Tea shop meeting', time: '07:30' },
    { no: '15A', desc: 'ബോട്ട് ജെട്ടി', time: '14:00' },
  ]);
  assert.deepStrictEqual(out.cast, [
    { name: 'Anu Mathew', role: 'Meera', time: '06:00' },
    { name: 'Rahul', role: 'Sunny', time: '18:30' },
  ]);
});

test('reports lines it cannot read', () => {
  assert.deepStrictEqual(L.parseList('hello').skipped, ['hello']);
});
