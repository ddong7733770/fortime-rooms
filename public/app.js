const app = document.getElementById('app');
const LEAF = 'M0 0C-10 -22 -52 -38 -52 -70C-52 -94 -34 -106 -18 -106C-8 -106 -2 -100 0 -92C2 -100 8 -106 18 -106C34 -106 52 -94 52 -70C52 -38 10 -22 0 0Z';
const TOPICS = { 달리기: ['km', '', 100], 걷기: ['km', '', 100], 독서: ['hour', '', 50], 공부: ['hour', '', 100], 봉사활동: ['hour', '', 100], '계단 오르기': ['count', '층', 1000], 기타: ['count', '회', 100] };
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
async function api(path, method = 'GET', body) {
  let res;
  try { res = await fetch('/api/rooms' + path, { method, headers: { 'x-device': device, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); }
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
const top = (...right) => h('header', { class: 'top' }, logo(), ...right);
const go = (path, replace) => { history[replace ? 'replaceState' : 'pushState'](null, '', path); route(); };
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/"]');
  if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); go(a.getAttribute('href')); scrollTo(0, 0); }
});

/* ---------- 첫 화면 ---------- */
function home() {
  document.title = 'forTime';
  const mine = myRooms();
  show(top(),
    h('div', { class: 'pad mid', style: null }, h('h1', {}, '혼자는 1분,', h('br'), '모이면 100시간'), h('p', { class: 'soft' }, '목표를 정하고 링크로 불러 함께 채워요')),
    h('div', { class: 'pad' }, h('br'), clover(240, '모두 채워진 네잎클로버')),
    mine.length ? h('section', { class: 'pad' }, h('br'), h('h2', {}, '최근에 들어간 방'), h('ul', { class: 'my' }, mine.map((r) => h('li', {}, h('a', { href: '/r/' + r.id }, h('span', {}, r.name), h('span', { class: 'soft small' }, '들어가기')))))) : null,
    h('div', { class: 'foot' }, h('a', { class: 'cta', href: '/new' }, '방 만들기'), h('p', { class: 'soft tiny' }, '가입하지 않아도 바로 열 수 있어요')));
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
  const [nickBox, nick] = field('nick', '내 닉네임', { maxlength: 10, required: true, value: store.get('ft.nick') || '' });
  const err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'cta', type: 'submit' }, '방 열기');
  const pick = (t) => {
    topic = t; const [unit, w, n] = TOPICS[t];
    chips.replaceChildren(...Object.keys(TOPICS).map((k) => h('button', { type: 'button', 'aria-pressed': String(k === t), onclick: () => { pick(k); chips.querySelector('[aria-pressed=true]').focus(); } }, k)));
    word.replaceChildren(...(unit === 'count' ? WORDS : [unit === 'km' ? 'km' : '시간']).map((x) => h('option', { value: x }, x)));
    word.value = w || (unit === 'km' ? 'km' : '시간'); word.disabled = unit !== 'count';
    amount.value = n; capBox.hidden = unit !== 'count'; cap.value = Math.max(1, Math.round(n / 10));
  };
  pick(topic);
  const form = h('form', { class: 'pad', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); if (busy) return; err.textContent = '';
    const unit = TOPICS[topic][0], body = { topic, unit, word: unit === 'count' ? word.value : '', name: name.value, nick: nick.value, goal: Math.round(Number(amount.value) * BASE[unit]), endDay: end.value, dayMax: unit === 'count' ? Number(cap.value) : undefined };
    busy = btn.disabled = true;
    try { const r = await api('', 'POST', body); store.set('ft.nick', nick.value.trim()); store.set('ft.new', r.id); go('/r/' + r.id, true); scrollTo(0, 0); }
    catch (x) { err.textContent = x.message; busy = btn.disabled = false; }
  } },
  h('div', {}, h('h2', {}, '무엇을 같이 채울까요?'), chips), nameBox,
  h('div', {}, h('label', { for: 'goal' }, '얼마나 채울까요?'), h('div', { class: 'with' }, amount, word)), capBox, endBox, nickBox, err, btn);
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
  const { room: r, me } = current, scroll = scrollY, s1 = (v) => say(v, r), pct = Math.floor(share(r) * 100);
  document.title = r.name;
  if (r.phase === 'closed') return result(r);
  const done = r.phase === 'done', open = r.phase === 'open';
  const focus = document.activeElement?.dataset?.key;
  const rows = r.records.map((x) => {
    const own = me && x.member === me.id, can = (own && r.now - x.at < 86400000) || (me && me.id === r.hostId);
    const when = x.day === kst(r.now) ? '' : x.day === shift(kst(r.now), -1) ? '어제' : nice(x.day);
    return h('li', {}, h('div', {}, h('div', {}, h('b', {}, x.nick), ' ' + s1(x.amount) + ' ', when ? h('span', { class: 'soft tiny' }, when) : null), x.note ? h('div', { class: 'soft tiny' }, x.note) : null),
      h('div', { class: 'acts' }, can ? h('button', { class: 'del', 'data-key': 'd' + x.id, 'aria-label': `${x.nick}님의 ${s1(x.amount)} 기록 지우기`, onclick: () => remove(x) }, '지우기') : null,
        h('button', { 'data-key': 'c' + x.id, 'aria-label': `${x.nick}님 응원하기, 지금 ${x.cheers}번`, onclick: () => act(`/${r.id}/records/${x.id}/cheer`, 'POST') }, '응원' + (x.cheers ? ' ' + x.cheers : ''))));
  });
  show(top(h('button', { class: 'text', 'data-key': 'share', onclick: () => invite(r, open ? `지금 ${s1(r.total)}, 같이 채워요` : '함께 채웠어요') }, '공유')),
    h('div', { class: 'pad mid' }, h('h1', {}, r.name), h('p', { class: 'soft small' }, `${r.host}님이 연 방, ${r.people ? r.people + '명 참여, ' : ''}${nice(r.endDay)}까지`)),
    h('div', { class: 'pad' }, h('br'), clover(236, `네잎클로버가 ${pct}퍼센트 채워진 모습`, share(r))),
    h('div', { class: 'pad mid' }, total(r),
      done ? h('p', {}, h('strong', {}, '목표를 달성했어요! '), r.total > r.goal ? `${s1(r.total - r.goal)} 더 채웠어요` : '')
        : !open ? h('p', {}, `마감까지 ${obj(s1(r.total))} 함께 채웠어요`)
        : r.total ? h('p', {}, r.today ? [h('strong', {}, '오늘 ' + s1(r.today)), ' 모였고, '] : '', `${s1(r.goal - r.total)} 남았어요`) : h('p', {}, '첫 기록을 기다리고 있어요'),
      me?.mine ? h('p', { class: 'soft small' }, `나는 지금까지 ${s1(me.mine)} 보탰어요`) : null),
    h('section', { class: 'pad' }, h('div', { class: 'head' }, h('h2', {}, '최근 기록')), rows.length ? h('ul', { class: 'rows' }, rows) : h('p', { class: 'soft mid' }, h('br'), '아직 기록이 없어요. 처음으로 보태 보세요.')),
    h('div', { class: 'foot' }, r.phase === 'ended' ? h('a', { class: 'cta', href: '/new' }, '새 방 만들기') : h('button', { class: 'cta', 'data-key': 'add', onclick: add }, done ? '더 보태기' : '나도 보태기'),
      h('p', { class: 'soft tiny' }, open ? '가입하지 않아도 바로 할 수 있어요' : `방은 ${nice(r.closeDay)}에 닫히고 결과만 남아요`)));
  scrollTo(0, scroll);
  if (focus) document.querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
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
  const [nickBox, nick] = field('rnick', '닉네임', { maxlength: 10, required: true, value: store.get('ft.nick') || '' });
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
    } catch (x) { err.textContent = x.message; busy = btn.disabled = false; }
  } },
  h('div', { class: 'step' }, h('h2', { id: 'at' }, '얼마나 보탤까요?'), h('button', { type: 'button', class: 'text', style: null, onclick: () => d.close() }, '닫기')),
  h('div', {}, h('div', { class: 'step' }, h('button', { type: 'button', 'aria-label': `${steps[0]}${unit} 줄이기`, onclick: () => bump(-steps[0]) }, '−'), h('div', {}, n, h('span', {}, unit)), h('button', { type: 'button', 'aria-label': `${steps[0]}${unit} 늘리기`, onclick: () => bump(steps[0]) }, '+')), hint,
    h('div', { class: 'chips even' }, steps.map((v) => h('button', { type: 'button', onclick: () => bump(v) }, time && v === 60 ? '+1시간' : `+${v}${unit}`)))),
  nickBox, noteBox, dayBox, err, btn));
  d.querySelector('.step .text').style.cssText = 'width:auto;height:44px;background:none;font-size:15px;color:var(--soft);font-weight:500';
  document.body.append(d); fit(); d.showModal(); btn.focus({ preventScroll: true }); d.scrollTop = 0;
}

