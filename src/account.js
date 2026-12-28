import { DurableObject } from 'cloudflare:workers';
import { FACES, Problem, RULES, cleanText } from './rules.js';

const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((n) => n.toString(16).padStart(2, '0')).join('');
async function sign(key, text) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(text)));
}
function same(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

// 로그인 표시에 서명할 비밀값. 처음 한 번 무작위로 만들고 밖으로 내보내지 않습니다
export class Keys extends DurableObject {
  async get() {
    let v = await this.ctx.storage.get('v1');
    if (!v) { v = { session: hex(crypto.getRandomValues(new Uint8Array(32))), person: hex(crypto.getRandomValues(new Uint8Array(32))) }; await this.ctx.storage.put('v1', v); }
    return v;
  }
}
let cached;
const keys = async (env) => (cached ||= await env.KEYS.get(env.KEYS.idFromName('main')).get());

// 회원 한 사람. 회원번호는 저장하지 않고, 되돌릴 수 없게 바꾼 값으로만 구분합니다
export class Account extends DurableObject {
  async load() { return (await this.ctx.storage.get('me')) || null; }
  save(me) { return this.ctx.storage.put('me', me); }
  async get() { return this.load(); }
  async enter(nick, via) {
    const me = await this.load(); if (me) return me;
    const v = { nick: [...(nick || '')].slice(0, RULES.nickMax).join(''), ready: false, via, face: '', links: {}, rooms: [], at: Date.now() };
    await this.save(v); return v;
  }
  async setup(body) {
    try {
      const me = await this.load(); if (!me) throw new Problem('다시 로그인해 주세요', 401);
      const nick = cleanText(body.nick, RULES.nickMax, '닉네임');
      if (!me.ready && body.adult !== true) throw new Problem('만 14세 이상만 가입할 수 있어요');
      if (body.face !== undefined) { if (body.face !== '' && !FACES.includes(body.face)) throw new Problem('이모티콘을 다시 골라 주세요'); me.face = body.face && 'e:' + body.face; }
      Object.assign(me, { nick, ready: true }); await this.save(me); return { ok: true, data: me };
    } catch (e) { if (e instanceof Problem) return { ok: false, status: e.status, error: e.message }; throw e; }
  }
  async rename(nick, face) { const me = await this.load(); if (!me) return null; const old = me.face || ''; if (nick) me.nick = nick; if (face !== undefined) me.face = face; await this.save(me); return { old, me }; }
  async face(v) { const me = await this.load(); if (!me) return null; const old = me.face || ''; me.face = v; await this.save(me); return { old, me }; }
  async visit(id, name) {
    const me = await this.load(); if (!me || (me.rooms[0]?.id === id && me.rooms[0].name === name)) return;
    me.rooms = [{ id, name }, ...me.rooms.filter((r) => r.id !== id)].slice(0, 100); await this.save(me);
  }
  // 같은 움직임이 여러 방에 겹쳐 더해지지 않도록 종류마다 방 하나만 연결합니다
  async link(metric, id) { const me = await this.load(); if (!me) return null; const old = me.links[metric] || null; if (id) me.links[metric] = id; else { delete me.links[metric]; if (me.codes) delete me.codes[metric]; } await this.save(me); return old; }
  // 동시에 참여하는 '같이할래요' 방 수를 셉니다. 마감이 지난 방은 빼고 셉니다
  async seat(id, endDay, today) {
    const me = await this.load(); if (!me) return false;
    const now = (me.pubs || []).filter((p) => p.endDay >= today && p.id !== id); if (now.length >= RULES.publicRooms) return false;
    me.pubs = [...now, { id, endDay }]; await this.save(me); return true;
  }
  async unvisit(id) { const me = await this.load(); if (!me) return; me.rooms = me.rooms.filter((r) => r.id !== id); await this.save(me); }
  async unseat(id) { const me = await this.load(); if (!me?.pubs?.some((p) => p.id === id)) return; me.pubs = me.pubs.filter((p) => p.id !== id); await this.save(me); }
  async code(metric, hashed) { const me = await this.load(); if (!me) return; me.codes = { ...me.codes, [metric]: hashed }; await this.save(me); }
  async check(metric, hashed) { const me = await this.load(); return me?.ready && me.links[metric] && me.codes?.[metric] && same(me.codes[metric], hashed) ? { nick: me.nick, room: me.links[metric] } : null; }
  // 지금 타이머를 켠 방. 바꾸면서 전에 켠 방을 돌려줍니다
  async run(id) { const me = await this.load(); if (!me) return null; const old = me.run || null; me.run = id; await this.save(me); return old; }
  async wipe() { const me = await this.load(); await this.ctx.storage.deleteAll(); return me; }
}

/* ---------- 쿠키 ---------- */
const LIFE = 60 * 86400;
const cookies = (req) => Object.fromEntries((req.headers.get('cookie') || '').split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const cookie = (url, name, value, age, path = '/') => `${name}=${value}; Path=${path}; Max-Age=${age}; HttpOnly; SameSite=Lax${url.protocol === 'https:' ? '; Secure' : ''}`;
async function seal(env, data, age) { const p = btoa(JSON.stringify({ ...data, x: Math.floor(Date.now() / 1000) + age })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); return `${p}.${await sign((await keys(env)).session, p)}`; }
async function open(env, v) {
  const [p, s] = (v || '').split('.'); if (!p || !s || !same(s, await sign((await keys(env)).session, p))) return null;
  try { const d = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))); return d.x > Date.now() / 1000 ? d : null; } catch { return null; }
}
// 단축어 전용 코드. 정해진 방에 보태는 일만 할 수 있고, 원래 값은 저장하지 않습니다
const CODE = /^ft([A-Za-z0-9_-]{43})([wsf])([A-Za-z0-9_-]{22})$/, LETTER = { w: 'walk', s: 'steps', f: 'floors' };
const b64 = (b) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const newCode = (id, metric) => `ft${b64(Uint8Array.from(id.match(/../g), (x) => parseInt(x, 16)))}${metric[0]}${b64(crypto.getRandomValues(new Uint8Array(16)))}`;
export function readCode(t) {
  const m = typeof t === 'string' && t.trim().match(CODE); if (!m) return null;
  try { return { id: hex(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))), metric: LETTER[m[2]], code: m[0] }; } catch { return null; }
}
export const account = (env, id) => env.ACCOUNTS.get(env.ACCOUNTS.idFromName(id));
/* ---------- 가입 방법 세 가지 ----------
 * 키 두 개가 모두 들어 있는 방법만 화면에 나옵니다. 회원번호는 되돌릴 수 없는 값으로 바꿔서만 씁니다 */
