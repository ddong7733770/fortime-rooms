import { fortune, stepFor } from '/today.js';
const app = document.getElementById('app');
const LEAF = 'M0 0C-10 -22 -52 -38 -52 -70C-52 -94 -34 -106 -18 -106C-8 -106 -2 -100 0 -92C2 -100 8 -106 18 -106C34 -106 52 -94 52 -70C52 -38 10 -22 0 0Z';
/* 주제마다 추천하는 단위. 맨 앞이 기본값이고, 목록에 없으면 직접 적을 수 있습니다 */
const TOPICS = { 달리기: ['km', '시간', '회'], 걷기: ['걸음', 'km', '시간'], 독서: ['시간', '권', '쪽'], 공부: ['시간', '회', '쪽'], 봉사활동: ['시간', '회', '명'], '계단 오르기': ['층', '회', '시간'], 기타: ['회', '시간', '개'] };
const WORDS = ['걸음', 'km', '시간', '회', '층', '권', '쪽', '명', '개'], GOALS = { 걸음: 100000, 층: 1000, 쪽: 10000 };
const FACES = [...'🙂😎🤓🥳😴🤗🐰🐻🐱🐶🐼🦊🐯🐸🐧🐥🦉🐢🌱🌷🌻🍀🌙⭐🔥🏃🚶🚴🏊🧘📚✏🎧🎨☕🍎'];
const BASE = { km: 1000, hour: 60, count: 1 };

/* 저장소는 막혀 있을 수 있어 항상 감쌉니다 */
const mem = {};
const store = {
  get(k) { try { return localStorage.getItem(k) ?? mem[k] ?? null; } catch { return mem[k] ?? null; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem(k, v); } catch { /* 이 창에서만 기억 */ } },
};
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
const device = store.get('ft.device') || (() => { const v = uuid(); store.set('ft.device', v); return v; })();
const myRooms = () => { try { const v = JSON.parse(store.get('ft.rooms')); return Array.isArray(v) ? v : []; } catch { return []; } };
const keep = (r) => { store.set('ft.topic', r.topic); store.set('ft.rooms', JSON.stringify([{ id: r.id, name: r.name }, ...myRooms().filter((x) => x.id !== r.id)].slice(0, 20))); };

/* 글자는 모두 textContent로 넣어 이용자가 쓴 글이 코드로 실행되지 않습니다 */
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
}
const s = (tag, props = {}, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); e.append(...kids); return e; };

/* 로그인 상태 */
let me = { login: false, user: null, contact: '' };
async function whoami() { try { me = await call('/api/me'); } catch { /* 로그인 없이도 쓸 수 있습니다 */ } }

let serial = 0;
/* 초록 세 잎이 먼저 차고 분홍 잎이 마지막에 찹니다. fresh는 방금 보탠 몫(노랑) */
function clover(size, label, before = 1, after = before) {
  const n = ++serial, rise = (f) => (f <= 0 ? 0 : f >= 1 ? 110 : 106 * f ** 0.62);
  const svg = s('svg', { class: 'clover', width: size, height: size, viewBox: '-112 -112 224 224', role: 'img', 'aria-label': label });
  [135, 225, 315, 45].forEach((r, i) => {
    const pink = i === 3, part = (p) => rise(Math.min(1, Math.max(0, p * 4 - i)));
    const g = s('g', { transform: `rotate(${r})` }, s('path', { d: LEAF, fill: pink ? '#FCDDF1' : '#E6EAE4' }));
    const layer = (id, to, color, from) => {
      const rect = s('rect', { class: 'fill', x: -60, y: -from, width: 120, height: from ? from + 2 : 0 });
      g.append(s('clipPath', { id }, rect), s('path', { d: LEAF, fill: color, 'clip-path': `url(#${id})` }));
      if (to !== from) requestAnimationFrame(() => requestAnimationFrame(() => { rect.setAttribute('y', -to); rect.setAttribute('height', to ? to + 2 : 0); }));
    };
    const a = part(before), b = part(after);
    if (b > a) layer(`l${n}y${i}`, b, '#FFC933', a);
    if (a) layer(`l${n}g${i}`, a, pink ? '#FF7BD1' : '#1B7A42', a);
    svg.append(g);
  });
  return svg;
}
const nf = (n) => Number(n.toFixed(2)).toLocaleString('ko-KR');
function say(v, r) {
  if (r.unit === 'km') return nf(v / 1000) + 'km';
  if (r.unit === 'hour') { const a = Math.floor(v / 60), m = v % 60; return (a ? a.toLocaleString('ko-KR') + '시간' : '') + (a && m ? ' ' : '') + (m || !a ? m + '분' : ''); }
  return v.toLocaleString('ko-KR') + r.word;
}
const kst = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
const shift = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
const nice = (day) => `${+day.slice(5, 7)}월 ${+day.slice(8)}일`;
/* 받침에 맞춰 을/를, 이/가를 고릅니다 */
const tail = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 ? c % 28 > 0 : false; };
const obj = (w) => w + (tail(w) ? '을' : '를');
/* 남은 날. 마감일 당일은 D-DAY */
const dday = (r) => { if (r.phase === 'done') return '달성'; const n = Math.round((Date.parse(r.endDay) - Date.parse(kst(r.now))) / 86400000); return n < 0 || r.phase !== 'open' ? '마감' : n ? 'D-' + n : 'D-DAY'; };
const share = (r) => { const p = r.goal ? r.total / r.goal : 0; return Math.min(1, p); };

let skew = 0; // 서버 시계와 이 기기 시계의 차이
const nowS = () => Date.now() + skew;
let timer;
function toast(m) { const t = document.getElementById('toast'); t.textContent = m; t.className = 'on'; clearTimeout(timer); timer = setTimeout(() => { t.className = ''; }, 2600); }
const api = (path, method, body) => call('/api/rooms' + path, method, body);
async function call(path, method = 'GET', body) {
  let res; const raw = body instanceof Blob || body instanceof FormData;
  try { res = await fetch(path, { method, headers: { 'x-device': device, ...(body && !raw ? { 'content-type': 'application/json' } : {}) }, body: body && (raw ? body : JSON.stringify(body)) }); }
  catch { throw Object.assign(new Error('인터넷 연결을 확인해 주세요'), { status: 0 }); }
  const data = await res.json().catch(() => ({})); if (data.room?.now) skew = data.room.now - Date.now();
  if (!res.ok) throw Object.assign(new Error(data.error || '잠시 문제가 생겼어요'), { status: res.status });
  return data;
}
async function invite(r, text) {
  const url = `${location.origin}/r/${r.id}`;
  if (navigator.share) { try { await navigator.share({ title: r.name, text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast('링크를 복사했어요. 단톡방에 붙여 넣어 주세요'); }
  catch { prompt('이 링크를 복사해 주세요', url); }
}
/* ---------- 사진과 얼굴 ---------- */
// 큰 사진은 휴대폰에서 줄여서 올립니다. 다시 그리는 과정에서 촬영 위치 정보도 사라집니다
async function shrink(file, max, limit, square) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; try { await img.decode(); } catch { throw new Error('이 사진은 열 수 없어요. 다른 사진을 골라 주세요'); }
    const w = img.naturalWidth, x = img.naturalHeight, cut = Math.min(w, x);
    for (let size = max, q = 0.82; size > 100; q > 0.5 ? (q -= 0.12) : (size = Math.round(size * 0.75), q = 0.76)) {
      const k = Math.min(1, size / (square ? cut : Math.max(w, x))), c = document.createElement('canvas'); c.width = Math.max(1, Math.round((square ? cut : w) * k)); c.height = Math.max(1, Math.round((square ? cut : x) * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      if (square) g.drawImage(img, (w - cut) / 2, (x - cut) / 2, cut, cut, 0, 0, c.width, c.height); else g.drawImage(img, 0, 0, c.width, c.height);
      const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q)); if (b && b.type === 'image/jpeg' && b.size < limit) return b;
    }
    throw new Error('사진을 줄이지 못했어요. 다른 사진을 골라 주세요');
  } finally { URL.revokeObjectURL(url); }
}
const pickFile = (multiple) => new Promise((ok) => { const i = h('input', { type: 'file', accept: 'image/*', multiple, hidden: true, onchange: () => { ok([...i.files]); i.remove(); }, oncancel: () => { ok([]); i.remove(); } }); document.body.append(i); i.click(); });
const faceOf = (face, nick, size = 36) => h('span', { class: 'face' + (face?.startsWith('e:') ? ' emo' : ''), 'data-size': size, 'aria-hidden': 'true' }, face?.startsWith('p:') ? h('img', { src: '/p/face/' + face.slice(2), alt: '', loading: 'lazy' }) : face?.startsWith('e:') ? face.slice(2) : [...(nick || '?')][0]);
function view(src, text) { const d = h('dialog', { class: 'zoom', 'aria-label': '사진 크게 보기', onclose: () => d.remove(), onclick: () => d.close() }, h('img', { src, alt: text || '올린 사진' }), h('button', { class: 'text' }, '닫기')); document.body.append(d); d.showModal(); }
const thumbs = (r) => (r.photos.length ? h('div', { class: 'thumbs' }, r.photos.map((p, i) => h('button', { type: 'button', 'aria-label': `방 사진 ${i + 1} 크게 보기`, onclick: () => view(`/p/${r.id}/${p}`, r.name + ' 방 사진') }, h('img', { src: `/p/${r.id}/${p}`, alt: '', loading: 'lazy' })))) : null);
/* 방 설명 칸: 글 100자와 사진 3장 */
function aboutFields(roomId, text, photos) {
  const t = h('textarea', { id: 'about', maxlength: 100, rows: 3, placeholder: '어떤 방인지, 어떤 사람과 하고 싶은지 적어 주세요', oninput: () => { n.textContent = `${[...t.value].length}/100`; } }), n = h('span', { class: 'soft tiny' }), slots = h('div', { class: 'thumbs' }); t.value = text; n.textContent = `${[...text].length}/100`;
  let list = photos.map((id) => ({ id, src: `/p/${roomId}/${id}` }));
  const draw = () => slots.replaceChildren(...list.map((p, i) => h('div', { class: 'slot' }, h('img', { src: p.src, alt: `고른 사진 ${i + 1}` }), h('button', { type: 'button', 'aria-label': `사진 ${i + 1} 빼기`, onclick: () => { list = list.filter((x) => x !== p); draw(); } }, '×'))), ...(list.length < 3 ? [h('button', { type: 'button', class: 'plus', onclick: more }, '+ 사진', h('small', {}, `${list.length}/3`))] : []));
  const more = async () => { for (const f of (await pickFile(true)).slice(0, 3 - list.length)) { try { const b = await shrink(f, 1280, 480000); list.push({ blob: b, src: URL.createObjectURL(b) }); draw(); } catch (e) { toast(e.message); } } };
  draw();
  return { box: h('div', {}, h('div', { class: 'between' }, h('label', { for: 'about' }, '방 설명 (선택)'), n), t, me.user?.ready ? slots : h('p', { class: 'soft tiny' }, me.login ? '사진은 가입하면 3장까지 넣을 수 있어요' : ''), h('p', { class: 'soft tiny' }, '연락처나 만날 장소는 적을 수 없어요')),
    text: () => t.value, keep: () => list.filter((p) => p.id).map((p) => p.id), async upload(id) { let d = null; for (const p of list.filter((x) => x.blob)) d = await api(`/${id}/photos`, 'POST', p.blob); return d; } };
}
const show = (...kids) => { app.className = ''; app.replaceChildren(...kids.filter(Boolean)); };
const logo = () => h('a', { class: 'logo', href: '/' }, clover(24, ''), 'forTime');
const top = (...right) => h('header', { class: 'top' }, logo(), ...right.filter(Boolean));
const meButton = (next = '/') => (!me.login ? null : me.user?.ready ? h('a', { class: 'text link', href: '/me' }, faceOf(me.user.face, me.user.nick, 32), h('span', { class: 'who' }, me.user.nick)) : h('button', { class: 'text', 'data-key': 'login', onclick: () => loginBox(next) }, '로그인'));
/* 가입 방법. 키가 준비된 것만 보입니다. 구글은 앱 안의 화면에서 로그인을 막아, 카카오톡 안에서는 바깥 브라우저로 엽니다 */
const WAY = { google: 'Google로 시작하기', kakao: '카카오로 시작하기', naver: '네이버로 시작하기' }, TALK = /KAKAOTALK/i.test(navigator.userAgent);
const joins = (next) => h('div', { class: 'joins' }, (me.ways || []).filter((w) => w !== 'google' || !HEALTH).map((w) => { const to = `/auth/${w}?next=${encodeURIComponent(next)}`; return h('a', { class: 'cta ' + w, href: w === 'google' && TALK ? 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.origin + to) : to, 'data-out': true }, WAY[w]); }));
function loginBox(next) { const d = h('dialog', { 'aria-labelledby': 'lt', onclose: () => d.remove() }, h('h2', { id: 'lt' }, '시작하기'), h('p', { class: 'soft small' }, '내 기록을 남기고 어느 기기에서나 이어서 할 수 있어요'), h('br'), joins(next), h('p', { class: 'mid' }, h('button', { class: 'text', onclick: () => d.close() }, '닫기'))); document.body.append(d); d.showModal(); }
const go = (path, replace) => { history[replace ? 'replaceState' : 'pushState'](null, '', path); route(); };
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/"]');
  if (a && !('out' in a.dataset) && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); go(a.getAttribute('href')); scrollTo(0, 0); }
});

