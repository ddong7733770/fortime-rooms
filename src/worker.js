import { DurableObject } from 'cloudflare:workers';
import { RULES, SHORTCUT, Problem, readShortcut, checkHealth, checkRecord, checkRoom, closeTime, dayOf, metricOf, phaseOf } from './rules.js';
import { Account, Keys, account, auth, leave, loginReady, newCode, readCode, signOut, whoIs } from './account.js';
export { Account, Keys };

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
    // 먼저 만들어진 방에도 새 칸을 더합니다
    const has = (t, c) => this.sql.exec(`SELECT 1 FROM pragma_table_info('${t}') WHERE name = ?`, c).toArray().length > 0;
    if (!has('records', 'src')) this.sql.exec("ALTER TABLE records ADD COLUMN src TEXT NOT NULL DEFAULT 'hand'");
    if (!has('members', 'linked')) this.sql.exec('ALTER TABLE members ADD COLUMN linked TEXT');
  }
  now() { return Date.now() + Number(this.env.TEST_SHIFT_MS || 0); }
  load() { const r = this.sql.exec('SELECT v FROM room').toArray()[0]; return r ? JSON.parse(r.v) : null; }
  save(room) { this.sql.exec('INSERT INTO room (k, v) VALUES (1, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', JSON.stringify(room)); }
  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0]; }
  need() { const r = this.load(); if (!r) throw new Problem('방을 찾을 수 없어요', 404); return r; }
  // who = { key: 이 사람, device: 이 기기, user: 가입 여부 }. 가입하면 같은 기기에서 남긴 기록을 이어 붙입니다
  member(who, nick) {
    if (!who) return null;
    if (who.user && who.device) this.adopt(who);
    const m = this.one('SELECT id FROM members WHERE token = ?', who.key);
    if (m) { if (nick) this.sql.exec('UPDATE members SET nick = ? WHERE id = ?', nick, m.id); return m.id; }
    if (!nick) return null;
    return this.one('INSERT INTO members (token, nick) VALUES (?, ?) RETURNING id', who.key, nick).id;
  }
  adopt(who) {
    const old = this.one('SELECT id FROM members WHERE token = ?', who.device);
    this.sql.exec('UPDATE OR IGNORE cheers SET member = ? WHERE member = ?', who.key, who.device);
    this.sql.exec('DELETE FROM cheers WHERE member = ?', who.device);
    if (!old) return;
    const mine = this.one('SELECT id FROM members WHERE token = ?', who.key);
    if (!mine) { this.sql.exec('UPDATE members SET token = ? WHERE id = ?', who.key, old.id); return; }
    this.sql.exec('UPDATE records SET member = ? WHERE member = ?', mine.id, old.id);
    this.sql.exec('DELETE FROM members WHERE id = ?', old.id);
    const room = this.load(); if (room.hostId === old.id) { room.hostId = mine.id; this.save(room); }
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
    const records = room.result ? [] : this.sql.exec(`SELECT r.id, r.member, m.nick, r.amount, r.day, r.note, r.at, r.src,
      (SELECT COUNT(*) FROM cheers c WHERE c.record = r.id) AS cheers
      FROM records r JOIN members m ON m.id = r.member ORDER BY r.at DESC, r.rowid DESC LIMIT 30`).toArray();
    return { id: room.id, name: room.name, topic: room.topic, unit: room.unit, word: room.word, goal: room.goal, dayMax: room.dayMax, only: Boolean(room.only), metric: metricOf(room),
      endDay: room.endDay, startDay: dayOf(room.createdAt), doneDay: room.doneAt ? dayOf(room.doneAt) : null, host: room.host, hostId: room.hostId, phase, closeDay: dayOf(closeTime(room)), ...sum, records, now };
  }
  async guard(fn) { try { return { ok: true, data: await fn() }; } catch (e) { if (e instanceof Problem) return { ok: false, status: e.status, error: e.message }; throw e; } }
  me(room, who) {
    const id = room.result ? null : this.member(who);
    if (!id) return null;
    const s = this.one('SELECT COALESCE(SUM(amount), 0) AS mine, COUNT(*) AS n FROM records WHERE member = ?', id), m = this.one('SELECT nick, linked FROM members WHERE id = ?', id);
    return { id, nick: m.nick, mine: s.mine, linked: Boolean(m.linked), left: who.limit ? Math.max(0, RULES.guestRecords - s.n) : null };
  }
  async create(id, body, who) {
    return this.guard(async () => {
      if (this.load()) return null; // 아주 드물게 코드가 겹치면 새 코드를 뽑습니다
      const now = this.now();
      const spec = checkRoom(body, now);
      const room = { id, ...spec, createdAt: now, doneAt: null };
      room.hostId = this.member(who, spec.host);
      this.save(room);
      await this.ctx.storage.setAlarm(closeTime(room));
      return { id };
    });
  }
  async read(who) { return this.guard(() => { const now = this.now(); const room = this.need(); const me = this.me(room, who); return { room: this.view(this.need(), now), me }; }); }
  async card() { const r = this.load(); if (!r) return null; const v = this.view(r, this.now()); v.records = []; return v; }
  async add(body, who) {
    return this.guard(async () => {
      const now = this.now(), room = this.need(), phase = phaseOf(room, now);
      const seen = typeof body.id === 'string' && this.one('SELECT r.id FROM records r JOIN members m ON m.id = r.member WHERE r.id = ? AND m.token = ?', body.id, who.key);
      if (!seen) {
        if (phase === 'ended') throw new Problem('마감된 방이에요', 409);
        if (phase === 'closed') throw new Problem('닫힌 방이에요', 409);
        const rec = checkRecord(body, room, now);
        if (this.one('SELECT 1 AS x FROM records WHERE id = ?', rec.id)) throw new Problem('다시 시도해 주세요', 409);
        if (room.only) throw new Problem('이 방은 건강 앱 기록만 받아요', 403);
        const known = this.member(who);
        if (known && this.one('SELECT linked FROM members WHERE id = ?', known).linked) throw new Problem('건강 앱 기록이 자동으로 더해지고 있어요', 409);
        if (who.limit && known && this.one('SELECT COUNT(*) AS n FROM records WHERE member = ?', known).n >= RULES.guestRecords) throw new Problem('가입하면 계속 보탤 수 있어요', 401);
        const used = known ? this.one('SELECT COALESCE(SUM(amount), 0) AS s FROM records WHERE member = ? AND day = ?', known, rec.day).s : 0;
        if (used + rec.amount > room.dayMax) throw new Problem('하루에 보탤 수 있는 양을 넘었어요', 409);
        const id = this.member(who, rec.nick);
        this.sql.exec('INSERT INTO records (id, member, amount, day, note, at) VALUES (?, ?, ?, ?, ?, ?)', rec.id, id, rec.amount, rec.day, rec.note, now);
        await this.settle(room, now);
      }
      return this.publish(this.need(), now, who);
    });
  }
  async remove(recordId, who) {
    return this.guard(async () => {
      const now = this.now(), room = this.need(), id = this.member(who); room.hostId = this.need().hostId;
      if (phaseOf(room, now) === 'closed') throw new Problem('닫힌 방이에요', 409);
      const r = this.one('SELECT member, at, src FROM records WHERE id = ?', recordId);
      if (!r) throw new Problem('이미 지워진 기록이에요', 404);
      const own = id && r.member === id, host = id && room.hostId === id;
      if (!own && !host) throw new Problem('내 기록만 지울 수 있어요', 403);
      if (own && !host && now - r.at > RULES.editHours * 3600000) throw new Problem(`기록은 ${RULES.editHours}시간 안에만 지울 수 있어요`, 403);
      if (r.src !== 'hand') this.sql.exec('UPDATE members SET linked = NULL WHERE id = ?', r.member); // 지운 기록이 다시 생기지 않게 연결도 끕니다
      this.sql.exec('DELETE FROM cheers WHERE record = ?', recordId);
      this.sql.exec('DELETE FROM records WHERE id = ?', recordId);
      await this.settle(room, now);
      return this.publish(this.need(), now, who);
    });
  }
  async cheer(recordId, who) {
    return this.guard(() => {
      const now = this.now(), room = this.need();
      if (phaseOf(room, now) === 'closed') throw new Problem('닫힌 방이에요', 409);
      if (!this.one('SELECT 1 AS x FROM records WHERE id = ?', recordId)) throw new Problem('지워진 기록이에요', 404);
      this.sql.exec('INSERT OR IGNORE INTO cheers (record, member) VALUES (?, ?)', recordId, who.key);
      return this.publish(this.need(), now, who);
    });
  }
  // 건강 앱 연결. 켠 날부터 하루에 기록 하나를 두고, 새 숫자가 오면 더하지 않고 바꿉니다
  async link(on, who, nick) {
    return this.guard(() => {
      const now = this.now(), room = this.need(), phase = phaseOf(room, now);
      if (!metricOf(room)) throw new Problem('이 방은 건강 앱과 연결할 수 없어요');
      if (on && phase !== 'open' && phase !== 'done') throw new Problem('끝난 방이에요', 409);
      if (on) { const id = this.member(who, nick); this.sql.exec('UPDATE members SET linked = COALESCE(linked, ?) WHERE id = ?', dayOf(now), id); }
      else { const id = this.member(who); if (id) this.sql.exec('UPDATE members SET linked = NULL WHERE id = ?', id); }
      return this.publish(this.need(), now, who);
    });
  }
  async health(body, who, src = 'health') {
    return this.guard(async () => {
      const now = this.now(), room = this.need(), id = this.member(who), m = id && this.one('SELECT linked FROM members WHERE id = ?', id);
      if (!m?.linked) throw new Problem('건강 앱 연결을 먼저 켜 주세요', 409);
      if (phaseOf(room, now) === 'closed') throw new Problem('닫힌 방이에요', 409);
      if (src === 'short' && room.only) throw new Problem('이 방은 건강 앱 기록만 받아서 단축어로 보탤 수 없어요', 403);
      let changed = false;
      for (const [day, value] of checkHealth(body, room, m.linked, now)) {
        const rid = `auto:${id}:${day}`, was = this.one('SELECT amount FROM records WHERE id = ?', rid);
        const hand = this.one("SELECT COALESCE(SUM(amount), 0) AS s FROM records WHERE member = ? AND day = ? AND src = 'hand'", id, day).s;
        let amount = Math.max(0, Math.min(value, room.dayMax) - hand); // 같은 날 직접 적은 양과 겹치지 않게 뺍니다
        if (src === 'short') amount = Math.max(amount, was?.amount || 0); // 단축어는 하루의 일부만 보낼 수 있어 줄이지 않습니다
        if ((was?.amount || 0) === amount) continue;
        changed = true;
        if (!amount) { this.sql.exec('DELETE FROM cheers WHERE record = ?', rid); this.sql.exec('DELETE FROM records WHERE id = ?', rid); }
        else this.sql.exec("INSERT INTO records (id, member, amount, day, note, at, src) VALUES (?, ?, ?, ?, '', ?, ?) ON CONFLICT (id) DO UPDATE SET amount = excluded.amount, src = excluded.src", rid, id, amount, day, now, src);
      }
      if (!changed) return { room: this.view(room, now), me: this.me(room, who) };
      await this.settle(room, now);
      return this.publish(room, now, who);
    });
  }
  // 탈퇴하면 합계는 두고 이름과 한마디만 지웁니다
  async forget(key) {
    const room = this.load(), m = room && this.one('SELECT id FROM members WHERE token = ?', key); if (!m) return;
    this.sql.exec('UPDATE members SET nick = ?, token = ?, linked = NULL WHERE id = ?', '탈퇴한 사람', `gone:${crypto.randomUUID()}`, m.id);
    this.sql.exec("UPDATE records SET note = '' WHERE member = ?", m.id); this.sql.exec('DELETE FROM cheers WHERE member = ?', key);
    if (room.hostId === m.id) { room.host = '탈퇴한 사람'; this.save(room); }
    this.publish(room, this.now());
  }
  // 합계가 목표에 닿으면 달성 시각을 적고, 기록이 지워져 모자라면 되돌립니다
  async settle(room, now) {
    const { total } = this.totals(now), before = room.doneAt;
    if (total >= room.goal && !room.doneAt) room.doneAt = now;
    if (total < room.goal && room.doneAt) room.doneAt = null;
    if (before !== room.doneAt) { this.save(room); await this.ctx.storage.setAlarm(closeTime(room)); }
  }
  publish(room, now, who) {
    const me = who ? this.me(room, who) : null;
    const v = this.view(room, now), msg = JSON.stringify(v);
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg); } catch { /* 끊긴 연결 */ } }
    return { room: v, me };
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

