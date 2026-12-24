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

// 회원 한 사람. 카카오 회원번호는 저장하지 않고, 되돌릴 수 없게 바꾼 값으로만 구분합니다
export class Account extends DurableObject {
  async load() { return (await this.ctx.storage.get('me')) || null; }
  save(me) { return this.ctx.storage.put('me', me); }
  async get() { return this.load(); }
  async enter(nick) {
    const me = await this.load(); if (me) return me;
    const v = { nick: [...(nick || '')].slice(0, RULES.nickMax).join(''), ready: false, face: '', links: {}, rooms: [], at: Date.now() };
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
export const loginReady = (env) => Boolean(env.KAKAO_REST_KEY && env.KAKAO_CLIENT_SECRET);
export async function whoIs(req, env) {
  const c = cookies(req).ft; if (!c || !loginReady(env)) return null;
  const d = await open(env, c); if (!d || d.k !== 'in') return null;
  const me = await account(env, d.id).get(); return me ? { id: d.id, ...me } : null;
}
export const signOut = (url) => cookie(url, 'ft', '', 0);

/* ---------- 카카오 로그인 ---------- */
const AUTH = (env) => env.TEST_KAKAO || 'https://kauth.kakao.com';
const API = (env) => env.TEST_KAKAO || 'https://kapi.kakao.com';
const safeNext = (v) => (typeof v === 'string' && /^\/(r\/[0-9A-Z]{8}|me|new|find)?$/.test(v) ? v : '/');
const back = (url) => `${url.origin}/auth/kakao/callback`;
async function begin(url, env, data) {
  const state = hex(crypto.getRandomValues(new Uint8Array(16)));
  const to = new URL('/oauth/authorize', AUTH(env));
  to.search = new URLSearchParams({ response_type: 'code', client_id: env.KAKAO_REST_KEY, redirect_uri: back(url), state });
  return { to: to.href, set: cookie(url, 'ft_go', await seal(env, { k: 'go', state, ...data }, 600), 600, '/auth') };
}
export async function leave(url, env, user) { return begin(url, env, { next: '/', leave: user.id }); }
const go = (to, ...set) => { const h = new Headers({ location: to, 'cache-control': 'no-store' }); set.forEach((c) => h.append('set-cookie', c)); return new Response(null, { status: 302, headers: h }); };

export async function auth(req, url, env, onLeave) {
  if (req.method !== 'GET') return new Response(null, { status: 405 });
  if (!loginReady(env)) return go('/?m=off');
  if (url.pathname === '/auth/kakao') { const b = await begin(url, env, { next: safeNext(url.searchParams.get('next')) }); return go(b.to, b.set); }
  if (url.pathname !== '/auth/kakao/callback') return go('/');
  const clear = cookie(url, 'ft_go', '', 0, '/auth'), trip = await open(env, cookies(req).ft_go);
  const code = url.searchParams.get('code'), state = url.searchParams.get('state') || '';
  if (!trip || trip.k !== 'go' || !same(trip.state, state)) return go('/?m=again', clear);
  if (!code) return go(trip.next + '?m=cancel', clear);
  try {
    const t = await fetch(new URL('/oauth/token', AUTH(env)), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' }, body: new URLSearchParams({ grant_type: 'authorization_code', client_id: env.KAKAO_REST_KEY, client_secret: env.KAKAO_CLIENT_SECRET, redirect_uri: back(url), code }) });
    const token = await t.json().catch(() => ({}));
    if (!t.ok || !token.access_token) { console.error('kakao token', t.status, token.error, token.error_code); return go(trip.next + '?m=fail', clear); }
    const bearer = { authorization: `Bearer ${token.access_token}` };
    const u = await fetch(new URL('/v2/user/me', API(env)), { headers: bearer }), user = await u.json().catch(() => ({}));
    if (!u.ok || !user.id) { console.error('kakao user', u.status, user.code); return go(trip.next + '?m=fail', clear); }
    const id = await sign((await keys(env)).person, `kakao:${user.id}`);
    if (trip.leave) {
      if (trip.leave !== id) return go('/me?m=other', clear);
      const r = await fetch(new URL('/v1/user/unlink', API(env)), { method: 'POST', headers: bearer }); if (!r.ok) console.error('kakao unlink', r.status);
      const me = await account(env, id).wipe(); if (me) await onLeave(id, me);
      return go('/?m=bye', clear, signOut(url));
    }
    const me = await account(env, id).enter(user.kakao_account?.profile?.nickname || user.properties?.nickname);
    return go(me.ready ? trip.next : `/welcome?next=${encodeURIComponent(trip.next)}`, clear, cookie(url, 'ft', await seal(env, { k: 'in', id }, LIFE), LIFE));
  } catch (e) { console.error(e); return go(trip.next + '?m=fail', clear); }
}
