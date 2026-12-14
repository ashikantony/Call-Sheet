const test = require('node:test');
const assert = require('node:assert');
const M = require('../model.js');

const day = () => M.cleanDay({
  day: '4', date: '2026-12-31', location: 'ഒറ്റപ്പാലം', call: '18:00',
  cast: [{ id: 'a', name: 'Anu', role: 'Meera', time: '19:00' }],
  scenes: [{ no: '1', time: '19:15', desc: 'Meera waits', cast: ['a', 'ghost'] }],
});

test('unknown cast ids are dropped', () => assert.deepStrictEqual(day().scenes[0].cast, ['a']));

test('share link round trip keeps Malayalam', async () => {
  const out = await M.decodeShare(await M.encodeShare('മഴ', day()));
  assert.strictEqual(out.title, 'മഴ');
  assert.deepStrictEqual(out.day, day());
});

test('a broken link gives null', async () => assert.strictEqual(await M.decodeShare('z.broken'), null));

test('warns when an actor is called too close to a scene', () => {
  assert.match(M.findWarnings(day()).join(), /under 30 minutes/);
});

test('next day moves the date and keeps the cast', () => {
  const next = M.nextDay(day());
  assert.deepStrictEqual([next.day, next.date, next.cast.length, next.scenes.length], ['5', '2027-01-01', 1, 0]);
});

test('links cast named in a description, whole words only', () => {
  const d = day();
  d.scenes = [{ desc: 'Meera waits', cast: [] }, { desc: 'Anupama sings', cast: [] }];
  M.autoLink(d);
  assert.deepStrictEqual(d.scenes.map((s) => s.cast), [['a'], []]);
});

test('calendar time after midnight falls on the next date', () => {
  const d = day();
  const file = M.calendarFile('Film', d, { ...d.cast[0], time: '01:00' });
  assert.match(file, /DTSTART:20270101T010000/);
});
