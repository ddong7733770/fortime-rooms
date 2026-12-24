const app = document.getElementById('app');
const LEAF = 'M0 0C-10 -22 -52 -38 -52 -70C-52 -94 -34 -106 -18 -106C-8 -106 -2 -100 0 -92C2 -100 8 -106 18 -106C34 -106 52 -94 52 -70C52 -38 10 -22 0 0Z';
const TOPICS = { 달리기: ['km', '', 100], 걷기: ['count', '걸음', 100000], 독서: ['hour', '', 50], 공부: ['hour', '', 100], 봉사활동: ['hour', '', 100], '계단 오르기': ['count', '층', 1000], 기타: ['count', '회', 100] };
const WORDS = ['회', '층', '권', '쪽', '개'];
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
const keep = (r) => store.set('ft.rooms', JSON.stringify([{ id: r.id, name: r.name }, ...myRooms().filter((x) => x.id !== r.id)].slice(0, 20)));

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
const share = (r) => { const p = r.goal ? r.total / r.goal : 0; return Math.min(1, p); };

let timer;
function toast(m) { const t = document.getElementById('toast'); t.textContent = m; t.className = 'on'; clearTimeout(timer); timer = setTimeout(() => { t.className = ''; }, 2600); }
const api = (path, method, body) => call('/api/rooms' + path, method, body);
async function call(path, method = 'GET', body) {
  let res;
  try { res = await fetch(path, { method, headers: { 'x-device': device, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); }
  catch { throw Object.assign(new Error('인터넷 연결을 확인해 주세요'), { status: 0 }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || '잠시 문제가 생겼어요'), { status: res.status });
  return data;
}
async function invite(r, text) {
  const url = `${location.origin}/r/${r.id}`;
  if (navigator.share) { try { await navigator.share({ title: r.name, text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast('링크를 복사했어요. 단톡방에 붙여 넣어 주세요'); }
  catch { prompt('이 링크를 복사해 주세요', url); }
}
const show = (...kids) => { app.className = ''; app.replaceChildren(...kids.filter(Boolean)); };
const logo = () => h('a', { class: 'logo', href: '/' }, clover(24, ''), 'forTime');
const top = (...right) => h('header', { class: 'top' }, logo(), ...right.filter(Boolean));
const meButton = (next = '/') => (!me.login ? null : h('a', { class: 'text link', href: me.user?.ready ? '/me' : '/auth/kakao?next=' + encodeURIComponent(next), 'data-out': me.user?.ready ? null : true }, me.user?.ready ? me.user.nick : '로그인'));
const kakao = (next, label = '카카오로 시작하기') => h('a', { class: 'cta kakao', href: '/auth/kakao?next=' + encodeURIComponent(next), 'data-out': true }, label);
const go = (path, replace) => { history[replace ? 'replaceState' : 'pushState'](null, '', path); route(); };
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/"]');
  if (a && !('out' in a.dataset) && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); go(a.getAttribute('href')); scrollTo(0, 0); }
});

/* ---------- 첫 화면 ---------- */
function home() {
  document.title = 'forTime';
  const own = me.user?.ready ? me.user.rooms : [], mine = [...own, ...myRooms().filter((x) => !own.some((y) => y.id === x.id))].slice(0, 20);
  show(top(meButton()),
    h('div', { class: 'pad mid', style: null }, h('h1', {}, '혼자는 1분,', h('br'), '모이면 100시간'), h('p', { class: 'soft' }, '목표를 정하고 링크로 불러 함께 채워요')),
    h('div', { class: 'pad' }, h('br'), clover(240, '모두 채워진 네잎클로버')),
    mine.length ? h('section', { class: 'pad' }, h('br'), h('h2', {}, '최근에 들어간 방'), h('ul', { class: 'my' }, mine.map((r) => h('li', {}, h('a', { href: '/r/' + r.id }, h('span', {}, r.name), h('span', { class: 'soft small' }, '들어가기')))))) : null,
    h('div', { class: 'foot' }, h('a', { class: 'cta', href: '/new' }, '방 만들기'), h('p', { class: 'soft tiny' }, '가입하지 않아도 바로 열 수 있어요'), h('p', {}, h('a', { class: 'soft tiny', href: '/privacy' }, '개인정보 안내'))));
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
  let only = false; const modeBox = h('div', {});
  const err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'cta', type: 'submit' }, '방 열기');
  const canHealth = () => (topic === '달리기' && !IPHONE) || topic === '걷기' || (TOPICS[topic][0] === 'count' && word.value === '층');
  const modes = () => {
    if (!canHealth()) only = false;
    modeBox.hidden = !canHealth();
    modeBox.replaceChildren(h('h2', {}, '어떤 기록을 받을까요?'), h('div', { class: 'chips' }, [[false, '직접 입력도 받기'], [true, '건강 앱 기록만']].map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(only === v), onclick: () => { only = v; modes(); modeBox.querySelector('[aria-pressed=true]').focus(); } }, t))), h('p', { class: 'soft tiny' }, only ? topic === '달리기' ? '갤럭시 시험 앱을 쓰는 사람만 보탤 수 있어요. 아이폰은 아직 달리기만 따로 셀 수 없어요.' : '손으로 적는 기록은 받지 않아요. 아이폰은 단축어, 갤럭시는 시험 앱으로 연결해요.' : '누구나 보탤 수 있어요. 건강 앱에서 온 기록에는 표시가 붙어요.'));
  };
  // 걷기는 걸음과 km 중에 고릅니다
  const unitNow = () => (topic === '걷기' && word.value === 'km' ? 'km' : TOPICS[topic][0]);
  const caps = () => { capBox.hidden = unitNow() !== 'count'; cap.value = word.value === '걸음' ? 30000 : Math.max(1, Math.round(TOPICS[topic][2] / 10)); };
  word.addEventListener('change', () => { if (topic === '걷기') { amount.value = word.value === 'km' ? 100 : TOPICS[topic][2]; caps(); } modes(); });
  const pick = (t) => {
    topic = t; const [unit, w, n] = TOPICS[t];
    chips.replaceChildren(...Object.keys(TOPICS).map((k) => h('button', { type: 'button', 'aria-pressed': String(k === t), onclick: () => { pick(k); chips.querySelector('[aria-pressed=true]').focus(); } }, k)));
    word.replaceChildren(...(t === '걷기' ? ['걸음', 'km'] : unit === 'count' ? WORDS : [unit === 'km' ? 'km' : '시간']).map((x) => h('option', { value: x }, x)));
    word.value = w || (unit === 'km' ? 'km' : '시간'); word.disabled = unit !== 'count';
    amount.value = n; caps(); modes();
  };
  pick(topic);
  const form = h('form', { class: 'pad', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); if (busy) return; err.textContent = '';
    const unit = unitNow(), body = { topic, unit, word: unit === 'count' ? word.value : '', name: name.value, nick: nick.value, only, goal: Math.round(Number(amount.value) * BASE[unit]), endDay: end.value, dayMax: unit === 'count' ? Number(cap.value) : undefined };
    busy = btn.disabled = true;
    try { const r = await api('', 'POST', body); store.set('ft.nick', nick.value.trim()); store.set('ft.new', r.id); go('/r/' + r.id, true); scrollTo(0, 0); }
    catch (x) { err.textContent = x.message; busy = btn.disabled = false; }
  } },
  h('div', {}, h('h2', {}, '무엇을 같이 채울까요?'), chips), nameBox,
  h('div', {}, h('label', { for: 'goal' }, '얼마나 채울까요?'), h('div', { class: 'with' }, amount, word)), capBox, endBox, modeBox, nickBox, err, btn);
  show(top(), h('div', { class: 'pad' }, h('h1', {}, '방 만들기'), h('br')), form, h('br'));
}

