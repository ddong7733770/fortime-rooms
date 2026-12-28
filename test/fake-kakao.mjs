// 시험용 가짜 로그인 서버(카카오, 구글, 네이버). 진짜 서버에는 연결하지 않습니다
import http from 'node:http';
let who = 1001; const codes = new Map(), out = [];
http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x'); let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => {
    const j = (o, c = 200) => { s.writeHead(c, { 'content-type': 'application/json' }); s.end(JSON.stringify(o)); };
    if (u.pathname === '/set') { who = Number(u.searchParams.get('id')); return j({ who }); }
    if (u.pathname === '/out') return j(out);
    if (['/oauth/authorize', '/g/auth', '/n/authorize'].includes(u.pathname)) { const c = Math.random().toString(36).slice(2); codes.set(c, who); const t = new URL(u.searchParams.get('redirect_uri')); t.searchParams.set('code', c); t.searchParams.set('state', u.searchParams.get('state')); s.writeHead(302, { location: t.href }); return s.end(); }
    if (u.pathname === '/g/token') { const p = new URLSearchParams(b), id = codes.get(p.get('code')); codes.delete(p.get('code')); const e = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'); return id && p.get('client_secret') === 'gsecret' ? j({ access_token: 'tok' + id, id_token: `${e({})}.${e({ iss: 'https://accounts.google.com', aud: id === 666 ? 'other' : 'gid', sub: String(id), given_name: '구글' + id, exp: Date.now() / 1000 + 60 })}.x` }) : j({}, 400); }
    if (u.pathname === '/g/revoke') { out.push('g' + new URLSearchParams(b).get('token')); return j({}); }
    if (u.pathname === '/n/token') { const p = new URLSearchParams(b); if (p.get('grant_type') === 'delete') { out.push('n' + p.get('access_token')); return j({ result: 'success' }); } const id = codes.get(p.get('code')); codes.delete(p.get('code')); return id && p.get('client_secret') === 'nsecret' && p.get('state') ? j({ access_token: 'tok' + id }) : j({ error: 'invalid_request' }); }
    if (u.pathname === '/oauth/token') { const p = new URLSearchParams(b), id = codes.get(p.get('code')); codes.delete(p.get('code')); return id && p.get('client_secret') === 'secret' ? j({ access_token: 'tok' + id }) : j({ error: 'invalid_grant' }, 400); }
    const id = Number((q.headers.authorization || '').replace('Bearer tok', ''));
    if (u.pathname === '/v2/user/me') return id ? j({ id, kakao_account: { profile: { nickname: '카카오' + id } } }) : j({}, 401);
    if (u.pathname === '/n/me') return id ? j({ resultcode: '00', response: { id: 'nv' + id, nickname: '네이버' + id } }) : j({}, 401);
    if (u.pathname === '/v1/user/unlink') { out.push(id); return j({ id }); }
    j({}, 404);
  });
}).listen(9999);
