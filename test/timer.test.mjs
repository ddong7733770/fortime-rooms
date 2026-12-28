// 타이머 시험. 시계를 60배 빠르게 돌립니다(1초 = 1분): npm run dev:login -- --var TEST_BOOT:$(date +%s%3N)
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
const B = 'http://localhost:8787', K = 'http://localhost:9999', zz = (n) => new Promise((r) => setTimeout(r, n)), MIN = 1000;
const day = (n = 0) => new Date(Date.now() + 9 * 3600000 + n * 86400000).toISOString().slice(0, 10);
class P {
  dev = uuid(); jar = {}; static n = Date.now() % 1e9 * 1000;
  async raw(u, o = {}) { const r = await fetch(u, { redirect: 'manual', ...o, headers: { 'x-device': this.dev, cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; ') } }); for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split(/=(.*)/s); if (/Max-Age=0/.test(c)) delete this.jar[k]; else this.jar[k] = v; } return r; }
  async call(p, method = 'GET', body) { const r = await this.raw(B + p, { method, body: body && JSON.stringify(body) }); return { s: r.status, ...(await r.json()) }; }
  async login(nick, way = 'kakao', id = ++P.n) { await fetch(`${K}/set?id=${id}`); let u = `${B}/auth/${way}?next=/`; for (let i = 0; i < 4; i++) { const r = await this.raw(u); this.end = r.headers.get('location') || u; if (r.status !== 302) break; u = new URL(this.end, u).href; } if (nick) await this.call('/api/me', 'POST', { nick, adult: true }); return this; }
  t(r, cmd, o = {}) { return this.call(r + '/timer', 'POST', { cmd, ...o }); }
}
const open = async (p, o = {}) => { const r = await p.call('/api/rooms', 'POST', { topic: '공부', unit: 'hour', name: '시간 방', nick: '방장', goal: 60000, endDay: day(60), check: 15, ...o }); assert.equal(r.s, 201, r.error); return '/api/rooms/' + r.id; };
const near = (a, b, d = 1) => assert.ok(Math.abs(a - b) <= d, `${a} != ${b}`);

test('시간은 직접 적을 수 없고, 타이머로 잰 만큼 한 줄로 누적된다', async () => {
  const p = await new P().login('준석'), r = await open(p); assert.equal((await p.call(r + '/records', 'POST', { id: uuid(), amount: 30, nick: 'x', note: '', day: day() })).s, 403);
  let v = await p.t(r, 'start'); assert.ok(v.me.timer.run); await zz(1.4 * MIN); v = await p.t(r, 'beat'); await zz(1.4 * MIN); v = await p.t(r, 'beat'); await zz(1.4 * MIN); v = await p.t(r, 'stop'); near(v.me.mine, 4); assert.equal(v.me.timer.run, null);
  const a = v.me.mine; await p.t(r, 'start'); await zz(1.5 * MIN); v = await p.t(r, 'stop'); assert.ok(v.me.mine > a); assert.equal(v.room.ranks.length, 1); assert.equal(v.room.ranks[0].amount, v.me.mine); assert.equal((await p.call(r + '/log/' + v.me.id)).records.length, 1);
  const m = v.me.mine; await zz(2 * MIN); assert.equal((await p.call(r)).me.mine, m);
});
test('공부 방은 화면을 떠나 소식이 끊기면 마지막 소식까지만, 화면이 꺼진 것(앱)은 계속 센다', async () => {
  const p = await new P().login('준석'), r = await open(p); await p.t(r, 'start'); await zz(1.2 * MIN); await p.t(r, 'beat'); await zz(5 * MIN); let v = await p.t(r, 'beat'); assert.equal(v.me.timer.run, null); near(v.me.mine, 1);
  await p.t(r, 'start'); await p.t(r, 'lock'); await zz(5 * MIN); v = await p.t(r, 'beat'); assert.ok(v.me.timer.run); near(v.me.mine, 6);
});
test('다른 시간 방은 화면을 떠나도 이어지고, 중간 체크에 답이 없으면 체크 시각까지만 센다', async () => {
  const p = await new P().login('준석'), r = await open(p, { topic: '독서' }); await p.t(r, 'start'); await zz(6 * MIN); let v = await p.t(r, 'beat'); near(v.me.mine, 6); assert.ok(v.me.timer.run);
  await zz(11 * MIN); v = await p.t(r, 'beat'); near(v.me.mine, 15); assert.ok(v.me.timer.run); v = await p.t(r, 'check'); near(v.me.mine, 17); assert.ok(v.me.timer.run);
  await zz(22 * MIN); v = await p.call(r); assert.equal(v.me.timer.run, null); near(v.me.mine, 32);
});
test('같은 사람이 두 방에서 동시에 잴 수 없다', async () => {
  const p = await new P().login('준석'), a = await open(p, { topic: '독서' }), b = await open(p); await p.t(a, 'start'); await zz(2.2 * MIN); await p.t(b, 'start'); const v = await p.call(a); assert.equal(v.me.timer.run, null); near(v.me.mine, 2); await p.t(b, 'stop');
});
test('순위는 누적으로 매기고, 기록 내역은 본인과 방장만 본다. 비회원은 이름을 적고 시작한다', async () => {
  const h = await new P().login('방장'), g = new P(), r = await open(h, { topic: '걷기', unit: 'km', goal: 900000 }), add = (p, amount) => p.call(r + '/records', 'POST', { id: uuid(), amount, nick: '손님', note: '', day: day() });
  await add(h, 1000); await add(g, 700); let v = await add(g, 700); assert.deepEqual(v.room.ranks.map((x) => x.amount), [1400, 1000]); assert.equal(v.me.rank, 1); v = await add(h, 500); assert.equal(v.me.rank, 1); assert.equal(v.room.ranks[1].nick, '손님');
  const gid = v.room.ranks[1].member, hid = v.me.id; assert.equal((await h.call(`${r}/log/${gid}`)).records.length, 2); assert.equal((await g.call(`${r}/log/${hid}`)).s, 403); assert.equal((await new P().call(`${r}/log/${gid}`)).s, 403);
  const t = await open(h, { topic: '독서' }); assert.equal((await g.t(t, 'start')).s, 400); assert.equal((await g.t(t, 'start', { nick: '손님' })).s, 200); await g.t(t, 'stop');
});
test('구글, 카카오, 네이버 가입과 탈퇴. 방법이 다르면 다른 사람이다', async () => {
  const who = ++P.n, ids = []; for (const w of ['google', 'kakao', 'naver']) { const p = await new P().login('사람', w, who); const m = await p.call('/api/me'); assert.equal(m.user.via, w); assert.deepEqual(m.ways, ['google', 'kakao', 'naver']); ids.push(p); }
  await ids[0].call('/api/me', 'POST', { nick: '구글인' }); assert.equal((await ids[1].call('/api/me')).user.nick, '사람');
  assert.equal((await (await new P().login('', 'google', 666)).call('/api/me')).user, null);
  for (const [i, tag] of [[0, 'g'], [2, 'n']]) { await fetch(`${K}/set?id=${who}`); let u = (await ids[i].call('/api/me/leave', 'POST')).to; for (let k = 0; k < 3; k++) { const r = await ids[i].raw(u); if (r.status !== 302) break; u = new URL(r.headers.get('location'), u).href; } assert.equal((await ids[i].call('/api/me')).user, null); assert.ok((await (await fetch(K + '/out')).json()).includes(`${tag}tok${who}`)); }
  for (const p of ['/auth/evil', '/auth/constructor', '/auth/google/callback/x']) assert.equal((await fetch(B + p, { redirect: 'manual' })).headers.get('location'), '/');
});