/* ---------- 방 ---------- */
let live = null, current = null;
function leave() { if (!live) return; const l = live; live = null; clearTimeout(l.retry); clearInterval(l.poll); l.ws?.close(); }
async function room(id) {
  leave(); current = null;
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
  const me = live = { ws: null, retry: 0, poll: 0, tries: 0 };
  const start = () => {
    if (live !== me) return;
    const ws = me.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms/${id}/live`);
    ws.onopen = () => { me.tries = 0; };
    ws.onmessage = (e) => { if (live !== me) return; let r; try { r = JSON.parse(e.data); } catch { return; } take({ room: r }); };
    ws.onclose = () => { if (live === me && !document.hidden) me.retry = setTimeout(start, Math.min(30000, 1000 * 2 ** me.tries++) + Math.random() * 1000); };
  };
  start();
  me.wake = () => { if (live === me && !document.hidden && me.ws.readyState > 1) { clearTimeout(me.retry); start(); } };
}
document.addEventListener('visibilitychange', () => live?.wake?.());
/* 늦게 도착한 옛 소식이 새 숫자를 덮지 않게 합니다 */
function take(data) {
  if (!current || data.room.id !== current.room.id || data.room.now < current.room.now) return;
  const before = JSON.stringify({ ...current.room, now: 0 });
  current = { room: data.room, me: 'me' in data ? data.me : current.me };
  if (!document.querySelector('[data-after]') && ('me' in data || before !== JSON.stringify({ ...data.room, now: 0 }))) paint();
}
function opened(r) {
  const d = h('dialog', { 'aria-labelledby': 'ot', onclose: () => d.remove() },
    h('h2', { id: 'ot' }, '방이 열렸어요'), h('p', { class: 'soft' }, '단톡방에 링크를 보내면 누구나 가입 없이 보탤 수 있어요.'), h('br'),
    h('button', { class: 'cta', onclick: () => { d.close(); invite(r, `${r.name}, 같이 채워요`); } }, '링크 보내기'),
    h('p', { class: 'mid' }, h('button', { class: 'text', onclick: () => d.close() }, '방 먼저 볼게요')));
  document.body.append(d); d.showModal();
}
const total = (r) => { const t = say(r.total, r); return h('div', { class: 'sum' }, h('strong', { class: 'big' + (t.length > 7 ? ' long' : '') }, t), h('span', {}, '/ ' + say(r.goal, r))); };
function paint() {
  const { room: r, me: my } = current, scroll = scrollY, s1 = (v) => say(v, r), pct = Math.floor(share(r) * 100);
  document.title = r.name;
  if (r.phase === 'closed') return result(r);
  const done = r.phase === 'done', open = r.phase === 'open';
  const focus = document.activeElement?.dataset?.key;
  const rows = r.records.map((x) => {
    const own = my && x.member === my.id, auto = x.src !== 'hand', can = auto ? my && my.id === r.hostId && !own : (own && r.now - x.at < 86400000) || (my && my.id === r.hostId);
    const when = x.day === kst(r.now) ? '' : x.day === shift(kst(r.now), -1) ? '어제' : nice(x.day);
    return h('li', {}, h('div', {}, h('div', {}, h('b', {}, x.nick), ' ' + s1(x.amount) + ' ', auto ? h('span', { class: 'tag' }, x.src === 'short' ? '단축어' : '건강 앱') : null, when ? h('span', { class: 'soft tiny' }, when) : null), x.note ? h('div', { class: 'soft tiny' }, x.note) : null),
      h('div', { class: 'acts' }, can ? h('button', { class: 'del', 'data-key': 'd' + x.id, 'aria-label': `${x.nick}님의 ${s1(x.amount)} 기록 지우기`, onclick: () => remove(x) }, '지우기') : null,
        h('button', { 'data-key': 'c' + x.id, 'aria-label': `${x.nick}님 응원하기, 지금 ${x.cheers}번`, onclick: () => act(`/${r.id}/records/${x.id}/cheer`, 'POST') }, '응원' + (x.cheers ? ' ' + x.cheers : ''))));
  });
  show(top(h('span', { class: 'gap' }), me.user?.ready ? null : meButton('/r/' + r.id), h('button', { class: 'text', 'data-key': 'share', onclick: () => invite(r, open ? `지금 ${s1(r.total)}, 같이 채워요` : '함께 채웠어요') }, '공유')),
    h('div', { class: 'pad mid' }, h('h1', {}, r.name), h('p', { class: 'soft small' }, `${r.host}님이 연 방, ${r.people ? r.people + '명 참여, ' : ''}${nice(r.endDay)}까지`)),
    h('div', { class: 'pad' }, h('br'), clover(236, `네잎클로버가 ${pct}퍼센트 채워진 모습`, share(r))),
    h('div', { class: 'pad mid' }, total(r),
      done ? h('p', {}, h('strong', {}, '목표를 달성했어요! '), r.total > r.goal ? `${s1(r.total - r.goal)} 더 채웠어요` : '')
        : !open ? h('p', {}, `마감까지 ${obj(s1(r.total))} 함께 채웠어요`)
        : r.total ? h('p', {}, r.today ? [h('strong', {}, '오늘 ' + s1(r.today)), ' 모였고, '] : '', `${s1(r.goal - r.total)} 남았어요`) : h('p', {}, '첫 기록을 기다리고 있어요'),
      my?.mine ? h('p', { class: 'soft small' }, `나는 지금까지 ${s1(my.mine)} 보탰어요`) : null),
    healthCard(r, my),
    h('section', { class: 'pad' }, h('div', { class: 'head' }, h('h2', {}, '최근 기록')), rows.length ? h('ul', { class: 'rows' }, rows) : h('p', { class: 'soft mid' }, h('br'), '아직 기록이 없어요. 처음으로 보태 보세요.')),
    h('div', { class: 'foot' }, r.phase === 'ended' ? h('a', { class: 'cta', href: '/new' }, '새 방 만들기') : my?.linked ? h('button', { class: 'cta', 'data-key': 'add', onclick: () => sync(true) }, HEALTH ? '지금 건강 앱 확인하기' : '새로고침') : r.only ? h('p', { class: 'note' }, HEALTH ? '위에서 건강 앱 연결을 켜면 자동으로 보태져요' : IPHONE ? (!SHORT.includes(r.metric) ? ['이 방은 달리기 기록만 받아서 아이폰에서는 아직 보탤 수 없어요. ', h('a', { href: '/new' }, '걷기 방 만들기')] : me.login ? '위에서 켜기를 누르면 아이폰 건강 기록이 자동으로 보태져요' : '카카오 로그인이 켜지면 아이폰 건강 기록을 연결할 수 있어요') : r.metric === 'run' ? '이 방은 건강 앱 기록만 받아요. 갤럭시 시험 앱에서 연결할 수 있어요.' : '이 방은 건강 앱 기록만 받아요. 아이폰이나 갤럭시 시험 앱에서 연결할 수 있어요.') : h('button', { class: 'cta', 'data-key': 'add', onclick: add }, done ? '더 보태기' : '나도 보태기'),
      h('p', { class: 'soft tiny' }, open ? (my?.linked ? '움직인 만큼 자동으로 더해지고 있어요' : r.only ? (me.user?.ready || (IPHONE && !SHORT.includes(r.metric)) ? '' : '카카오로 시작한 뒤 연결할 수 있어요') : me.user?.ready ? '보탠 기록은 내 계정에 남아요' : '가입하지 않아도 바로 할 수 있어요') : `방은 ${nice(r.closeDay)}에 닫히고 결과만 남아요`)));
  scrollTo(0, scroll);
  if (focus) document.querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}
/* ---------- 건강 앱 ---------- */
const KIND = { run: ['달리기 거리', '달리기 운동만 더하고 걷기는 빼요'], walk: ['움직인 거리', '걷고 뛴 거리를 하루 단위로 더해요'], steps: ['걸음 수', '하루 걸음을 더해요'], floors: ['오른 층수', '하루에 오른 층을 더해요'] };
/* 앱 안에서만 있는 통로입니다. 웹 브라우저는 건강 앱을 읽을 수 없습니다 */
const HEALTH = (() => {
  const port = window.ForTimeNative; if (!port) return null;
  const wait = new Map(); let n = 0;
  port.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.event === 'resume') { sync(false); return; } const f = wait.get(m.id); if (f) { wait.delete(m.id); m.error ? f[1](new Error(m.error)) : f[0](m); } };
  return (cmd, more = {}) => new Promise((ok, no) => { const id = ++n; wait.set(id, [ok, no]); port.postMessage(JSON.stringify({ id, cmd, ...more })); });
})();
const IPHONE = /iPhone/.test(navigator.userAgent) && !HEALTH, SHORT = ['walk', 'steps', 'floors'];
function healthCard(r, my) {
  if (!r.metric || r.phase === 'ended' || (!HEALTH && !IPHONE && !my?.linked)) return null;
  if (IPHONE && !my?.linked) {
    if (!me.login) return h('section', { class: 'pad' }, h('p', { class: 'note tiny health' }, '지금은 카카오 로그인이 꺼져 있어 아이폰 건강 기록을 연결할 수 없어요.'));
    if (!SHORT.includes(r.metric)) return r.only ? null : h('section', { class: 'pad' }, h('p', { class: 'note tiny health' }, '아이폰에서는 아직 달리기만 따로 셀 수 없어요. 걷기, 계단 방에서는 자동으로 보탤 수 있어요.'));
  }
  const [name, how] = KIND[r.metric], on = Boolean(my?.linked);
  return h('section', { class: 'pad' }, h('div', { class: 'note health' }, h('div', {}, h('b', {}, on ? `${name} 자동으로 보태는 중` : `${name} 자동으로 보태기`), h('p', { class: 'tiny' }, on ? how : `${how}. 다른 방에 연결되어 있으면 이 방으로 옮겨요.`)),
    h('button', { class: 'text', 'data-key': 'health', onclick: () => (on ? unlink(r) : linkUp(r)) }, on ? '끄기' : '켜기')), on && IPHONE && SHORT.includes(r.metric) ? h('p', { class: 'mid' }, h('a', { class: 'text link', href: '/connect/' + r.id }, '단축어 설정 보기')) : null);
}
async function linkUp(r) {
  if (!me.user?.ready) { location.href = '/auth/kakao?next=' + encodeURIComponent('/r/' + r.id); return; }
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
        li(b('URL 콘텐츠 가져오기'), ' 동작을 넣고 위의 주소를 붙여 넣어요. 펼쳐서 방법은 ', b('POST'), ', 요청 본문은 ', b('JSON'), '으로 바꿔요.'),
        li('새로운 필드 추가에서 ', b('텍스트'), '를 골라 네 칸을 만들어요.', h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '키'), h('th', {}, '텍스트'))), h('tbody', {}, [['code', '연결 코드 붙여 넣기'], ['amount', '건강 샘플 변수 → 값'], ['day', '건강 샘플 변수 → 시작일'], ['from', '건강 샘플 변수 → 출처']].map(([k, v]) => h('tr', {}, h('td', {}, h('code', {}, k)), h('td', {}, v)))))),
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
  if (syncing || !me.user?.ready) return; syncing = true;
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
  const [nickBox, nick] = field('rnick', '닉네임', { maxlength: 10, required: true, value: me.user?.nick || store.get('ft.nick') || '' });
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
      store.set('ft.nick', nick.value.trim()); d.close(); current = data; after(data, amount, Math.max(0, data.room.total - amount), before);
    } catch (x) { err.textContent = x.message; busy = btn.disabled = false; if (x.status === 401 && me.login) btn.replaceWith(kakao('/r/' + r.id)); }
  } },
  h('div', { class: 'step' }, h('h2', { id: 'at' }, '얼마나 보탤까요?'), h('button', { type: 'button', class: 'text', style: null, onclick: () => d.close() }, '닫기')),
  h('div', {}, h('div', { class: 'step' }, h('button', { type: 'button', 'aria-label': `${steps[0]}${unit} 줄이기`, onclick: () => bump(-steps[0]) }, '−'), h('div', {}, n, h('span', {}, unit)), h('button', { type: 'button', 'aria-label': `${steps[0]}${unit} 늘리기`, onclick: () => bump(steps[0]) }, '+')), hint,
    h('div', { class: 'chips even' }, steps.map((v) => h('button', { type: 'button', onclick: () => bump(v) }, time && v === 60 ? '+1시간' : `+${v}${unit}`)))),
  nickBox, noteBox, dayBox, err, btn));
  d.querySelector('.step .text').style.cssText = 'width:auto;height:44px;background:none;font-size:15px;color:var(--soft);font-weight:500';
  document.body.append(d); fit(); d.showModal(); btn.focus({ preventScroll: true }); d.scrollTop = 0;
}

/* ---------- 보탠 직후 ---------- */
function after({ room: r, me: my }, amount, before) {
  const signup = me.login && !me.user?.ready ? h('div', { class: 'join' }, h('h2', {}, '이 기록을 내 것으로 남길까요?'), h('p', { class: 'soft small' }, my.left ? `가입 전에는 이 방에 ${my.left}번 더 보탤 수 있어요` : '가입하면 다음에도 계속 보탤 수 있어요'), kakao('/r/' + r.id)) : null;
  const part = (amount / r.goal) * 100, pct = part >= 1 ? Math.floor(part) + '%' : part >= 0.1 ? part.toFixed(1) + '%' : '조금';
  const hit = before < r.goal && r.total >= r.goal, back = () => { paint(); scrollTo(0, 0); };
  const card = `${r.name}, 지금 ${say(r.total, r)}! 같이 채워요`;
  if (hit) {
    show(h('div', { class: 'pad mid', 'data-after': true }, h('br'), h('p', {}, r.name), h('h1', { class: 'big long', tabindex: -1 }, `${say(r.goal, r)} 달성`)), h('div', { class: 'pad' }, h('br'), clover(256, '네 잎이 모두 채워진 클로버', 1)),
      h('div', { class: 'pad mid' }, h('br'), h('h2', {}, `${r.people}명이 함께 채웠어요`), h('p', {}, `마지막 잎은 ${my.nick}님이 채웠어요`)),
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
    h('div', { class: 'pad mid' }, h('br'), h('h2', {}, `${r.people}명이 함께 ${say(r.total, r)} 채웠어요`), h('p', { class: 'soft small' }, '방은 닫혔고 기록과 닉네임은 지웠어요')),
    h('div', { class: 'foot' }, h('a', { class: 'cta', href: '/new' }, '새 방 만들기')));
  if (ok) app.className = 'done';
}

/* ---------- 가입과 내 정보 ---------- */
const MSG = { off: '로그인은 아직 준비 중이에요', again: '시간이 지났어요. 다시 시작해 주세요', cancel: '로그인을 취소했어요', fail: '로그인하지 못했어요. 다시 시도해 주세요', other: '지금 쓰는 계정과 다른 카카오 계정이에요', bye: '탈퇴했어요. 이름과 한마디를 지웠어요' };
function welcome() {
  document.title = '시작하기, forTime'; if (!me.user) return go('/', true);
  const q = new URLSearchParams(location.search).get('next') || '/', next = /^\/(r\/[0-9A-Z]{8}|me|new)?$/.test(q) ? q : '/'; if (me.user.ready) return go(next, true);
  const [nickBox, nick] = field('wnick', '닉네임', { maxlength: 10, required: true, value: me.user.nick || store.get('ft.nick') || '' }, '방에서 다른 사람에게 보이는 이름이에요');
  const adult = h('input', { type: 'checkbox', id: 'adult' }), err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'cta', type: 'submit' }, '시작하기');
  show(top(), h('div', { class: 'pad' }, h('h1', {}, '반가워요'), h('br')), h('form', { class: 'pad', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ''; if (!adult.checked) { err.textContent = '만 14세 이상인지 확인해 주세요'; return adult.focus(); }
    btn.disabled = true; try { me = await call('/api/me', 'POST', { nick: nick.value, adult: true }); go(next, true); } catch (x) { err.textContent = x.message; btn.disabled = false; }
  } }, nickBox, h('label', { class: 'check', for: 'adult' }, adult, '만 14세 이상이에요'), h('p', { class: 'soft small' }, '시작하면 ', h('a', { href: '/privacy' }, '개인정보 안내'), '에 적힌 대로 닉네임과 기록을 저장해요.'), err, btn));
}
function mine() {
  document.title = '내 정보, forTime'; if (!me.user?.ready) return go('/', true);
  const [nickBox, nick] = field('mnick', '닉네임', { maxlength: 10, value: me.user.nick }, '다음 기록부터 새 이름으로 보여요'), links = Object.entries(me.user.links);
  const bye = () => { const d = h('dialog', { 'aria-labelledby': 'bt', onclose: () => d.remove() }, h('h2', { id: 'bt' }, '탈퇴할까요?'), h('p', { class: 'soft' }, '방의 합계는 남고, 내 이름과 한마디는 지워져요. 확인을 위해 카카오 로그인을 한 번 더 해요. 되돌릴 수 없어요.'), h('br'),
    h('button', { class: 'cta', onclick: async () => { try { location.href = (await call('/api/me/leave', 'POST')).to; } catch (e) { toast(e.message); } } }, '탈퇴하기'), h('p', { class: 'mid' }, h('button', { class: 'text', onclick: () => d.close() }, '계속 쓰기'))); document.body.append(d); d.showModal(); };
  show(top(), h('div', { class: 'pad' }, h('h1', {}, '내 정보'), h('br')), h('form', { class: 'pad', novalidate: true, onsubmit: async (e) => { e.preventDefault(); try { me = await call('/api/me', 'POST', { nick: nick.value }); toast('저장했어요'); } catch (x) { toast(x.message); } } }, nickBox, h('button', { class: 'cta line', type: 'submit' }, '이름 저장')),
    h('section', { class: 'pad' }, h('br'), h('h2', {}, '건강 앱 연결'), links.length ? h('ul', { class: 'my' }, links.map(([k, id]) => h('li', {}, h('a', { href: '/r/' + id }, h('span', {}, KIND[k][0]), h('span', { class: 'soft small' }, me.user.rooms.find((x) => x.id === id)?.name || '연결된 방'))))) : h('p', { class: 'soft small' }, HEALTH ? '달리기, 걷기, 계단 방에서 켤 수 있어요' : IPHONE ? '걷기, 계단 방에서 켤 수 있어요' : '아이폰이나 갤럭시 시험 앱에서 켤 수 있어요')),
    h('div', { class: 'foot' }, h('button', { class: 'text', onclick: async () => { await call('/api/me/out', 'POST').catch(() => {}); await whoami(); go('/'); } }, '로그아웃'), h('button', { class: 'text soft', onclick: bye }, '탈퇴')));
}
function privacy() {
  document.title = '개인정보 안내, forTime'; const part = (t, ...p) => h('section', {}, h('h2', {}, t), ...p.map((x) => h('p', { class: 'small' }, x)));
  show(top(), h('div', { class: 'pad doc' }, h('h1', {}, '개인정보 안내'), h('p', { class: 'soft small' }, '시험판 안내예요. 정식 공개 전에 다듬어요.'),
    part('저장하는 것', '닉네임, 보탠 기록, 한마디, 응원, 들어간 방 목록이에요.', '카카오로 시작하면 카카오 회원번호를 되돌릴 수 없는 값으로 바꿔 같은 사람인지 알아보는 데만 써요. 카카오 닉네임은 처음 이름 칸을 채우는 데 써요. 이메일과 전화번호는 받지 않아요.'),
    part('건강 앱을 연결하면', '연결한 방의 종류에 맞는 하루 합계 하나만 가져와요. 달리기 거리, 움직인 거리, 걸음 수, 오른 층수 중 하나예요.', '심박수, 체중, 수면, 이동 경로는 읽지 않아요. 가져온 숫자는 그 방 사람들에게 보이고, 광고에 쓰거나 팔지 않아요.', '아이폰 단축어로 연결하면 최근 이틀 기록의 값, 시작 시각, 출처(기기 이름)가 전송돼요. 하루 합계를 내는 데만 쓰고 저장하지 않아요.', '방이나 휴대폰 설정에서 언제든 끌 수 있어요.'),
    part('지우는 때', '방이 닫히면 그 방의 기록과 닉네임을 지우고 합계만 남겨요. 탈퇴하면 계정을 지우고, 열려 있는 방에서는 이름과 한마디를 지워요.'),
    part('맡기는 곳', '서버와 저장 공간은 Cloudflare를 써요. 정보가 해외 서버에 저장될 수 있어요.'),
    part('나이', '만 14세 미만은 가입할 수 없어요.'),
    me.contact ? part('문의', me.contact) : null, h('br')));
}

function route() {
  document.querySelectorAll('dialog').forEach((d) => d.remove());
  const m = location.pathname.match(/^\/r\/([0-9A-Za-z]+)\/?$/);
  if (m) { const id = m[1].toUpperCase(); if (location.pathname !== '/r/' + id) history.replaceState(null, '', '/r/' + id); return room(id); }
  leave(); current = null;
  const c = location.pathname.match(/^\/connect\/([0-9A-Z]{8})$/); if (c) return iphone(c[1]);
  if (location.pathname === '/new') return create();
  if (location.pathname === '/me') return mine();
  if (location.pathname === '/welcome') return welcome();
  if (location.pathname === '/privacy') return privacy();
  if (location.pathname !== '/') return show(top(), h('div', { class: 'pad' }, h('h1', {}, '없는 주소예요')), h('div', { class: 'foot' }, h('a', { class: 'cta', href: '/' }, '첫 화면으로')));
  home();
}
addEventListener('popstate', route);
whoami().then(() => {
  const m = new URLSearchParams(location.search).get('m');
  if (m) { history.replaceState(null, '', location.pathname); if (Object.hasOwn(MSG, m)) toast(MSG[m]); }
  if (me.user && !me.user.ready && !['/welcome', '/privacy'].includes(location.pathname)) history.replaceState(null, '', '/welcome?next=' + encodeURIComponent(location.pathname));
  route(); sync(false);
});