const T = (env, path, real) => (env.TEST_KAKAO ? env.TEST_KAKAO + path : real);
const post = (url, body, headers = {}) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8', ...headers }, body: new URLSearchParams(body) });
const WAYS = {
  google: {
    keys: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'], ask: (env) => T(env, '/g/auth', 'https://accounts.google.com/o/oauth2/v2/auth'), more: { scope: 'openid profile' }, token: (env) => T(env, '/g/token', 'https://oauth2.googleapis.com/token'),
    // 구글 서버에서 직접 받은 표이므로 받는 곳과 발급자, 기한을 확인하고 씁니다
    async who(env, t) { const p = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))); if (p.aud !== env.GOOGLE_CLIENT_ID || !['https://accounts.google.com', 'accounts.google.com'].includes(p.iss) || !(p.exp > Date.now() / 1000) || !p.sub) return null; return { id: p.sub, nick: p.given_name || p.name }; },
    off: (env, t) => post(T(env, '/g/revoke', 'https://oauth2.googleapis.com/revoke'), { token: t.access_token }),
  },
  kakao: {
    keys: ['KAKAO_REST_KEY', 'KAKAO_CLIENT_SECRET'], ask: (env) => T(env, '/oauth/authorize', 'https://kauth.kakao.com/oauth/authorize'), more: {}, token: (env) => T(env, '/oauth/token', 'https://kauth.kakao.com/oauth/token'),
    async who(env, t) { const r = await fetch(T(env, '/v2/user/me', 'https://kapi.kakao.com/v2/user/me'), { headers: { authorization: `Bearer ${t.access_token}` } }), u = await r.json().catch(() => ({})); if (!r.ok || !u.id) { console.error('kakao user', r.status, u.code); return null; } return { id: u.id, nick: u.kakao_account?.profile?.nickname || u.properties?.nickname }; },
    off: (env, t) => fetch(T(env, '/v1/user/unlink', 'https://kapi.kakao.com/v1/user/unlink'), { method: 'POST', headers: { authorization: `Bearer ${t.access_token}` } }),
  },
  naver: {
    keys: ['NAVER_CLIENT_ID', 'NAVER_CLIENT_SECRET'], ask: (env) => T(env, '/n/authorize', 'https://nid.naver.com/oauth2.0/authorize'), more: {}, token: (env) => T(env, '/n/token', 'https://nid.naver.com/oauth2.0/token'),
    async who(env, t) { const r = await fetch(T(env, '/n/me', 'https://openapi.naver.com/v1/nid/me'), { headers: { authorization: `Bearer ${t.access_token}` } }), u = await r.json().catch(() => ({})); if (!r.ok || !u.response?.id) { console.error('naver user', r.status, u.resultcode); return null; } return { id: u.response.id, nick: u.response.nickname }; },
    off: (env, t) => post(T(env, '/n/token', 'https://nid.naver.com/oauth2.0/token'), { grant_type: 'delete', client_id: env.NAVER_CLIENT_ID, client_secret: env.NAVER_CLIENT_SECRET, access_token: t.access_token }),
  },
};
export const ways = (env) => Object.keys(WAYS).filter((w) => WAYS[w].keys.every((k) => env[k]));
export const missing = (env) => Object.values(WAYS).flatMap((w) => w.keys).filter((k) => !env[k]);
export const loginReady = (env) => ways(env).length > 0;
export async function whoIs(req, env) {
  const c = cookies(req).ft; if (!c || !loginReady(env)) return null;
  const d = await open(env, c); if (!d || d.k !== 'in') return null;
  const me = await account(env, d.id).get(); return me ? { id: d.id, ...me } : null;
}
/* ---------- 관리자 ----------
 * 비밀번호는 코드에 두지 않고 Cloudflare Secret(ADMIN_PASSWORD)에서 읽습니다. 비밀번호를 바꾸면 이미 들어온 곳도 모두 나가집니다 */
