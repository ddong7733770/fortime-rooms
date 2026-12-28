// 관리자와 방문 통계 시험: 새 저장소로 npm run dev:login 을 켜 둔 상태에서
import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomUUID as uuid } from 'node:crypto';
const B = 'http://localhost:8787', K = 'http://localhost:9999', PW = 'test-admin-pass', day = (n = 0) => new Date(Date.now() + 9 * 3600000 + n * 86400000).toISOString().slice(0, 10), nap = (n) => new Promise((x) => setTimeout(x, n));
execSync(`python3 -c "from PIL import Image; Image.new('RGB',(600,400),'#1B7A42').save('/tmp/a.jpg')"`); const pic = readFileSync('/tmp/a.jpg');
class P {
  constructor(ip = '10.0.0.1', ua = 'node') { this.ip = ip; this.ua = ua; } dev = uuid(); jar = {}; static n = Date.now() % 1e9 * 1000;
  async raw(u, o = {}) { const r = await fetch(u, { redirect: 'manual', ...o, headers: { 'x-device': this.dev, 'user-agent': this.ua, 'cf-connecting-ip': this.ip, cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '), ...o.headers } }); for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split(/=(.*)/s); if (/Max-Age=0/.test(c)) delete this.jar[k]; else { this.jar[k] = v; this.last = c; } } return r; }
  async call(p, method = 'GET', body, headers) { const r = await this.raw(B + p, { method, headers, body: body && (body instanceof FormData ? body : JSON.stringify(body)) }); return { s: r.status, ...(await r.json()) }; }
  async login(nick) { await fetch(`${K}/set?id=${++P.n}`); let u = B + '/auth/kakao?next=/'; for (let i = 0; i < 4; i++) { const r = await this.raw(u); if (r.status !== 302) break; u = new URL(r.headers.get('location'), u).href; } await this.call('/api/me', 'POST', { nick, adult: true }); return this; }
  post(r, text, photo) { const d = new FormData(); d.set('text', text); if (photo) d.set('photo', new Blob([photo]), 'x.jpg'); return this.call(r + '/posts', 'POST', d); }
}
const open = async (p, o = {}) => { const r = await p.call('/api/rooms', 'POST', { topic: '걷기', unit: 'count', word: '걸음', dayMax: 30000, name: '관리 방', nick: '방장', goal: 100000, endDay: day(20), ...o }); assert.equal(r.s, 201, r.error); return r.id; };
const rec = (o = {}) => ({ id: uuid(), amount: 60, nick: '손님', note: '', day: day(), ...o });
const boss = async () => { const a = new P('10.9.9.9'); assert.equal((await a.call('/api/admin/in', 'POST', { password: PW })).s, 200); return a; };

test('비밀번호가 맞아야 들어가고, 거듭 틀리면 그곳만 잠긴다', async () => {
  const x = new P('10.1.1.1'), id = await open(await new P().login('방장'));
  for (const [p, m] of [['/stats', 'GET'], ['/rooms', 'GET'], ['/rooms/' + id, 'GET'], ['/rooms/' + id, 'POST']]) assert.equal((await x.call('/api/admin' + p, m, m === 'POST' ? { do: 'erase' } : undefined)).s, 401);
  x.jar.ft_ad = (await (async () => { const g = await new P().login('회원'); return g.jar.ft; })()); assert.equal((await x.call('/api/admin/stats')).s, 401); delete x.jar.ft_ad;
  const many = await Promise.all(Array.from({ length: 12 }, () => x.call('/api/admin/in', 'POST', { password: 'no' }))); assert.equal(many.filter((r) => r.s === 401).length, 5); assert.equal(many.filter((r) => r.s === 429).length, 7);
  assert.equal((await x.call('/api/admin/in', 'POST', { password: PW })).s, 429);
  const a = await boss(); assert.match(a.last, /HttpOnly; SameSite=Strict/); assert.equal((await a.call('/api/admin/stats')).s, 200);
  assert.equal((await a.call('/api/admin/rooms/' + id, 'POST', { do: 'erase' }, { origin: 'https://evil.example' })).s, 403);
  await a.call('/api/admin/out', 'POST'); assert.equal((await a.call('/api/admin/stats')).s, 401);
});
test('모든 방의 글과 한마디, 닉네임, 방 이름을 고치고 지운다', async () => {
  const h = await new P().login('방장'), m = await new P().login('민지'), g = new P(), id = await open(h, { pub: { cap: 50 }, about: '설명' }), r = '/api/rooms/' + id, a = await boss(), A = '/api/admin/rooms/' + id;
  await m.call(r + '/join', 'POST'); await m.post(r, '나쁜 글', pic); await m.post(r, '둘째 글'); await m.call(r + '/records', 'POST', rec({ note: '나쁜 한마디' }));
  let d = await a.call(A); assert.equal(d.posts.length, 2); const p1 = d.posts[1], p2 = d.posts[0]; assert.equal(d.notes[0].note, '나쁜 한마디');
  assert.equal((await a.call(A, 'POST', { do: 'post', id: p1.id, text: '고친 글', photo: false })).s, 200); await nap(200); assert.equal((await fetch(`${B}/p/${id}/${p1.photo}`)).status, 404);
  let l = await m.call(r + '/posts'); assert.equal(l.posts[1].text, '고친 글'); assert.equal(l.posts[1].edited, 1); assert.equal(l.posts[1].photo, null); assert.equal((await a.call(A, 'POST', { do: 'post', id: p1.id, text: '' })).s, 400); assert.equal((await a.call(A, 'POST', { do: 'post', id: p1.id, text: '가'.repeat(31) })).s, 400);
  assert.equal((await a.call(A, 'POST', { do: 'note', id: d.notes[0].id, text: '고친 한마디' })).s, 200); let v = await m.call(r); assert.equal(v.room.ranks[0].note, '고친 한마디'); assert.equal(v.room.total, 60); assert.equal(v.room.ranks[0].edited, 1);
  for (let i = 0; i < 3; i++) { const z = await new P().login('신' + i); await z.call(r + '/join', 'POST'); assert.equal((await z.call(`${r}/posts/${p2.id}/report`, 'POST')).s, 200); } assert.equal((await m.call(r + '/posts')).posts.length, 1); assert.equal((await m.call(r)).room.posts, 1);
  await nap(200); assert.ok((await a.call('/api/admin/rooms?only=flag')).rooms.some((x) => x.id === id && x.flags === 3)); d = await a.call(A); assert.equal(d.posts[0].hidden, 1);
  await a.call(A, 'POST', { do: 'show', id: p2.id }); assert.equal((await m.call(r + '/posts')).posts.length, 2); assert.equal((await m.call(r)).room.posts, 2);
  await a.call(A, 'POST', { do: 'unpost', id: p2.id }); assert.equal((await m.call(r)).room.posts, 1);
  const mp = d.people.find((x) => x.nick === '민지'); await a.call(A, 'POST', { do: 'nick', id: mp.id, text: '새이름' }); assert.equal((await m.call('/api/me')).user.nick, '새이름'); assert.equal((await m.call(r)).me.nick, '새이름');
  await a.call(A, 'POST', { do: 'room', name: '새 방 이름', about: '새 설명' }); v = await g.call(r); assert.equal(v.room.name, '새 방 이름'); assert.equal(v.room.about, '새 설명'); await nap(200); assert.ok((await g.call('/api/find?q=' + encodeURIComponent('새 방'))).rooms.some((x) => x.id === id));
  // 가입하지 않은 사람의 닉네임도 되돌아가지 않는다
  const i2 = await open(h, { name: '손님 방' }), r2 = '/api/rooms/' + i2; await g.call(r2 + '/records', 'POST', rec()); const gp = (await a.call('/api/admin/rooms/' + i2)).people.find((x) => x.nick === '손님'); await a.call('/api/admin/rooms/' + i2, 'POST', { do: 'nick', id: gp.id, text: '바뀐손님' }); await g.call(r2 + '/records', 'POST', rec()); assert.equal((await g.call(r2)).me.nick, '바뀐손님');
  await a.call(A, 'POST', { do: 'erase' }); assert.equal((await m.call(r)).s, 404); assert.ok(!(await m.call('/api/me')).user.rooms.some((x) => x.id === id)); assert.ok(!(await a.call('/api/admin/rooms?q=' + id)).rooms.length); assert.ok(!(await g.call('/api/find')).rooms.some((x) => x.id === id)); assert.equal((await a.call(A)).s, 404);
});
test('방문자는 기간마다 기기 한 번, 나라와 기기 종류로 나눈다. 로봇과 관리자는 뺀다', async () => {
  const a = await boss(), stat = async (by, at) => a.call(`/api/admin/stats?by=${by}${at ? '&at=' + at : ''}`), before = {}; for (const by of ['day', 'week', 'month', 'year', 'all']) before[by] = await stat(by);
  const UA = { iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)', android: 'Mozilla/5.0 (Linux; Android 16; K) Mobile Safari', tablet: 'Mozilla/5.0 (Linux; Android 16; K) Safari', windows: 'Mozilla/5.0 (Windows NT 10.0)', mac: 'Mozilla/5.0 (Macintosh; Intel)' };
  for (const [i, ua] of Object.values(UA).entries()) { const p = new P('10.2.0.' + i, ua); for (let n = 0; n < 2; n++) assert.equal((await p.call('/api/visit', 'POST', {})).s, 200); } await new P('10.2.1.1', UA.mac).call('/api/visit', 'POST', { pad: true });
  await new P('10.2.1.2', 'Googlebot/2.1').call('/api/visit', 'POST', {}); await a.call('/api/visit', 'POST', {});
  for (const by of Object.keys(before)) { const s = await stat(by); assert.equal(s.people - before[by].people, 6, by); assert.equal(s.visits - before[by].visits, 11, by); assert.equal(s.countries.reduce((n, x) => n + x.people, 0), s.people); assert.equal(s.devices.reduce((n, x) => n + x.visits, 0), s.visits); }
  const d = (await stat('day')).devices.map((x) => x.k); for (const k of [...Object.keys(UA), 'ipad']) assert.ok(d.includes(k), k); assert.equal((await stat('day')).line.length, 14); assert.equal((await stat('day', day(-3))).people, 0); assert.equal((await stat('day', '9999-99-99')).s, 200); assert.equal((await stat('x')).by, 'day');
});