/* ---------- 첫 화면 ---------- */
function home() {
  document.title = 'forTime';
  const own = me.user?.ready ? me.user.rooms : [], mine = [...own, ...myRooms().filter((x) => !own.some((y) => y.id === x.id))].slice(0, 20);
  const hero = [h('div', { class: 'pad mid' }, h('h1', {}, '혼자는 1분,', h('br'), '모이면 100시간'), h('p', { class: 'soft' }, '목표를 정하고 링크로 불러 함께 채워요')), h('div', { class: 'pad' }, h('br'), clover(mine.length ? 150 : 220, '모두 채워진 네잎클로버'))];
  show(top(meButton()), ...(mine.length ? [todayCard(mine[0]), ...hero] : [...hero, todayCard()]),
    mine.length ? h('section', { class: 'pad' }, h('br'), h('h2', {}, '최근에 들어간 방'), h('ul', { class: 'my' }, mine.map((r) => h('li', {}, h('a', { href: '/r/' + r.id }, h('span', {}, r.name), h('span', { class: 'soft small' }, '들어가기')))))) : null,
    h('div', { class: 'foot' }, h('a', { class: 'cta', href: '/new' }, '방 만들기'), h('a', { class: 'cta line next', href: '/find' }, '같이할래요 둘러보기'), h('p', { class: 'soft tiny' }, '가입하지 않아도 바로 열 수 있어요'), h('p', {}, h('a', { class: 'soft tiny', href: '/privacy' }, '개인정보 안내'))));
}

/* 오늘의 카드: 운세 세 문장과 작은 행동 하나. 생일은 이 기기에만 둡니다 */
function todayCard(last) {
  const box = h('section', { class: 'pad' }), day = kst(Date.now());
  const draw = () => {
    const birth = store.get('ft.birth') || '';
    const input = h('input', { type: 'date', min: '1920-01-01', max: day, value: birth, 'aria-label': '생일', onchange: () => { if (!input.value || input.validity.valid) { store.set('ft.birth', input.value); draw(); } } });
    box.replaceChildren(h('div', { class: 'today' }, h('div', { class: 'between' }, h('h2', {}, birth ? '오늘의 내 운세' : '오늘의 운세'), h('span', { class: 'soft tiny' }, nice(day))), h('p', {}, fortune(day, birth).join(' ')), h('p', { class: 'one' }, h('b', {}, '오늘의 한 걸음 '), stepFor(store.get('ft.topic')) + '.'),
      last ? h('a', { class: 'cta line', href: '/r/' + last.id }, `${last.name}에 보태기`) : null, h('details', {}, h('summary', {}, birth ? '생일 바꾸기' : '생일을 넣으면 내 운세로 볼 수 있어요'), input, h('p', { class: 'soft tiny' }, '생일은 이 기기에만 저장해요')), h('p', { class: 'soft tiny' }, '재미로 보는 운세예요')));
  };
  draw(); return box;
}

/* ---------- 방 만들기 ---------- */
const field = (id, label, extra = {}, hint) => { const input = h('input', { id, name: id, autocomplete: 'off', ...extra }); return [h('div', {}, h('label', { for: id }, label), input, hint ? h('p', { class: 'soft tiny' }, hint) : null), input]; };
function create() {
  document.title = '방 만들기, forTime';
  let topic = '달리기', busy = false;
  const today = kst(Date.now());
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': '주제' });
  const [nameBox, name] = field('name', '방 이름', { maxlength: 20, required: true, placeholder: '우리 크루 같이 달리기' });
  const amount = h('input', { id: 'goal', type: 'number', inputmode: 'decimal', min: 1, step: 'any', required: true });
  const word = h('select', { 'aria-label': '단위' });
  const [capBox, cap] = field('cap', '한 사람이 하루에 보탤 수 있는 최대', { type: 'number', inputmode: 'numeric', min: 1, step: 1 });
  const [endBox, end] = field('end', '언제까지 할까요?', { type: 'date', required: true, min: today, max: shift(today, 90), value: shift(today, 30) }, '오늘부터 최대 90일까지 정할 수 있어요');
  const [nickBox, nick] = field('nick', '내 닉네임', { maxlength: 10, required: true, value: me.user?.nick || store.get('ft.nick') || '' });
  let only = false, pub = store.get('ft.pub') === '1' && Boolean(me.user?.ready); store.set('ft.pub', '');
  const modeBox = h('div', {}), whoBox = h('div', {}), part = pubFields(10), about = aboutFields('', '', []), gate = h('div', { class: 'note' }, h('p', {}, '같이할래요는 가입한 뒤 열 수 있어요.'), h('br'), joins('/new')); gate.addEventListener('click', () => store.set('ft.pub', '1'));
  const who = () => {
    whoBox.replaceChildren(h('h2', {}, '누구와 함께할까요?'), h('div', { class: 'picks' }, [[false, '주변에 공유하기', '링크를 받은 사람만 들어와요.'], [true, '같이할래요', '함께 할 인원을 모집해요. 누구나 찾아서 들어올 수 있어요.']].map(([v, t, d]) => h('button', { type: 'button', 'aria-pressed': String(pub === v), onclick: () => { pub = v; who(); whoBox.querySelector('[aria-pressed=true]').focus(); } }, h('b', {}, t), h('span', {}, d)))), pub ? h('div', { class: 'under' }, me.user?.ready ? part.box : me.login ? gate : h('p', { class: 'note' }, '지금은 로그인이 꺼져 있어 열 수 없어요.')) : '');
    btn.disabled = pub && !me.user?.ready;
  };
  const err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'cta', type: 'submit' }, '방 열기');
  const canHealth = () => (!IPHONE || TRY()) && ((topic === '달리기' && unitWord() === 'km' && !IPHONE) || (topic === '걷기' && unitWord() === 'km') || ['걸음', '층'].includes(unitWord()));
  let check = 30; const checkBox = h('div', {}), checks = () => { checkBox.hidden = unitNow() !== 'hour'; checkBox.replaceChildren(h('h2', {}, '몇 분마다 확인할까요?'), h('div', { class: 'chips' }, [15, 30, 45, 60].map((v) => h('button', { type: 'button', 'aria-pressed': String(check === v), onclick: () => { check = v; checks(); checkBox.querySelector('[aria-pressed=true]').focus(); } }, v + '분'))), h('p', { class: 'soft tiny' }, topic === '공부' ? '시간은 타이머로만 재요. 다른 앱이나 창으로 가면 멈추고, 확인에 5분 동안 답이 없어도 멈춰요.' : '시간은 타이머로만 재요. 다른 앱을 써도 이어지고, 확인에 5분 동안 답이 없으면 멈춰요.')); };
  const modes = () => {
    checks();
    if (!canHealth()) only = false;
    modeBox.hidden = !canHealth();
    modeBox.replaceChildren(h('h2', {}, '어떤 기록을 받을까요?'), h('div', { class: 'chips' }, [[false, '직접 입력도 받기'], [true, '건강 앱 기록만']].map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(only === v), onclick: () => { only = v; modes(); modeBox.querySelector('[aria-pressed=true]').focus(); } }, t))), h('p', { class: 'soft tiny' }, only ? '갤럭시 시험 앱을 쓰는 사람만 보탤 수 있어요. 아이폰 앱은 준비 중이에요.' : '누구나 보탤 수 있어요. 건강 앱에서 온 기록에는 표시가 붙어요.'));
  };
  const own = h('input', { id: 'own', maxlength: 6, placeholder: '예: 바퀴', 'aria-label': '단위 직접 입력', oninput: () => { caps(); modes(); } }), ownBox = h('div', {}, h('label', { for: 'own' }, '단위 직접 입력 (6자)'), own);
  const unitWord = () => (word.value === '직접' ? own.value.trim().replace(/^킬로미터$/, 'km').replace(/^KM$/i, 'km') : word.value);
  const unitNow = () => (unitWord() === 'km' ? 'km' : unitWord() === '시간' ? 'hour' : 'count');
  const caps = () => { capBox.hidden = unitNow() !== 'count'; cap.value = unitWord() === '걸음' ? 30000 : Math.max(1, Math.round((Number(amount.value) || 10) / 10)); ownBox.hidden = word.value !== '직접'; };
  word.addEventListener('change', () => { amount.value = GOALS[word.value] || 100; caps(); modes(); if (word.value === '직접') own.focus(); });
  amount.addEventListener('change', () => { if (unitWord() !== '걸음') caps(); });
  const pick = (t) => {
    topic = t; const rec = TOPICS[t];
    chips.replaceChildren(...Object.keys(TOPICS).map((k) => h('button', { type: 'button', 'aria-pressed': String(k === t), onclick: () => { pick(k); chips.querySelector('[aria-pressed=true]').focus(); } }, k)));
    word.replaceChildren(h('optgroup', { label: '추천' }, rec.map((x) => h('option', { value: x }, x))), h('optgroup', { label: '다른 단위' }, WORDS.filter((x) => !rec.includes(x)).map((x) => h('option', { value: x }, x)), h('option', { value: '직접' }, '직접 입력')));
    word.value = rec[0]; amount.value = GOALS[rec[0]] || 100; caps(); modes();
  };
  pick(topic);
  const form = h('form', { class: 'pad narrow', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); if (busy) return; err.textContent = '';
    const unit = unitNow(); if (unit === 'count' && !unitWord()) { err.textContent = '단위를 적어 주세요'; return own.focus(); }
    const body = { topic, unit, word: unit === 'count' ? unitWord() : '', about: about.text(), check, name: name.value, nick: me.user?.ready ? me.user.nick : nick.value, only, pub: pub ? part.value() : undefined, goal: Math.round(Number(amount.value) * BASE[unit]), endDay: end.value, dayMax: unit === 'count' ? Number(cap.value) : undefined };
    busy = btn.disabled = true;
    try { const r = await api('', 'POST', body); if (!me.user?.ready) store.set('ft.nick', nick.value.trim()); try { await about.upload(r.id); } catch (x) { toast('방은 열었지만 사진을 올리지 못했어요. ' + x.message); } store.set('ft.new', r.id); go('/r/' + r.id, true); scrollTo(0, 0); }
    catch (x) { err.textContent = x.message; busy = btn.disabled = false; }
  } },
  whoBox, h('div', {}, h('h2', {}, '무엇을 같이 채울까요?'), chips), nameBox,
  h('div', {}, h('label', { for: 'goal' }, '얼마나 채울까요?'), h('div', { class: 'with' }, amount, word)), ownBox, capBox, endBox, about.box, checkBox, modeBox, me.user?.ready ? null : nickBox, err, btn);
  who(); show(top(), h('div', { class: 'pad narrow' }, h('h1', {}, '방 만들기'), h('br')), form, h('br'));
}

/* 모집 인원과 소개 */
function pubFields(cap) {
  const n = h('input', { type: 'number', inputmode: 'numeric', min: 5, max: 10000, value: cap, 'aria-label': '모집 인원' });
  const by = (d) => { n.value = Math.min(10000, Math.max(5, (Number(n.value) || 5) + d * (n.value >= 1000 ? 100 : n.value >= 100 ? 10 : 1))); };
  return { box: h('div', {}, h('label', {}, '나를 포함해 몇 명까지?'), h('div', { class: 'cap' }, h('button', { type: 'button', 'aria-label': '한 명 줄이기', onclick: () => by(-1) }, '−'), h('div', {}, n, '명'), h('button', { type: 'button', 'aria-label': '한 명 늘리기', onclick: () => by(1) }, '+')), h('div', { class: 'chips center' }, [10, 50, 100, 1000, 10000].map((v) => h('button', { type: 'button', onclick: () => { n.value = v; } }, v.toLocaleString('ko-KR') + '명'))), h('p', { class: 'soft tiny mid gapup' }, '5명에서 10,000명까지 정할 수 있어요. 모집은 언제든 멈출 수 있어요.')), value: () => ({ cap: Number(n.value) }) };
}

