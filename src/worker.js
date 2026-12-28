import { DurableObject } from 'cloudflare:workers';
import { Lobby } from './lobby.js';
import { Photos, cleanPhoto, photoBox, photoId, showPhoto } from './photos.js';
import { RULES, DAY, SHORTCUT, checkPub, isPublic, Problem, readShortcut, checkHealth, checkRecord, checkRoom, closeTime, dayOf, metricOf, phaseOf, startOf, cleanText } from './rules.js';
import { Account, Keys, account, auth, leave, loginReady, missing, ways, newCode, readCode, signOut, whoIs, isAdmin, adminIn, adminOut, maskOf } from './account.js';
import { Desk, desk, deviceOf, isBot } from './desk.js';
export { Account, Desk, Keys, Lobby, Photos };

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
      CREATE TABLE IF NOT EXISTS cheers (record TEXT NOT NULL, member TEXT NOT NULL, PRIMARY KEY (record, member));
      CREATE TABLE IF NOT EXISTS reports (member TEXT PRIMARY KEY, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS timers (member INTEGER PRIMARY KEY, run TEXT, start INTEGER NOT NULL, last INTEGER NOT NULL, seen INTEGER NOT NULL, checked INTEGER NOT NULL, idle INTEGER NOT NULL DEFAULT 0, carry INTEGER NOT NULL DEFAULT 0);`);
    // 먼저 만들어진 방에도 새 칸을 더합니다
    const has = (t, c) => this.sql.exec(`SELECT 1 FROM pragma_table_info('${t}') WHERE name = ?`, c).toArray().length > 0;
    if (!has('records', 'src')) this.sql.exec("ALTER TABLE records ADD COLUMN src TEXT NOT NULL DEFAULT 'hand'");
    if (!has('members', 'linked')) this.sql.exec('ALTER TABLE members ADD COLUMN linked TEXT');
    if (!has('members', 'joined')) this.sql.exec('ALTER TABLE members ADD COLUMN joined INTEGER');
    if (!has('members', 'face')) this.sql.exec("ALTER TABLE members ADD COLUMN face TEXT NOT NULL DEFAULT ''");
    this.sql.exec(`CREATE TABLE IF NOT EXISTS posts (id INTEGER PRIMARY KEY AUTOINCREMENT, member INTEGER NOT NULL, text TEXT NOT NULL, photo TEXT, at INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS posts_member ON posts (member, at);
      CREATE TABLE IF NOT EXISTS post_reports (post INTEGER NOT NULL, member TEXT NOT NULL, PRIMARY KEY (post, member));`);
    // 관리자가 고친 글에는 표시를 남깁니다. fixed는 관리자가 정한 닉네임이라 가입하지 않은 사람이 되돌리지 못합니다
    if (!has('posts', 'edited')) this.sql.exec('ALTER TABLE posts ADD COLUMN edited INTEGER NOT NULL DEFAULT 0');
    if (!has('records', 'edited')) this.sql.exec('ALTER TABLE records ADD COLUMN edited INTEGER NOT NULL DEFAULT 0');
    if (!has('members', 'fixed')) this.sql.exec('ALTER TABLE members ADD COLUMN fixed INTEGER NOT NULL DEFAULT 0');
    this.count();
    this.sql.exec('CREATE INDEX IF NOT EXISTS member_sum_rank ON member_sum (amount DESC, member)');
  }
  // 사람이 많아도 빠르도록 합계를 미리 세어 둡니다. 기록이 바뀔 때마다 데이터베이스가 스스로 고칩니다
  count() {
    if (this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = 'member_off'").toArray().length) return;
    this.ctx.storage.transactionSync(() => this.sql.exec(`
      CREATE TABLE day_sum (day TEXT PRIMARY KEY, amount INTEGER NOT NULL);
      CREATE TABLE member_sum (member INTEGER PRIMARY KEY, amount INTEGER NOT NULL, n INTEGER NOT NULL);
      CREATE TABLE tally (k TEXT PRIMARY KEY, v INTEGER NOT NULL);
      INSERT INTO day_sum SELECT day, SUM(amount) FROM records GROUP BY day;
      INSERT INTO member_sum SELECT member, SUM(amount), COUNT(*) FROM records GROUP BY member;
      INSERT INTO tally SELECT 'people', COUNT(*) FROM member_sum;
      INSERT INTO tally SELECT 'crowd', COUNT(*) FROM members WHERE token NOT LIKE 'gone:%';
      INSERT INTO tally SELECT 'posts', COUNT(*) FROM posts WHERE hidden = 0;
      CREATE TRIGGER record_in AFTER INSERT ON records BEGIN
        INSERT INTO day_sum VALUES (NEW.day, NEW.amount) ON CONFLICT (day) DO UPDATE SET amount = amount + excluded.amount;
        INSERT INTO member_sum VALUES (NEW.member, NEW.amount, 1) ON CONFLICT (member) DO UPDATE SET amount = amount + excluded.amount, n = n + 1; END;
      CREATE TRIGGER record_out AFTER DELETE ON records BEGIN
        UPDATE day_sum SET amount = amount - OLD.amount WHERE day = OLD.day;
        UPDATE member_sum SET amount = amount - OLD.amount, n = n - 1 WHERE member = OLD.member; DELETE FROM member_sum WHERE member = OLD.member AND n < 1; END;
      CREATE TRIGGER record_up AFTER UPDATE OF amount, member ON records BEGIN
        UPDATE day_sum SET amount = amount - OLD.amount + NEW.amount WHERE day = NEW.day;
        UPDATE member_sum SET amount = amount - OLD.amount, n = n - 1 WHERE member = OLD.member;
        INSERT INTO member_sum VALUES (NEW.member, NEW.amount, 1) ON CONFLICT (member) DO UPDATE SET amount = amount + excluded.amount, n = n + 1;
        DELETE FROM member_sum WHERE member = OLD.member AND n < 1; END;
      CREATE TRIGGER sum_in AFTER INSERT ON member_sum BEGIN UPDATE tally SET v = v + 1 WHERE k = 'people'; END;
      CREATE TRIGGER sum_out AFTER DELETE ON member_sum BEGIN UPDATE tally SET v = v - 1 WHERE k = 'people'; END;
      CREATE TRIGGER post_in AFTER INSERT ON posts BEGIN UPDATE tally SET v = v + 1 WHERE k = 'posts'; END;
      CREATE TRIGGER post_out AFTER DELETE ON posts WHEN OLD.hidden = 0 BEGIN UPDATE tally SET v = v - 1 WHERE k = 'posts'; END;
      CREATE TRIGGER post_hide AFTER UPDATE OF hidden ON posts WHEN OLD.hidden = 0 AND NEW.hidden = 1 BEGIN UPDATE tally SET v = v - 1 WHERE k = 'posts'; END;
      CREATE TRIGGER member_in AFTER INSERT ON members BEGIN UPDATE tally SET v = v + 1 WHERE k = 'crowd'; END;
      CREATE TRIGGER member_gone AFTER UPDATE OF token ON members WHEN NEW.token LIKE 'gone:%' AND OLD.token NOT LIKE 'gone:%' BEGIN UPDATE tally SET v = v - 1 WHERE k = 'crowd'; END;
      CREATE TRIGGER member_off AFTER DELETE ON members WHEN OLD.token NOT LIKE 'gone:%' BEGIN UPDATE tally SET v = v - 1 WHERE k = 'crowd'; END;`));
  }
  tally(k) { return this.one('SELECT v FROM tally WHERE k = ?', k)?.v || 0; }
  now() { const t = Date.now(), v = this.env.TEST_BOOT; return (v ? Number(v) + (t - Number(v)) * 60 : t) + Number(this.env.TEST_SHIFT_MS || 0); } // 시험에서만 시계를 당기거나 60배 빠르게 돌립니다
  load() { const r = this.sql.exec('SELECT v FROM room').toArray()[0]; return r ? JSON.parse(r.v) : null; }
  save(room) { this.sql.exec('INSERT INTO room (k, v) VALUES (1, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', JSON.stringify(room)); }
  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0]; }
  need() { const r = this.load(); if (!r) throw new Problem('방을 찾을 수 없어요', 404); return r; }
  // who = { key: 이 사람, device: 이 기기, user: 가입 여부 }. 가입하면 같은 기기에서 남긴 기록을 이어 붙입니다
  member(who, nick) {
    if (!who) return null;
    if (who.user && who.device) this.adopt(who);
    const m = this.one('SELECT id, fixed FROM members WHERE token = ?', who.key);
    if (m) { if (nick && !(m.fixed && !who.user)) this.sql.exec('UPDATE members SET nick = ?, face = ? WHERE id = ?', nick, who.face || '', m.id); return m.id; }
    if (!nick) return null;
    if (this.crowd() >= RULES.capMax) throw new Problem(`방 하나에는 ${RULES.capMax.toLocaleString('ko-KR')}명까지 함께할 수 있어요`, 409);
    return this.one('INSERT INTO members (token, nick, joined, face) VALUES (?, ?, ?, ?) RETURNING id', who.key, nick, this.now(), who.face || '').id;
  }
  adopt(who) {
    const old = this.one('SELECT id FROM members WHERE token = ?', who.device);
    this.sql.exec('UPDATE OR IGNORE cheers SET member = ? WHERE member = ?', who.key, who.device);
    this.sql.exec('DELETE FROM cheers WHERE member = ?', who.device);
    if (!old) return;
    const mine = this.one('SELECT id FROM members WHERE token = ?', who.key);
    if (!mine) { this.sql.exec('UPDATE members SET token = ? WHERE id = ?', who.key, old.id); return; }
    this.sql.exec('UPDATE records SET member = ? WHERE member = ?', mine.id, old.id); this.sql.exec('UPDATE posts SET member = ? WHERE member = ?', mine.id, old.id);
    this.sql.exec('UPDATE OR IGNORE timers SET member = ? WHERE member = ?', mine.id, old.id); this.sql.exec('DELETE FROM timers WHERE member = ?', old.id);
    this.sql.exec('DELETE FROM members WHERE id = ?', old.id);
    const room = this.load(); if (room.hostId === old.id) { room.hostId = mine.id; this.save(room); }
  }
  // 자리를 차지하는 사람 수. 나갔거나 탈퇴한 사람은 빼고 셉니다
  crowd() { return this.tally('crowd'); }
  // '같이할래요' 방은 참여한 사람만 기록을 남기고 응원할 수 있습니다
  inside(room, who, now) { if (isPublic(room, now) && !this.member(who)) throw new Problem(who?.user ? '함께하기를 먼저 눌러 주세요' : '가입하면 함께할 수 있어요', who?.user ? 403 : 401); }
  cover(v) { return { ...v, ranks: [], locked: true }; }
  async wake(room) { const now = this.now(), end = closeTime(room); await this.ctx.storage.setAlarm(room.pub && room.pub.from > now ? Math.min(room.pub.from, end) : end); }
  // 관리자 화면의 방 목록에 알립니다. 보이는 것이 바뀌었을 때만 보냅니다
  async file(room, now) {
    const closed = phaseOf(room, now) === 'closed', row = { name: room.name, host: room.host, topic: room.topic, pub: Boolean(room.pub), closed, made: room.createdAt, people: closed ? 0 : this.crowd(), posts: closed ? 0 : this.one('SELECT COUNT(*) AS n FROM posts').n, flags: closed ? 0 : this.flags() };
    const key = JSON.stringify(row); if (key === this.filed) return; this.turn2 = Math.max((this.turn2 || 0) + 1, Date.now());
    try { await desk(this.env).note(room.id, this.turn2, row); this.filed = key; } catch (e) { console.error('desk', e); }
  }
  flags() { return this.one('SELECT (SELECT COUNT(*) FROM reports) + (SELECT COUNT(*) FROM post_reports) AS n').n; }
  async list(room, now) {
    if (!room.pub) return;
    const t = room.result || this.totals(now), people = this.crowd(), row = { open: isPublic(room, now) && room.pub.on && !room.pub.hidden && phaseOf(room, now) === 'open', name: room.name, topic: room.topic, intro: this.aboutOf(room), cap: room.pub.cap, people, pct: Math.min(100, Math.floor((t.total / room.goal) * 100)), endDay: room.endDay };
    const key = JSON.stringify(row); if (key === this.sent) return;
    this.turn = Math.max((this.turn || 0) + 1, Date.now());
    try { await this.env.LOBBY.get(this.env.LOBBY.idFromName('main')).put(room.id, this.turn, row); this.sent = key; } catch (e) { console.error('lobby', e); }
  }
  // 닫힌 방은 사람과 기록을 지우고 결과 숫자만 남깁니다
  tidy(room, now) {
    if (phaseOf(room, now) !== 'closed' || room.result) return room;
    for (const t of this.sql.exec('SELECT member FROM timers WHERE run IS NOT NULL').toArray()) this.tick(room, t.member, now);
    room.result = this.totals(now); this.sql.exec('DELETE FROM timers');
    room.host = '';
    this.sql.exec('DELETE FROM cheers'); this.sql.exec('DELETE FROM records'); this.sql.exec('DELETE FROM members'); this.sql.exec('DELETE FROM reports'); this.sql.exec('DELETE FROM posts'); this.sql.exec('DELETE FROM post_reports');
    room.about = ''; room.photos = []; if (room.pub) room.pub.intro = '';
    this.ctx.waitUntil(this.box(room).wipe().catch((e) => console.error('photos', e)));
    this.save(room);
    return room;
  }
  totals(now) {
    return { total: this.one('SELECT COALESCE(SUM(amount), 0) AS n FROM day_sum').n, people: this.tally('people'), today: this.one('SELECT amount FROM day_sum WHERE day = ?', dayOf(now))?.amount || 0 };
  }
  aboutOf(room) { return room.about || room.pub?.intro || ''; }
  box(room) { return photoBox(this.env, 'room:' + room.id); }
  view(room, now) {
    room = this.tidy(room, now);
    const phase = phaseOf(room, now);
    const sum = room.result || this.totals(now);
    const ranks = room.result ? [] : this.ranks(room, now);
    return { id: room.id, name: room.name, topic: room.topic, unit: room.unit, word: room.word, goal: room.goal, dayMax: room.dayMax, only: Boolean(room.only), metric: metricOf(room),
      about: this.aboutOf(room), photos: room.photos || [], fix: room.fix || 0, posts: room.result ? 0 : this.tally('posts'),
      pub: room.pub ? { cap: room.pub.cap, on: room.pub.on, from: room.pub.from, hidden: Boolean(room.pub.hidden), live: isPublic(room, now), people: room.result ? 0 : this.crowd() } : null,
      endDay: room.endDay, startDay: dayOf(room.createdAt), doneDay: room.doneAt ? dayOf(room.doneAt) : null, host: room.host, hostId: room.hostId, phase, closeDay: dayOf(closeTime(room)), ...sum, ranks, check: room.unit === 'hour' ? room.check || RULES.checkDefault : null, now };
  }
  // 누적 순위. 나간 사람은 합계에만 남고 순위에는 나오지 않습니다
  ranks(room, now, only) {
    const rows = this.sql.exec(`SELECT s.member, m.nick, m.face, s.amount FROM member_sum s JOIN members m ON m.id = s.member WHERE m.token NOT LIKE 'gone:%' AND s.amount > 0 ${only ? 'AND s.member = ?' : ''} ORDER BY s.amount DESC, s.member LIMIT ${RULES.ranks}`, ...(only ? [only] : [])).toArray();
    return rows.map((x) => {
      const last = this.one('SELECT id, note, src, edited FROM records WHERE member = ? ORDER BY at DESC, rowid DESC LIMIT 1', x.member), t = room.unit === 'hour' && this.one('SELECT * FROM timers WHERE member = ? AND run IS NOT NULL', x.member);
      return { ...x, ...last, cheers: this.one('SELECT COUNT(*) AS n FROM cheers c JOIN records r ON r.id = c.record WHERE r.member = ?', x.member).n, on: Boolean(t && this.alive(room, t, now)) };
    });
  }
  async guard(fn) { try { return { ok: true, data: await fn() }; } catch (e) { if (e instanceof Problem) return { ok: false, status: e.status, error: e.message }; throw e; } }
  me(room, who) {
    const id = room.result ? null : this.member(who);
    if (!id) return null;
    const s = this.one('SELECT amount AS mine, n FROM member_sum WHERE member = ?', id) || { mine: 0, n: 0 }, m = this.one('SELECT nick, linked FROM members WHERE id = ?', id);
    const t = room.unit === 'hour' ? this.one('SELECT * FROM timers WHERE member = ?', id) : null, now = this.now(), due = t && t.checked + this.gap(room);
    const rank = s.mine ? this.one("SELECT COUNT(*) AS n FROM member_sum s JOIN members m ON m.id = s.member WHERE s.amount > ? AND m.token NOT LIKE 'gone:%'", s.mine).n + 1 : null;
    return { id, rank, row: rank > RULES.ranks ? this.ranks(room, now, id)[0] : null, timer: t ? { run: t.run, start: t.start, last: t.last, due, end: due + RULES.graceMinutes * 60000, carry: t.carry } : null, nick: m.nick, mine: s.mine, linked: Boolean(m.linked), left: who.limit ? Math.max(0, RULES.guestRecords - s.n) : null };
  }
  async create(id, body, who) {
    return this.guard(async () => {
      if (this.load()) return null; // 아주 드물게 코드가 겹치면 새 코드를 뽑습니다
      const now = this.now();
      const spec = checkRoom(body, now);
      if (who.user) spec.host = who.nick;
      const pub = body.pub ? { ...checkPub(body.pub), on: true, from: now } : null;
      if (pub && !who.user) throw new Problem('가입하면 같이할래요에 올릴 수 있어요', 401);
      const room = { id, ...spec, photos: [], createdAt: now, doneAt: null, pub };
      room.hostId = this.member(who, spec.host);
      this.save(room);
      await this.wake(room); await this.list(room, now); this.ctx.waitUntil(this.file(room, now));
      return { id, endDay: room.endDay };
    });
  }
  // 참여한 사람의 실시간 연결에만 기록을 보내기 위한 입장권
  async ticket(id) { let s = await this.ctx.storage.get('feed'); if (!s) { s = crypto.randomUUID(); await this.ctx.storage.put('feed', s); } return `${id}.${(await hash(`${s}:${id}`)).slice(0, 32)}`; }
  async read(who) { return this.guard(async () => { const now = this.now(); const room = this.need(), id = this.member(who); if (id && !room.result && this.tick(room, id, now).changed) { await this.settle(room, now); this.publish(room, now); } const me = this.me(room, who), v = this.view(this.need(), now); this.ctx.waitUntil(this.file(this.need(), now)); return { room: v.pub?.live && !me && v.phase !== 'closed' ? this.cover(v) : v, me, live: me ? await this.ticket(me.id) : null }; }); }
  async card() { const r = this.load(); if (!r) return null; const v = this.view(r, this.now()); v.ranks = []; return v; }
  async add(body, who) {
    return this.guard(async () => {
      const now = this.now(), room = this.need(), phase = phaseOf(room, now);
      const seen = typeof body.id === 'string' && this.one('SELECT r.id FROM records r JOIN members m ON m.id = r.member WHERE r.id = ? AND m.token = ?', body.id, who.key);
      if (!seen) {
        if (phase === 'ended') throw new Problem('마감된 방이에요', 409);
        if (phase === 'closed') throw new Problem('닫힌 방이에요', 409);
        const rec = checkRecord(body, room, now);
        if (this.one('SELECT 1 AS x FROM records WHERE id = ?', rec.id)) throw new Problem('다시 시도해 주세요', 409);
        this.inside(room, who, now);
        if (room.only) throw new Problem('이 방은 건강 앱 기록만 받아요', 403);
        if (room.unit === 'hour') throw new Problem('시간은 타이머로만 잴 수 있어요', 403);
        const known = this.member(who);
        if (known && this.one('SELECT linked FROM members WHERE id = ?', known).linked) throw new Problem('건강 앱 기록이 자동으로 더해지고 있어요', 409);
        if (who.limit && known && this.one('SELECT COUNT(*) AS n FROM records WHERE member = ?', known).n >= RULES.guestRecords) throw new Problem('가입하면 계속 보탤 수 있어요', 401);
        const used = known ? this.one('SELECT COALESCE(SUM(amount), 0) AS s FROM records WHERE member = ? AND day = ?', known, rec.day).s : 0;
        if (used + rec.amount > room.dayMax) throw new Problem('하루에 보탤 수 있는 양을 넘었어요', 409);
        const id = this.member(who, who.user ? who.nick : rec.nick);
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
      if (r.src === 'health' || r.src === 'short') this.sql.exec('UPDATE members SET linked = NULL WHERE id = ?', r.member); // 지운 기록이 다시 생기지 않게 연결도 끕니다
      this.sql.exec('DELETE FROM cheers WHERE record = ?', recordId);
      this.sql.exec('DELETE FROM records WHERE id = ?', recordId);
      await this.settle(room, now);
      return this.publish(this.need(), now, who);
    });
  }
  /* ---------- 타이머 ----------
   * 시간은 서버 시계로 잽니다. 공부 방은 화면을 떠나면 멈추고, 다른 시간 방은 중간 체크 때까지 이어집니다.
   * 하루에 기록 하나를 두고 1분이 찰 때마다 더합니다. 1분이 안 되는 나머지는 carry에 남겨 다음에 이어 셉니다 */
  gap(room) { return (room.check || RULES.checkDefault) * 60000; }
  strict(room) { return room.topic === '공부'; }
  alive(room, t, now) { return now <= t.checked + this.gap(room) + RULES.graceMinutes * 60000 && !(this.strict(room) && !t.idle && now - t.seen > RULES.leaseSeconds * 1000); }
  tick(room, id, now) {
    const t = this.one('SELECT * FROM timers WHERE member = ? AND run IS NOT NULL', id); if (!t) return { changed: false, on: false };
    const end = room.doneAt ? closeTime(room) : startOf(room.endDay) + DAY, on = this.alive(room, t, now) && now < end;
    let to = Math.min(now, t.checked + this.gap(room), end); if (this.strict(room) && !t.idle && now - t.seen > RULES.leaseSeconds * 1000) to = Math.min(to, t.seen);
    let from = t.last, carry = t.carry, added = 0;
    while (from < to) {
      const day = dayOf(from), until = Math.min(to, startOf(day) + DAY); carry += until - from; from = until;
      const used = this.one('SELECT COALESCE(SUM(amount), 0) AS s FROM records WHERE member = ? AND day = ?', id, day).s, n = Math.floor(carry / 60000), put = Math.min(n, Math.max(0, room.dayMax - used)); carry -= n * 60000;
      if (put > 0) { added += put; this.sql.exec("INSERT INTO records (id, member, amount, day, note, at, src) VALUES (?, ?, ?, ?, '', ?, 'timer') ON CONFLICT (id) DO UPDATE SET amount = amount + excluded.amount, at = excluded.at", `time:${id}:${day}`, id, put, day, now); }
    }
    this.sql.exec('UPDATE timers SET last = ?, carry = ?, run = ? WHERE member = ?', Math.max(t.last, to), carry, on ? t.run : null, id);
    return { changed: added > 0 || !on, on };
  }
  async timer(body, who) {
    return this.guard(async () => {
      const now = this.now(), room = this.need(), phase = phaseOf(room, now), cmd = body.cmd;
      if (room.unit !== 'hour') throw new Problem('시간을 재는 방이 아니에요');
      if (!['start', 'beat', 'check', 'stop', 'lock'].includes(cmd)) throw new Problem('다시 시도해 주세요');
      let id = this.member(who), changed = false;
      if (id) changed = this.tick(room, id, now).changed;
      if (cmd === 'start') {
        if (phase !== 'open' && phase !== 'done') throw new Problem('끝난 방이에요', 409);
        this.inside(room, who, now);
        const today = dayOf(now), n = id ? this.one('SELECT n FROM member_sum WHERE member = ?', id)?.n || 0 : 0;
        if (who.limit && n >= RULES.guestRecords && !this.one('SELECT 1 AS x FROM records WHERE id = ?', `time:${id}:${today}`)) throw new Problem('가입하면 계속 보탤 수 있어요', 401);
        if (id && this.one('SELECT COALESCE(SUM(amount), 0) AS s FROM records WHERE member = ? AND day = ?', id, today).s >= room.dayMax) throw new Problem('오늘 보탤 수 있는 시간을 다 채웠어요', 409);
        id = this.member(who, who.user ? who.nick : id ? undefined : cleanText(body.nick, RULES.nickMax, '닉네임'));
        this.sql.exec('INSERT INTO timers (member, run, start, last, seen, checked) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (member) DO UPDATE SET run = excluded.run, start = excluded.start, last = excluded.last, seen = excluded.seen, checked = excluded.checked, idle = 0', id, crypto.randomUUID(), now, now, now, now); changed = true;
      } else if (id && this.one('SELECT 1 AS x FROM timers WHERE member = ? AND run IS NOT NULL', id)) {
        if (cmd === 'stop') { this.sql.exec('UPDATE timers SET run = NULL WHERE member = ?', id); changed = true; }
        else {
          this.sql.exec('UPDATE timers SET seen = ?, idle = ? WHERE member = ?', now, cmd === 'lock' ? 1 : 0, id);
          if (cmd === 'check' && now >= this.one('SELECT checked FROM timers WHERE member = ?', id).checked + this.gap(room)) { this.sql.exec('UPDATE timers SET checked = ? WHERE member = ?', now, id); changed = this.tick(room, id, now).changed || changed; }
        }
      }
      if (!changed) return { room: this.view(room, now), me: this.me(room, who) };
      await this.settle(room, now); return this.publish(this.need(), now, who);
    });
  }
  // 한 사람의 기록 내역. 본인과 방장만 봅니다
  async log(who, id) {
    return this.guard(() => {
      const now = this.now(), room = this.need(), me = this.member(who), host = me && this.need().hostId === me; if (phaseOf(room, now) === 'closed' || !me || (id !== me && !host)) throw new Problem('본인과 방장만 볼 수 있어요', 403);
      return { nick: this.one('SELECT nick FROM members WHERE id = ?', id)?.nick || '', records: this.sql.exec('SELECT id, amount, day, note, at, src FROM records WHERE member = ? ORDER BY day DESC, at DESC LIMIT 100', id).toArray().map((r) => ({ ...r, can: Boolean(host) || now - r.at <= RULES.editHours * 3600000 })) };
    });
  }
  async cheer(recordId, who) {
    return this.guard(() => {
      const now = this.now(), room = this.need();
      if (phaseOf(room, now) === 'closed') throw new Problem('닫힌 방이에요', 409);
      if (!this.one('SELECT 1 AS x FROM records WHERE id = ?', recordId)) throw new Problem('지워진 기록이에요', 404);
      this.inside(room, who, now);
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
      if (on) this.inside(room, who, now);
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
  // '같이할래요' 참여. 자리는 방마다 한 곳에서 차례로 처리해 정원을 넘지 않습니다
  async join(who, nick) {
    return this.guard(() => {
      const now = this.now(), room = this.need(), phase = phaseOf(room, now);
      if (!isPublic(room, now)) throw new Problem('바로 보탤 수 있는 방이에요', 409);
      if (!this.member(who)) {
        if (phase !== 'open') throw new Problem(phase === 'done' ? '이미 목표를 달성한 방이에요' : '끝난 방이에요', 409);
        if (this.crowd() >= room.pub.cap) throw new Problem('방금 자리가 다 찼어요', 409);
        this.member(who, nick);
      }
      return this.publish(this.need(), now, who);
    });
  }
  // 나간 사람의 합계는 두고 이름과 한마디만 지웁니다
  drop(id, key, label) {
    this.sql.exec('UPDATE members SET nick = ?, token = ?, linked = NULL WHERE id = ?', label, `gone:${crypto.randomUUID()}`, id);
    this.sql.exec('DELETE FROM timers WHERE member = ?', id); this.sql.exec("UPDATE members SET face = '' WHERE id = ?", id); this.sql.exec("UPDATE records SET note = '' WHERE member = ?", id);
    const gone = this.sql.exec('SELECT photo FROM posts WHERE member = ? AND photo IS NOT NULL', id).toArray().map((p) => p.photo);
    this.sql.exec('DELETE FROM posts WHERE member = ?', id); this.toss(gone);
    for (const ws of this.ctx.getWebSockets('m' + id)) { try { ws.close(1000); } catch { /* 이미 닫힘 */ } } this.sql.exec('DELETE FROM cheers WHERE member = ?', key);
  }
  host(room, who) { const id = this.member(who); if (!who?.user || !id || this.need().hostId !== id) throw new Problem('방장만 할 수 있어요', 403); return id; }
  async exit(who) {
    return this.guard(() => {
      const now = this.now(), room = this.need(), id = this.member(who); if (!id || phaseOf(room, now) === 'closed') throw new Problem('참여 중인 방이 아니에요', 409);
      if (this.need().hostId === id) throw new Problem('방장은 나갈 수 없어요', 409);
      this.drop(id, who.key, '나간 사람'); this.publish(this.need(), now); return { ok: true };
    });
  }
  // 오래 쉰 사람부터 100명까지. q는 닉네임 찾기
  idle(room, now, q = '', id = null) {
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    return this.sql.exec(`SELECT m.id, m.nick, m.face, m.token, COALESCE(m.joined, ?1) AS joined, (SELECT MAX(at) FROM records r WHERE r.member = m.id) AS last, COALESCE(s.amount, 0) AS mine FROM members m LEFT JOIN member_sum s ON s.member = m.id
      WHERE m.token NOT LIKE 'gone:%' AND m.nick LIKE ?2 ESCAPE '\\' AND (?3 IS NULL OR m.id = ?3) ORDER BY m.id = ?4 DESC, MAX(COALESCE(m.joined, ?1), COALESCE((SELECT MAX(at) FROM records r WHERE r.member = m.id), 0)), m.id LIMIT 100`, room.createdAt, like, id, room.hostId).toArray()
      .map((m) => ({ ...m, can: m.id !== room.hostId && now - Math.max(m.joined, m.last || 0) >= RULES.idleDays * DAY }));
  }
  async crew(who, q) { return this.guard(() => { const now = this.now(); this.host(this.need(), who); const room = this.need(); return { total: this.crowd(), people: this.idle(room, now, q).map((m) => ({ id: m.id, nick: m.nick, face: m.face, mine: m.mine, last: m.last ? dayOf(m.last) : null, can: m.can, host: m.id === room.hostId })) }; }); }
  async kick(who, id) {
    return this.guard(() => {
      const now = this.now(); this.host(this.need(), who); const room = this.need(), m = Number.isInteger(id) && this.idle(room, now, '', id)[0]; if (!m) throw new Problem('이미 나간 사람이에요', 404);
      if (!m.can) throw new Problem(`${RULES.idleDays}일 동안 기록이 없는 사람만 내보낼 수 있어요`, 403);
      this.drop(m.id, m.token, '나간 사람'); return { ...this.publish(room, now, who), out: m.token.startsWith('u:') ? m.token.slice(2) : null };
    });
  }
  // 모집 시작, 멈춤, 인원과 소개 바꾸기
  async recruit(who, body) {
    return this.guard(async () => {
      const now = this.now(); this.host(this.need(), who); const room = this.need(), before = room.pub;
      if (phaseOf(room, now) !== 'open') throw new Problem('끝난 방이에요', 409);
      if (body.on === false) { if (!before) throw new Problem('모집 중인 방이 아니에요', 409); if (now < before.from) room.pub = null; else before.on = false; }
      else {
        const next = checkPub(body), people = this.crowd(); if (next.cap < people) throw new Problem(`지금 ${people}명이 함께하고 있어요. 그보다 적게 줄일 수 없어요`);
        room.pub = { ...before, ...next, on: true, from: before ? before.from : people > 1 ? now + RULES.noticeHours * 3600000 : now };
      }
      this.save(room); await this.wake(room); return this.publish(room, now, who);
    });
  }
  async report(who) {
    return this.guard(() => {
      const now = this.now(), room = this.need(); if (!isPublic(room, now)) throw new Problem('신고할 수 없는 방이에요', 409);
      this.sql.exec('INSERT OR IGNORE INTO reports (member, at) VALUES (?, ?)', who.key, now); this.ctx.waitUntil(this.file(room, now));
      if (!room.pub.hidden && this.one('SELECT COUNT(*) AS n FROM reports').n >= RULES.hideReports) { room.pub.hidden = true; this.save(room); this.publish(room, now); }
      return { ok: true };
    });
  }
  // 탈퇴하면 합계는 두고 이름과 한마디만 지웁니다
  async forget(key) {
    const room = this.load(), m = room && this.one('SELECT id FROM members WHERE token = ?', key); if (!m) return;
    this.drop(m.id, key, '탈퇴한 사람');
    if (room.hostId === m.id) { room.host = '탈퇴한 사람'; if (room.pub) room.pub.on = false; this.save(room); }
    this.publish(room, this.now());
  }
  // 합계가 목표에 닿으면 달성 시각을 적고, 기록이 지워져 모자라면 되돌립니다
  async settle(room, now) {
    const { total } = this.totals(now), before = room.doneAt;
    if (total >= room.goal && !room.doneAt) room.doneAt = now;
    if (total < room.goal && room.doneAt) room.doneAt = null;
    if (before !== room.doneAt) { this.save(room); await this.wake(room); }
  }
  publish(room, now, who) {
    const me = who ? this.me(room, who) : null;
    // 공개 방은 기록을 뺀 소식만 보내고, 참여한 사람의 화면이 따로 다시 읽습니다
    // 보는 사람이 많으면 소식을 모아서 보냅니다: 50명까지는 바로, 500명까지는 1초, 그보다 많으면 3초에 한 번
    const n = this.ctx.getWebSockets().length, gap = n <= 50 ? 0 : n <= 500 ? 1000 : 3000;
    if (!gap) this.cast(); else if (!this.soon) this.soon = setTimeout(() => { this.soon = null; this.cast(); }, gap);
    return { room: this.view(room, this.now()), me };
  }
  cast() {
    const room = this.load(), now = this.now(), v = this.view(room, now), full = JSON.stringify(v), cover = v.pub?.live && v.phase !== 'closed' ? JSON.stringify(this.cover(v)) : null;
    const inside = cover ? new Set(this.ctx.getWebSockets('in')) : null;
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(!cover || inside.has(ws) ? full : cover); } catch { /* 끊긴 연결 */ } }
    this.ctx.waitUntil(this.list(room, now)); this.ctx.waitUntil(this.file(room, now));
  }
  toss(ids) { if (ids.length) this.ctx.waitUntil(this.box(this.load()).drop(ids).catch((e) => console.error('photos', e))); }

  /* ---------- 방 설명과 사진 ---------- */
  async describe(who, body) {
    return this.guard(() => {
      const now = this.now(); this.host(this.need(), who); const room = this.need(); if (phaseOf(room, now) === 'closed') throw new Problem('닫힌 방이에요', 409);
      const had = room.photos || []; room.about = cleanText(body.about ?? '', RULES.aboutMax, '방 설명', false); if (room.pub) delete room.pub.intro;
      if (Array.isArray(body.photos)) { room.photos = had.filter((p) => body.photos.includes(p)); this.toss(had.filter((p) => !room.photos.includes(p))); }
      this.save(room); return this.publish(room, now, who);
    });
  }
  async addPhoto(who, data) {
    return this.guard(async () => {
      const now = this.now(); this.host(this.need(), who); if (phaseOf(this.need(), now) === 'closed') throw new Problem('닫힌 방이에요', 409);
      const id = photoId(), full = () => { if ((this.need().photos || []).length >= RULES.aboutPhotos) throw new Problem(`방 사진은 ${RULES.aboutPhotos}장까지 넣을 수 있어요`, 409); };
      full(); await this.box(this.need()).put(id, data);
      try { full(); } catch (e) { this.toss([id]); throw e; }
      const room = this.need(); room.photos = [...(room.photos || []), id]; this.save(room); return this.publish(room, now, who);
    });
  }
  /* ---------- 게시판 ---------- */
  async posts(who, before) {
    return this.guard(() => {
      const now = this.now(), room = this.need(); if (phaseOf(room, now) === 'closed') throw new Problem('닫힌 방이에요', 409);
      this.inside(room, who, now); const me = this.member(who), host = me && this.need().hostId === me;
      const rows = this.sql.exec(`SELECT p.id, p.member, m.nick, m.face, p.text, p.photo, p.at, p.edited FROM posts p JOIN members m ON m.id = p.member WHERE p.hidden = 0 AND p.id < ? ORDER BY p.id DESC LIMIT 21`, Number.isInteger(before) ? before : Number.MAX_SAFE_INTEGER).toArray();
      return { more: rows.length > 20, now, posts: rows.slice(0, 20).map(({ member, ...p }) => ({ ...p, own: member === me, can: member === me || Boolean(host) })) };
    });
  }
  async post(who, text, data) {
    return this.guard(async () => {
      const now = this.now(), room = this.need(); if (phaseOf(room, now) === 'closed') throw new Problem('닫힌 방이에요', 409);
      this.inside(room, who, now); text = cleanText(text, RULES.postMax, '글', false); if (!text && !data) throw new Problem('글을 적거나 사진을 골라 주세요');
      const id = this.member(who, who.nick), check = () => {
        const s = this.one('SELECT COUNT(*) AS n, COUNT(photo) AS p FROM posts WHERE member = ? AND at >= ?', id, startOf(dayOf(now)));
        if (s.n >= RULES.postsPerDay) throw new Problem(`글은 하루에 ${RULES.postsPerDay}개까지 쓸 수 있어요`, 429);
        if (data && s.p >= RULES.photosPerDay) throw new Problem(`사진은 하루에 ${RULES.photosPerDay}장까지 올릴 수 있어요`, 429);
        if (data && this.one('SELECT COUNT(*) AS n FROM posts WHERE photo IS NOT NULL').n >= RULES.roomPhotos) throw new Problem('이 방에는 사진을 더 올릴 수 없어요. 글만 남겨 주세요', 409);
      };
      check(); const photo = data ? photoId() : null;
      if (photo) { await this.box(room).put(photo, data); try { check(); if (this.member(who) !== id) throw new Problem('방에서 나간 상태예요', 403); } catch (e) { this.toss([photo]); throw e; } }
      this.sql.exec('INSERT INTO posts (member, text, photo, at) VALUES (?, ?, ?, ?)', id, text, photo, now); return this.publish(this.need(), now, who);
    });
  }
  async unpost(who, pid) {
    return this.guard(() => {
      const now = this.now(), room = this.need(), me = this.member(who), p = this.one('SELECT member, photo FROM posts WHERE id = ?', pid); if (!p) throw new Problem('이미 지워진 글이에요', 404);
      if (!me || (p.member !== me && this.need().hostId !== me)) throw new Problem('내 글만 지울 수 있어요', 403);
      this.sql.exec('DELETE FROM posts WHERE id = ?', pid); this.sql.exec('DELETE FROM post_reports WHERE post = ?', pid); if (p.photo) this.toss([p.photo]); return this.publish(room, now, who);
    });
  }
  async flag(who, pid) {
    return this.guard(() => {
      const now = this.now(), room = this.need(); this.inside(room, who, now); if (!this.one('SELECT 1 AS x FROM posts WHERE id = ?', pid)) throw new Problem('이미 지워진 글이에요', 404);
      this.sql.exec('INSERT OR IGNORE INTO post_reports (post, member) VALUES (?, ?)', pid, who.key); this.ctx.waitUntil(this.file(room, now));
      if (this.one('SELECT COUNT(*) AS n FROM post_reports WHERE post = ?', pid).n >= RULES.hideReports) { this.sql.exec('UPDATE posts SET hidden = 1 WHERE id = ?', pid); this.publish(room, now); }
      return { ok: true };
    });
  }
  // 닉네임이나 대표 사진을 바꾸면 들어간 방에도 바로 바뀝니다
  async profile(key, nick, face) {
    const room = this.load(), m = room && !room.result && this.one('SELECT id, nick, face FROM members WHERE token = ?', key); if (!m || (m.nick === nick && m.face === face)) return;
    this.sql.exec('UPDATE members SET nick = ?, face = ? WHERE id = ?', nick, face, m.id); if (room.hostId === m.id) { room.host = nick; this.save(room); }
    this.publish(room, this.now());
  }
  /* ---------- 관리자 ----------
   * 부르기 전에 worker가 관리자인지 확인합니다. 닫힌 방에는 사람과 글이 남아 있지 않아 이름만 고칠 수 있습니다 */
  async desk() {
    return this.guard(() => {
      const now = this.now(), room = this.tidy(this.need(), now); this.ctx.waitUntil(this.file(room, now));
      return { room: { ...this.view(room, now), ranks: undefined }, reports: room.result ? 0 : this.one('SELECT COUNT(*) AS n FROM reports').n, ...this.words(0, 0, 0) };
    });
  }
  // 글, 한마디, 사람을 각각 30개씩 이어서 봅니다
  async deskMore(kind, from) { return this.guard(() => { this.need(); return this.words(kind === 'posts' ? from : null, kind === 'notes' ? from : null, kind === 'people' ? from : null); }); }
  words(a, b, c) {
    const cut = (k, rows) => ({ [k]: rows.slice(0, 30), [k + 'More']: rows.length > 30 }), all = (q, n) => this.sql.exec(q + ' LIMIT 31 OFFSET ?', n).toArray();
    return {
      ...(a !== null && cut('posts', all('SELECT p.id, m.nick, m.face, p.text, p.photo, p.at, p.hidden, p.edited, (SELECT COUNT(*) FROM post_reports r WHERE r.post = p.id) AS flags FROM posts p JOIN members m ON m.id = p.member ORDER BY p.id DESC', a))),
      ...(b !== null && cut('notes', all("SELECT r.id, m.nick, m.face, r.note, r.amount, r.day, r.edited FROM records r JOIN members m ON m.id = r.member WHERE r.note != '' ORDER BY r.at DESC, r.rowid DESC", b))),
      ...(c !== null && cut('people', all("SELECT m.id, m.nick, m.face, m.token LIKE 'u:%' AS joined, COALESCE(s.amount, 0) AS mine FROM members m LEFT JOIN member_sum s ON s.member = m.id WHERE m.token NOT LIKE 'gone:%' ORDER BY m.id", c))),
    };
  }
  async deskDo(b) {
    return this.guard(async () => {
      const now = this.now(), room = this.tidy(this.need(), now), post = () => { const p = this.one('SELECT * FROM posts WHERE id = ?', Number(b.id) || 0); if (!p) throw new Problem('이미 지워진 글이에요', 404); return p; };
      const rec = () => { const r = this.one('SELECT * FROM records WHERE id = ?', String(b.id)); if (!r) throw new Problem('이미 지워진 기록이에요', 404); return r; };
      if (room.result && !['room', 'erase'].includes(b.do)) throw new Problem('닫힌 방이에요', 409);
      let out = null;
      if (b.do === 'room') {
        room.name = cleanText(b.name, RULES.nameMax, '방 이름');
        if (!room.result) { const had = room.photos || []; room.about = cleanText(b.about ?? '', RULES.aboutMax, '방 설명', false); if (room.pub) delete room.pub.intro; if (Array.isArray(b.photos)) { room.photos = had.filter((p) => b.photos.includes(p)); this.toss(had.filter((p) => !room.photos.includes(p))); } }
      } else if (b.do === 'clear') { // 신고를 살펴본 뒤 다시 목록에 올립니다
        this.sql.exec('DELETE FROM reports'); if (room.pub) room.pub.hidden = false;
      } else if (b.do === 'post') {
        const p = post(), text = cleanText(b.text, RULES.postMax, '글', false), photo = b.photo === false ? null : p.photo; if (!text && !photo) throw new Problem('글과 사진을 모두 비울 수 없어요. 글 지우기를 써 주세요');
        this.sql.exec('UPDATE posts SET text = ?, photo = ?, edited = 1 WHERE id = ?', text, photo, p.id); if (p.photo && !photo) this.toss([p.photo]);
      } else if (b.do === 'unpost') { const p = post(); this.sql.exec('DELETE FROM posts WHERE id = ?', p.id); this.sql.exec('DELETE FROM post_reports WHERE post = ?', p.id); if (p.photo) this.toss([p.photo]); }
      else if (b.do === 'show') { const p = post(); this.sql.exec('DELETE FROM post_reports WHERE post = ?', p.id); if (p.hidden) this.sql.exec("UPDATE posts SET hidden = 0 WHERE id = ?", p.id), this.sql.exec("UPDATE tally SET v = v + 1 WHERE k = 'posts'"); }
      else if (b.do === 'note') { const r = rec(); this.sql.exec('UPDATE records SET note = ?, edited = 1 WHERE id = ?', cleanText(b.text, RULES.noteMax, '한마디', false), r.id); }
      else if (b.do === 'nick') {
        const m = this.one("SELECT id, token, nick, face FROM members WHERE id = ? AND token NOT LIKE 'gone:%'", Number(b.id) || 0); if (!m) throw new Problem('이미 나간 사람이에요', 404);
        const nick = cleanText(b.text, RULES.nickMax, '닉네임'), face = b.face === false ? '' : m.face; this.sql.exec('UPDATE members SET nick = ?, face = ?, fixed = 1 WHERE id = ?', nick, face, m.id); if (room.hostId === m.id) room.host = nick;
        if (m.token.startsWith('u:')) out = { id: m.token.slice(2), nick, face: b.face === false ? '' : undefined };
      } else if (b.do === 'erase') { // 방 전체를 지웁니다. 되돌릴 수 없습니다
        await this.box(room).wipe(); await this.ctx.storage.deleteAlarm(); if (this.soon) { clearTimeout(this.soon); this.soon = null; }
        if (room.pub) await this.env.LOBBY.get(this.env.LOBBY.idFromName('main')).drop(room.id); await desk(this.env).drop(room.id);
        this.ctx.storage.transactionSync(() => { for (const t of ['cheers', 'records', 'members', 'reports', 'posts', 'post_reports', 'timers', 'room']) this.sql.exec('DELETE FROM ' + t); });
        for (const ws of this.ctx.getWebSockets()) { try { ws.close(1000); } catch { /* 이미 닫힘 */ } } return { gone: true };
      } else throw new Problem('다시 시도해 주세요');
      room.fix = (room.fix || 0) + 1; this.save(room); this.publish(room, now); return { out };
    });
  }
  async alarm() {
    const room = this.load(); if (!room) return;
    const now = this.now();
    if (phaseOf(room, now) === 'closed') this.tidy(room, now); else await this.wake(room);
    await this.file(this.load(), now);
    if (room.pub) this.publish(this.load(), now);
  }
  async fetch(req) {
    if (!this.load()) return new Response(null, { status: 404 });
    const [client, server] = Object.values(new WebSocketPair());
    const k = new URL(req.url).searchParams.get('k') || '', id = Number(k.split('.')[0]);
    const inside = Number.isInteger(id) && id > 0 && k === await this.ticket(id) && Boolean(this.one("SELECT 1 AS x FROM members WHERE id = ? AND token NOT LIKE 'gone:%'", id));
    this.ctx.acceptWebSocket(server, inside ? ['in', 'm' + id] : ['out']);
    const v = this.view(this.load(), this.now()); server.send(JSON.stringify(v.pub?.live && v.phase !== 'closed' && !inside ? this.cover(v) : v));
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
  h.set('content-security-policy', "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' ws: wss:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  h.set('referrer-policy', 'strict-origin-when-cross-origin');
  h.set('x-content-type-options', 'nosniff');
  h.delete('etag');
  if (env.NOINDEX === '1' || meta.private) h.set('x-robots-tag', 'noindex');
  const set = (k) => ({ element(e) { e.setAttribute('content', k); } });
  // 새 버전마다 파일 주소가 달라져 옛 화면 코드가 섞이지 않습니다
  const v = env.VERSION?.id?.slice(0, 8) || 'dev';
  return new HTMLRewriter()
    .on('link[href="/app.css"]', { element(e) { e.setAttribute('href', '/app.css?v=' + v); } }).on('script[src="/app.js"]', { element(e) { e.setAttribute('src', '/app.js?v=' + v); } })
    .on('title', { element(e) { e.setInnerContent(meta.title); } })
    .on('meta[property="og:title"]', set(meta.title)).on('meta[property="og:description"]', set(meta.text))
    .on('meta[name="description"]', set(meta.text)).on('meta[property="og:image"]', set(meta.image)).on('meta[property="og:url"]', set(meta.url))
    .transform(new Response(res.body, { status: meta.status || 200, headers: h }));
}

const FULL = `같이할래요 방은 동시에 ${RULES.publicRooms}개까지 함께할 수 있어요`;
// 바뀐 이름과 얼굴을 들어간 방에 알리고, 안 쓰는 사진은 지웁니다
async function spread(env, id, me, old) {
  await Promise.allSettled(me.rooms.map((r) => env.ROOMS.get(env.ROOMS.idFromName(r.id)).profile('u:' + id, me.nick, me.face || '')));
  if (old?.startsWith('p:') && old !== me.face) await photoBox(env, 'face:' + old.slice(2)).wipe().catch((e) => console.error('face', e));
}
// 방에서 나가면 자리와 건강 앱 연결, 내 방 목록을 함께 정리합니다
async function forgetRoom(env, user, id) {
  const me = account(env, user.id); await me.unseat(id); await me.unvisit(id);
  for (const [k, v] of Object.entries(user.links || {})) if (v === id) await me.link(k, null);
}
// 아이폰 단축어가 부르는 주소. 답은 단축어 알림에 그대로 보이는 글자입니다
async function shortcut(req, env) {
  const text = (t, status = 200) => new Response(t, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  try {
    if (req.method !== 'POST') throw new Problem('단축어의 메소드를 POST로 바꿔 주세요', 405);
    const ip = req.headers.get('cf-connecting-ip') || 'local';
    if (!(await env.WRITE_LIMIT.limit({ key: 'in:' + ip })).success) throw new Problem('조금 쉬었다가 다시 시도해 주세요', 429);
    if (Number(req.headers.get('content-length') || 0) > 600000) throw new Problem('기록이 너무 많아요. 시작일을 최근 2일로 줄여 주세요', 413);
    let b; try { b = JSON.parse(await req.text()); } catch { /* 아래에서 처리 */ }
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Problem('요청 본문을 JSON으로 바꿔 주세요');
    const c = readCode(b.code); if (!c) throw new Problem('code 칸에 연결 코드를 그대로 붙여 넣어 주세요', 401);
    const me = await account(env, c.id).check(c.metric, await hash(c.code)); if (!me) throw new Problem('연결이 꺼졌거나 새 코드로 바뀌었어요. 방에서 다시 연결해 주세요', 401);
    const days = readShortcut(b, c.metric); if (!days.length) return text('아직 보탤 기록이 없어요');
    const who = { key: 'u:' + c.id, device: null, user: true, nick: me.nick }, room = env.ROOMS.get(env.ROOMS.idFromName(me.room)), before = await room.read(who);
    const r = await room.health({ days }, who, 'short'); if (!r.ok) throw new Problem(r.error, r.status);
    const v = r.data.room, more = r.data.me.mine - (before.data?.me?.mine || 0);
    return text(`${v.name}: ${more > 0 ? `${say(more, v.unit, v.word)} 보탰어요` : '새로 보탤 기록이 없어요'}. 지금 ${say(v.total, v.unit, v.word)}`);
  } catch (e) { if (e instanceof Problem) return text(e.message, e.status); console.error(e); return text('잠시 문제가 생겼어요. 조금 뒤에 다시 해 주세요', 500); }
}

/* ---------- 관리자 ---------- */
async function admin(req, url, env, parts, body, ip) {
  if (!env.ADMIN_PASSWORD) throw new Problem('관리자 비밀번호가 아직 없어요. Cloudflare에 ADMIN_PASSWORD를 Secret으로 넣어 주세요', 503);
  const m = `${req.method} ${parts.slice(2, 3).join('')}`, set = (data, c) => { const r = json(data); r.headers.append('set-cookie', c); return r; };
  if (m === 'POST in') {
    // 주소가 자주 바뀌는 IPv6는 앞 네 마디로 묶어 셉니다
    const b = await body(), who = await maskOf(env, 'try:' + (ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip)), t = await desk(env).attempt(who);
    if (!t.ok) throw new Problem('여러 번 틀려서 잠시 잠겼어요. 15분 뒤에 다시 해 주세요', 429);
    const c = typeof b.password === 'string' ? await adminIn(url, env, b.password) : null; if (!c) throw new Problem(t.left ? `비밀번호가 달라요. ${t.left}번 더 해 볼 수 있어요` : '비밀번호가 달라요. 15분 뒤에 다시 해 주세요', 401);
    await desk(env).clear(who); return set({ ok: true }, c);
  }
  if (m === 'POST out') return set({ ok: true }, adminOut(url));
  if (!(await isAdmin(req, env))) throw new Problem('관리자 로그인이 필요해요', 401);
  const q = url.searchParams, from = Math.min(1e6, Math.max(0, Number(q.get('from')) | 0));
  if (m === 'GET stats') return json(await desk(env).stats(q.get('by'), /^\d{4}-\d{2}-\d{2}$/.test(q.get('at') || '') && !Number.isNaN(Date.parse(q.get('at'))) ? q.get('at') : null));
  if (m === 'GET rooms' && parts.length === 3) return json(await desk(env).rooms((q.get('q') || '').normalize('NFC').trim().slice(0, 20), q.get('only'), from));
  const id = (parts[3] || '').toUpperCase(); if (parts[2] !== 'rooms' || parts.length !== 4 || !ID.test(id)) throw new Problem('없는 주소예요', 404);
  const room = env.ROOMS.get(env.ROOMS.idFromName(id)); let r;
  if (req.method === 'GET') r = q.get('more') ? await room.deskMore(q.get('more'), from) : await room.desk();
  else if (req.method === 'POST') {
    r = await room.deskDo(await body()); const o = r.ok && r.data.out;
    if (o) { const a = await account(env, o.id).rename(o.nick, o.face); if (a) await spread(env, o.id, a.me, a.old); } // 회원은 다른 방의 이름도 함께 바꿉니다
    if (r.ok) r.data = { ok: true };
  } else throw new Problem('없는 주소예요', 404);
  if (!r.ok) throw new Problem(r.error, r.status); return json(r.data);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), parts = url.pathname.split('/').filter(Boolean);
    try {
      if (parts[0] === 'auth') return await auth(req, url, env, async (id, me) => { if (me.face?.startsWith('p:')) await photoBox(env, 'face:' + me.face.slice(2)).wipe(); await Promise.all(me.rooms.map((r) => env.ROOMS.get(env.ROOMS.idFromName(r.id)).forget('u:' + id).catch((e) => console.error(e)))); });
      if (parts[0] === 'p') { if (req.method !== 'GET' || !/^(face|[0-9A-Z]{8})$/.test(parts[1] || '') || !/^[0-9a-f]{32}$/.test(parts[2] || '') || parts.length !== 3) return new Response(null, { status: 404 }); return await showPhoto(env, parts[1], parts[2]); }
      if (parts[0] !== 'api') {
        if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405 });
        const base = { title: 'forTime, 모두의 시간을 모아요', text: '혼자는 1분, 모이면 100시간. 목표를 정하고 링크로 불러 함께 채워요.', image: url.origin + '/og/home.png', url: url.origin + '/' };
        if (parts[0] === 'admin') return shell(req, env, { ...base, title: '관리자, forTime', private: true });
        if (parts[0] !== 'r') return shell(req, env, base);
        const id = (parts[1] || '').toUpperCase();
        const room = ID.test(id) && parts.length === 2 ? await env.ROOMS.get(env.ROOMS.idFromName(id)).card() : null;
        if (!room) return shell(req, env, { ...base, title: '방을 찾을 수 없어요', status: 404, private: true });
        const pct = room.total >= room.goal ? 100 : Math.floor((room.total / room.goal) * 100);
        // 진행률이 바뀌면 이미지 주소도 바뀌어 카카오톡에 새 그림이 나옵니다
        return shell(req, env, { title: room.name, text: cardText(room), image: `${url.origin}/og/${pct}.png`, url: `${url.origin}/r/${id}`, private: true });
      }
      if (parts[1] === 'in' && parts.length === 2) return await shortcut(req, env);
      if (parts[1] === 'find' && parts.length === 2 && req.method === 'GET') return json(await env.LOBBY.get(env.LOBBY.idFromName('main')).find(Object.fromEntries(url.searchParams)));
      if (!['rooms', 'me', 'admin', 'visit'].includes(parts[1])) throw new Problem('없는 주소예요', 404);
      const write = req.method !== 'GET';
      if (write) {
        const origin = req.headers.get('origin');
        if (origin && origin !== url.origin) throw new Problem('허용되지 않은 요청이에요', 403);
        const photo = (parts[1] === 'me' && parts[2] === 'face') || (parts[1] === 'rooms' && ['posts', 'photos'].includes(parts[3]) && parts.length === 4);
        if (Number(req.headers.get('content-length') || 0) > (photo ? RULES.photoBytes + 4096 : 4096)) throw new Problem('내용이 너무 길어요', 413);
      }
      const raw = req.headers.get('x-device') || '';
      const token = TOKEN.test(raw) ? await hash(raw) : null;
      if (write && !token) throw new Problem('새로고침한 뒤 다시 시도해 주세요');
      const ip = req.headers.get('cf-connecting-ip') || 'local';
      const body = async () => { try { const b = JSON.parse((await req.text()).slice(0, 4096)); if (b && typeof b === 'object' && !Array.isArray(b)) return b; } catch { /* 아래에서 처리 */ } throw new Problem('내용을 읽지 못했어요'); };
      if (write) {
        const creating = parts.length === 2 && parts[1] === 'rooms';
        const { success } = await (creating ? env.CREATE_LIMIT : env.WRITE_LIMIT).limit({ key: creating ? ip : parts[1] === 'visit' ? 'v:' + ip : token });
        if (!success) throw new Problem('조금 쉬었다가 다시 시도해 주세요', 429);
      }
      if (parts[1] === 'admin') return await admin(req, url, env, parts, body, ip);
      if (parts[1] === 'visit') {
        if (!write || parts.length !== 2) throw new Problem('없는 주소예요', 404);
        const ua = req.headers.get('user-agent') || '', b = await body(), land = /^[A-Z]{2}$/.test(req.cf?.country || '') ? req.cf.country : 'XX';
        if (!isBot(ua) && !(await isAdmin(req, env))) await desk(env).visit(await maskOf(env, 'visit:' + token), land, deviceOf(ua, b.pad === true));
        return json({ ok: true });
      }
      const user = await whoIs(req, env);
      const member = user?.ready ? user : null;
      if (parts[1] === 'me') {
        const show = (u) => json({ login: loginReady(env), ways: ways(env), ...(env.NOINDEX === '1' ? { missing: missing(env) } : {}), contact: env.CONTACT || '', user: u && { nick: u.nick, face: u.face || '', ready: u.ready, via: u.via || 'kakao', links: u.links, rooms: u.rooms } });
        if (req.method === 'GET' && parts.length === 2) return show(user);
        if (req.method !== 'POST') throw new Problem('없는 주소예요', 404);
        if (parts[2] === 'out') { const r = json({ ok: true }); r.headers.append('set-cookie', signOut(url)); return r; }
        if (!user) throw new Problem('다시 로그인해 주세요', 401);
        if (parts[2] === 'leave') { const b = await leave(url, env, user), r = json({ to: b.to }); r.headers.append('set-cookie', b.set); return r; }
        if (parts[2] === 'face' && parts.length === 3) {
          if (!user.ready) throw new Problem('먼저 가입을 마쳐 주세요', 403);
          const data = cleanPhoto(await req.arrayBuffer()), id = photoId(); if (data.length > 60000) throw new Problem('대표 사진은 더 작아야 해요', 413);
          await photoBox(env, 'face:' + id).put(id, data); const r = await account(env, user.id).face('p:' + id); await spread(env, user.id, r.me, r.old); return show(r.me);
        }
        if (parts.length !== 2) throw new Problem('없는 주소예요', 404);
        const done = await account(env, user.id).setup(await body()); if (!done.ok) throw new Problem(done.error, done.status);
        await spread(env, user.id, done.data, user.face);
        return show(done.data);
      }
      const who = member ? { key: 'u:' + member.id, device: token, user: true, nick: member.nick, face: member.face || '' } : token ? { key: token, device: token, user: false, limit: loginReady(env) } : null;
      if (parts.length === 2 && req.method === 'POST') {
        const b = await body();
        if (b.pub && !member) throw new Problem('가입하면 같이할래요에 올릴 수 있어요', 401);
        if (b.pub && (member.pubs || []).filter((p) => p.endDay >= dayOf(Date.now())).length >= RULES.publicRooms) throw new Problem(FULL, 409);
        for (let i = 0; i < 5; i++) {
          const id = newId();
          const r = await env.ROOMS.get(env.ROOMS.idFromName(id)).create(id, b, who);
          if (!r.ok) throw new Problem(r.error, r.status);
          if (r.data) { if (member) { await account(env, member.id).visit(id, b.name.trim()); if (b.pub) await account(env, member.id).seat(id, r.data.endDay, dayOf(Date.now())); } return json({ id }, 201); }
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
      if (m === 'GET 3') { r = await room.read(who); if (r.ok && member && r.data.me) await account(env, member.id).visit(id, r.data.room.name); if (r.ok && member?.pubs?.some((p) => p.id === id) && (!r.data.me || r.data.room.phase !== 'open')) await account(env, member.id).unseat(id); }
      else if (m === 'POST 4 records') { r = await room.add(await body(), who); if (r.ok && member) await account(env, member.id).visit(id, r.data.room.name); }
      else if (m === 'POST 4 timer') {
        const b = await body(), me = member && account(env, member.id);
        if (b.cmd === 'start' && me) { const old = await me.run(null); if (old && old !== id) await env.ROOMS.get(env.ROOMS.idFromName(old)).timer({ cmd: 'stop' }, { ...who, device: null }); } // 같은 시간이 두 방에 겹치지 않게 합니다
        r = await room.timer(b, who); if (r.ok && b.cmd === 'start' && me) { await me.run(id); await me.visit(id, r.data.room.name); }
      }
      else if (m === 'GET 5 log') r = await room.log(who, Number(parts[4]) || 0);
      else if (m === 'DELETE 5 records') r = await room.remove(decodeURIComponent(parts[4]), who);
      else if (m === 'POST 6 records cheer') r = await room.cheer(decodeURIComponent(parts[4]), who);
      else if (m === 'POST 4 join') {
        if (!member) throw new Problem('가입하면 함께할 수 있어요', 401);
        const v = await room.card(), me = account(env, member.id); if (!v) throw new Problem('방을 찾을 수 없어요', 404);
        const had = member.pubs?.some((p) => p.id === id);
        if (!(await me.seat(id, v.endDay, dayOf(Date.now())))) throw new Problem(FULL, 409);
        r = await room.join(who, member.nick);
        if (r.ok) await me.visit(id, v.name); else if (!had) await me.unseat(id);
      }
      else if (m === 'POST 4 exit') { r = await room.exit(who); if (r.ok && member) await forgetRoom(env, member, id); }
      else if (m === 'GET 4 crew') r = await room.crew(who, (url.searchParams.get('q') || '').slice(0, 10));
      else if (m === 'POST 4 kick') {
        r = await room.kick(who, (await body()).member);
        if (r.ok) { const { out, ...rest } = r.data; if (out) { const other = await account(env, out).get(); if (other) await forgetRoom(env, { id: out, ...other }, id); } r.data = rest; }
      }
      else if (m === 'POST 4 recruit') { r = await room.recruit(who, await body()); if (r.ok) { if (r.data.room.pub) await account(env, member.id).seat(id, r.data.room.endDay, dayOf(Date.now())); else await account(env, member.id).unseat(id); } }
      else if (m === 'POST 4 about') { r = await room.describe(who, await body()); }
      else if (m === 'POST 4 photos') { if (!member) throw new Problem('가입하면 사진을 올릴 수 있어요', 401); r = await room.addPhoto(who, cleanPhoto(await req.arrayBuffer())); }
      else if (m === 'GET 4 posts') r = await room.posts(who, Number(url.searchParams.get('before')) || null);
      else if (m === 'POST 4 posts') {
        if (!member) throw new Problem('가입하면 글을 쓸 수 있어요', 401);
        let f; try { f = await req.formData(); } catch { throw new Problem('내용을 읽지 못했어요'); }
        const photo = f.get('photo'); r = await room.post(who, String(f.get('text') || ''), photo && typeof photo !== 'string' ? cleanPhoto(await photo.arrayBuffer()) : null); if (r.ok) await account(env, member.id).visit(id, r.data.room.name);
      }
      else if (m === 'DELETE 5 posts') r = await room.unpost(who, Number(parts[4]) || 0);
      else if (m === 'POST 6 posts report') { if (!member) throw new Problem('가입하면 신고할 수 있어요', 401); r = await room.flag(who, Number(parts[4]) || 0); }
      else if (m === 'POST 4 report') { if (!member) throw new Problem('가입하면 신고할 수 있어요', 401); r = await room.report(who); }
      else if (m === 'POST 4 shortcut') {
        if (!member) throw new Problem('가입하면 연결할 수 있어요', 401);
        const v = await room.card(), me = account(env, member.id); if (!v) throw new Problem('방을 찾을 수 없어요', 404);
        if (!SHORTCUT.includes(v.metric)) throw new Problem('이 방은 단축어로 연결할 수 없어요');
        r = await room.link(true, who, member.nick);
        if (r.ok) {
          const old = await me.link(v.metric, id), code = newCode(member.id, v.metric); await me.code(v.metric, await hash(code)); await me.visit(id, v.name);
          if (old && old !== id) await env.ROOMS.get(env.ROOMS.idFromName(old)).link(false, { ...who, device: null });
          r.data = { ...r.data, code };
        }
      }
      else if (m === 'POST 4 link' || m === 'POST 4 health') {
        if (!member) throw new Problem('가입하면 건강 앱을 연결할 수 있어요', 401);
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
      if (r.status === 404 && m === 'GET 3' && member?.rooms.some((x) => x.id === id)) await forgetRoom(env, member, id); // 지워진 방은 내 방 목록에서도 뺍니다
      if (!r.ok) throw new Problem(r.error, r.status);
      return json(r.data);
    } catch (e) {
      if (e instanceof Problem) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: '잠시 문제가 생겼어요. 다시 시도해 주세요' }, 500);
    }
  },
};
