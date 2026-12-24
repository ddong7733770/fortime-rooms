import { DurableObject } from 'cloudflare:workers';
import { Problem, RULES } from './rules.js';

// 사진 보관함. 방마다 하나, 프로필 사진은 사진마다 하나씩 따로 둡니다. 주소의 32자리 무작위 값을 아는 사람만 볼 수 있습니다
export class Photos extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.sql = ctx.storage.sql; this.sql.exec('CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, data BLOB NOT NULL)'); }
  async put(id, data) { this.sql.exec('INSERT OR REPLACE INTO photos (id, data) VALUES (?, ?)', id, data); }
  async get(id) { return this.sql.exec('SELECT data FROM photos WHERE id = ?', id).toArray()[0]?.data || null; }
  async drop(ids) { for (const id of ids) this.sql.exec('DELETE FROM photos WHERE id = ?', id); }
  async wipe() { this.sql.exec('DELETE FROM photos'); }
}
export const photoBox = (env, scope) => env.PHOTOS.get(env.PHOTOS.idFromName(scope));
export const photoId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, '0')).join('');

// JPEG만 받고, 촬영 위치 같은 숨은 정보(EXIF 등)를 떼어 냅니다
export function cleanPhoto(buf) {
  const b = new Uint8Array(buf), bad = () => new Problem('사진을 읽지 못했어요. 다른 사진을 골라 주세요');
  if (b.length >= RULES.photoBytes) throw new Problem('사진은 500KB보다 작아야 해요', 413);
  if (b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8) throw bad();
  const keep = [b.subarray(0, 2)]; let i = 2, size = false;
  while (i < b.length) {
    if (b[i] !== 0xff) throw bad();
    const m = b[i + 1]; if (m === 0xff) { i++; continue; }
    if (m === 0xda) { keep.push(b.subarray(i)); if (!size) throw bad(); break; }
    const len = (b[i + 2] << 8) | b[i + 3]; if (len < 2 || i + 2 + len > b.length) throw bad();
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { const h = (b[i + 5] << 8) | b[i + 6], w = (b[i + 7] << 8) | b[i + 8]; if (!w || !h || w > 2000 || h > 2000) throw bad(); size = true; }
    if (!((m >= 0xe1 && m <= 0xef) || m === 0xfe)) keep.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  const out = new Uint8Array(keep.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of keep) { out.set(x, at); at += x.length; } return out;
}
export async function showPhoto(env, scope, id) {
  const box = photoBox(env, scope === 'face' ? 'face:' + id : 'room:' + scope), data = await box.get(id);
  if (!data) return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
  return new Response(data, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=604800, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'x-robots-tag': 'noindex' } });
}