/* ---------- 보탠 직후 ---------- */
function after({ room: r, me }, amount, before) {
  const part = (amount / r.goal) * 100, pct = part >= 1 ? Math.floor(part) + '%' : part >= 0.1 ? part.toFixed(1) + '%' : '조금';
  const hit = before < r.goal && r.total >= r.goal, back = () => { paint(); scrollTo(0, 0); };
  const card = `${r.name}, 지금 ${say(r.total, r)}! 같이 채워요`;
  if (hit) {
    show(h('div', { class: 'pad mid', 'data-after': true }, h('br'), h('p', {}, r.name), h('h1', { class: 'big long', tabindex: -1 }, `${say(r.goal, r)} 달성`)), h('div', { class: 'pad' }, h('br'), clover(256, '네 잎이 모두 채워진 클로버', 1)),
      h('div', { class: 'pad mid' }, h('br'), h('h2', {}, `${r.people}명이 함께 채웠어요`), h('p', {}, `마지막 잎은 ${me.nick}님이 채웠어요`)),
      h('div', { class: 'foot stack' }, h('button', { class: 'cta', onclick: () => invite(r, `${r.name}, ${say(r.goal, r)} 달성!`) }, '달성 소식 알리기'), h('button', { class: 'cta line', onclick: back }, '방으로 돌아가기')));
    app.className = 'done';
  } else {
    show(h('div', { class: 'pad mid', 'data-after': true }, h('br'), h('h1', { tabindex: -1 }, `${me.nick}님이 ${pct} 채웠어요`), h('p', { class: 'soft' }, `${say(before, r)}에서 ${say(r.total, r)}${tail(say(r.total, r)) ? '이' : '가'} 됐어요`)),
      h('div', { class: 'pad' }, h('br'), clover(248, '방금 보탠 만큼 노랗게 채워진 네잎클로버', Math.min(1, before / r.goal), share(r))),
      h('p', { class: 'pad mid' }, h('br'), r.total >= r.goal ? '목표를 넘어서도 함께하고 있어요' : `노란 부분이 방금 보탠 ${say(amount, r)}${tail(say(amount, r)) ? '이에요' : '예요'}`),
      h('div', { class: 'foot stack' }, h('button', { class: 'cta', onclick: () => invite(r, card) }, '친구에게 알리기'), h('p', {}, h('button', { class: 'text', onclick: back }, '방으로 돌아가기'))));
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

function route() {
  document.querySelectorAll('dialog').forEach((d) => d.remove());
  const m = location.pathname.match(/^\/r\/([0-9A-Za-z]+)\/?$/);
  if (m) { const id = m[1].toUpperCase(); if (location.pathname !== '/r/' + id) history.replaceState(null, '', '/r/' + id); return room(id); }
  leave(); current = null;
  if (location.pathname === '/new') return create();
  if (location.pathname !== '/') return show(top(), h('div', { class: 'pad' }, h('h1', {}, '없는 주소예요')), h('div', { class: 'foot' }, h('a', { class: 'cta', href: '/' }, '첫 화면으로')));
  home();
}
addEventListener('popstate', route);
route();