// 아이폰 단축어가 부르는 주소. 답은 단축어 알림에 그대로 보이는 글자입니다
async function shortcut(req, env) {
  const text = (t, status = 200) => new Response(t, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  try {
    if (req.method !== 'POST') throw new Problem('단축어의 방법을 POST로 바꿔 주세요', 405);
    const ip = req.headers.get('cf-connecting-ip') || 'local';
    if (!(await env.WRITE_LIMIT.limit({ key: 'in:' + ip })).success) throw new Problem('조금 쉬었다가 다시 시도해 주세요', 429);
    if (Number(req.headers.get('content-length') || 0) > 600000) throw new Problem('기록이 너무 많아요. 시작일을 최근 2일로 줄여 주세요', 413);
    let b; try { b = JSON.parse(await req.text()); } catch { /* 아래에서 처리 */ }
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Problem('요청 본문을 JSON으로 바꿔 주세요');
    const c = readCode(b.code); if (!c) throw new Problem('code 칸에 연결 코드를 그대로 붙여 넣어 주세요', 401);
    const me = await account(env, c.id).check(c.metric, await hash(c.code)); if (!me) throw new Problem('연결이 꺼졌거나 새 코드로 바뀌었어요. 방에서 다시 연결해 주세요', 401);
    const days = readShortcut(b, c.metric); if (!days.length) return text('아직 보탤 기록이 없어요');
    const who = { key: 'u:' + c.id, device: null, user: true }, room = env.ROOMS.get(env.ROOMS.idFromName(me.room)), before = await room.read(who);
    const r = await room.health({ days }, who, 'short'); if (!r.ok) throw new Problem(r.error, r.status);
    const v = r.data.room, more = r.data.me.mine - (before.data?.me?.mine || 0);
    return text(`${v.name}: ${more > 0 ? `${say(more, v.unit, v.word)} 보탰어요` : '새로 보탤 기록이 없어요'}. 지금 ${say(v.total, v.unit, v.word)}`);
  } catch (e) { if (e instanceof Problem) return text(e.message, e.status); console.error(e); return text('잠시 문제가 생겼어요. 조금 뒤에 다시 해 주세요', 500); }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), parts = url.pathname.split('/').filter(Boolean);
    try {
      if (parts[0] === 'auth') return await auth(req, url, env, async (id, me) => { await Promise.all(me.rooms.map((r) => env.ROOMS.get(env.ROOMS.idFromName(r.id)).forget('u:' + id).catch((e) => console.error(e)))); });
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
      if (parts[1] === 'in' && parts.length === 2) return await shortcut(req, env);
      if (parts[1] !== 'rooms' && parts[1] !== 'me') throw new Problem('없는 주소예요', 404);
      const write = req.method !== 'GET';
      if (write) {
        const origin = req.headers.get('origin');
        if (origin && origin !== url.origin) throw new Problem('허용되지 않은 요청이에요', 403);
        if (Number(req.headers.get('content-length') || 0) > 4096) throw new Problem('내용이 너무 길어요', 413);
      }
      const raw = req.headers.get('x-device') || '';
      const token = TOKEN.test(raw) ? await hash(raw) : null;
      if (write && !token) throw new Problem('새로고침한 뒤 다시 시도해 주세요');
      const user = await whoIs(req, env);
      const member = user?.ready ? user : null;
      const ip = req.headers.get('cf-connecting-ip') || 'local';
      const body = async () => { try { const b = JSON.parse((await req.text()).slice(0, 4096)); if (b && typeof b === 'object' && !Array.isArray(b)) return b; } catch { /* 아래에서 처리 */ } throw new Problem('내용을 읽지 못했어요'); };
      if (write) {
        const creating = parts.length === 2 && parts[1] === 'rooms';
        const { success } = await (creating ? env.CREATE_LIMIT : env.WRITE_LIMIT).limit({ key: creating ? ip : token });
        if (!success) throw new Problem('조금 쉬었다가 다시 시도해 주세요', 429);
      }
      if (parts[1] === 'me') {
        const show = (u) => json({ login: loginReady(env), contact: env.CONTACT || '', user: u && { nick: u.nick, ready: u.ready, links: u.links, rooms: u.rooms } });
        if (req.method === 'GET' && parts.length === 2) return show(user);
        if (req.method !== 'POST') throw new Problem('없는 주소예요', 404);
        if (parts[2] === 'out') { const r = json({ ok: true }); r.headers.append('set-cookie', signOut(url)); return r; }
        if (!user) throw new Problem('다시 로그인해 주세요', 401);
        if (parts[2] === 'leave') { const b = await leave(url, env, user), r = json({ to: b.to }); r.headers.append('set-cookie', b.set); return r; }
        if (parts.length !== 2) throw new Problem('없는 주소예요', 404);
        const done = await account(env, user.id).setup(await body()); if (!done.ok) throw new Problem(done.error, done.status);
        return show(done.data);
      }
      const who = member ? { key: 'u:' + member.id, device: token, user: true } : token ? { key: token, device: token, user: false, limit: loginReady(env) } : null;
      if (parts.length === 2 && req.method === 'POST') {
        const b = await body();
        for (let i = 0; i < 5; i++) {
          const id = newId();
          const r = await env.ROOMS.get(env.ROOMS.idFromName(id)).create(id, b, who);
          if (!r.ok) throw new Problem(r.error, r.status);
          if (r.data) { if (member) await account(env, member.id).visit(id, b.name.trim()); return json(r.data, 201); }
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
      if (m === 'GET 3') { r = await room.read(who); if (r.ok && member && r.data.me) await account(env, member.id).visit(id, r.data.room.name); }
      else if (m === 'POST 4 records') { r = await room.add(await body(), who); if (r.ok && member) await account(env, member.id).visit(id, r.data.room.name); }
      else if (m === 'DELETE 5 records') r = await room.remove(decodeURIComponent(parts[4]), who);
      else if (m === 'POST 6 records cheer') r = await room.cheer(decodeURIComponent(parts[4]), who);
      else if (m === 'POST 4 shortcut') {
        if (!member) throw new Problem('카카오로 시작하면 연결할 수 있어요', 401);
        const v = await room.card(), me = account(env, member.id); if (!v) throw new Problem('방을 찾을 수 없어요', 404);
        if (!SHORTCUT.includes(v.metric)) throw new Problem('이 방은 단축어로 연결할 수 없어요');
        if (v.only) throw new Problem('건강 앱 기록만 받는 방은 단축어로 연결할 수 없어요', 403);
        r = await room.link(true, who, member.nick);
        if (r.ok) {
          const old = await me.link(v.metric, id), code = newCode(member.id, v.metric); await me.code(v.metric, await hash(code)); await me.visit(id, v.name);
          if (old && old !== id) await env.ROOMS.get(env.ROOMS.idFromName(old)).link(false, { ...who, device: null });
          r.data = { ...r.data, code };
        }
      }
      else if (m === 'POST 4 link' || m === 'POST 4 health') {
        if (!member) throw new Problem('카카오로 시작하면 건강 앱을 연결할 수 있어요', 401);
        const b = await body(), me = account(env, member.id);
        if (parts[3] === 'health') r = await room.health(b, who);
        else {
          r = await room.link(b.on === true, who, member.nick);
          if (r.ok) {
            const metric = r.data.room.metric;
            if (b.on === true) { const old = await me.link(metric, id); await me.visit(id, r.data.room.name); if (old && old !== id) await env.ROOMS.get(env.ROOMS.idFromName(old)).link(false, { ...who, device: null }); }
            else if (member.links[metric] === id) await me.link(metric, null);
          }
        }
      }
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
