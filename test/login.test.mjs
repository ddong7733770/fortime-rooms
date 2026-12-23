// 로그인과 건강 기록 시험: npm run dev:login 을 켜 둔 상태에서 npm run test:login
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
const B = 'http://localhost:8787', K = 'http://localhost:9999', DAY = 86400000;
const day = (n = 0) => new Date(Date.now() + 9 * 3600000 + n * DAY).toISOString().slice(0, 10);
class Person {
  dev = uuid(); jar = {};
  async raw(url, o = {}) { const r = await fetch(url, { redirect: 'manual', ...o, headers: { ...o.headers, 'x-device': this.dev, cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; ') } }); for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split(/=(.*)/s); if (/Max-Age=0/.test(c)) delete this.jar[k]; else this.jar[k] = v; } return r; }
  async call(p, method = 'GET', body) { const r = await this.raw(B + p, { method, body: body && JSON.stringify(body) }); return { s: r.status, ...(await r.json()) }; }
  async trip(url) { for (let i = 0; i < 6; i++) { const r = await this.raw(url); if (r.status !== 302) return url; url = new URL(r.headers.get('location'), url).href; if (!url.includes('/auth/') && !url.startsWith(K)) return url; } }
  async login(id, nick) { await fetch(`${K}/set?id=${id}`); const to = await this.trip(B + '/auth/kakao?next=/'); if (nick) await this.call('/api/me', 'POST', { nick, adult: true }); return to; }
}
const run = Date.now() % 1e9 * 10;
let n = 0; const room = async (p, o = {}) => { if (++n % 9 === 0) await new Promise((r) => setTimeout(r, 61000)); const r = await p.call('/api/rooms', 'POST', { topic: '달리기', unit: 'km', name: '달리기 방', nick: '준석', goal: 100000, endDay: day(30), ...o }); assert.equal(r.s, 201, r.error); return `/api/rooms/${r.id}`; };
const rec = (o = {}) => ({ id: uuid(), amount: 1000, nick: '민지', note: '하이', day: day(), ...o });

test('가입 전 3번까지, 로그인하면 같은 기기 기록이 이어진다', async () => {
  const h = new Person(), p = new Person(), r = await room(h);
  for (let i = 0; i < 3; i++) assert.equal((await p.call(r + '/records', 'POST', rec())).s, 200);
  const no = await p.call(r + '/records', 'POST', rec()); assert.equal(no.s, 401);
  assert.match(await p.login(run + 1), /\/welcome\?next=/);
  assert.equal((await p.call('/api/me')).user.nick, '카카오' + (run + 1).toString().slice(0, 7));
  assert.equal((await p.call('/api/me', 'POST', { nick: '민지' })).s, 400);
  assert.equal((await p.call('/api/me', 'POST', { nick: '민지', adult: true })).user.ready, true);
  const v = await p.call(r); assert.equal(v.me.mine, 3000); assert.equal(v.room.people, 1);
  assert.equal((await p.call(r + '/records', 'POST', rec())).room.total, 4000);
  const q = new Person(); await q.login(run + 1); const w = await q.call(r); assert.equal(w.me.mine, 4000); assert.equal((await q.call('/api/me')).user.rooms.length, 1);
});
test('방장이 로그인해도 방장 권한이 이어진다', async () => {
  const h = new Person(), r = await room(h), g = new Person(), a = rec(); await g.call(r + '/records', 'POST', a);
  await h.login(run + 2, '준석'); assert.equal((await h.call(r + '/records/' + a.id, 'DELETE')).room.total, 0);
  const h2 = new Person(), r2 = await room(h2); await h.call(r2 + '/records', 'POST', rec()); await h2.login(run + 2); const b = rec(); await g.call(r2 + '/records', 'POST', b); assert.equal((await h2.call(r2 + '/records/' + b.id, 'DELETE')).room.total, 1000);
});
test('건강 앱: 다시 보내도 더하지 않고 바꾸며, 연결한 날 전과 앞날은 빼고, 방 하나에만 들어간다', async () => {
  const p = new Person(); const r = await room(p), send = (d, x = r) => p.call(x + '/health', 'POST', { days: d });
  assert.equal((await p.call(r + '/link', 'POST', { on: true })).s, 401); await p.login(run + 3, '하린');
  assert.equal((await send([{ day: day(), amount: 5 }])).s, 409);
  assert.equal((await p.call(r + '/link', 'POST', { on: true })).me.linked, true);
  assert.equal((await send([{ day: day(), amount: 3000 }, { day: day(-1), amount: 9000 }, { day: day(1), amount: 9000 }])).room.total, 3000);
  const v = await send([{ day: day(), amount: 5200 }]); assert.equal(v.room.total, 5200); assert.equal(v.room.records.length, 1); assert.equal(v.room.records[0].src, 'health');
  assert.equal((await send([{ day: day(), amount: 5200 }])).room.total, 5200); assert.equal((await send([{ day: day(), amount: 4000 }])).room.total, 4000);
  assert.equal((await send([{ day: day(), amount: 999999 }])).room.total, 100000 - 0); await send([{ day: day(), amount: 4000 }]);
  assert.equal((await p.call(r + '/records', 'POST', rec())).s, 409);
  for (const d of [[{ day: day(), amount: -1 }], [{ day: day(), amount: 1.5 }], 'x']) assert.equal((await send(d)).s, 400);
  const r2 = await room(p); await p.call(r2 + '/link', 'POST', { on: true }); assert.equal((await send([{ day: day(), amount: 8000 }])).s, 409); assert.equal((await send([{ day: day(), amount: 8000 }], r2)).room.total, 8000);
  assert.equal((await p.call(r)).room.total, 4000);
});
test('같은 날 직접 적은 양과 겹치지 않는다', async () => {
  const p = new Person(); await p.login(run + 4, '도윤'); const r = await room(p, { topic: '계단 오르기', unit: 'count', word: '층', goal: 1000, dayMax: 100 });
  await p.call(r + '/records', 'POST', rec({ amount: 10 })); const l = await p.call(r + '/link', 'POST', { on: true }); assert.equal(l.room.metric, 'floors');
  assert.equal((await p.call(r + '/health', 'POST', { days: [{ day: day(), amount: 25 }] })).room.total, 25);
});
test('건강 앱 기록만 받는 방, 연결할 수 없는 방', async () => {
  const p = new Person(), r = await room(p, { only: true }); assert.equal((await p.call(r + '/records', 'POST', rec())).s, 403);
  await p.login(run + 5, '유진'); const s = await room(p, { topic: '독서', unit: 'hour', goal: 600, only: true }); const v = await p.call(s); assert.equal(v.room.only, false); assert.equal((await p.call(s + '/link', 'POST', { on: true })).s, 400);
});
test('방장이 건강 기록을 지우면 연결도 꺼져 다시 생기지 않는다', async () => {
  const h = new Person(), p = new Person(), r = await room(h); await p.login(run + 6, '시우'); await p.call(r + '/link', 'POST', { on: true }); const v = await p.call(r + '/health', 'POST', { days: [{ day: day(), amount: 7000 }] });
  assert.equal((await h.call(r + '/records/' + encodeURIComponent(v.room.records[0].id), 'DELETE')).room.total, 0); assert.equal((await p.call(r + '/health', 'POST', { days: [{ day: day(), amount: 7000 }] })).s, 409);
});
test('탈퇴하면 이름과 한마디가 지워지고 합계는 남는다. 다른 계정으로는 탈퇴되지 않는다', async () => {
  const p = new Person(); await p.login(run + 7, '태오'); const r = await room(p); await p.call(r + '/records', 'POST', rec({ nick: '태오' }));
  await fetch(`${K}/set?id=${run + 8}`); let b = await p.call('/api/me/leave', 'POST'); assert.match(await p.trip(b.to), /m=other/); assert.ok((await p.call('/api/me')).user);
  await fetch(`${K}/set?id=${run + 7}`); b = await p.call('/api/me/leave', 'POST'); assert.match(await p.trip(b.to), /m=bye/); assert.equal((await p.call('/api/me')).user, null);
  const v = await new Person().call(r), t = JSON.stringify(v); assert.equal(v.room.total, 1000); assert.ok(!t.includes('태오') && !t.includes('하이')); assert.ok((await (await fetch(K + '/out')).json()).includes(run + 7));
});
test('남이 만든 로그인 주소, 고친 쿠키, 이상한 이동 주소는 통하지 않는다', async () => {
  const p = new Person(); assert.match(await p.trip(B + '/auth/kakao/callback?code=x&state=y'), /m=again/);
  await p.login(run + 9, '수아'); const good = p.jar.ft; p.jar.ft = good.slice(0, -1) + (good.at(-1) === '0' ? '1' : '0'); assert.equal((await p.call('/api/me')).user, null); p.jar.ft = good;
  assert.equal(await p.trip(B + '/auth/kakao?next=https://evil.example'), B + '/'); assert.equal(await p.trip(B + '/auth/kakao?next=//evil.example'), B + '/');
  const c = (await p.raw(B + '/auth/kakao')).headers.getSetCookie()[0]; assert.match(c, /HttpOnly; SameSite=Lax/);
  assert.ok(!JSON.stringify(await p.call('/api/me')).includes(String(run + 9)));
});

test('아이폰 단축어: 기기끼리 겹쳐 세지 않고, 손으로 적은 기록은 빼고, 줄이지 않는다', async () => {
  const p = new Person(); await p.login(run + 90, '준석');
  const steps = { topic: '걸음 수', unit: 'count', word: '걸음', goal: 100000, dayMax: 30000 };
  const r = await room(p, steps), send = async (b) => { const x = await fetch(B + '/api/in', { method: 'POST', body: JSON.stringify(b) }); return { s: x.status, t: await x.text() }; };
  assert.equal((await new Person().call(r + '/shortcut', 'POST', {})).s, 401);
  const c = await p.call(r + '/shortcut', 'POST', {}); assert.equal(c.s, 200, c.error); const code = c.code;
  const ko = (d) => { const [y, m, n2] = d.split('-').map(Number); return `${y}. ${m}. ${n2}. 오전 8:26`; }, t = ko(day()), y = ko(day(-1));
  let x = await send({ code, amount: '1,000\n500\n1200\n9000\n700', day: [t, t, t, t, y].join('\n'), from: '준석의 iPhone\n준석의 iPhone\n준석의 Apple\u00a0Watch\n건강\n준석의 iPhone' });
  assert.equal(x.s, 200, x.t); assert.match(x.t, /1,500걸음 보탰어요/);
  assert.match((await send({ code, amount: '100', day: t, from: 'iPhone' })).t, /새로 보탤 기록이 없어요/);
  assert.match((await send({ code, amount: '1800 걸음', day: day() + 'T08:00:00+09:00', from: 'iPhone' })).t, /300걸음 보탰어요/);
  assert.match((await send({ code, amount: '', day: '', from: '' })).t, /아직/);
  assert.equal((await send({ code, amount: '1\n2', day: t, from: 'a\nb' })).s, 400);
  assert.equal((await send({ code: code.slice(0, -2) + 'AA', amount: '1', day: t, from: 'a' })).s, 401);
  const v = await p.call(r); assert.equal(v.room.total, 1800); assert.equal(v.room.records[0].src, 'short');
  const w = await room(p, { topic: '걷기' }), k = (await p.call(w + '/shortcut', 'POST', {})).code;
  assert.match((await send({ code: k, amount: '1.25\n0.5', day: `${t}\n${t}`, from: 'i\ni' })).t, /1\.75km 보탰어요/);
  const r2 = await room(p, steps), c2 = (await p.call(r2 + '/shortcut', 'POST', {})).code;
  assert.equal((await send({ code, amount: '1', day: t, from: 'a' })).s, 401); assert.equal((await p.call(r)).me.linked, false);
  assert.equal((await send({ code: c2, amount: '10', day: t, from: 'a' })).s, 200);
  await p.call(r2 + '/link', 'POST', { on: false }); assert.equal((await send({ code: c2, amount: '20', day: t, from: 'a' })).s, 401);
  assert.equal((await p.call((await room(p, { ...steps, only: true })) + '/shortcut', 'POST', {})).s, 403);
  assert.equal((await p.call((await room(p)) + '/shortcut', 'POST', {})).s, 400);
  assert.equal(JSON.stringify(await p.call('/api/me')).includes('codes'), false);
});
