// 서버 시험: npm run dev 를 켜 둔 상태에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { phaseOf, checkRoom, cleanText, startOf, DAY } from '../src/rules.js';
const B = process.env.BASE || 'http://localhost:8787';
const day = (n = 0) => new Date(Date.now() + 9 * 3600000 + n * DAY).toISOString().slice(0, 10);
const call = async (path, method = 'GET', dev = uuid(), body) => { const r = await fetch(B + '/api/rooms' + path, { method, headers: { 'x-device': dev, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return { s: r.status, ...(await r.json()) }; };
const spec = (o = {}) => ({ topic: '달리기', unit: 'km', name: '시험 방', nick: '준석', goal: 100000, endDay: day(30), ...o });
const rec = (o = {}) => ({ id: uuid(), amount: 3000, nick: '민지', note: '한 바퀴', day: day(), ...o });
let n = 0; const make = async (o, dev) => { if (++n % 9 === 0) await new Promise((r) => setTimeout(r, 61000)); const r = await call('', 'POST', dev, spec(o)); assert.equal(r.s, 201, r.error); return r.id; };

test('링크로 들어온 사람이 보태면 합계가 오르고 옆 사람 화면에도 바로 보인다', async () => {
  const id = await make(); const ws = new WebSocket(B.replace('http', 'ws') + `/api/rooms/${id}/live`); const got = [];
  ws.onmessage = (e) => got.push(JSON.parse(e.data)); await new Promise((r) => { ws.onopen = r; });
  const r = await call(`/${id}/records`, 'POST', uuid(), rec()); assert.equal(r.room.total, 3000); assert.equal(r.me.mine, 3000);
  await new Promise((x) => setTimeout(x, 200)); assert.equal(got.at(-1).total, 3000); ws.close();
});
test('200명이 동시에 보태도 합계가 정확하다', async () => {
  const id = await make({ goal: 1000000 });
  const rs = await Promise.all(Array.from({ length: 200 }, (_, i) => call(`/${id}/records`, 'POST', uuid(), rec({ amount: 1000 + i, nick: '사람' + i }))));
  assert.ok(rs.every((r) => r.s === 200)); const r = await call('/' + id); assert.equal(r.room.total, 200 * 1000 + 199 * 100); assert.equal(r.room.people, 200);
});
test('같은 기록을 두 번 보내도 한 번만 더한다', async () => {
  const id = await make(), dev = uuid(), body = rec(); await call(`/${id}/records`, 'POST', dev, body); const r = await call(`/${id}/records`, 'POST', dev, body); assert.equal(r.s, 200); assert.equal(r.room.total, 3000);
  assert.equal((await call(`/${id}/records`, 'POST', uuid(), body)).s, 409);
});
test('하루 상한, 날짜, 글 규칙을 지킨다', async () => {
  const id = await make(), dev = uuid(), post = (o, d = uuid()) => call(`/${id}/records`, 'POST', d, rec(o));
  assert.equal((await post({ amount: 60000 }, dev)).s, 200); assert.equal((await post({ amount: 60000 }, dev)).s, 409);
  for (const o of [{ amount: 0 }, { amount: -5 }, { amount: 1.5 }, { amount: '3' }, { day: day(1) }, { day: day(-1) }, { day: '2026-02-31' }, { nick: '' }, { nick: '가'.repeat(11) }, { note: '가'.repeat(31) }, { note: '010-1234-5678' }, { note: 'https://a.b' }, { id: 'x' }]) assert.equal((await post(o)).s, 400, JSON.stringify(o));
  assert.equal((await call('/' + id)).room.total, 60000);
});
test('달성하면 표시되고, 지우면 되돌아간다', async () => {
  const id = await make({ goal: 5000 }), dev = uuid(), a = rec(); await call(`/${id}/records`, 'POST', dev, a); const b = rec();
  const r = await call(`/${id}/records`, 'POST', dev, b); assert.equal(r.room.phase, 'done'); assert.equal(r.room.closeDay, day(7));
  const x = await call(`/${id}/records/${b.id}`, 'DELETE', dev); assert.equal(x.room.phase, 'open'); assert.equal(x.room.total, 3000);
});
test('남의 기록은 못 지우고 방장은 지울 수 있다', async () => {
  const host = uuid(), id = await make({}, host), a = rec(); await call(`/${id}/records`, 'POST', uuid(), a);
  assert.equal((await call(`/${id}/records/${a.id}`, 'DELETE', uuid())).s, 403); assert.equal((await call(`/${id}/records/${a.id}`, 'DELETE', host)).room.total, 0);
});
test('응원은 한 사람이 한 번', async () => {
  const id = await make(), a = rec(), dev = uuid(); await call(`/${id}/records`, 'POST', uuid(), a);
  await call(`/${id}/records/${a.id}/cheer`, 'POST', dev); const r = await call(`/${id}/records/${a.id}/cheer`, 'POST', dev); assert.equal(r.room.records[0].cheers, 1);
});
test('카카오톡 카드가 진행률에 맞춰 바뀌고 글이 안전하게 들어간다', async () => {
  const id = await make({ name: '"><b>방' }); const page = async () => (await fetch(`${B}/r/${id}`)).text();
  assert.match(await page(), /og\/0\.png/); await call(`/${id}/records`, 'POST', uuid(), rec({ amount: 37000 })); const t = await page();
  assert.match(t, /og\/37\.png/); assert.match(t, /지금 37km, 63km 남았어요/); assert.ok(!t.includes('"><b>방')); assert.ok(!t.includes('<title>"><b>'));
  assert.equal((await fetch(B + '/og/37.png')).headers.get('content-type'), 'image/png'); assert.equal((await fetch(B + '/r/ZZZZZZZZ')).status, 404);
});
test('다른 기기 식별값이나 다른 사람 정보가 새지 않는다', async () => {
  const id = await make(); await call(`/${id}/records`, 'POST', uuid(), rec()); const t = JSON.stringify(await call('/' + id)); assert.ok(!/token|[0-9a-f]{64}/.test(t));
  const r = await fetch(`${B}/api/rooms/${id}/records`, { method: 'POST', headers: { origin: 'https://evil.example', 'x-device': uuid() }, body: '{}' }); assert.equal(r.status, 403);
});
test('방의 끝: 마감 자정, 7일 뒤 닫힘', () => {
  const end = startOf('2027-01-31') + DAY, room = { endDay: '2027-01-31', doneAt: null };
  assert.equal(phaseOf(room, end - 1), 'open'); assert.equal(phaseOf(room, end), 'ended'); assert.equal(phaseOf(room, end + 7 * DAY), 'closed');
  assert.equal(phaseOf({ ...room, doneAt: end - 5 * DAY }, end), 'done'); assert.equal(phaseOf({ ...room, doneAt: end - 5 * DAY }, end + 2 * DAY), 'closed');
  assert.throws(() => checkRoom(spec({ endDay: day(91) }), Date.now())); assert.throws(() => checkRoom(spec({ unit: 'count', word: '회', goal: 10 }), Date.now())); assert.equal(cleanText('  한  글 ', 5, 'x'), '한 글');
});
