import { DurableObject } from 'cloudflare:workers';
import { RULES, Problem, checkRecord, checkRoom, closeTime, dayOf, phaseOf } from './rules.js';

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 0·O, 1·I처럼 헷갈리는 글자는 뺐습니다
const ID = /^[2-9A-HJ-NP-Z]{8}$/;
const TOKEN = /^[0-9a-f-]{36}$/;
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((n) => ALPHABET[n & 31]).join('');
const hash = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((n) => n.toString(16).padStart(2, '0')).join('');
const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS room (k INTEGER PRIMARY KEY CHECK (k = 1), v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS members (id INTEGER PRIMARY KEY, token TEXT UNIQUE NOT NULL, nick TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, member INTEGER NOT NULL, amount INTEGER NOT NULL, day TEXT NOT NULL, note TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS records_day ON records (day);
      CREATE INDEX IF NOT EXISTS records_member ON records (member, day);
      CREATE TABLE IF NOT EXISTS cheers (record TEXT NOT NULL, member TEXT NOT NULL, PRIMARY KEY (record, member));`);
  }
  now() { return Date.now() + Number(this.env.TEST_SHIFT_MS || 0); }
  load() { const r = this.sql.exec('SELECT v FROM room').toArray()[0]; return r ? JSON.parse(r.v) : null; }
  save(room) { this.sql.exec('INSERT INTO room (k, v) VALUES (1, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', JSON.stringify(room)); }
  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0]; }
  need() { const r = this.load(); if (!r) throw new Problem('방을 찾을 수 없어요', 404); return r; }
  member(token, nick) {
    const m = this.one('SELECT id FROM members WHERE token = ?', token);
    if (m) { if (nick) this.sql.exec('UPDATE members SET nick = ? WHERE id = ?', nick, m.id); return m.id; }
    if (!nick) return null;
    return this.one('INSERT INTO members (token, nick) VALUES (?, ?) RETURNING id', token, nick).id;
  }
  // 닫힌 방은 사람과 기록을 지우고 결과 숫자만 남깁니다
  tidy(room, now) {
    if (phaseOf(room, now) !== 'closed' || room.result) return room;
    room.result = this.totals(now);
    room.host = '';
    this.sql.exec('DELETE FROM cheers'); this.sql.exec('DELETE FROM records'); this.sql.exec('DELETE FROM members');
    this.save(room);
    return room;
  }
  totals(now) {
    const t = this.one('SELECT COALESCE(SUM(amount), 0) AS total, COUNT(DISTINCT member) AS people FROM records');
    const d = this.one('SELECT COALESCE(SUM(amount), 0) AS today FROM records WHERE day = ?', dayOf(now));
    return { total: t.total, people: t.people, today: d.today };
  }
  view(room, now) {
    room = this.tidy(room, now);
    const phase = phaseOf(room, now);
    const sum = room.result || this.totals(now);
    const records = room.result ? [] : this.sql.exec(`SELECT r.id, r.member, m.nick, r.amount, r.day, r.note, r.at,
      (SELECT COUNT(*) FROM cheers c WHERE c.record = r.id) AS cheers
      FROM records r JOIN members m ON m.id = r.member ORDER BY r.at DESC, r.rowid DESC LIMIT 30`).toArray();
    return { id: room.id, name: room.name, topic: room.topic, unit: room.unit, word: room.word, goal: room.goal, dayMax: room.dayMax,
      endDay: room.endDay, startDay: dayOf(room.createdAt), doneDay: room.doneAt ? dayOf(room.doneAt) : null, host: room.host, hostId: room.hostId, phase, closeDay: dayOf(closeTime(room)), ...sum, records, now };
  }
  async guard(fn) { try { return { ok: true, data: await fn() }; } catch (e) { if (e instanceof Problem) return { ok: false, status: e.status, error: e.message }; throw e; } }
  me(room, token) {
    const id = room.result || !token ? null : this.member(token);
    if (!id) return null;
    const s = this.one('SELECT COALESCE(SUM(amount), 0) AS mine FROM records WHERE member = ?', id);
    return { id, nick: this.one('SELECT nick FROM members WHERE id = ?', id).nick, mine: s.mine };
  }
  async create(id, body, token) {
    return this.guard(async () => {
      if (this.load()) return null; // 아주 드물게 코드가 겹치면 새 코드를 뽑습니다
      const now = this.now();
      const spec = checkRoom(body, now);
      const room = { id, ...spec, createdAt: now, doneAt: null };
      room.hostId = this.member(token, spec.host);
      this.save(room);
      await this.ctx.storage.setAlarm(closeTime(room));
      return { id };
    });
  }
  async read(token) { return this.guard(() => { const now = this.now(); const room = this.need(); const v = this.view(room, now); return { room: v, me: this.me(room, token) }; }); }
  async card() { const r = this.load(); if (!r) return null; const v = this.view(r, this.now()); v.records = []; return v; }
  async add(body, token) {
    return this.guard(async () => {
      const now = this.now(), room = this.need(), phase = phaseOf(room, now);
      const seen = typeof body.id === 'string' && this.one('SELECT r.id FROM records r JOIN members m ON m.id = r.member WHERE r.id = ? AND m.token = ?', body.id, token);
      if (!seen) {
        if (phase === 'ended') throw new Problem('마감된 방이에요', 409);
        if (phase === 'closed') throw new Problem('닫힌 방이에요', 409);
        const rec = checkRecord(body, room, now);
        if (this.one('SELECT 1 AS x FROM records WHERE id = ?', rec.id)) throw new Problem('다시 시도해 주세요', 409);
        const known = this.member(token);
        const used = known ? this.one('SELECT COALESCE(SUM(amount), 0) AS s FROM records WHERE member = ? AND day = ?', known, rec.day).s : 0;
        if (used + rec.amount > room.dayMax) throw new Problem('하루에 보탤 수 있는 양을 넘었어요', 409);
        const id = this.member(token, rec.nick);
        this.sql.exec('INSERT INTO records (id, member, amount, day, note, at) VALUES (?, ?, ?, ?, ?, ?)', rec.id, id, rec.amount, rec.day, rec.note, now);
        await this.settle(room, now);
      }
      return this.publish(room, now, token);
    });
  }
  async remove(recordId, token) {
    return this.guard(async () => {
      const now = this.now(), room = this.need(), id = this.member(token);
      if (phaseOf(room, now) === 'closed') throw new Problem('닫힌 방이에요', 409);
      const r = this.one('SELECT member, at FROM records WHERE id = ?', recordId);
      if (!r) throw new Problem('이미 지워진 기록이에요', 404);
      const own = id && r.member === id, host = id && room.hostId === id;
      if (!own && !host) throw new Problem('내 기록만 지울 수 있어요', 403);
      if (own && !host && now - r.at > RULES.editHours * 3600000) throw new Problem(`기록은 ${RULES.editHours}시간 안에만 지울 수 있어요`, 403);
      this.sql.exec('DELETE FROM cheers WHERE record = ?', recordId);
      this.sql.exec('DELETE FROM records WHERE id = ?', recordId);
      await this.settle(room, now);
      return this.publish(room, now, token);
    });
  }
  async cheer(recordId, token) {
    return this.guard(() => {
      const now = this.now(), room = this.need();
      if (phaseOf(room, now) === 'closed') throw new Problem('닫힌 방이에요', 409);
      if (!this.one('SELECT 1 AS x FROM records WHERE id = ?', recordId)) throw new Problem('지워진 기록이에요', 404);
      this.sql.exec('INSERT OR IGNORE INTO cheers (record, member) VALUES (?, ?)', recordId, token);
      return this.publish(room, now, token);
    });
  }
  // 합계가 목표에 닿으면 달성 시각을 적고, 기록이 지워져 모자라면 되돌립니다
  async settle(room, now) {
    const { total } = this.totals(now), before = room.doneAt;
    if (total >= room.goal && !room.doneAt) room.doneAt = now;
    if (total < room.goal && room.doneAt) room.doneAt = null;
    if (before !== room.doneAt) { this.save(room); await this.ctx.storage.setAlarm(closeTime(room)); }
  }
  publish(room, now, token) {
    const v = this.view(room, now), msg = JSON.stringify(v);
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg); } catch { /* 끊긴 연결 */ } }
    return { room: v, me: this.me(room, token) };
  }
  async alarm() {
    const room = this.load(); if (!room) return;
    const now = this.now();
    if (phaseOf(room, now) === 'closed') this.tidy(room, now); else await this.ctx.storage.setAlarm(closeTime(room));
  }
  async fetch() {
    if (!this.load()) return new Response(null, { status: 404 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify(this.view(this.load(), this.now())));
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage() {}
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* 이미 닫힘 */ } }
}

const num = (n) => Number(n.toFixed(2)).toLocaleString('ko-KR');
export function say(v, unit, word) {
  if (unit === 'km') return num(v / 1000) + 'km';
  if (unit === 'hour') { const h = Math.floor(v / 60), m = v % 60; return (h ? h.toLocaleString('ko-KR') + '시간' : '') + (h && m ? ' ' : '') + (m || !h ? m + '분' : ''); }
  return v.toLocaleString('ko-KR') + word;
}
function cardText(r) {
  const s = (v) => say(v, r.unit, r.word);
  if (r.phase === 'done' || (r.phase === 'closed' && r.total >= r.goal)) return `${s(r.goal)} 달성! ${r.people}명이 함께 채웠어요`;
  if (r.phase !== 'open') return `${s(r.total)}까지 함께 왔어요`;
  if (!r.total) return `${s(r.goal)}, 같이 채워요`;
  return `지금 ${s(r.total)}, ${s(r.goal - r.total)} 남았어요`;
}
async function shell(req, env, meta) {
  const res = await env.ASSETS.fetch(new URL('/app.html', req.url));
  const h = new Headers(res.headers);
  h.set('cache-control', 'no-cache');
  h.set('content-type', 'text/html; charset=utf-8');
  h.set('content-security-policy', "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' ws: wss:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  h.set('referrer-policy', 'strict-origin-when-cross-origin');
  h.set('x-content-type-options', 'nosniff');
  h.delete('etag');
  if (env.NOINDEX === '1' || meta.private) h.set('x-robots-tag', 'noindex');
  const set = (k) => ({ element(e) { e.setAttribute('content', k); } });
  return new HTMLRewriter()
    .on('title', { element(e) { e.setInnerContent(meta.title); } })
    .on('meta[property="og:title"]', set(meta.title)).on('meta[property="og:description"]', set(meta.text))
    .on('meta[name="description"]', set(meta.text)).on('meta[property="og:image"]', set(meta.image)).on('meta[property="og:url"]', set(meta.url))
    .transform(new Response(res.body, { status: meta.status || 200, headers: h }));
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), parts = url.pathname.split('/').filter(Boolean);
    try {
      if (parts[0] !== 'api') {
        if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405 });
        const base = { title: 'forTime, 모두의 시간을 모아요', text: '혼자는 1분, 모이면 100시간. 목표를 정하고 링크로 불러 함께 채워요.', image: url.origin + '/og/home.png', url: url.origin + '/' };
        if (parts[0] !== 'r') return shell(req, env, base);
        const id = (parts[1] || '').toUpperCase();
        const room = ID.test(id) && parts.length === 2 ? await env.ROOMS.get(env.ROOMS.idFromName(id)).card() : null;
        if (!room) return shell(req, env, { ...base, title: '방을 찾을 수 없어요', status: 404, private: true });
        const pct = room.total >= room.goal ? 100 : Math.floor((room.total / room.goal) * 100);
        // 진행률이 바뀌면 이미지 주소도 바뀌어 카카오톡에 새 그림이 나옵니다
        return shell(req, env, { title: room.name, text: cardText(room), image: `${url.origin}/og/${pct}.png`, url: `${url.origin}/r/${id}`, private: true });
      }
      if (parts[1] !== 'rooms') throw new Problem('없는 주소예요', 404);
      const write = req.method !== 'GET';
      if (write) {
        const origin = req.headers.get('origin');
        if (origin && origin !== url.origin) throw new Problem('허용되지 않은 요청이에요', 403);
        if (Number(req.headers.get('content-length') || 0) > 4096) throw new Problem('내용이 너무 길어요', 413);
      }
      const raw = req.headers.get('x-device') || '';
      const token = TOKEN.test(raw) ? await hash(raw) : null;
      if (write && !token) throw new Problem('새로고침한 뒤 다시 시도해 주세요');
      const ip = req.headers.get('cf-connecting-ip') || 'local';
      const body = async () => { try { const b = JSON.parse((await req.text()).slice(0, 4096)); if (b && typeof b === 'object' && !Array.isArray(b)) return b; } catch { /* 아래에서 처리 */ } throw new Problem('내용을 읽지 못했어요'); };
      if (write) {
        const creating = parts.length === 2;
        const { success } = await (creating ? env.CREATE_LIMIT : env.WRITE_LIMIT).limit({ key: creating ? ip : token });
        if (!success) throw new Problem('조금 쉬었다가 다시 시도해 주세요', 429);
      }
      if (parts.length === 2 && req.method === 'POST') {
        const b = await body();
        for (let i = 0; i < 5; i++) {
          const id = newId();
          const r = await env.ROOMS.get(env.ROOMS.idFromName(id)).create(id, b, token);
          if (!r.ok) throw new Problem(r.error, r.status);
          if (r.data) return json(r.data, 201);
        }
        throw new Problem('다시 시도해 주세요', 503);
      }
      const id = (parts[2] || '').toUpperCase();
      if (!ID.test(id)) throw new Problem('방을 찾을 수 없어요', 404);
      const room = env.ROOMS.get(env.ROOMS.idFromName(id));
      if (parts[3] === 'live' && parts.length === 4) {
        if (req.headers.get('upgrade') !== 'websocket') return new Response(null, { status: 426 });
        return room.fetch(req);
      }
      let r;
      const m = `${req.method} ${parts.length}${parts[3] ? ' ' + parts[3] : ''}${parts[5] ? ' ' + parts[5] : ''}`;
      if (m === 'GET 3') r = await room.read(token);
      else if (m === 'POST 4 records') r = await room.add(await body(), token);
      else if (m === 'DELETE 5 records') r = await room.remove(parts[4], token);
      else if (m === 'POST 6 records cheer') r = await room.cheer(parts[4], token);
      else throw new Problem('없는 주소예요', 404);
      if (!r.ok) throw new Problem(r.error, r.status);
      return json(r.data);
    } catch (e) {
      if (e instanceof Problem) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: '잠시 문제가 생겼어요. 다시 시도해 주세요' }, 500);
    }
  },
};