/* ---------- 같이할래요 ---------- */
const seen = { q: '', topic: '', left: '', sort: 'end' };
function find() {
  document.title = '같이할래요, forTime'; let turn = 0, wait;
  const list = h('div', { class: 'pad', 'aria-live': 'polite' }), chips = h('div', { class: 'chips scroll', role: 'group', 'aria-label': '주제' });
  const load = async () => {
    const t = ++turn; let d; try { d = await call('/api/find?' + new URLSearchParams(seen)); } catch (e) { if (t === turn) list.replaceChildren(h('p', { class: 'soft mid' }, h('br'), e.message)); return; }
    if (t !== turn) return;
    const any = seen.q.trim() || seen.topic || seen.left;
    list.replaceChildren(...(d.rooms.length ? [h('p', { class: 'soft small' }, `모집 중인 방 ${d.count}개`), h('ul', { class: 'found grid' }, d.rooms.map((r) => {
      const days = Math.round((Date.parse(r.endDay) - Date.parse(d.today)) / 86400000);
      return h('li', {}, h('a', { href: '/r/' + r.id }, clover(52, '', r.pct / 100), h('div', {}, h('b', {}, r.name), r.intro ? h('p', { class: 'small' }, r.intro) : null, h('p', { class: 'soft tiny' }, `${r.topic}, ${r.pct}% 채움, ${days ? 'D-' + days : 'D-DAY'}`)), h('span', { class: 'tag' }, `${(r.cap - r.people).toLocaleString('ko-KR')}자리`)));
    }))] : [h('div', { class: 'mid none' }, h('p', {}, any ? '맞는 방이 아직 없어요' : '아직 모집 중인 방이 없어요'), h('p', { class: 'soft small' }, '직접 열고 사람을 모아 볼까요?'))]));
  };
  const pick = () => { chips.replaceChildren(...['', ...Object.keys(TOPICS)].map((t) => h('button', { type: 'button', 'aria-pressed': String(seen.topic === t), onclick: () => { seen.topic = t; pick(); chips.querySelector('[aria-pressed=true]').focus(); load(); } }, t || '전체'))); };
  const sel = (key, label, opts) => { const e = h('select', { 'aria-label': label, onchange: () => { seen[key] = e.value; load(); } }, opts.map(([v, t]) => h('option', { value: v }, t))); e.value = seen[key]; return e; };
  const q = h('input', { type: 'search', maxlength: 20, placeholder: '방 이름이나 주제로 찾기', 'aria-label': '방 찾기', value: seen.q, oninput: () => { seen.q = q.value; clearTimeout(wait); wait = setTimeout(load, 300); } });
  pick();
  show(top(meButton('/find')), h('div', { class: 'pad' }, h('h1', {}, '같이할래요'), h('p', { class: 'soft' }, '함께 할 인원을 모집해요.')), h('div', { class: 'pad tools' }, q, chips, h('div', { class: 'two' }, sel('left', '남은 자리', [['', '남은 자리 전체'], ['few', '1~3자리'], ['some', '4~9자리'], ['many', '10자리 이상']]), sel('sort', '순서', [['end', '마감이 가까운 순'], ['seats', '자리가 많은 순'], ['near', '거의 다 채운 순']]))), list,
    h('div', { class: 'foot' }, h('a', { class: 'cta', href: '/new', onclick: () => store.set('ft.pub', '1') }, '모집하는 방 만들기')));
  load();
}
/* 참여하기 전에 보이는 방 소개 */
function preview(r) {
  const left = Math.max(0, r.pub.cap - r.pub.people), s1 = (v) => say(v, r), can = r.phase === 'open' && left > 0;
  const join = async (e) => { e.target.disabled = true; try { current = await api(`/${r.id}/join`, 'POST'); keep(current.room); await whoami(); paint(); connect(r.id); toast('함께하게 됐어요. 첫 기록을 보태 보세요'); } catch (x) { toast(x.message); room(r.id); } };
  const report = () => { if (!me.user?.ready) return me.login ? loginBox('/r/' + r.id) : toast('지금은 로그인이 꺼져 있어요');
    const d = h('dialog', { 'aria-labelledby': 'pt', onclose: () => d.remove() }, h('h2', { id: 'pt' }, '이 방을 신고할까요?'), h('p', { class: 'soft' }, '연락처나 만날 장소를 적었거나 불쾌한 내용이 있는 방을 알려 주세요. 신고가 쌓이면 목록에서 숨겨요.'), h('br'), h('button', { class: 'cta', onclick: async () => { d.close(); try { await api(`/${r.id}/report`, 'POST'); toast('신고했어요. 알려 주셔서 고마워요'); } catch (x) { toast(x.message); } } }, '신고하기'), h('p', { class: 'mid' }, h('button', { class: 'text', onclick: () => d.close() }, '닫기'))); document.body.append(d); d.showModal(); };
  const row = (k, v) => h('div', {}, h('dt', {}, k), h('dd', {}, v));
  show(top(h('span', { class: 'gap' }), me.user?.ready ? null : meButton('/r/' + r.id), h('button', { class: 'text', onclick: () => invite(r, r.name + ', 같이할래요') }, '공유')),
    h('div', { class: 'pad mid' }, h('p', { class: 'soft small' }, '같이할래요'), h('h1', {}, r.name), r.about ? h('p', { class: 'about' }, r.about) : null, thumbs(r)),
    h('div', { class: 'pad' }, h('br'), clover(180, `네잎클로버가 ${Math.floor(share(r) * 100)}퍼센트 채워진 모습`, share(r))), h('div', { class: 'pad mid' }, total(r)),
    h('dl', { class: 'pad facts narrow' }, row('남은 자리', left ? `${left.toLocaleString('ko-KR')}자리 (${r.pub.cap.toLocaleString('ko-KR')}명 중 ${r.pub.people.toLocaleString('ko-KR')}명 참여)` : '없음'), row('마감', `${nice(r.endDay)} (${dday(r)})`), row('방장', r.host), row('기록', r.unit === 'hour' ? `타이머로 재요. ${r.check}분마다 확인해요` : r.only ? '건강 앱 기록만 받아요' : '직접 적어서 보태요'), row('하루 최대', s1(r.dayMax))),
    h('div', { class: 'foot' }, !can ? h('a', { class: 'cta', href: '/find' }, '다른 방 찾기') : me.user?.ready ? h('button', { class: 'cta', onclick: join }, '함께하기') : me.login ? h('button', { class: 'cta', onclick: () => loginBox('/r/' + r.id) }, '가입하고 함께하기') : h('p', { class: 'note' }, '지금은 로그인이 꺼져 있어 참여할 수 없어요.'),
      h('p', { class: 'soft tiny' }, can ? '순위와 게시판은 함께하면 볼 수 있어요' : r.phase === 'open' ? '자리가 다 찼어요' : '모집이 끝난 방이에요'), h('p', {}, h('button', { class: 'text soft tiny', onclick: report }, '이 방 신고하기'))));
}
/* 방장의 모집 관리 */
async function manage(r) {
  if (!me.user?.ready) return loginBox('/r/' + r.id);
  const on = Boolean(r.pub?.on), f = pubFields(r.pub?.cap || Math.max(10, r.people)), err = h('p', { class: 'err', role: 'alert' }), crew = h('div', {});
  const send = async (body, msg) => { err.textContent = ''; try { take(await api(`/${r.id}/recruit`, 'POST', body)); await whoami(); d.close(); toast(msg); } catch (x) { err.textContent = x.message; } };
  const save = () => send(f.value(), on ? '바꿨어요' : r.people > 1 || (r.pub && !r.pub.live) ? '모집을 시작해요' : '같이할래요에 올렸어요');
  const d = h('dialog', { 'aria-labelledby': 'mt', onclose: () => d.remove() }, h('div', { class: 'step' }, h('h2', { id: 'mt' }, on ? '모집 관리' : '같이할래요에 올리기'), h('button', { class: 'text plain', onclick: () => d.close() }, '닫기')),
    r.pub?.hidden ? h('p', { class: 'note' }, '신고가 쌓여 목록에서 숨겨진 방이에요.') : null, !r.pub ? h('p', { class: 'soft small' }, '함께 할 인원을 모집해요. 이미 참여한 사람이 있으면 하루 먼저 알린 뒤 공개해요.') : null, h('br'), f.box, err, h('br'),
    h('button', { class: 'cta', onclick: save }, on ? '저장' : r.pub ? '다시 모집하기' : '올리기'), on ? h('p', { class: 'mid' }, h('button', { class: 'text', onclick: () => send({ on: false }, '모집을 멈췄어요') }, r.pub.live ? '모집 멈추기' : '공개 취소하기')) : null, crew);
  document.body.append(d); d.showModal();
  if (r.pub) try {
    const ul = h('ul', { class: 'rows' }), head = h('h2', {}); let wait;
    const q = h('input', { type: 'search', maxlength: 10, placeholder: '닉네임으로 찾기', 'aria-label': '사람 찾기', oninput: () => { clearTimeout(wait); wait = setTimeout(() => load().catch((x) => { err.textContent = x.message; }), 300); } });
    const load = async () => { const { people, total: all } = await api(`/${r.id}/crew?q=` + encodeURIComponent(q.value.trim())); head.textContent = `함께하는 사람 ${all.toLocaleString('ko-KR')}명`; q.hidden = all <= 20; ul.replaceChildren(...people.map((p) => h('li', {}, faceOf(p.face, p.nick), h('div', { class: 'body' }, h('b', {}, p.nick), h('div', { class: 'soft tiny' }, p.host ? '방장' : p.last ? `마지막 기록 ${nice(p.last)}` : '아직 기록이 없어요')), p.can ? h('div', { class: 'acts' }, h('button', { onclick: async (e) => { const b = e.target; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '정말 내보내기'; return; } try { take(await api(`/${r.id}/kick`, 'POST', { member: p.id })); b.closest('li').remove(); toast('내보냈어요. 보탠 합계는 남아요'); } catch (x) { err.textContent = x.message; } } }, '내보내기')) : null))); };
    crew.append(h('br'), head, h('p', { class: 'soft tiny' }, '오래 쉰 사람부터 100명까지 보여요. 7일 동안 기록이 없으면 내보내 자리를 비울 수 있어요'), q, ul); await load();
  } catch { /* 목록 없이도 관리할 수 있습니다 */ }
}
/* ---------- 방 설명 고치기 ---------- */
function describe(r) {
  const f = aboutFields(r.id, r.about, r.photos), err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'cta', onclick: async () => { btn.disabled = true; err.textContent = ''; try { let d2 = await api(`/${r.id}/about`, 'POST', { about: f.text(), photos: f.keep() }); d2 = (await f.upload(r.id)) || d2; take(d2); d.close(); toast('저장했어요'); } catch (x) { err.textContent = x.message; btn.disabled = false; } } }, '저장');
  const d = h('dialog', { 'aria-labelledby': 'dt', onclose: () => d.remove() }, h('div', { class: 'step' }, h('h2', { id: 'dt' }, '방 설명'), h('button', { class: 'text plain', onclick: () => d.close() }, '닫기')), f.box, err, h('br'), btn); document.body.append(d); d.showModal();
}
/* ---------- 게시판 ---------- */
let side = 'rank';
const board = {
  el: h('div', { class: 'board' }), id: '', count: -1, rows: [], more: false, turn: 0,
  open(r) { if (this.id !== r.id) { this.id = r.id; this.count = -1; this.rows = []; this.el.replaceChildren(h('p', { class: 'soft mid' }, h('br'), '글을 불러오고 있어요')); } const n = r.posts + ':' + (r.fix || 0); if (this.count !== n) { this.count = n; this.load(); } },
  async load(before) {
    const id = this.id, t = ++this.turn; let d; try { d = await api(`/${id}/posts` + (before ? '?before=' + before : '')); } catch (e) { if (t === this.turn && !this.rows.length) this.el.replaceChildren(h('p', { class: 'soft mid' }, h('br'), e.message)); return; }
    if (t !== this.turn || id !== this.id) return; this.rows = before ? [...this.rows, ...d.posts] : d.posts; this.more = d.more; this.draw(d.now);
  },
  draw(now) {
    const id = this.id, when = (at) => { const m = Math.floor((now - at) / 60000); return m < 1 ? '방금' : m < 60 ? m + '분 전' : m < 1440 ? Math.floor(m / 60) + '시간 전' : nice(kst(at)); };
    const open = current?.room.phase !== 'closed', add = !open ? null : me.user?.ready ? h('button', { class: 'cta line', 'data-key': 'write', onclick: () => write(id) }, '글쓰기') : me.login ? h('button', { class: 'cta line', onclick: () => loginBox('/r/' + id) }, '가입하고 글쓰기') : null;
    this.el.replaceChildren(add || '', this.rows.length ? h('ul', { class: 'posts' }, this.rows.map((p) => h('li', {}, faceOf(p.face, p.nick), h('div', { class: 'body' }, h('div', {}, h('b', {}, p.nick), ' ', h('span', { class: 'soft tiny' }, when(p.at) + (p.edited ? ', 관리자가 고침' : ''))), p.text ? h('p', {}, p.text) : null, p.photo ? h('button', { class: 'shot', 'aria-label': `${p.nick}님이 올린 사진 크게 보기`, onclick: () => view(`/p/${id}/${p.photo}`, `${p.nick}님이 올린 사진`) }, h('img', { src: `/p/${id}/${p.photo}`, alt: '', loading: 'lazy' })) : null),
      h('div', { class: 'acts' }, p.can ? h('button', { class: 'del', 'aria-label': `${p.nick}님 글 지우기`, onclick: () => ask('이 글을 지울까요?', '되돌릴 수 없어요.', '지우기', async () => { take(await api(`/${id}/posts/${p.id}`, 'DELETE')); }) }, '지우기') : me.user?.ready ? h('button', { class: 'del', 'aria-label': `${p.nick}님 글 신고하기`, onclick: () => ask('이 글을 신고할까요?', '신고가 쌓이면 보이지 않게 해요.', '신고하기', async () => { await api(`/${id}/posts/${p.id}/report`, 'POST'); toast('신고했어요. 알려 주셔서 고마워요'); }) }, '신고') : null)))) : h('p', { class: 'soft mid' }, h('br'), '아직 글이 없어요. 첫 인사를 남겨 보세요.'), this.more ? h('button', { class: 'cta line', onclick: () => this.load(this.rows.at(-1).id) }, '이전 글 더 보기') : '');
  },
};
function ask(title, text, yes, run) {
  const err = h('p', { class: 'err', role: 'alert' }), d = h('dialog', { 'aria-labelledby': 'qt', onclose: () => d.remove() }, h('h2', { id: 'qt' }, title), h('p', { class: 'soft' }, text), err, h('br'), h('button', { class: 'cta', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await run(); d.close(); } catch (x) { err.textContent = x.message; b.disabled = false; } } }, yes), h('p', { class: 'mid' }, h('button', { class: 'text', onclick: () => d.close() }, '닫기'))); document.body.append(d); d.showModal();
}
function write(id) {
  let photo = null; const t = h('input', { id: 'ptext', maxlength: 30, placeholder: '30자까지 적을 수 있어요', autocomplete: 'off', oninput: () => { n.textContent = `${[...t.value].length}/30`; } }), n = h('span', { class: 'soft tiny' }, '0/30'), err = h('p', { class: 'err', role: 'alert' }), slot = h('div', { class: 'thumbs' });
  const draw = () => slot.replaceChildren(photo ? h('div', { class: 'slot' }, h('img', { src: photo.src, alt: '고른 사진' }), h('button', { type: 'button', 'aria-label': '사진 빼기', onclick: () => { photo = null; draw(); } }, '×')) : h('button', { type: 'button', class: 'plus', onclick: async () => { const [f] = await pickFile(false); if (!f) return; try { const b = await shrink(f, 1280, 480000); photo = { b, src: URL.createObjectURL(b) }; draw(); } catch (e) { err.textContent = e.message; } } }, '+ 사진', h('small', {}, '1장'))); draw();
  const btn = h('button', { class: 'cta', type: 'submit' }, '올리기'), d = h('dialog', { 'aria-labelledby': 'wt', onclose: () => d.remove() }, h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); if (btn.disabled) return; err.textContent = ''; if (!t.value.trim() && !photo) { err.textContent = '글을 적거나 사진을 골라 주세요'; return t.focus(); }
    btn.disabled = true; const f = new FormData(); f.set('text', t.value); if (photo) f.set('photo', photo.b, 'photo.jpg');
    try { const r = await api(`/${id}/posts`, 'POST', f); d.close(); take(r); toast('올렸어요'); } catch (x) { err.textContent = x.message; btn.disabled = false; }
  } }, h('div', { class: 'step' }, h('h2', { id: 'wt' }, '글쓰기'), h('button', { type: 'button', class: 'text plain', onclick: () => d.close() }, '닫기')), h('div', {}, h('div', { class: 'between' }, h('label', { for: 'ptext' }, '하고 싶은 말'), n), t), slot, err, btn)); document.body.append(d); d.showModal(); t.focus();
}
function pubCard(r, my) {
  const host = my && my.id === r.hostId, p = r.pub, btn = (t) => h('button', { class: 'text', 'data-key': 'pub', onclick: () => manage(r) }, t);
  if (!p) return host && r.phase === 'open' && me.login ? h('section', { class: 'pad mid' }, btn('같이할래요에 올려 사람 모으기')) : null;
  if (r.phase !== 'open') return null;
  const at = new Date(p.from + 9 * 3600000), left = Math.max(0, p.cap - p.people);
  const text = !p.live ? [`${nice(kst(p.from))} ${at.getUTCHours()}시 ${at.getUTCMinutes()}분부터 공개돼요`, host ? '참여한 사람에게 하루 먼저 알리고 있어요' : '그때부터 누구나 찾아서 들어올 수 있어요. 원하지 않으면 먼저 나갈 수 있어요.'] : [p.hidden ? '목록에서 숨겨진 방' : p.on ? (left ? `같이할래요 모집 중, ${left.toLocaleString('ko-KR')}자리 남음` : '자리가 다 찼어요') : '모집을 멈춘 방', `${p.cap.toLocaleString('ko-KR')}명 중 ${p.people.toLocaleString('ko-KR')}명이 함께해요`];
  return h('section', { class: 'pad' }, h('div', { class: 'note health' }, h('div', {}, h('b', {}, text[0]), h('p', { class: 'tiny' }, text[1])), host ? btn('관리') : null));
}
function exit(r) {
  const d = h('dialog', { 'aria-labelledby': 'xt', onclose: () => d.remove() }, h('h2', { id: 'xt' }, '이 방에서 나갈까요?'), h('p', { class: 'soft' }, '보탠 합계는 남고, 내 이름과 한마디, 게시판에 쓴 글은 지워져요. 되돌릴 수 없어요.'), h('br'), h('button', { class: 'cta', onclick: async () => { try { await api(`/${r.id}/exit`, 'POST'); store.set('ft.rooms', JSON.stringify(myRooms().filter((x) => x.id !== r.id))); await whoami(); d.close(); go('/'); toast('방에서 나왔어요'); } catch (x) { toast(x.message); } } }, '나가기'), h('p', { class: 'mid' }, h('button', { class: 'text', onclick: () => d.close() }, '계속 함께하기')));
  document.body.append(d); d.showModal();
}

