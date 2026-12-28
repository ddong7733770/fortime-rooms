import { DurableObject } from 'cloudflare:workers';
import { DAY, dayOf } from './rules.js';

export const DEVICES = ['iphone', 'ipad', 'android', 'tablet', 'windows', 'mac', 'other'];
const BY = ['day', 'week', 'month', 'year', 'all'];
const TRY = 5, REST = 15 * 60000, FLOOD = 100; // 한 곳에서 5번, 전체에서 100번 틀리면 15분 쉽니다

// 날짜가 들어가는 기간의 이름. 주는 월요일에 시작합니다
const monday = (day) => new Date(Date.parse(day) - ((new Date(day).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
export const span = (by, day) => (by === 'day' ? day : by === 'week' ? 'w' + monday(day) : by === 'month' ? day.slice(0, 7) : by === 'year' ? day.slice(0, 4) : 'all');
const move = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
const first = (by, day) => (by === 'week' ? monday(day) : by === 'month' ? day.slice(0, 7) + '-01' : by === 'year' ? day.slice(0, 4) + '-01-01' : day);
const step = (by, day, n) => { if (by === 'day') return move(day, n); if (by === 'week') return move(day, n * 7); const d = new Date(day); if (by === 'month') d.setUTCMonth(d.getUTCMonth() + n); else d.setUTCFullYear(d.getUTCFullYear() + n); return d.toISOString().slice(0, 10); };

export function deviceOf(ua, pad) {
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && pad)) return 'ipad';
  if (/iPhone|iPod/.test(ua)) return 'iphone';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'android' : 'tablet';
  return /Windows/.test(ua) ? 'windows' : /Macintosh/.test(ua) ? 'mac' : 'other';
}
export const isBot = (ua) => !ua || /bot|crawl|spider|slurp|headless|lighthouse|scrap|preview|externalhit/i.test(ua);

// 관리자가 보는 곳. 방문 숫자, 방 목록, 비밀번호를 틀린 횟수를 둡니다
export class Desk extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS seen (span TEXT NOT NULL, who TEXT NOT NULL, PRIMARY KEY (span, who)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS people (span TEXT NOT NULL, country TEXT NOT NULL, device TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (span, country, device)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS visits (day TEXT NOT NULL, country TEXT NOT NULL, device TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, country, device)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, name TEXT NOT NULL, host TEXT NOT NULL, topic TEXT NOT NULL, pub INTEGER NOT NULL, people INTEGER NOT NULL, posts INTEGER NOT NULL, flags INTEGER NOT NULL, closed INTEGER NOT NULL, made INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS rooms_made ON rooms (made DESC);
      CREATE TABLE IF NOT EXISTS misses (who TEXT NOT NULL, at INTEGER NOT NULL);`);
  }
  now() { return Date.now() + Number(this.env.TEST_SHIFT_MS || 0); }
  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0]; }

  /* ---------- 방문 ----------
   * 기기마다 기간별로 한 번만 셉니다. 기기 값은 되돌릴 수 없게 바꾼 것이고, 기간이 끝나면 지웁니다 */
  async visit(who, country, device) {
    const day = dayOf(this.now());
    this.sql.exec('INSERT INTO visits VALUES (?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1', day, country, device);
    for (const by of BY) {
      const k = span(by, day); if (!this.sql.exec('INSERT OR IGNORE INTO seen VALUES (?, ?)', k, who).rowsWritten) { if (by === 'day') return; continue; }
      this.sql.exec('INSERT INTO people VALUES (?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1', k, country, device);
    }
    if (this.swept !== day) { this.swept = day; const live = BY.map((by) => span(by, day)); this.sql.exec(`DELETE FROM seen WHERE span NOT IN (${live.map(() => '?').join()})`, ...live); }
  }
  async stats(by, at) {
    if (!BY.includes(by)) by = 'day';
    const today = dayOf(this.now()), from0 = this.one('SELECT MIN(day) AS d FROM visits').d;
    let day = first(by, at && at <= today ? at : today); if (by === 'all') day = today;
    const range = (d) => (by === 'all' ? ['0', '9'] : [d, step(by, d, 1)]);
    const people = (d) => this.one('SELECT COALESCE(SUM(n), 0) AS n FROM people WHERE span = ?', span(by, d)).n, visits = (d) => this.one('SELECT COALESCE(SUM(n), 0) AS n FROM visits WHERE day >= ? AND day < ?', ...range(d)).n;
    const both = (col) => { // 같은 기준으로 사람과 방문을 함께 셉니다
      const m = new Map(); for (const r of this.sql.exec(`SELECT ${col} AS k, SUM(n) AS n FROM people WHERE span = ? GROUP BY ${col}`, span(by, day))) m.set(r.k, { k: r.k, people: r.n, visits: 0 });
      for (const r of this.sql.exec(`SELECT ${col} AS k, SUM(n) AS n FROM visits WHERE day >= ? AND day < ? GROUP BY ${col}`, ...range(day))) { const v = m.get(r.k) || { k: r.k, people: 0 }; v.visits = r.n; m.set(r.k, v); }
      return [...m.values()].sort((a, b) => b.people - a.people || b.visits - a.visits);
    };
    const count = { day: 14, week: 12, month: 12, year: 5, all: 0 }[by], line = [];
    for (let i = count - 1; i >= 0; i--) { const d = step(by, day, -i); line.push({ day: d, people: people(d), visits: visits(d) }); }
    const prev = by === 'all' ? null : step(by, day, -1), next = by === 'all' ? null : step(by, day, 1);
    return { by, day, since: from0, people: people(day), visits: visits(day), before: prev && from0 && prev >= first(by, from0) ? people(prev) : null, prev: prev && from0 && prev >= first(by, from0) ? prev : null, next: next && next <= today ? next : null, line, countries: both('country'), devices: both('device') };
  }

  /* ---------- 방 목록 ---------- */
  async note(id, rev, r) {
    this.sql.exec(`INSERT INTO rooms VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET rev = excluded.rev, name = excluded.name, host = excluded.host, topic = excluded.topic, pub = excluded.pub, people = excluded.people, posts = excluded.posts, flags = excluded.flags, closed = excluded.closed WHERE excluded.rev > rooms.rev`,
      id, rev, r.name, r.host, r.topic, r.pub ? 1 : 0, r.people, r.posts, r.flags, r.closed ? 1 : 0, r.made);
  }
  async drop(id) { this.sql.exec('DELETE FROM rooms WHERE id = ?', id); }
  async rooms(q, only, from) {
    const where = ['1 = 1'], args = [], like = q && `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    if (like) { where.push("(name LIKE ? ESCAPE '\\' OR host LIKE ? ESCAPE '\\' OR id = ?)"); args.push(like, like, q.toUpperCase()); }
    if (only === 'flag') where.push('flags > 0'); if (only === 'post') where.push('posts > 0');
    const w = ' FROM rooms WHERE ' + where.join(' AND '), rows = this.sql.exec(`SELECT id, name, host, topic, pub, people, posts, flags, closed, made${w} ORDER BY ${only === 'flag' ? 'flags DESC, ' : ''}made DESC, id LIMIT 31 OFFSET ?`, ...args, from).toArray();
    return { count: this.one('SELECT COUNT(*) AS n' + w, ...args).n, flagged: this.one('SELECT COUNT(*) AS n FROM rooms WHERE flags > 0').n, more: rows.length > 30, rooms: rows.slice(0, 30) };
  }

  /* ---------- 비밀번호 시도 ----------
   * 맞는지 보기 전에 먼저 한 번으로 셉니다. 한꺼번에 여러 번 보내도 정해진 횟수를 넘지 못합니다 */
  async attempt(who) {
    const now = this.now(); this.sql.exec('DELETE FROM misses WHERE at < ?', now - REST);
    const s = this.one('SELECT COUNT(*) AS n, COALESCE(SUM(who = ?), 0) AS mine FROM misses', who);
    if (s.mine >= TRY || s.n >= FLOOD) return { ok: false };
    this.sql.exec('INSERT INTO misses VALUES (?, ?)', who, now); return { ok: true, left: TRY - 1 - s.mine };
  }
  async clear(who) { this.sql.exec('DELETE FROM misses WHERE who = ?', who); }
}
export const desk = (env) => env.DESK.get(env.DESK.idFromName('main'));
