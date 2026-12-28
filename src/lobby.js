import { DurableObject } from 'cloudflare:workers';
import { TOPICS, dayOf } from './rules.js';

// '같이할래요' 목록. 방마다 찾는 데 필요한 것만 둡니다. 참여자 이름과 기록은 여기 오지 않습니다
export class Lobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, open INTEGER NOT NULL, name TEXT NOT NULL, topic TEXT NOT NULL, intro TEXT NOT NULL, cap INTEGER NOT NULL, people INTEGER NOT NULL, pct INTEGER NOT NULL, endDay TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS rooms_open ON rooms (open, endDay);`);
  }
  async put(id, rev, r) { // 늦게 도착한 옛 소식은 버립니다
    this.sql.exec(`INSERT INTO rooms (id, rev, open, name, topic, intro, cap, people, pct, endDay) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET rev = excluded.rev, open = excluded.open, name = excluded.name, topic = excluded.topic, intro = excluded.intro, cap = excluded.cap, people = excluded.people, pct = excluded.pct, endDay = excluded.endDay WHERE excluded.rev > rooms.rev`,
      id, rev, r.open ? 1 : 0, r.name, r.topic, r.intro, r.cap, r.people, r.pct, r.endDay);
  }
  async drop(id) { this.sql.exec('DELETE FROM rooms WHERE id = ?', id); }
  async find(f) {
    const today = dayOf(Date.now() + Number(this.env.TEST_SHIFT_MS || 0));
    this.sql.exec('DELETE FROM rooms WHERE endDay < ?', today);
    const where = ['open = 1', 'people < cap'], args = [];
    const q = (typeof f.q === 'string' ? f.q : '').normalize('NFC').trim().slice(0, 20).replace(/[\\%_]/g, '\\$&');
    if (q) { where.push("(name LIKE ? ESCAPE '\\' OR topic LIKE ? ESCAPE '\\')"); args.push(`%${q}%`, `%${q}%`); }
    if (TOPICS.includes(f.topic)) { where.push('topic = ?'); args.push(f.topic); }
    const range = { few: [1, 3], some: [4, 9], many: [10, 1000] }[f.left]; if (range) { where.push('cap - people BETWEEN ? AND ?'); args.push(...range); }
    const order = { seats: 'cap - people DESC, endDay', near: 'pct DESC, endDay' }[f.sort] || 'endDay, pct DESC';
    const from = ` FROM rooms WHERE ${where.join(' AND ')}`;
    return { count: this.sql.exec('SELECT COUNT(*) AS n' + from, ...args).one().n, today, rooms: this.sql.exec(`SELECT id, name, topic, intro, cap, people, pct, endDay${from} ORDER BY ${order}, id LIMIT 60`, ...args).toArray() };
  }
}
