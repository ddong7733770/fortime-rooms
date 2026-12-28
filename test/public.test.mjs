// '같이할래요' 시험: npm run dev:login 을 켜 둔 상태에서 node --test test/public.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
const B = 'http://localhost:8787', K = 'http://localhost:9999', DAY = 86400000, zz = (n) => new Promise((r) => setTimeout(r, n));
const day = (n = 0) => new Date(Date.now() + 9 * 3600000 + n * DAY).toISOString().slice(0, 10);
class P {
  dev = uuid(); jar = {};
  async raw(u, o = {}) { const r = await fetch(u, { redirect: 'manual', ...o, headers: { 'x-device': this.dev, cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; ') } }); for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split(/=(.*)/s); if (/Max-Age=0/.test(c)) delete this.jar[k]; else this.jar[k] = v; } return r; }
  async call(p, method = 'GET', body) { const r = await this.raw(B + p, { method, body: body && JSON.stringify(body) }); return { s: r.status, ...(await r.json()) }; }
  async login(nick) { await fetch(`${K}/set?id=${++P.n}`); let u = B + '/auth/kakao?next=/'; for (let i = 0; i < 4; i++) { const r = await this.raw(u); if (r.status !== 302) break; u = new URL(r.headers.get('location'), u).href; } assert.equal((await this.call('/api/me', 'POST', { nick, adult: true })).s, 200); return this; }
  static n = Date.now() % 1e9 * 100;
}
let n = 0; const mark = 'q' + (Date.now() % 1e7);
const open = async (p, o = {}) => { if (++n % 9 === 0) await zz(61000); const r = await p.call('/api/rooms', 'POST', { topic: '독서', unit: 'count', word: '쪽', dayMax: 720, name: '독서 ' + mark, nick: '방장', about: '출근 전에 조용히 읽어요', goal: 3000, endDay: day(20), pub: { cap: 5 }, ...o }); assert.equal(r.s, 201, r.error); return '/api/rooms/' + r.id; };
const find = (q = {}) => new P().call('/api/find?' + new URLSearchParams({ q: mark, ...q }));
const rec = (o = {}) => ({ id: uuid(), amount: 60, nick: '민지', note: '비밀 한마디', day: day(), ...o });

test('가입한 사람만 열고 참여하며, 참여 전에는 기록이 보이지 않는다', async () => {
  const h = await new P().login('방장'), g = new P(), m = await new P().login('민지');
  assert.equal((await g.call('/api/rooms', 'POST', { topic: '독서', unit: 'count', word: '쪽', dayMax: 720, name: '독서', nick: '손님', goal: 3000, endDay: day(9), pub: { cap: 5 } })).s, 401);
  const r = await open(h); await h.call(r + '/records', 'POST', rec());
  for (const p of [g, m]) { const v = await p.call(r); assert.equal(v.room.locked, true); assert.equal(JSON.stringify(v).includes('비밀'), false); assert.equal(v.room.total, 60); }
  const ws = new WebSocket(B.replace('http', 'ws') + r + '/live'), got = []; ws.onmessage = (e) => got.push(e.data); await new Promise((x) => { ws.onopen = x; });
  assert.equal((await g.call(r + '/records', 'POST', rec())).s, 401); assert.equal((await m.call(r + '/records', 'POST', rec())).s, 403);
  const id = (await h.call(r)).room.ranks[0].id; assert.equal((await g.call(`${r}/records/${id}/cheer`, 'POST')).s, 401);
  assert.equal((await g.call(r + '/join', 'POST')).s, 401);
  const j = await m.call(r + '/join', 'POST'); assert.equal(j.s, 200); assert.equal(j.room.pub.people, 2); assert.equal(j.room.ranks.length, 1);
  assert.equal((await m.call(r + '/records', 'POST', rec())).room.total, 120);
  await zz(200); assert.ok(got.length > 1); assert.equal(got.join().includes('비밀'), false); ws.close();
  assert.equal(JSON.stringify(await find()).includes('비밀'), false);
});
test('여럿이 한꺼번에 눌러도 정원을 넘지 않고, 차면 목록에서 빠지고 나가면 돌아온다', async () => {
  const h = await new P().login('방장'), r = await open(h, { name: '정원 ' + mark, topic: '공부' }), ps = []; for (let i = 0; i < 8; i++) ps.push(await new P().login('사람' + i));
  await zz(200); assert.equal((await find({ topic: '공부' })).count, 1);
  const js = await Promise.all(ps.map((p) => p.call(r + '/join', 'POST'))); assert.equal(js.filter((j) => j.s === 200).length, 4); assert.equal(js.filter((j) => j.s === 409).length, 4);
  await zz(300); assert.equal((await find({ topic: '공부' })).count, 0);
  const k = js.findIndex((j) => j.s === 200), a = rec(); await ps[k].call(r + '/records', 'POST', a);
  assert.equal((await h.call(r + '/exit', 'POST')).s, 409); assert.equal((await ps[k].call(r + '/exit', 'POST')).s, 200);
  const v = await h.call(r); assert.equal(v.room.total, 60); assert.equal(v.room.ranks.length, 0); assert.equal((await ps[k].call(r)).room.locked, true);
  assert.equal((await ps[k].call('/api/me')).user.rooms.length, 0);
  await zz(300); assert.equal((await find({ topic: '공부', left: 'few' })).rooms[0].people, 4);
});
test('검색, 주제, 남은 자리, 정렬', async () => {
  const h = await new P().login('방장'); await open(h, { name: '100%_ ' + mark, topic: '봉사활동', endDay: day(3), pub: { cap: 5 } }); await open(h, { name: '넓은 방 ' + mark, topic: '봉사활동', endDay: day(9), pub: { cap: 50 } });
  await zz(200); const f = (o) => find({ topic: '봉사활동', ...o });
  assert.deepEqual((await f()).rooms.map((x) => x.cap), [5, 50]); assert.deepEqual((await f({ sort: 'seats' })).rooms.map((x) => x.cap), [50, 5]);
  assert.deepEqual((await f({ left: 'some' })).rooms.map((x) => x.cap), [5]); assert.deepEqual((await f({ left: 'many' })).rooms.map((x) => x.cap), [50]);
  assert.equal((await find({ q: '100%_ ' + mark })).count, 1); assert.equal((await find({ q: "'; DROP TABLE rooms;--" })).count, 0); assert.equal((await find({ q: '1%0 ' + mark })).count, 0);
});
test('방장만 모집을 멈추고, 인원은 지금보다 줄일 수 없고, 신고가 쌓이면 숨긴다', async () => {
  const h = await new P().login('방장'), m = await new P().login('민지'), r = await open(h, { name: '모집 ' + mark, topic: '기타' }), f = async () => { await zz(250); return (await find({ topic: '기타' })).count; };
  assert.equal(await f(), 1); assert.equal((await m.call(r + '/recruit', 'POST', { on: false })).s, 403);
  assert.equal((await h.call(r + '/recruit', 'POST', { on: false })).s, 200); assert.equal(await f(), 0); assert.equal((await m.call(r + '/join', 'POST')).s, 200);
  assert.equal((await h.call(r + '/recruit', 'POST', { cap: 4 })).s, 400); assert.equal((await h.call(r + '/recruit', 'POST', { cap: 10001 })).s, 400); assert.equal((await h.call(r + '/about', 'POST', { about: '010-1234-5678' })).s, 400);
  assert.equal((await h.call(r + '/recruit', 'POST', { cap: 6, intro: '반가워요' })).room.pub.cap, 6); assert.equal(await f(), 1);
  const c = await h.call(r + '/crew'); assert.equal(c.people.length, 2); assert.equal((await m.call(r + '/crew')).s, 403); assert.equal((await h.call(r + '/kick', 'POST', { member: c.people[1].id })).s, 403);
  for (let i = 0; i < 3; i++) { const p = await new P().login('신고' + i); assert.equal((await p.call(r + '/report', 'POST')).s, 200); assert.equal((await p.call(r + '/report', 'POST')).s, 200); if (i === 0) assert.equal(await f(), 1); }
  assert.equal(await f(), 0); await h.call(r + '/recruit', 'POST', { cap: 7, intro: '' }); assert.equal(await f(), 0);
});
test('링크 방을 공개로 바꾸면 하루 먼저 알리고, 혼자인 방은 바로 올린다. 동시에 5개까지', async () => {
  const h = await new P().login('방장'), g = new P(), r = await open(h, { pub: undefined, name: '링크 ' + mark, topic: '걷기', unit: 'km', goal: 9000 });
  await g.call(r + '/records', 'POST', rec({ amount: 500 })); let v = await h.call(r + '/recruit', 'POST', { cap: 5, intro: '' });
  assert.equal(v.room.pub.live, false); assert.ok(v.room.pub.from > Date.now() + 23 * 3600000); assert.equal((await new P().call(r)).room.locked, undefined);
  await zz(200); assert.equal((await find({ topic: '걷기' })).count, 0); assert.equal((await h.call(r + '/recruit', 'POST', { on: false })).room.pub, null);
  const s = await open(h, { pub: undefined, name: '혼자 ' + mark, topic: '걷기', unit: 'km', goal: 9000 }); assert.equal((await h.call(s + '/recruit', 'POST', { cap: 5, intro: '' })).room.pub.live, true); await zz(200); assert.equal((await find({ topic: '걷기' })).count, 1);
  for (let i = 0; i < 4; i++) await open(h, { name: `채움${i} ${mark}` });
  assert.equal((await h.call('/api/rooms', 'POST', { topic: '독서', unit: 'count', word: '쪽', dayMax: 720, name: '여섯째', nick: '방장', goal: 3000, endDay: day(9), pub: { cap: 5 } })).s, 409);
  assert.equal((await h.call((await open(await new P().login('다른'))) + '/join', 'POST')).s, 409);
});