/* ---------- 방 ---------- */
let live = null, current = null;
function leave() { if (!live) return; const l = live; live = null; clearTimeout(l.retry); clearInterval(l.poll); clearTimeout(l.soon); l.ws?.close(); }
const quit = () => { leave(); clock.stop(); current = null; };
async function room(id) {
  quit(); side = 'rank'; shown = null;
  show(top(), h('p', { class: 'pad soft', role: 'status' }, '방을 불러오고 있어요'));
  let data;
  try { data = await api('/' + id); } catch (e) {
    if (location.pathname !== '/r/' + id) return;
    const gone = e.status === 404;
    show(top(), h('div', { class: 'pad' }, h('h1', {}, gone ? '방을 찾을 수 없어요' : e.message), h('p', { class: 'soft' }, gone ? '링크를 다시 확인해 주세요. 새 방을 열 수도 있어요.' : '잠시 뒤 다시 시도해 주세요.')),
      h('div', { class: 'foot' }, gone ? h('a', { class: 'cta', href: '/new' }, '방 만들기') : h('button', { class: 'cta', onclick: () => room(id) }, '다시 시도')));
    return;
  }
  if (location.pathname !== '/r/' + id) return;
  current = data; keep(data.room); paint();
  if (store.get('ft.new') === id) { store.set('ft.new', ''); opened(data.room); }
  connect(id);
}
function connect(id) {
  leave(); const me = live = { ws: null, retry: 0, poll: 0, tries: 0, key: current?.live || '' };
  const start = () => {
    if (live !== me) return;
    const ws = me.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms/${id}/live${me.key ? '?k=' + me.key : ''}`);
    ws.onopen = () => { me.tries = 0; };
    ws.onmessage = (e) => { if (live !== me) return; let r; try { r = JSON.parse(e.data); } catch { return; } if (r.locked && current?.me) { clearTimeout(me.soon); me.soon = setTimeout(async () => { try { const d = await api('/' + id); if (live !== me) return; const renew = d.live && d.live !== me.key; take(d); if (renew) connect(id); } catch { /* 다음 소식 때 다시 */ } }, Math.random() * (r.people > 200 ? 8000 : 400)); return; } take({ room: r }); };
    ws.onclose = () => { if (live === me && !document.hidden) me.retry = setTimeout(start, Math.min(30000, 1000 * 2 ** me.tries++) + Math.random() * 1000); };
  };
  start();
  me.wake = () => { if (live === me && !document.hidden && me.ws.readyState > 1) { clearTimeout(me.retry); start(); } };
}
document.addEventListener('visibilitychange', () => live?.wake?.());
/* 늦게 도착한 옛 소식이 새 숫자를 덮지 않게 합니다 */
function take(data) {
  if (!current || data.room.id !== current.room.id) return;
  // 옛 소식이면 방 숫자는 지금 것을 두고, 내 상태만 받아들입니다
  if (data.room.now < current.room.now) { if (!('me' in data) || data.room.locked !== current.room.locked) return; data = { ...data, room: current.room }; }
  const before = JSON.stringify({ ...current.room, now: 0 });
  current = { room: data.room, me: 'me' in data ? data.me : current.me, live: data.live || current.live };
  if (!document.querySelector('[data-after]')) {
    // 순위가 움직이는 동안 온 다른 사람 소식은 움직임이 끝난 뒤에 그립니다
    clearTimeout(rank.wait); if ('me' in data) paint(); else if (before !== JSON.stringify({ ...data.room, now: 0 }) || rank.late) { const left = rank.busy - performance.now(); if (left > 0) { rank.late = true; rank.wait = setTimeout(() => { if (current) paint(); }, left); } else paint(); }
  }
  clock.sync();
}
function opened(r) {
  const d = h('dialog', { 'aria-labelledby': 'ot', onclose: () => d.remove() },
    h('h2', { id: 'ot' }, '방이 열렸어요'), h('p', { class: 'soft' }, r.pub ? '같이할래요 목록에 올라갔어요. 링크를 보내 직접 부를 수도 있어요.' : '단톡방에 링크를 보내면 누구나 가입 없이 보탤 수 있어요.'), h('br'),
    h('button', { class: 'cta', onclick: () => { d.close(); invite(r, `${r.name}, 같이 채워요`); } }, '링크 보내기'),
    h('p', { class: 'mid' }, h('button', { class: 'text', onclick: () => d.close() }, '방 먼저 볼게요')));
  document.body.append(d); d.showModal();
}
const total = (r) => { const t = say(r.total, r); return h('div', { class: 'sum' }, h('strong', { class: 'big' + (t.length > 7 ? ' long' : '') }, t), h('span', {}, '/ ' + say(r.goal, r))); };
function paint() {
  const { room: r, me: my } = current, scroll = scrollY, s1 = (v) => say(v, r), pct = Math.floor(share(r) * 100);
  document.title = r.name;
  if (r.phase === 'closed') return result(r);
  if (r.locked) return preview(r);
  const done = r.phase === 'done', open = r.phase === 'open';
  const focus = document.activeElement?.dataset?.key, was = shown?.id === r.id ? shown.total : r.total; shown = { id: r.id, total: r.total }; rank.late = false;
  const host = my && my.id === r.hostId, tab = (k, t) => h('button', { type: 'button', role: 'tab', 'data-key': 'tab' + k, 'aria-selected': String(side === k), onclick: () => { side = k; paint(); } }, t);
  if (side === 'board') board.open(r);
  show(top(h('span', { class: 'gap' }), h('button', { class: 'text', 'data-key': 'share', onclick: () => invite(r, open ? `지금 ${s1(r.total)}, 같이 채워요` : '함께 채웠어요') }, '공유'), meButton('/r/' + r.id)),
    h('div', { class: 'cols' }, h('div', { class: 'left' },
    h('div', { class: 'pad mid' }, h('h1', {}, r.name), h('p', { class: 'when' }, h('b', { class: 'dday' }, dday(r)), h('span', {}, `${nice(r.startDay)}부터 ${nice(r.endDay)}까지`)), h('p', { class: 'soft small' }, `${r.host}님이 연 방${r.people ? `, ${r.people.toLocaleString('ko-KR')}명 참여` : ''}`), r.about ? h('p', { class: 'about' }, r.about) : null, thumbs(r), host && me.user?.ready ? h('button', { class: 'text soft tiny', 'data-key': 'about', onclick: () => describe(r) }, r.about || r.photos.length ? '방 설명 고치기' : '방 설명 적기') : null),
    h('div', { class: 'pad' }, h('br'), clover(236, `네잎클로버가 ${pct}퍼센트 채워진 모습`, share(r))),
    h('div', { class: 'pad mid' }, total(r),
      done ? h('p', {}, h('strong', {}, '목표를 달성했어요! '), r.total > r.goal ? `${s1(r.total - r.goal)} 더 채웠어요` : '')
        : !open ? h('p', {}, `마감까지 ${obj(s1(r.total))} 함께 채웠어요`)
        : r.total ? h('p', {}, r.today ? [h('strong', {}, '오늘 ' + s1(r.today)), ' 모였고, '] : '', `${s1(r.goal - r.total)} 남았어요`) : h('p', {}, '첫 기록을 기다리고 있어요'),
      my?.mine ? h('p', { class: 'soft small' }, `나는 ${my.rank}위, 누적 ${s1(my.mine)}`) : null)),
    h('section', { class: 'pad right' }, h('div', { class: 'tabs', role: 'tablist' }, tab('rank', '순위'), tab('board', '게시판' + (r.posts ? ' ' + r.posts.toLocaleString('ko-KR') : ''))), side === 'board' ? board.el : r.ranks.length ? rank.el : h('p', { class: 'soft mid' }, h('br'), '아직 기록이 없어요. 처음으로 보태 보세요.'))),
    h('div', { class: 'under-all' }, my && !me.user?.ready && me.login ? h('section', { class: 'pad' }, h('div', { class: 'note health' }, h('b', {}, '가입하면 이 기록이 내 것으로 남아요'), h('button', { class: 'text', onclick: () => loginBox('/r/' + r.id) }, '가입'))) : null, pubCard(r, my), healthCard(r, my), my && my.id !== r.hostId ? h('p', { class: 'mid' }, h('button', { class: 'text soft tiny', 'data-key': 'exit', onclick: () => exit(r) }, '이 방에서 나가기')) : null),
    h('div', { class: 'foot' }, r.phase === 'ended' ? h('a', { class: 'cta', href: '/new' }, '새 방 만들기') : r.unit === 'hour' ? h('button', { class: 'cta', 'data-key': 'clock', onclick: () => (my?.timer?.run ? clock.open() : clock.begin()) }, my?.timer?.run ? '재는 중' : '타이머 시작') : my?.linked ? h('button', { class: 'cta', 'data-key': 'add', onclick: () => sync(true) }, HEALTH ? '지금 건강 앱 확인하기' : '새로고침') : r.only ? h('p', { class: 'note' }, HEALTH ? '위에서 건강 앱 연결을 켜면 자동으로 보태져요' : TRY() && SHORT.includes(r.metric) ? '위에서 켜기를 누르면 아이폰 건강 기록이 자동으로 보태져요' : IPHONE ? ['이 방은 건강 앱 기록만 받아요. 아이폰 앱은 준비 중이라 아직 보탤 수 없어요. ', h('a', { href: '/new' }, '새 방 만들기')] : ['이 방은 건강 앱 기록만 받아요. ', h('a', { href: '/galaxy' }, '갤럭시 시험 앱 받기')]) : h('button', { class: 'cta', 'data-key': 'add', onclick: add }, done ? '더 보태기' : '나도 보태기'),
      h('p', { class: 'soft tiny' }, open ? (r.unit === 'hour' ? (r.topic === '공부' ? '다른 앱이나 창으로 가면 자동으로 멈춰요' : `다른 앱을 써도 이어져요. ${r.check}분마다 확인해요`) : my?.linked ? '움직인 만큼 자동으로 더해지고 있어요' : r.only ? (me.user?.ready || (IPHONE && !(TRY() && SHORT.includes(r.metric))) ? '' : '가입한 뒤 연결할 수 있어요') : me.user?.ready ? '보탠 기록은 내 계정에 남아요' : '가입하지 않아도 바로 할 수 있어요') : `방은 ${nice(r.closeDay)}에 닫히고 결과만 남아요`)));
  if (was !== r.total) tween(app.querySelector('.big'), was, r.total, (v) => s1(Math.round(v)));
  if (side === 'rank' && r.ranks.length) rank.update(r, my);
  scrollTo(0, scroll); clock.sync();
  if (focus) document.querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}
/* ---------- 움직이는 순위 ---------- */
let shown = null;
const CALM = matchMedia('(prefers-reduced-motion: reduce)');
function tween(node, from, to, say, ms = 900) {
  if (!node) return; cancelAnimationFrame(node.raf || 0); clearTimeout(node.fix); if (CALM.matches || from === to || document.hidden) { node.textContent = say(to); return; }
  const t0 = performance.now(), step = (t) => { const p = Math.min(1, Math.max(0, (t - t0) / ms)), e = 1 - (1 - p) ** 3; node.textContent = say(p < 1 ? from + (to - from) * e : to); if (p < 1) node.raf = requestAnimationFrame(step); };
  node.textContent = say(from); node.raf = requestAnimationFrame(step);
  // 화면이 그려지지 않아 움직임이 멈춰도 마지막 숫자는 꼭 맞춥니다
  node.fix = setTimeout(() => { cancelAnimationFrame(node.raf); node.textContent = say(to); }, ms + 150);
}
const part = (p) => (p >= 99.95 || p === 0 ? Math.round(p) : p >= 0.1 ? p.toFixed(1) : p.toFixed(2)) + '%';
const rank = {
  el: h('ol', { class: 'ranks' }), id: '', rows: new Map(), busy: 0, wait: 0, late: false,
  update(r, my) {
    if (this.id !== r.id) { this.id = r.id; this.rows.clear(); this.el.replaceChildren(); this.mine = null; }
    const list = my?.row && !r.ranks.some((x) => x.member === my.id) ? [...r.ranks, my.row] : r.ranks, fresh = !this.rows.size;
    const from = new Map([...this.rows].map(([k, v]) => [k, v.li.getBoundingClientRect().top])), old = [...this.rows.keys()], host = my && my.id === r.hostId, moved = [];
    list.forEach((x, i) => {
      let v = this.rows.get(x.member); const own = my && x.member === my.id, place = x === my?.row ? my.rank : 1 + r.ranks.filter((y) => y.amount > x.amount).length, pct = r.total ? (x.amount / r.total) * 100 : 0;
      if (!v) {
        v = { amount: 0, pct: 0, no: h('b', { class: 'no' }), face: h('span', {}), nick: h('b', {}), tags: h('span', {}), sum: h('span', { class: 'sum1' }), bar: h('i', {}), pct1: h('span', { class: 'pct' }), note: h('p', { class: 'soft tiny' }), acts: h('div', { class: 'acts' }) };
        v.li = h('li', {}, v.no, v.face, h('div', { class: 'body' }, h('div', { class: 'line1' }, h('span', { class: 'name' }, v.nick, v.tags), v.sum), h('div', { class: 'line2' }, h('div', { class: 'gauge', 'aria-hidden': 'true' }, v.bar), v.pct1), v.note), v.acts); this.rows.set(x.member, v);
      }
      v.li.className = own ? 'own' : ''; v.no.textContent = place; v.no.setAttribute('aria-label', place + '위'); v.nick.textContent = x.nick; if (v.f !== x.face + x.nick) { v.f = x.face + x.nick; v.face.replaceChildren(faceOf(x.face, x.nick)); }
      v.tags.replaceChildren(...[x.on ? h('span', { class: 'tag live' }, '재는 중') : null, x.src === 'health' ? h('span', { class: 'tag' }, '건강 앱') : x.src === 'short' ? h('span', { class: 'tag' }, '단축어') : null].filter(Boolean)); v.note.textContent = x.note ? x.note + (x.edited ? ' (관리자가 고침)' : '') : ''; v.note.hidden = !x.note;
      v.acts.replaceChildren(...[own || host ? h('button', { class: 'del', 'data-key': 'l' + x.member, 'aria-label': `${x.nick}님 기록 내역`, onclick: () => logBox(r, x.member) }, '내역') : null, own ? null : h('button', { 'data-key': 'c' + x.member, 'aria-label': `${x.nick}님 응원하기, 지금 ${x.cheers}번`, onclick: () => act(`/${r.id}/records/${encodeURIComponent(x.id)}/cheer`, 'POST') }, '응원' + (x.cheers ? ' ' + x.cheers : ''))].filter(Boolean));
      v.want = { amount: x.amount, pct }; if (this.el.children[i] !== v.li) this.el.insertBefore(v.li, this.el.children[i] || null);
    });
    for (const [k, v] of this.rows) if (!list.some((x) => x.member === k)) { v.li.remove(); this.rows.delete(k); }
    this.el.classList.toggle('far', Boolean(my?.row && list.at(-1) === my.row));
    list.forEach((x, i) => {
      const v = this.rows.get(x.member); tween(v.sum, v.amount, x.amount, (n) => say(Math.round(n), r)); tween(v.pct1, v.pct, v.want.pct, part); v.amount = x.amount; v.pct = v.want.pct; v.bar.getBoundingClientRect(); v.bar.style.width = v.want.pct + '%';
      if (fresh || CALM.matches || document.hidden) return; const was = old.indexOf(x.member), dy = was < 0 ? 40 : from.get(x.member) - v.li.getBoundingClientRect().top; if (!dy && was === i) return;
      if (was < 0) v.li.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.2,.8,.2,1)' });
      else if (i < was) moved.push([v, dy, was - i]);
      else if (dy) v.li.animate([{ transform: `translateY(${dy}px)` }, { transform: `translateY(${dy}px)`, offset: 0.28 }, { transform: 'translateY(6px)', offset: 0.85 }, { transform: 'none' }], { duration: 1000, easing: 'ease-in-out' });
    });
    // 올라가는 사람은 떠올라서 앞사람을 넘어간 뒤 내려앉습니다
    for (const [v, dy, n] of moved) {
      v.li.classList.add('rise'); const up = h('span', { class: 'up' }, `▲${n}`); v.no.after(up); setTimeout(() => up.remove(), 3200);
      const a = v.li.animate([{ transform: `translateY(${dy}px) scale(1)` }, { transform: `translateY(${dy}px) scale(1.05)`, offset: 0.2 }, { transform: 'translateY(-8px) scale(1.05)', offset: 0.78 }, { transform: 'translateY(0) scale(1.02)', offset: 0.9 }, { transform: 'none' }], { duration: 1250, easing: 'cubic-bezier(.45,.05,.3,1)' }); a.finished.catch(() => {}).then(() => v.li.classList.remove('rise'));
    }
    if (moved.length) this.busy = performance.now() + 1300;
    if (my?.rank && this.mine && my.rank < this.mine) toast(`${my.rank}위로 올라갔어요`); if (my?.rank) this.mine = my.rank;
  },
};
/* 한 사람의 기록 내역: 날짜별로 보고, 잘못 보탠 것을 지웁니다 */
async function logBox(r, member) {
  let d; try { d = await api(`/${r.id}/log/${member}`); } catch (e) { return toast(e.message); }
  const SRC = { timer: '타이머', health: '건강 앱', short: '단축어', hand: '' }, box = h('dialog', { 'aria-labelledby': 'gt', onclose: () => box.remove() }, h('div', { class: 'step' }, h('h2', { id: 'gt' }, `${d.nick}님의 기록`), h('button', { class: 'text plain', onclick: () => box.close() }, '닫기')), h('p', { class: 'soft small' }, `누적 ${say(d.records.reduce((n, x) => n + x.amount, 0), r)}`),
    h('ul', { class: 'rows' }, d.records.map((x) => h('li', {}, h('div', { class: 'body' }, h('div', {}, h('b', {}, nice(x.day)), ' ' + say(x.amount, r) + ' ', SRC[x.src] ? h('span', { class: 'tag' }, SRC[x.src]) : null), x.note ? h('div', { class: 'soft tiny' }, x.note) : null), x.can ? h('div', { class: 'acts' }, h('button', { class: 'del', 'aria-label': `${nice(x.day)} ${say(x.amount, r)} 기록 지우기`, onclick: () => { box.close(); remove({ ...x, nick: d.nick }); } }, '지우기')) : null))), h('p', { class: 'soft tiny' }, '내 기록은 보탠 지 24시간 안에 지울 수 있어요'));
  document.body.append(box); box.showModal();
}

/* ---------- 타이머 ----------
 * 시간은 서버가 잽니다. 화면은 서버 시계에 맞춰 보여 주고 1분마다 살아 있다고 알립니다 */
const APP = Number(navigator.userAgent.match(/forTimeApp\/(\d+)/)?.[1] || 0); // 2부터 화면 꺼짐과 앱 전환을 구분해 알려 줍니다
const hms = (ms) => { const n = Math.max(0, Math.floor(ms / 1000)), z = (v) => String(v).padStart(2, '0'); return `${z(Math.floor(n / 3600))}:${z(Math.floor(n / 60) % 60)}:${z(n % 60)}`; };
const clock = {
  box: null, int: 0, beat: 0, rang: 0, why: '', lock: null, sound: null, sending: false,
  get t() { return current?.me?.timer; }, get on() { return Boolean(this.t?.run); }, get study() { return current?.room.topic === '공부'; },
  async send(cmd, more = {}) { const id = current.room.id, d = await api(`/${id}/timer`, 'POST', { cmd, ...more }); this.beat = Date.now(); if (current?.room.id === id) { const was = this.on; take(d); current.me = d.me; if (was && !this.on && !this.why && cmd !== 'stop') this.why = '답이 없거나 화면을 떠나 멈췄어요'; this.sync(); } return d; },
  begin() {
    this.why = ''; try { this.sound ||= new AudioContext(); this.sound.resume(); } catch { /* 소리 없이도 됩니다 */ }
    const go = async (nick) => { try { await this.send('start', nick ? { nick } : {}); this.rang = 0; this.awake(); this.open(); } catch (e) { if (e.status === 401 && me.login) loginBox('/r/' + current.room.id); else toast(e.message); } };
    if (current.me || me.user?.ready) return go();
    const [b, n] = field('tnick', '닉네임', { maxlength: 10, value: store.get('ft.nick') || '' }), d = h('dialog', { onclose: () => d.remove(), 'aria-label': '닉네임 적기' }, h('form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); const v = n.value.trim(); if (!v) return n.focus(); store.set('ft.nick', v); d.close(); go(v); } }, b, h('button', { class: 'cta' }, '타이머 시작'))); document.body.append(d); d.showModal(); n.focus();
  },
  async end() { const m0 = this.t ? this.elapsed() : 0; this.why = ''; try { await this.send('stop'); this.box?.close(); toast(`${hms(m0)} 재고 멈췄어요`); } catch (e) { toast(e.message); } },
  elapsed() { const t = this.t; return Math.min(nowS(), t.due) - t.start; },
  total() { const t = this.t, m = (current.me.mine || 0) * 60000 + (t?.carry || 0); return this.on ? m + Math.max(0, Math.min(nowS(), t.due) - t.last) : m; },
  // 공부 방에서 다른 앱이나 창으로 갔을 때. 응답을 기다리지 않고 바로 알립니다
  away() {
    if (!this.on || !this.study) return; const id = current.room.id; current.me = { ...current.me, timer: { ...this.t, run: null, carry: this.t.carry + Math.max(0, Math.min(nowS(), this.t.due) - this.t.last) } }; this.why = '다른 화면으로 가서 멈췄어요';
    fetch(`/api/rooms/${id}/timer`, { method: 'POST', keepalive: true, headers: { 'x-device': device, 'content-type': 'application/json' }, body: JSON.stringify({ cmd: 'stop' }) }).then((r) => r.json()).then((d) => { if (current?.room.id === id && d.room) { skew = d.room.now - Date.now(); take(d); } }).catch(() => {}); this.sync(); this.open();
  },
  dark() { if (this.on && this.study) this.send('lock').catch(() => {}); },
  back() { if (this.on) { this.awake(); this.send('beat').catch(() => {}); } },
  async awake() { try { if (HEALTH) { if (APP > 1) await HEALTH('awake', { on: true }); } else if (!this.lock || this.lock.released) this.lock = await navigator.wakeLock?.request('screen'); } catch { /* 화면이 꺼질 수 있습니다 */ } },
  rest() { if (HEALTH && APP > 1) HEALTH('awake', { on: false }).catch(() => {}); this.lock?.release?.().catch(() => {}); this.lock = null; },
  ring() { try { const c = this.sound; if (c) [0, 0.25, 0.5].forEach((d) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.18, c.currentTime + d); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + d + 0.2); o.connect(g).connect(c.destination); o.start(c.currentTime + d); o.stop(c.currentTime + d + 0.2); }); navigator.vibrate?.([200, 100, 200]); } catch { /* 소리 없이 */ } },
  sync() { if (this.on && !this.int) { this.beat ||= Date.now(); this.int = setInterval(() => this.tick(), 500); } if (!this.on && this.int) { clearInterval(this.int); this.int = 0; this.rest(); } this.tick(); },
  stop() { clearInterval(this.int); this.int = 0; this.rest(); this.box?.close(); this.why = ''; },
  tick() {
    if (this.on) {
      const wait = nowS() >= this.t.due; if (wait && this.rang !== this.t.due) { this.rang = this.t.due; this.ring(); this.open(); }
      if (!this.sending && (Date.now() - this.beat > 60000 || (nowS() > this.t.end && Date.now() - this.beat > 3000)) && !document.hidden) { this.sending = true; this.send('beat').catch(() => { this.beat = Date.now() - 45000; }).finally(() => { this.sending = false; }); }
      const c = document.querySelector('[data-key="clock"]'); if (c) c.textContent = `재는 중 ${hms(this.elapsed())}`;
    }
    this.draw();
  },
  open() {
    if (this.box || !current) return this.draw(); const p = this.p = { title: h('p', { class: 'tt' }), time: h('strong', { class: 'tbig', role: 'timer' }), sum: h('p', { class: 'tsum' }), ask: h('div', { class: 'task', role: 'alert' }), note: h('p', { class: 'tnote' }), main: h('button', { class: 'cta', onclick: () => (this.on ? this.end() : this.begin()) }), sub: h('button', { class: 'text', onclick: () => this.box.close() }) };
    p.left = h('span', {}); p.ask.append(h('b', {}, ({ 공부: '아직 공부하고 있나요?', 독서: '아직 읽고 있나요?' })[current.room.topic] || '아직 하고 있나요?'), p.left, h('button', { class: 'cta', onclick: async (e) => { e.target.disabled = true; try { await this.send('check'); } catch (x) { toast(x.message); } e.target.disabled = false; } }, '네, 계속해요'));
    const d = this.box = h('dialog', { class: 'clock', 'aria-label': '타이머', onclose: () => { d.remove(); if (this.box === d) this.box = null; }, oncancel: (e) => { if (this.on && this.study) e.preventDefault(); } }, p.title, p.time, p.sum, p.ask, p.note, h('div', { class: 'tfoot' }, p.main, p.sub)); document.body.append(d); d.showModal(); this.draw();
  },
  draw() {
    const p = this.p; if (!this.box || !current) return; const set = (n, t) => { if (n.textContent !== t) n.textContent = t; }, on = this.on, wait = on && nowS() >= this.t.due;
    set(p.title, on ? current.room.name : this.why || '타이머가 멈췄어요'); if (on) this.shownTime = hms(this.elapsed()); set(p.time, this.shownTime || '00:00:00'); set(p.sum, `내 누적 ${hms(this.total())}`); p.ask.hidden = !wait; if (wait) set(p.left, `${hms(this.t.end - nowS()).slice(3)} 안에 답하지 않으면 멈춰요`);
    set(p.note, !on ? '이어서 하려면 버튼을 눌러 주세요' : this.study ? (APP > 1 ? '화면은 꺼도 괜찮아요. 다른 앱으로 가면 자동으로 멈춰요.' : '다른 앱이나 창으로 가면 자동으로 멈춰요. 웹에서는 화면을 직접 꺼도 멈추니 이대로 켜 두세요.') : `다른 앱을 써도 이어져요. ${current.room.check}분마다 확인할게요.`);
    set(p.main, on ? '멈추기' : '이어서 하기'); set(p.sub, on ? '화면 닫기' : '방으로 돌아가기'); p.sub.hidden = on && this.study;
  },
};
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (APP < 2) clock.away(); } else clock.back(); });
addEventListener('pagehide', () => { if (APP < 2) clock.away(); });
/* 컴퓨터에서는 창이 가려지지 않아도 다른 창을 누르면 바뀐 것으로 봅니다 */
addEventListener('blur', () => { if (matchMedia('(hover: hover) and (pointer: fine)').matches) setTimeout(() => { if (!document.hasFocus()) clock.away(); }, 150); });

/* ---------- 건강 앱 ---------- */
const KIND = { run: ['달리기 거리', '달리기 운동만 더하고 걷기는 빼요'], walk: ['움직인 거리', '걷고 뛴 거리를 하루 단위로 더해요'], steps: ['걸음 수', '하루 걸음을 더해요'], floors: ['오른 층수', '하루에 오른 층을 더해요'] };
/* 앱 안에서만 있는 통로입니다. 웹 브라우저는 건강 앱을 읽을 수 없습니다 */
const HEALTH = (() => {
  const port = window.ForTimeNative; if (!port) return null;
  const wait = new Map(); let n = 0;
  port.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.event === 'resume') { clock.back(); sync(false); return; } if (m.event === 'leave') { if (m.off) clock.dark(); else clock.away(); return; } const f = wait.get(m.id); if (f) { wait.delete(m.id); m.error ? f[1](new Error(m.error)) : f[0](m); } };
  return (cmd, more = {}) => new Promise((ok, no) => { const id = ++n; wait.set(id, [ok, no]); port.postMessage(JSON.stringify({ id, cmd, ...more })); });
})();
const ANDROID = /Android/.test(navigator.userAgent) && !HEALTH;
const IPHONE = /iPhone/.test(navigator.userAgent) && !HEALTH, SHORT = ['walk', 'steps', 'floors'];
/* 단축어 연결은 시험용이라 이미 연결한 사람에게만 보입니다. 새로 시험하려면 /connect/방코드 를 엽니다 */
const TRY = () => IPHONE && Object.keys(me.user?.links || {}).some((k) => SHORT.includes(k));
function healthCard(r, my) {
  if (ANDROID && r.metric && r.phase !== 'ended' && !my?.linked) return h('section', { class: 'pad' }, h('div', { class: 'note health' }, h('div', {}, h('b', {}, `${KIND[r.metric][0]} 자동으로 보태기`), h('p', { class: 'tiny' }, '갤럭시 시험 앱을 설치하면 삼성 헬스 기록이 저절로 더해져요')), h('a', { class: 'text link', href: '/galaxy' }, '앱 받기')));
  if (!r.metric || r.phase === 'ended' || (!HEALTH && !TRY() && !my?.linked)) return null;
  if (IPHONE && !my?.linked) {
    if (!SHORT.includes(r.metric)) return null;
  }
  const [name, how] = KIND[r.metric], on = Boolean(my?.linked);
  return h('section', { class: 'pad' }, h('div', { class: 'note health' }, h('div', {}, h('b', {}, on ? `${name} 자동으로 보태는 중` : `${name} 자동으로 보태기`), h('p', { class: 'tiny' }, on ? how : `${how}. 다른 방에 연결되어 있으면 이 방으로 옮겨요.`)),
    h('button', { class: 'text', 'data-key': 'health', onclick: () => (on ? unlink(r) : linkUp(r)) }, on ? '끄기' : '켜기')), on && IPHONE && SHORT.includes(r.metric) ? h('p', { class: 'mid' }, h('a', { class: 'text link', href: '/connect/' + r.id }, '단축어 설정 보기')) : null);
}
async function linkUp(r) {
  if (!me.user?.ready) return loginBox('/r/' + r.id);
  if (!HEALTH) return go('/connect/' + r.id);
  try {
    const st = await HEALTH('status', { metric: r.metric });
    if (st.state === 'none') return toast('이 휴대폰은 건강 앱 연결을 지원하지 않아요');
    if (st.state === 'install') { await HEALTH('install'); return; }
    if (!st.granted && !(await HEALTH('allow', { metric: r.metric })).granted) return toast('건강 앱 읽기를 허용하면 연결할 수 있어요');
    take(await api(`/${r.id}/link`, 'POST', { on: true })); await whoami(); await sync(true);
  } catch (e) { toast(e.message); }
}
/* ---------- 아이폰 단축어 연결 ---------- */
const PICK = { walk: ['걷기 + 달리기 거리', '단위는 km로 두세요.'], steps: ['걸음', ''], floors: ['오른 층수', ''] };
async function iphone(id) {
  document.title = '아이폰 연결, forTime';
  if (!me.user?.ready) { location.replace('/r/' + id); return; }
  let r; try { r = (await api('/' + id)).room; } catch (e) { toast(e.message); return go('/', true); }
  if (location.pathname !== '/connect/' + id) return;
  if (!SHORT.includes(r.metric)) { toast('이 방은 단축어로 연결할 수 없어요'); return go('/r/' + id, true); }
  const copy = (label, text) => h('div', { class: 'copy' }, h('div', {}, h('b', {}, label), h('code', {}, text)), h('button', { class: 'text', 'aria-label': label + ' 복사하기', onclick: async () => { try { await navigator.clipboard.writeText(text); toast('복사했어요'); } catch { prompt('길게 눌러 복사해 주세요', text); } } }, '복사'));
  const [type, unit] = PICK[r.metric], box = h('div', {}), li = (...x) => h('li', {}, ...x), b = (t) => h('b', {}, t);
  const start = async (e) => { e.target.disabled = true; try { const d = await api(`/${id}/shortcut`, 'POST', {}); me = await call('/api/me'); steps(d.code); } catch (x) { toast(x.message); e.target.disabled = false; } };
  const steps = (code) => {
    box.replaceChildren(h('div', { class: 'pad doc' },
      h('section', {}, h('h2', { tabindex: -1 }, '1. 붙여 넣을 것'), copy('주소', location.origin + '/api/in'), copy('연결 코드', code), h('p', { class: 'soft tiny' }, '연결 코드는 지금만 보여요. 이 코드로는 이 방에 내 기록을 보태는 일만 할 수 있어요.')),
      h('section', {}, h('h2', {}, '2. 단축어 만들기'), h('ol', { class: 'steps' },
        li('아이폰의 ', b('단축어'), ' 앱을 열고 오른쪽 위 ', b('+'), '를 눌러요.'),
        li(b('건강 샘플 찾기'), ' 동작을 넣고, 유형을 ', b(type), '로, 시작일을 ', b('최근 2일'), '로 정해요. ', unit, ' 묶기와 제한은 꺼 두세요.'),
        li(b('URL 콘텐츠 가져오기'), ' 동작을 넣고 위의 주소를 붙여 넣어요. 펼쳐서 메소드를 먼저 ', b('POST'), '로 바꾸면 아래에 요청 본문이 나와요. 요청 본문은 ', b('JSON'), '으로 두세요. 헤더에는 아무것도 넣지 않아요.'),
        li('요청 본문의 새로운 필드 추가에서 ', b('텍스트'), '를 골라 네 칸을 만들어요.', h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '키'), h('th', {}, '텍스트'))), h('tbody', {}, [['code', '1번에서 복사한 ft로 시작하는 코드'], ['amount', '건강 샘플 변수 → 값'], ['day', '건강 샘플 변수 → 시작일'], ['from', '건강 샘플 변수 → 소스(출처)']].map(([k, v]) => h('tr', {}, h('td', {}, h('code', {}, k)), h('td', {}, v)))))),
        li(b('알림 보기'), ' 동작을 넣고 내용에 ', b('URL 콘텐츠'), '를 넣어요. 결과를 바로 볼 수 있어요.'),
        li('아래 재생 버튼을 눌러 건강 읽기와 연결을 허용해요. "보탰어요"가 나오면 끝이에요.'))),
      h('section', {}, h('h2', {}, '3. 자동으로 실행하기'), h('ol', { class: 'steps' },
        li('단축어 앱의 ', b('자동화'), '에서 새로 만들기를 누르고 ', b('앱'), '을 골라요.'),
        li('카카오톡처럼 매일 여는 앱을 고르고 ', b('열릴 때'), '와 ', b('즉시 실행'), '을 켜요.'),
        li('방금 만든 단축어를 골라요.')), h('p', { class: 'soft tiny' }, '아이폰이 잠겨 있으면 건강 기록을 읽을 수 없어서, 시간보다 앱을 여는 때에 맞추는 편이 잘 돼요. 알림이 잦으면 알림 보기 동작을 지우세요.')),
      h('p', { class: 'soft tiny' }, '아이폰 버전에 따라 메뉴 이름이 조금 다를 수 있어요.')),
      h('div', { class: 'foot' }, h('a', { class: 'cta', href: '/r/' + id }, '방으로 돌아가기')));
    box.querySelector('h2').focus({ preventScroll: true }); scrollTo(0, 0);
  };
  const has = me.user.links[r.metric] === id;
  box.append(h('div', { class: 'pad' }, h('p', {}, `아이폰의 단축어 앱이 ${KIND[r.metric][0]}${tail(KIND[r.metric][0]) ? '을' : '를'} 이 방으로 보내요. 한 번만 만들어 두면 돼요. 5분쯤 걸려요.`), h('br'),
    h('p', { class: 'note' }, '최근 이틀의 기록을 보내고, 방에는 하루 합계만 남겨요. 아이폰과 애플워치 기록은 겹쳐 세지 않아요.')),
    h('div', { class: 'foot' }, h('button', { class: 'cta', onclick: start }, has ? '새 연결 코드 받기' : '연결 코드 받기'), h('p', { class: 'soft tiny' }, has ? '새로 받으면 전에 받은 코드는 쓸 수 없어요' : '다른 방에 연결되어 있으면 이 방으로 옮겨요')));
  show(top(), h('div', { class: 'pad' }, h('h1', {}, '아이폰 연결'), h('p', { class: 'soft small' }, r.name)), box);
}
async function unlink(r) { try { take(await api(`/${r.id}/link`, 'POST', { on: false })); await whoami(); toast('자동으로 보태기를 껐어요. 이미 보탠 기록은 남아 있어요'); } catch (e) { toast(e.message); } }
let syncing = false;
async function sync(tell) {
  if (!HEALTH) { if (tell && current) room(current.room.id); return; }
  if (!me.user?.ready) return; if (syncing) { if (tell) toast('건강 앱 기록을 확인하고 있어요'); return; } syncing = true;
  try {
    for (const [metric, id] of Object.entries(me.user.links)) {
      const st = await HEALTH('status', { metric }); if (st.state !== 'ok' || !st.granted) { if (tell && current?.room.id === id) toast('건강 앱 읽기 허용이 꺼져 있어요'); continue; }
      const today = kst(Date.now()), { days } = await HEALTH('read', { metric, from: shift(today, -6), to: today });
      const before = current?.room.id === id ? current.me?.mine : null, data = await api(`/${id}/health`, 'POST', { days });
      if (current?.room.id === id) { take(data); if (tell) toast(data.me.mine > before ? `${say(data.me.mine - before, data.room)} 보탰어요` : '새로 더할 기록이 없어요'); }
    }
  } catch (e) { if (tell) toast(e.message); } finally { syncing = false; }
}
async function act(path, method) { try { take(await api(path, method)); } catch (e) { toast(e.message); } }
function remove(x) {
  const r = current.room;
  const d = h('dialog', { 'aria-labelledby': 'rt', onclose: () => d.remove() }, h('h2', { id: 'rt' }, `${x.nick}님의 ${say(x.amount, r)} 기록을 지울까요?`), h('p', { class: 'soft' }, '합계에서도 빠지고, 되돌릴 수 없어요.'), h('br'),
    h('button', { class: 'cta', onclick: () => { d.close(); act(`/${r.id}/records/${x.id}`, 'DELETE'); } }, '지우기'), h('p', { class: 'mid' }, h('button', { class: 'text', onclick: () => d.close() }, '그대로 두기')));
  document.body.append(d); d.showModal();
}

/* ---------- 보태기 ---------- */
function add() {
  const r = current.room, time = r.unit === 'hour', scale = time ? 1 : BASE[r.unit];
  const big = r.dayMax / scale, steps = time ? [10, 30, 60] : r.unit === 'km' ? [1, 3, 5] : big >= 100 ? [1, 10, 50] : [1, 5, 10];
  const id = uuid(); let busy = false, sure = false;
  const n = h('input', { id: 'amount', type: 'number', inputmode: r.unit === 'km' ? 'decimal' : 'numeric', min: 0, step: 'any', 'aria-label': '보탤 양', value: time ? 30 : 1, oninput: () => { fit(); sure = false; } });
  const fit = () => { n.style.width = Math.max(2, String(n.value).length + 0.6) + 'ch'; hint.textContent = time && n.value >= 60 ? say(Math.round(n.value), r) : ''; btn.textContent = '보태기'; err.textContent = ''; };
  const bump = (v) => { n.value = Math.max(0, Math.min(big, Number(((Number(n.value) || 0) + v).toFixed(2)))); sure = false; fit(); };
  const hint = h('p', { class: 'soft small mid', 'aria-live': 'polite' }), err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'cta', type: 'submit' }, '보태기');
  const unit = time ? '분' : r.unit === 'km' ? 'km' : r.word;
  const [nickBox, nick] = field('rnick', '닉네임', { maxlength: 10, required: true, value: me.user?.ready ? me.user.nick : store.get('ft.nick') || '' });
  const [noteBox, note] = field('note', '한마디 (선택, 30자)', { maxlength: 30 });
  const today = kst(Date.now()), first = [shift(today, -6), r.startDay].sort()[1];
  const [dayBox, day] = field('day', '언제 했나요?', { type: 'date', min: first, max: today, value: today });
  const d = h('dialog', { 'aria-labelledby': 'at', onclose: () => d.remove() }, h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); if (busy) return; err.textContent = '';
    const amount = Math.round(Number(n.value) * scale);
    if (!(amount > 0)) { err.textContent = '보탤 양을 적어 주세요'; return n.focus(); }
    if (!nick.value.trim()) { err.textContent = '닉네임을 적어 주세요'; return nick.focus(); }
    if (amount > r.goal * 0.3 && amount > scale && !sure) { sure = true; err.textContent = `${obj(say(amount, r))} 보태는 게 맞나요? 맞으면 한 번 더 눌러 주세요`; btn.textContent = '네, 맞아요'; return; }
    busy = btn.disabled = true; const before = current.room.total;
    try {
      const data = await api(`/${r.id}/records`, 'POST', { id, amount, nick: nick.value, note: note.value, day: day.value });
      if (!me.user?.ready) store.set('ft.nick', nick.value.trim()); d.close(); current = { ...data, live: current.live }; after(data, amount, Math.max(0, data.room.total - amount), before);
    } catch (x) { err.textContent = x.message; busy = btn.disabled = false; if (x.status === 401 && me.login) btn.replaceWith(joins('/r/' + r.id)); }
  } },
  h('div', { class: 'step' }, h('h2', { id: 'at' }, '얼마나 보탤까요?'), h('button', { type: 'button', class: 'text', style: null, onclick: () => d.close() }, '닫기')),
  h('div', {}, h('div', { class: 'step' }, h('button', { type: 'button', 'aria-label': `${steps[0]}${unit} 줄이기`, onclick: () => bump(-steps[0]) }, '−'), h('div', {}, n, h('span', {}, unit)), h('button', { type: 'button', 'aria-label': `${steps[0]}${unit} 늘리기`, onclick: () => bump(steps[0]) }, '+')), hint,
    h('div', { class: 'chips even' }, steps.map((v) => h('button', { type: 'button', onclick: () => bump(v) }, time && v === 60 ? '+1시간' : `+${v}${unit}`)))),
  me.user?.ready ? null : nickBox, noteBox, dayBox, err, btn));
  d.querySelector('.step .text').style.cssText = 'width:auto;height:44px;background:none;font-size:15px;color:var(--soft);font-weight:500';
  document.body.append(d); fit(); d.showModal(); btn.focus({ preventScroll: true }); d.scrollTop = 0;
}

/* ---------- 보탠 직후 ---------- */
function after({ room: r, me: my }, amount, before) {
  const signup = me.login && !me.user?.ready ? h('div', { class: 'join' }, h('h2', {}, '이 기록을 내 것으로 남길까요?'), h('p', { class: 'soft small' }, my.left ? `가입 전에는 이 방에 ${my.left}번 더 보탤 수 있어요` : '가입하면 다음에도 계속 보탤 수 있어요'), joins('/r/' + r.id)) : null;
  const part = (amount / r.goal) * 100, pct = part >= 1 ? Math.floor(part) + '%' : part >= 0.1 ? part.toFixed(1) + '%' : '조금';
  const hit = before < r.goal && r.total >= r.goal, back = () => { paint(); scrollTo(0, 0); };
  const card = `${r.name}, 지금 ${say(r.total, r)}! 같이 채워요`;
  if (hit) {
    show(h('div', { class: 'pad mid', 'data-after': true }, h('br'), h('p', {}, r.name), h('h1', { class: 'big long', tabindex: -1 }, `${say(r.goal, r)} 달성`)), h('div', { class: 'pad' }, h('br'), clover(256, '네 잎이 모두 채워진 클로버', 1)),
      h('div', { class: 'pad mid' }, h('br'), h('h2', {}, `${r.people.toLocaleString('ko-KR')}명이 함께 채웠어요`), h('p', {}, `마지막 잎은 ${my.nick}님이 채웠어요`)),
      h('div', { class: 'foot stack' }, h('button', { class: 'cta', onclick: () => invite(r, `${r.name}, ${say(r.goal, r)} 달성!`) }, '달성 소식 알리기'), h('button', { class: 'cta line', onclick: back }, '방으로 돌아가기'), signup));
    app.className = 'done';
  } else {
    show(h('div', { class: 'pad mid', 'data-after': true }, h('br'), h('h1', { tabindex: -1 }, `${my.nick}님이 ${pct} 채웠어요`), h('p', { class: 'soft' }, `${say(before, r)}에서 ${say(r.total, r)}${tail(say(r.total, r)) ? '이' : '가'} 됐어요`)),
      h('div', { class: 'pad' }, h('br'), clover(248, '방금 보탠 만큼 노랗게 채워진 네잎클로버', Math.min(1, before / r.goal), share(r))),
      h('p', { class: 'pad mid' }, h('br'), r.total >= r.goal ? '목표를 넘어서도 함께하고 있어요' : `노란 부분이 방금 보탠 ${say(amount, r)}${tail(say(amount, r)) ? '이에요' : '예요'}`),
      h('div', { class: 'foot stack' }, h('button', { class: 'cta', onclick: () => invite(r, card) }, '친구에게 알리기'), signup, h('p', {}, h('button', { class: 'text', onclick: back }, '방으로 돌아가기'))));
  }
  scrollTo(0, 0); app.querySelector('h1').focus({ preventScroll: true });
}

/* ---------- 닫힌 방 ---------- */
function result(r) {
  leave(); const ok = r.total >= r.goal;
  show(top(), h('div', { class: 'pad mid' }, h('br'), h('p', {}, r.name), h('h1', { class: 'big long' }, ok ? `${say(r.goal, r)} 달성` : `${say(r.total, r)}까지 왔어요`)), h('div', { class: 'pad' }, h('br'), clover(248, `네잎클로버가 ${Math.floor(share(r) * 100)}퍼센트 채워진 모습`, share(r))),
    h('div', { class: 'pad mid' }, h('br'), h('h2', {}, `${r.people.toLocaleString('ko-KR')}명이 함께 ${say(r.total, r)} 채웠어요`), h('p', { class: 'soft small' }, '방은 닫혔고 기록과 닉네임은 지웠어요')),
    h('div', { class: 'foot' }, h('a', { class: 'cta', href: '/new' }, '새 방 만들기')));
  if (ok) app.className = 'done';
}

/* ---------- 가입과 내 정보 ---------- */
const MSG = { off: '로그인은 아직 준비 중이에요', again: '시간이 지났어요. 다시 시작해 주세요', cancel: '로그인을 취소했어요', fail: '로그인하지 못했어요. 다시 시도해 주세요', other: '지금 쓰는 계정과 다른 계정이에요', bye: '탈퇴했어요. 이름과 한마디를 지웠어요' };
function welcome() {
  document.title = '시작하기, forTime'; if (!me.user) return go('/', true);
  const q = new URLSearchParams(location.search).get('next') || '/', next = /^\/(r\/[0-9A-Z]{8}|me|new|find)?$/.test(q) ? q : '/'; if (me.user.ready) return go(next, true);
  const [nickBox, nick] = field('wnick', '닉네임', { maxlength: 10, required: true, value: me.user.nick || store.get('ft.nick') || '' }, '방에서 다른 사람에게 보이는 이름이에요');
  const adult = h('input', { type: 'checkbox', id: 'adult' }), err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'cta', type: 'submit' }, '시작하기');
  show(top(), h('div', { class: 'pad' }, h('h1', {}, '반가워요'), h('br')), h('form', { class: 'pad', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ''; if (!adult.checked) { err.textContent = '만 14세 이상인지 확인해 주세요'; return adult.focus(); }
    btn.disabled = true; try { me = await call('/api/me', 'POST', { nick: nick.value, adult: true }); go(next, true); } catch (x) { err.textContent = x.message; btn.disabled = false; }
  } }, nickBox, h('label', { class: 'check', for: 'adult' }, adult, '만 14세 이상이에요'), h('p', { class: 'soft small' }, '시작하면 ', h('a', { href: '/privacy' }, '개인정보 안내'), '에 적힌 대로 닉네임과 기록을 저장해요.'), err, btn));
}
function mine() {
  document.title = '내 정보, forTime'; if (!me.user?.ready) return go('/', true);
  const [nickBox, nick] = field('mnick', '닉네임', { maxlength: 10, value: me.user.nick }, '들어간 방에도 바로 새 이름으로 바뀌어요'), links = Object.entries(me.user.links);
  const bye = () => { const d = h('dialog', { 'aria-labelledby': 'bt', onclose: () => d.remove() }, h('h2', { id: 'bt' }, '탈퇴할까요?'), h('p', { class: 'soft' }, '방의 합계는 남고, 내 이름과 한마디는 지워져요. 확인을 위해 가입한 방법으로 로그인을 한 번 더 해요. 되돌릴 수 없어요.'), h('br'),
    h('button', { class: 'cta', onclick: async () => { try { location.href = (await call('/api/me/leave', 'POST')).to; } catch (e) { toast(e.message); } } }, '탈퇴하기'), h('p', { class: 'mid' }, h('button', { class: 'text', onclick: () => d.close() }, '계속 쓰기'))); document.body.append(d); d.showModal(); };
  const big = h('div', { class: 'bigface' }), grid = h('div', { class: 'faces', role: 'group', 'aria-label': '이모티콘 고르기' });
  const draw = () => { big.replaceChildren(faceOf(me.user.face, me.user.nick, 88)); grid.replaceChildren(...FACES.map((f) => h('button', { type: 'button', 'aria-label': f, 'aria-pressed': String(me.user.face === 'e:' + f), onclick: () => save({ nick: me.user.nick, face: f }) }, f))); };
  const save = async (body) => { try { me = body instanceof Blob ? await call('/api/me/face', 'POST', body) : await call('/api/me', 'POST', body); draw(); toast('바꿨어요'); } catch (x) { toast(x.message); } };
  draw();
  show(top(), h('div', { class: 'pad narrow' }, h('h1', {}, '내 정보')), h('section', { class: 'pad narrow mid' }, big, h('button', { class: 'text', onclick: async () => { const [f] = await pickFile(false); if (!f) return; try { await save(await shrink(f, 160, 50000, true)); } catch (e) { toast(e.message); } } }, '사진 고르기'), h('button', { class: 'text soft', onclick: () => save({ nick: me.user.nick, face: '' }) }, '기본으로'), h('p', { class: 'soft tiny' }, '사진이나 아래 이모티콘으로 나를 나타낼 수 있어요'), grid, h('br')),
    h('form', { class: 'pad narrow', novalidate: true, onsubmit: (e) => { e.preventDefault(); save({ nick: nick.value }); } }, nickBox, h('button', { class: 'cta line', type: 'submit' }, '닉네임 바꾸기')),
    h('section', { class: 'pad narrow' }, h('br'), h('h2', {}, '건강 앱 연결'), links.length ? h('ul', { class: 'my' }, links.map(([k, id]) => h('li', {}, h('a', { href: '/r/' + id }, h('span', {}, KIND[k][0]), h('span', { class: 'soft small' }, me.user.rooms.find((x) => x.id === id)?.name || '연결된 방'))))) : h('p', { class: 'soft small' }, HEALTH ? '달리기, 걷기, 계단 방에서 켤 수 있어요' : IPHONE ? '아이폰 앱을 준비하고 있어요. 지금은 직접 적어서 보태 주세요.' : ['갤럭시 시험 앱에서 켤 수 있어요. ', h('a', { href: '/galaxy' }, '앱 받기')])),
    h('div', { class: 'foot' }, h('button', { class: 'text', onclick: async () => { await call('/api/me/out', 'POST').catch(() => {}); await whoami(); go('/'); } }, '로그아웃'), h('button', { class: 'text soft', onclick: bye }, '탈퇴')));
}
const APK = 'https://github.com/ddong7733770/fortime-rooms/releases/download/galaxy-test/forTime-test.apk';
function galaxy() {
  document.title = '갤럭시 시험 앱, forTime'; const li = (...x) => h('li', {}, ...x), b = (t) => h('b', {}, t);
  show(top(), h('div', { class: 'pad doc narrow' }, h('h1', {}, '갤럭시 시험 앱'), h('p', { class: 'soft' }, '삼성 헬스의 걸음 수, 거리, 달리기, 층수가 방에 저절로 더해져요. 공부 타이머는 화면을 꺼도 이어져요.'),
    h('section', {}, h('h2', {}, '1. 앱 설치하기'), h('ol', { class: 'steps' }, li('갤럭시에서 아래 ', b('앱 받기'), '를 눌러요.'), li('받은 파일을 열어 설치해요. 스토어에 없는 시험 앱이라 "출처를 알 수 없는 앱" 허용을 물을 수 있어요.'))),
    h('section', {}, h('h2', {}, '2. 삼성 헬스와 잇기'), h('ol', { class: 'steps' }, li('삼성 헬스의 ', b('설정 > 헬스 커넥트'), '에서 걸음, 운동, 거리 쓰기를 켜요. 안드로이드 13 이하는 헬스 커넥트 앱을 먼저 설치해야 해요.'), li('forTime 앱에서 가입하고 걷기, 달리기, 계단 방으로 들어가요.'), li('방 맨 아래의 ', b('자동으로 보태기 > 켜기'), '를 누르고 읽기를 허용해요.'))),
    h('p', { class: 'note' }, '켠 날의 기록부터 더해져요. 앱을 열 때마다 새 기록을 가져와요. 달리기 거리와 층수는 휴대폰에 따라 넘어오지 않을 수 있어요.'), h('br')),
    h('div', { class: 'foot' }, h('a', { class: 'cta', href: APK, rel: 'noopener' }, '앱 받기'), h('p', { class: 'soft tiny' }, '갤럭시와 안드로이드 9 이상에서 쓸 수 있어요')));
}
/* ---------- 관리자 ---------- */
// 비밀번호는 서버에서 확인하고 이 기기에 저장하지 않습니다
function enter() {
  const pw = h('input', { id: 'apw', type: 'password', autocomplete: 'current-password', maxlength: 100 }), err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'cta', type: 'submit' }, '입력');
  const d = h('dialog', { 'aria-labelledby': 'aet', onclose: () => d.remove() }, h('form', { novalidate: true, onsubmit: async (e) => { e.preventDefault(); if (btn.disabled) return; err.textContent = ''; if (!pw.value) { err.textContent = '비밀번호를 적어 주세요'; return pw.focus(); } btn.disabled = true; try { await call('/api/admin/in', 'POST', { password: pw.value }); d.close(); go('/admin'); scrollTo(0, 0); } catch (x) { err.textContent = x.message; btn.disabled = false; pw.value = ''; pw.focus(); } } },
    h('div', { class: 'step' }, h('h2', { id: 'aet' }, '관리자 로그인'), h('button', { type: 'button', class: 'text plain', onclick: () => d.close() }, '닫기')), h('div', {}, h('label', { for: 'apw' }, '비밀번호'), pw), err, btn)); document.body.append(d); d.showModal(); pw.focus();
}
async function office() {
  show(top(), h('p', { class: 'pad soft', role: 'status' }, '관리자 화면을 불러오고 있어요')); const path = location.pathname;
  try { const m = await import('/admin.js' + new URL(import.meta.url).search); if (location.pathname === path) m.admin({ h, call, show, top, go, ask, toast, say, faceOf, view, kst, enter }); } catch (e) { console.error(e); toast('관리자 화면을 불러오지 못했어요'); }
}
// 30분 넘게 쉬었다가 들어오거나 날이 바뀌면 방문으로 한 번 셉니다
async function visited() {
  const last = Number(store.get('ft.visit')) || 0, now = Date.now(); if (now - last < 1800000 && now >= last && kst(now) === kst(last)) { store.set('ft.visit', String(now)); return; }
  try { await call('/api/visit', 'POST', { pad: navigator.maxTouchPoints > 1 }); store.set('ft.visit', String(now)); } catch { /* 통계는 없어도 됩니다 */ }
}
function privacy() {
  document.title = '개인정보 안내, forTime'; const part = (t, ...p) => h('section', {}, h('h2', {}, t), ...p.map((x) => h('p', { class: 'small' }, x)));
  show(top(), h('div', { class: 'pad doc' }, h('h1', {}, '개인정보 안내'), h('p', { class: 'soft small' }, '시험판 안내예요. 정식 공개 전에 다듬어요.'),
    part('저장하는 것', '닉네임, 대표 사진이나 이모티콘, 보탠 기록, 한마디, 응원, 게시판 글과 사진, 들어간 방 목록이에요.', '사진은 휴대폰에서 500KB보다 작게 줄여 올리고, 촬영 위치 같은 숨은 정보는 지워요. 사진은 그 방을 볼 수 있는 사람에게 보여요.', '구글, 카카오, 네이버로 가입하면 회원번호를 되돌릴 수 없는 값으로 바꿔 같은 사람인지 알아보는 데만 써요. 그곳의 이름은 처음 닉네임 칸을 채우는 데 써요. 이메일과 전화번호는 저장하지 않아요.', '시간을 재는 방에서는 타이머를 켜고 멈춘 시각으로 하루 합계를 만들어요. 어떤 앱을 쓰는지는 알 수 없고 저장하지도 않아요.'),
    part('방문 통계', '몇 명이 왔는지 세려고 접속한 국가와 기기 종류(아이폰, 윈도우 PC 등)의 날짜별 숫자를 저장해요.', '같은 기기를 두 번 세지 않으려고 브라우저에 둔 무작위 값을 되돌릴 수 없게 바꿔 저장해요. 이름이나 기록과 잇지 않고, IP 주소는 통계에 저장하지 않아요.'),
    part('건강 앱을 연결하면', '연결한 방의 종류에 맞는 하루 합계 하나만 가져와요. 달리기 거리, 움직인 거리, 걸음 수, 오른 층수 중 하나예요.', '심박수, 체중, 수면, 이동 경로는 읽지 않아요. 가져온 숫자는 그 방 사람들에게 보이고, 광고에 쓰거나 팔지 않아요.', '아이폰 단축어로 연결하면 최근 이틀 기록의 값, 시작 시각, 출처(기기 이름)가 전송돼요. 하루 합계를 내는 데만 쓰고 저장하지 않아요.', '방이나 휴대폰 설정에서 언제든 끌 수 있어요.'),
    part('지우는 때', '방이 닫히면 그 방의 기록, 닉네임, 설명, 게시판, 사진을 지우고 합계만 남겨요. 방에서 나가거나 탈퇴하면 이름과 한마디, 내가 쓴 글과 사진을 지워요.'),
    part('같이할래요에 올리면', '방 이름, 주제, 설명과 방 사진, 진행률, 남은 자리, 방장 닉네임이 누구에게나 보여요. 기록, 한마디, 게시판은 함께하는 사람에게만 보여요.'),
    part('운영자가 하는 일', '신고나 문제가 있는 글을 살피기 위해 운영자는 모든 방의 이름, 설명, 게시판, 한마디, 닉네임, 사진을 보고 고치거나 지울 수 있어요. 고친 게시판 글과 한마디에는 표시가 붙어요.'),
    part('맡기는 곳', '서버와 저장 공간은 Cloudflare를 써요. 정보가 해외 서버에 저장될 수 있어요.'),
    part('나이', '만 14세 미만은 가입할 수 없어요.'),
    me.contact ? part('문의', me.contact) : null, h('button', { class: 'text enter', onclick: enter }, '관리자 로그인')));
}

function route() {
  document.querySelectorAll('dialog').forEach((d) => d.remove());
  const m = location.pathname.match(/^\/r\/([0-9A-Za-z]+)\/?$/);
  if (m) { const id = m[1].toUpperCase(); if (location.pathname !== '/r/' + id) history.replaceState(null, '', '/r/' + id); return room(id); }
  quit();
  const c = location.pathname.match(/^\/connect\/([0-9A-Z]{8})$/); if (c) return iphone(c[1]);
  if (location.pathname === '/new') return create();
  if (location.pathname === '/find') return find();
  if (location.pathname === '/galaxy') return galaxy();
  if (location.pathname === '/me') return mine();
  if (location.pathname === '/welcome') return welcome();
  if (location.pathname === '/privacy') return privacy();
  if (/^\/admin(\/|$)/.test(location.pathname)) return office();
  if (location.pathname !== '/') return show(top(), h('div', { class: 'pad' }, h('h1', {}, '없는 주소예요')), h('div', { class: 'foot' }, h('a', { class: 'cta', href: '/' }, '첫 화면으로')));
  home();
}
addEventListener('popstate', route);
whoami().then(() => {
  const m = new URLSearchParams(location.search).get('m');
  if (m) { history.replaceState(null, '', location.pathname); if (Object.hasOwn(MSG, m)) toast(MSG[m]); }
  if (me.user && !me.user.ready && !/^\/(welcome|privacy|admin)/.test(location.pathname)) history.replaceState(null, '', '/welcome?next=' + encodeURIComponent(location.pathname));
  route(); sync(false); visited();
});