const mark = async (env, text) => sign((await keys(env)).person, 'admin:' + text);
export const maskOf = async (env, text) => (await sign((await keys(env)).person, text)).slice(0, 32);
export async function isAdmin(req, env) {
  const c = cookies(req).ft_ad; if (!c || !env.ADMIN_PASSWORD) return false;
  const d = await open(env, c); return Boolean(d && d.k === 'ad' && same(d.p, await mark(env, env.ADMIN_PASSWORD)));
}
const strict = (c) => c.replace('SameSite=Lax', 'SameSite=Strict');
export async function adminIn(url, env, password) {
  const p = await mark(env, env.ADMIN_PASSWORD); if (!same(p, await mark(env, String(password)))) return null;
  return strict(cookie(url, 'ft_ad', await seal(env, { k: 'ad', p }, 12 * 3600), 12 * 3600));
}
export const adminOut = (url) => strict(cookie(url, 'ft_ad', '', 0));
export const signOut = (url) => cookie(url, 'ft', '', 0);

/* ---------- 로그인 ---------- */
const safeNext = (v) => (typeof v === 'string' && /^\/(r\/[0-9A-Z]{8}|me|new|find)?$/.test(v) ? v : '/');
const back = (url, way) => `${url.origin}/auth/${way}/callback`;
async function begin(url, env, way, data) {
  const state = hex(crypto.getRandomValues(new Uint8Array(16))), w = WAYS[way], to = new URL(w.ask(env));
  to.search = new URLSearchParams({ response_type: 'code', client_id: env[w.keys[0]], redirect_uri: back(url, way), state, ...w.more });
  return { to: to.href, set: cookie(url, 'ft_go', await seal(env, { k: 'go', way, state, ...data }, 600), 600, '/auth') };
}
export async function leave(url, env, user) { return begin(url, env, WAYS[user.via] ? user.via : 'kakao', { next: '/', leave: user.id }); }
const go = (to, ...set) => { const h = new Headers({ location: to, 'cache-control': 'no-store' }); set.forEach((c) => h.append('set-cookie', c)); return new Response(null, { status: 302, headers: h }); };

export async function auth(req, url, env, onLeave) {
  if (req.method !== 'GET') return new Response(null, { status: 405 });
  const [, , way, step, extra] = url.pathname.split('/'), w = Object.hasOwn(WAYS, way) ? WAYS[way] : null;
  if (!w || extra !== undefined || (step !== undefined && step !== 'callback')) return go('/');
  if (!ways(env).includes(way)) return go('/?m=off');
  if (!step) { const b = await begin(url, env, way, { next: safeNext(url.searchParams.get('next')) }); return go(b.to, b.set); }
  const clear = cookie(url, 'ft_go', '', 0, '/auth'), trip = await open(env, cookies(req).ft_go);
  const code = url.searchParams.get('code'), state = url.searchParams.get('state') || '';
  if (!trip || trip.k !== 'go' || trip.way !== way || !same(trip.state, state)) return go('/?m=again', clear);
  if (!code) return go(trip.next + '?m=cancel', clear);
  try {
    const t = await post(w.token(env), { grant_type: 'authorization_code', client_id: env[w.keys[0]], client_secret: env[w.keys[1]], redirect_uri: back(url, way), code, ...(way === 'naver' ? { state } : {}) });
    const token = await t.json().catch(() => ({}));
    if (!t.ok || !token.access_token) { console.error(way, 'token', t.status, token.error, token.error_code); return go(trip.next + '?m=fail', clear); }
    const user = await w.who(env, token); if (!user) return go(trip.next + '?m=fail', clear);
    const id = await sign((await keys(env)).person, `${way}:${user.id}`);
    if (trip.leave) {
      if (trip.leave !== id) return go('/me?m=other', clear);
      const r = await w.off(env, token); if (!r.ok) console.error(way, 'unlink', r.status);
      const me = await account(env, id).wipe(); if (me) await onLeave(id, me);
      return go('/?m=bye', clear, signOut(url));
    }
    const me = await account(env, id).enter(user.nick, way);
    return go(me.ready ? trip.next : `/welcome?next=${encodeURIComponent(trip.next)}`, clear, cookie(url, 'ft', await seal(env, { k: 'in', id }, LIFE), LIFE));
  } catch (e) { console.error(e); return go(trip.next + '?m=fail', clear); }
}
