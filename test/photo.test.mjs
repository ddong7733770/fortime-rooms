// 프로필, 방 설명, 게시판, 사진 시험: npm run dev:login 을 켜 둔 상태에서
import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomUUID as uuid } from 'node:crypto';
const B = 'http://localhost:8787', K = 'http://localhost:9999', DAY = 86400000, day = (n = 0) => new Date(Date.now() + 9 * 3600000 + n * DAY).toISOString().slice(0, 10);
execSync(`python3 -c "
from PIL import Image
import os
e=Image.Exif(); e[0x010e]='SECRETGPS'; i=Image.new('RGB',(600,400),'#1B7A42'); i.save('/tmp/a.jpg',exif=e); i.resize((160,160)).save('/tmp/f.jpg',exif=e)
Image.frombytes('RGB',(900,900),os.urandom(2430000)).save('/tmp/big.jpg',quality=95); i.save('/tmp/a.png'); Image.new('RGB',(2500,100)).save('/tmp/wide.jpg')"`);
const f = (n) => readFileSync('/tmp/' + n), pic = f('a.jpg'), face = f('f.jpg');
class P {
  dev = uuid(); jar = {}; static n = Date.now() % 1e9 * 1000;
  async raw(u, o = {}) { const r = await fetch(u, { redirect: 'manual', ...o, headers: { 'x-device': this.dev, cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; ') } }); for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split(/=(.*)/s); if (/Max-Age=0/.test(c)) delete this.jar[k]; else this.jar[k] = v; } return r; }
  async call(p, method = 'GET', body) { const r = await this.raw(B + p, { method, body: body && (Buffer.isBuffer(body) || body instanceof FormData ? body : JSON.stringify(body)) }); return { s: r.status, ...(await r.json()) }; }
  async login(nick) { await fetch(`${K}/set?id=${++P.n}`); let u = B + '/auth/kakao?next=/'; for (let i = 0; i < 4; i++) { const r = await this.raw(u); if (r.status !== 302) break; u = new URL(r.headers.get('location'), u).href; } await this.call('/api/me', 'POST', { nick, adult: true }); return this; }
  post(r, text, photo) { const d = new FormData(); d.set('text', text); if (photo) d.set('photo', new Blob([photo]), 'x.jpg'); return this.call(r + '/posts', 'POST', d); }
}
const open = async (p, o = {}) => { const r = await p.call('/api/rooms', 'POST', { topic: '걷기', unit: 'count', word: '걸음', dayMax: 30000, name: '사진 방', nick: '방장', goal: 100000, endDay: day(20), ...o }); assert.equal(r.s, 201, r.error); return '/api/rooms/' + r.id; };
const rec = (o = {}) => ({ id: uuid(), amount: 60, nick: '손님', note: '', day: day(), ...o }), get = (scope, id) => fetch(`${B}/p/${scope}/${id}`);

test('닉네임과 대표 사진을 바꾸면 들어간 방에 바로 바뀌고, 숨은 위치정보는 지워진다', async () => {
  const p = await new P().login('민지'), r = await open(p); await p.call(r + '/records', 'POST', rec());
  assert.equal((await p.call('/api/me', 'POST', { nick: '새이름', face: '🐰' })).user.face, 'e:🐰'); let v = await new P().call(r); assert.equal(v.room.records[0].nick, '새이름'); assert.equal(v.room.records[0].face, 'e:🐰'); assert.equal(v.room.host, '새이름');
  assert.equal((await p.call('/api/me', 'POST', { nick: '새이름', face: '<b>' })).s, 400);
  const a = (await p.call('/api/me/face', 'POST', face)).user.face.slice(2), g = await get('face', a), b = Buffer.from(await g.arrayBuffer()); assert.equal(g.status, 200); assert.equal(g.headers.get('content-type'), 'image/jpeg'); assert.ok(face.includes('SECRETGPS')); assert.ok(!b.includes('SECRETGPS')); assert.ok(b.length > 200);
  assert.equal((await new P().call(r)).room.records[0].face, 'p:' + a); await p.call('/api/me', 'POST', { nick: '새이름' }); assert.equal((await get('face', a)).status, 200);
  await p.call('/api/me', 'POST', { nick: '새이름', face: '' }); assert.equal((await get('face', a)).status, 404); assert.equal((await new P().call('/api/me/face', 'POST', face)).s, 401);
});
test('방 설명 100자와 사진 3장, 방장만 고친다', async () => {
  const h = await new P().login('방장'), m = await new P().login('민지'), r = await open(h, { about: '가'.repeat(100) }), id = r.slice(-8);
  assert.equal((await h.call('/api/rooms', 'POST', { topic: '기타', unit: 'count', word: '회', dayMax: 9, name: 'x', nick: 'y', goal: 10, endDay: day(3), about: '가'.repeat(101) })).s, 400);
  assert.equal((await m.call(r + '/photos', 'POST', pic)).s, 403); const s = (await Promise.all([1, 2, 3, 4, 5].map(() => h.call(r + '/photos', 'POST', pic)))).map((x) => x.s).sort(); assert.deepEqual(s, [200, 200, 200, 409, 409]);
  for (const bad of [f('big.jpg'), f('a.png'), f('wide.jpg'), Buffer.from('<svg onload=alert(1)>'.repeat(20))]) assert.ok((await h.call(r + '/photos', 'POST', bad)).s >= 400);
  const ps = (await m.call(r)).room.photos; assert.equal(ps.length, 3); assert.equal((await get(id, ps[0])).status, 200); assert.equal((await get('AAAAAAAA', ps[0])).status, 404);
  assert.equal((await m.call(r + '/about', 'POST', { about: '바꿈' })).s, 403); const v = await h.call(r + '/about', 'POST', { about: '새 설명', photos: [ps[1]] }); assert.equal(v.room.about, '새 설명'); assert.deepEqual(v.room.photos, [ps[1]]);
  await new Promise((x) => setTimeout(x, 200)); assert.equal((await get(id, ps[0])).status, 404); assert.equal((await get(id, ps[1])).status, 200);
});
test('게시판: 30자, 사진 1장, 지우기, 신고, 나가면 함께 지워진다', async () => {
  const h = await new P().login('방장'), m = await new P().login('민지'), g = new P(), r = await open(h), id = r.slice(-8);
  assert.equal((await g.post(r, '안녕')).s, 401); assert.equal((await m.post(r, '가'.repeat(31))).s, 400); assert.equal((await m.post(r, '')).s, 400); assert.equal((await m.post(r, '가'.repeat(30), pic)).s, 200); assert.equal((await m.post(r, '', pic)).room.posts, 2);
  let l = await g.call(r + '/posts'); assert.equal(l.posts.length, 2); assert.equal(l.posts[1].nick, '민지'); assert.equal(l.posts[0].can, false); const [p2, p1] = l.posts; assert.equal((await get(id, p1.photo)).status, 200);
  assert.equal((await g.call(`${r}/posts/${p1.id}`, 'DELETE')).s, 403); assert.equal((await h.call(`${r}/posts/${p1.id}`, 'DELETE')).room.posts, 1); await new Promise((x) => setTimeout(x, 200)); assert.equal((await get(id, p1.photo)).status, 404);
  for (let i = 0; i < 3; i++) assert.equal((await (await new P().login('신' + i)).call(`${r}/posts/${p2.id}/report`, 'POST')).s, 200); assert.equal((await g.call(r + '/posts')).posts.length, 0);
  for (let i = 0; i < 4; i++) assert.equal((await m.post(r, '사진', pic)).s, 200); assert.equal((await m.post(r, '사진', pic)).s, 429); assert.equal((await m.post(r, '글만')).s, 200);
  const ph = (await m.call(r + '/posts')).posts[1].photo; assert.equal((await m.call(r + '/exit', 'POST')).s, 200); await new Promise((x) => setTimeout(x, 200)); assert.equal((await get(id, ph)).status, 404); assert.equal((await h.call(r)).room.posts, 0);
});
test('같이할래요 방의 게시판은 참여한 사람만 보고, 실시간 소식도 참여한 사람에게만 기록이 간다', async () => {
  const h = await new P().login('방장'), m = await new P().login('민지'), r = await open(h, { pub: { cap: 10000 } }); await h.post(r, '비밀글', pic); assert.equal((await m.call(r + '/posts')).s, 403); assert.equal((await m.post(r, '끼어들기')).s, 403);
  const j = await m.call(r + '/join', 'POST'); assert.equal(j.room.pub.cap, 10000); assert.equal((await m.call(r + '/posts')).posts[0].text, '비밀글'); const k = (await m.call(r)).live;
  const ws = async (q) => { const w = new WebSocket(B.replace('http', 'ws') + r + '/live' + q), got = []; w.onmessage = (e) => got.push(JSON.parse(e.data)); await new Promise((x) => { w.onopen = x; }); return [w, got]; };
  const [a, ga] = await ws('?k=' + k), [b, gb] = await ws('?k=1.' + '0'.repeat(32)); await h.call(r + '/records', 'POST', rec({ note: '속마음' })); await new Promise((x) => setTimeout(x, 300));
  assert.equal(ga.at(-1).records[0].note, '속마음'); assert.equal(gb.at(-1).locked, true); assert.ok(!JSON.stringify(gb).includes('속마음'));
  await m.call(r + '/exit', 'POST'); await new Promise((x) => setTimeout(x, 300)); assert.ok(a.readyState >= 2); await h.call(r + '/records', 'POST', rec({ note: '나간뒤' })); await new Promise((x) => setTimeout(x, 300)); assert.ok(!JSON.stringify(ga).includes('나간뒤')); const [c, gc] = await ws('?k=' + k); await new Promise((x) => setTimeout(x, 200)); assert.equal(gc[0].locked, true); b.close(); c.close();
});
test('단위 직접 입력', async () => { await new Promise((x) => setTimeout(x, 61000));
  const p = new P(), r = await open(p, { topic: '걷기', word: '명', goal: 50, dayMax: 5 }); assert.equal((await p.call(r)).room.word, '명'); assert.equal((await p.call(r)).room.metric, null);
  for (const word of ['', '일곱글자단위요', '3회', 'a.com', '씨발']) assert.equal((await p.call('/api/rooms', 'POST', { topic: '걷기', unit: 'count', word, dayMax: 5, name: 'x', nick: 'y', goal: 50, endDay: day(3) })).s, 400, word);
});
