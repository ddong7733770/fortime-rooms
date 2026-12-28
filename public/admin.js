/* 관리자 화면. 관리자로 들어올 때만 불러옵니다 */
const DEVICE = { iphone: '아이폰', ipad: '아이패드', android: '안드로이드폰', tablet: '안드로이드 태블릿', windows: '윈도우 PC', mac: '맥', other: '기타' };
const BY = [['day', '일'], ['week', '주'], ['month', '월'], ['year', '연도'], ['all', '전체']];
const names = new Intl.DisplayNames(['ko'], { type: 'region' }), land = (c) => { if (c === 'XX') return '알 수 없음'; try { return names.of(c); } catch { return c; } };
const nf = (n) => n.toLocaleString('ko-KR');
const add = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
const md = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`;
const title = (by, d) => (by === 'day' ? `${d.slice(0, 4)}년 ${md(d)} ${'일월화수목금토'[new Date(d).getUTCDay()]}요일` : by === 'week' ? `${md(d)}부터 ${md(add(d, 6))}까지` : by === 'month' ? `${d.slice(0, 4)}년 ${+d.slice(5, 7)}월` : by === 'year' ? `${d.slice(0, 4)}년` : '전체 기간');
const tick = (by, d) => (by === 'month' ? +d.slice(5, 7) + '월' : by === 'year' ? d.slice(0, 4) : `${+d.slice(5, 7)}/${+d.slice(8)}`);

export function admin(t) {
  const { h, call, show, top, go, ask, toast, say, faceOf, view } = t, base = '/api/admin';
  const out = async () => { await call(base + '/out', 'POST').catch(() => {}); go('/privacy'); toast('관리자 모드를 껐어요'); };
  const head = (on) => [top(h('button', { class: 'text', onclick: out }, '관리자 나가기')), h('div', { class: 'pad' }, h('h1', {}, '관리자'), h('div', { class: 'tabs', role: 'navigation', 'aria-label': '관리자 메뉴' }, [['stats', '방문 통계', '/admin'], ['rooms', '방과 글', '/admin/rooms']].map(([k, label, to]) => h('button', { 'aria-current': on === k ? 'page' : null, 'aria-selected': on === k ? 'true' : null, onclick: () => go(to) }, label))))];
  const body = h('div', { class: 'pad admin' }), here = location.pathname, still = () => location.pathname === here;
  const fail = (e) => { if (!still()) return; if (e.status === 401 || e.status === 503) { go('/privacy', true); if (e.status === 401) t.enter(); else toast(e.message); return; } body.replaceChildren(h('p', { class: 'soft mid none' }, e.message)); };
  document.title = '관리자, forTime';
  const id = here.match(/^\/admin\/([2-9A-HJ-NP-Z]{8})$/)?.[1];
  show(...head(here === '/admin' ? 'stats' : 'rooms'), body);
  if (id) detail(); else if (here === '/admin/rooms') rooms(); else stats('day');

  /* ---------- 방문 통계 ---------- */
  async function stats(by, at) {
    let d; try { d = await call(`${base}/stats?by=${by}${at ? '&at=' + at : ''}`); } catch (e) { return fail(e); } if (!still()) return;
    const diff = d.before === null ? null : d.people - d.before, max = Math.max(1, ...d.line.map((x) => x.people)), word = { day: '전날', week: '전주', month: '전달', year: '전해' }[by];
    const bars = d.line.map((x) => { const i = h('i', {}); i.style.height = x.people ? Math.max(3, (x.people / max) * 100) + '%' : '0'; const text = `${title(by, x.day)}: 방문자 ${nf(x.people)}명, 방문 ${nf(x.visits)}번`; return h('button', { class: 'col', 'aria-pressed': String(x.day === d.day), 'aria-label': text, 'data-tip': `${nf(x.people)}명`, onclick: () => stats(by, x.day) }, h('span', { class: 'plot' }, h('b', {}, nf(x.people)), i), h('small', {}, tick(by, x.day))); });
    const list = (name, rows, label) => { const top1 = Math.max(1, ...rows.map((r) => r.people)), draw = (all) => box.replaceChildren(h('h2', {}, name), rows.length ? h('ul', { class: 'share' }, (all ? rows : rows.slice(0, 10)).map((r) => { const i = h('i', {}); i.style.width = (r.people / top1) * 100 + '%'; return h('li', {}, h('div', { class: 'between' }, h('b', {}, label(r.k)), h('span', {}, h('b', {}, nf(r.people) + '명'), h('span', { class: 'soft small' }, ` ${d.people ? Math.round((r.people / d.people) * 100) : 0}%, 방문 ${nf(r.visits)}번`))), h('div', { class: 'gauge', 'aria-hidden': 'true' }, i)); })) : h('p', { class: 'soft none' }, '이 기간에는 방문이 없어요'), !all && rows.length > 10 ? h('button', { class: 'text', onclick: () => draw(true) }, `나머지 ${rows.length - 10}곳 더 보기`) : ''), box = h('section', {}); draw(false); return box; };
    body.replaceChildren(
      h('div', { class: 'chips', role: 'group', 'aria-label': '기간' }, BY.map(([k, label]) => h('button', { 'aria-pressed': String(k === by), onclick: () => stats(k, k === 'all' || by === 'all' ? null : d.day) }, label))),
      h('div', { class: 'turn' }, by === 'all' ? null : h('button', { 'aria-label': '이전 기간', disabled: !d.prev, onclick: () => stats(by, d.prev) }, '‹'), h('b', { 'aria-live': 'polite' }, title(by, d.day)), by === 'all' ? null : h('button', { 'aria-label': '다음 기간', disabled: !d.next, onclick: () => stats(by, d.next) }, '›')),
      h('div', { class: 'heads' }, h('div', {}, h('span', { class: 'soft small' }, '방문자'), h('strong', {}, nf(d.people) + '명'), h('span', { class: 'soft tiny' }, diff === null ? (by === 'all' && d.since ? `${d.since.slice(0, 4)}년 ${md(d.since)}부터` : '') : diff ? `${word}보다 ${nf(Math.abs(diff))}명 ${diff > 0 ? '많아요' : '적어요'}` : `${word}과 같아요`)), h('div', {}, h('span', { class: 'soft small' }, '방문'), h('strong', {}, nf(d.visits) + '번'), h('span', { class: 'soft tiny' }, d.people ? `한 사람이 ${nf(Math.round((d.visits / d.people) * 10) / 10)}번` : ''))),
      ...(bars.length ? [h('section', {}, h('h2', {}, '방문자 흐름'), h('div', { class: 'bars' }, bars), h('details', {}, h('summary', {}, '숫자로 보기'), h('table', {}, h('thead', {}, h('tr', {}, ['기간', '방문자', '방문'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, [...d.line].reverse().map((x) => h('tr', {}, h('td', {}, title(by, x.day)), h('td', {}, nf(x.people)), h('td', {}, nf(x.visits))))))))] : []),
      h('div', { class: 'pair' }, list('국가별', d.countries, land), list('디바이스별', d.devices, (k) => DEVICE[k] || k)),
      h('p', { class: 'note' }, '방문자는 기간마다 기기 한 대를 한 번만 세요. 방문은 30분 넘게 쉬었다가 다시 들어오면 새로 세요. 관리자 모드로 들어온 기기와 검색 로봇은 빼요. 한국 시간 기준이에요.'), h('br'));
  }

  /* ---------- 방 목록 ---------- */
  function rooms() {
    let only = '', rows = [], turn = 0, wait; const ul = h('ul', { class: 'my list' }), info = h('p', { class: 'soft small', 'aria-live': 'polite' }), more = h('button', { class: 'cta line', hidden: true, onclick: () => load(rows.length) }, '더 보기');
    const q = h('input', { type: 'search', maxlength: 40, placeholder: '방 이름, 방장, 방 주소로 찾기', 'aria-label': '방 찾기', oninput: () => { clearTimeout(wait); wait = setTimeout(() => load(0), 300); } }), chips = h('div', { class: 'chips', role: 'group', 'aria-label': '거르기' });
    const pick = () => chips.replaceChildren(...[['', '모든 방'], ['flag', '신고된 방'], ['post', '글이 있는 방']].map(([k, label]) => h('button', { 'aria-pressed': String(k === only), onclick: () => { only = k; pick(); load(0); } }, label)));
    async function load(from) {
      const link = q.value.trim().match(/\/r\/([0-9A-Za-z]{8})/), word = link ? link[1] : q.value.trim(), n = ++turn; let d; try { d = await call(`${base}/rooms?q=${encodeURIComponent(word)}&only=${only}&from=${from}`); } catch (e) { return fail(e); } if (n !== turn || !still()) return;
      rows = from ? [...rows, ...d.rooms] : d.rooms; more.hidden = !d.more; info.textContent = `방 ${nf(d.count)}개`;
      const code = /^[2-9A-HJ-NP-Z]{8}$/i.test(word) && !rows.some((r) => r.id === word.toUpperCase()) ? h('li', {}, h('a', { href: '/admin/' + word.toUpperCase() }, h('span', {}, `${word.toUpperCase()} 방 바로 열기`))) : null;
      ul.replaceChildren(...[code, ...rows.map((r) => h('li', {}, h('a', { href: '/admin/' + r.id }, h('div', { class: 'body' }, h('b', {}, r.name), ' ', r.flags ? h('span', { class: 'tag warn' }, `신고 ${nf(r.flags)}`) : null, r.closed ? h('span', { class: 'tag' }, '닫힘') : r.pub ? h('span', { class: 'tag' }, '같이할래요') : null, h('div', { class: 'soft tiny' }, [r.host && `방장 ${r.host}`, r.topic, r.closed ? null : `${nf(r.people)}명`, r.closed ? null : `글 ${nf(r.posts)}개`].filter(Boolean).join(', '))), h('span', { class: 'soft small' }, '열기'))))].filter(Boolean));
      if (!rows.length && !code) ul.replaceChildren(h('li', { class: 'soft mid none' }, only === 'flag' ? '신고된 방이 없어요' : '찾는 방이 없어요'));
    }
    pick(); body.replaceChildren(h('div', { class: 'tools' }, q, chips), info, ul, more, h('p', { class: 'note gapup' }, '이 기능을 넣기 전에 만든 방은 누군가 다시 열면 목록에 나타나요. 방 주소를 붙여 넣으면 바로 열 수 있어요.'), h('br')); load(0);
  }

  /* ---------- 방 하나 ---------- */
  async function detail() {
    let d; try { d = await call(`${base}/rooms/${id}`); } catch (e) { return fail(e); } if (!still()) return;
    const r = d.room, act = async (b, msg) => { await call(`${base}/rooms/${id}`, 'POST', b); if (b.do === 'erase') { go('/admin/rooms', true); toast(msg); return; } const y = scrollY; await detail(); scrollTo(0, y); toast(msg); };
    const btn = (label, name, run, cls) => h('button', { class: cls || null, 'aria-label': `${name} ${label}`, onclick: run }, label);
    // 글자를 고치는 창. extra는 사진 빼기 같은 선택 칸
    const edit = (head1, value, max, job, extra) => {
      const input = h(max > 30 ? 'textarea' : 'input', { id: 'atext', maxlength: max, autocomplete: 'off', rows: 3 }), box = extra && h('input', { type: 'checkbox', id: 'aextra' }), err = h('p', { class: 'err', role: 'alert' }), save = h('button', { class: 'cta' }, '저장'); input.value = value;
      const dlg = h('dialog', { 'aria-labelledby': 'at', onclose: () => dlg.remove() }, h('form', { novalidate: true, onsubmit: async (e) => { e.preventDefault(); save.disabled = true; err.textContent = ''; try { await act({ ...job, text: input.value, ...(box?.checked ? extra[1] : {}) }, '고쳤어요'); dlg.close(); } catch (x) { err.textContent = x.message; save.disabled = false; } } }, h('div', { class: 'step' }, h('h2', { id: 'at' }, head1), h('button', { type: 'button', class: 'text plain', onclick: () => dlg.close() }, '닫기')), h('div', {}, h('label', { for: 'atext' }, `내용 (${max}자까지)`), input), extra ? h('label', { class: 'check', for: 'aextra' }, box, extra[0]) : null, err, save)); document.body.append(dlg); dlg.showModal(); input.focus();
    };
    const editRoom = () => {
      const name = h('input', { id: 'aname', maxlength: 20, value: r.name, autocomplete: 'off' }), about = h('textarea', { id: 'aabout', maxlength: 100, rows: 3 }), err = h('p', { class: 'err', role: 'alert' }), save = h('button', { class: 'cta' }, '저장'); about.value = r.about || ''; let photos = [...r.photos];
      const slots = h('div', { class: 'thumbs' }), draw = () => slots.replaceChildren(...photos.map((p, i) => h('div', { class: 'slot' }, h('img', { src: `/p/${id}/${p}`, alt: `방 사진 ${i + 1}` }), h('button', { type: 'button', 'aria-label': `사진 ${i + 1} 빼기`, onclick: () => { photos = photos.filter((x) => x !== p); draw(); } }, '×')))); draw();
      const dlg = h('dialog', { 'aria-labelledby': 'art', onclose: () => dlg.remove() }, h('form', { novalidate: true, onsubmit: async (e) => { e.preventDefault(); save.disabled = true; err.textContent = ''; try { await act({ do: 'room', name: name.value, about: about.value, photos }, '고쳤어요'); dlg.close(); } catch (x) { err.textContent = x.message; save.disabled = false; } } }, h('div', { class: 'step' }, h('h2', { id: 'art' }, '방 이름과 설명'), h('button', { type: 'button', class: 'text plain', onclick: () => dlg.close() }, '닫기')), h('div', {}, h('label', { for: 'aname' }, '방 이름'), name), r.phase === 'closed' ? null : h('div', {}, h('label', { for: 'aabout' }, '방 설명'), about, slots), err, save)); document.body.append(dlg); dlg.showModal();
    };
    const mark = (x) => [x.hidden ? h('span', { class: 'tag warn' }, '숨겨짐') : null, x.flags ? h('span', { class: 'tag warn' }, `신고 ${x.flags}`) : null, x.edited ? h('span', { class: 'tag' }, '관리자가 고침') : null];
    // 더 보기가 있는 목록
    const group = (kind, name, none, row) => { const ul = h('ul', { class: 'posts' }, d[kind].map(row)); let n = d[kind].length; const more = h('button', { class: 'cta line', hidden: !d[kind + 'More'], onclick: async () => { try { const x = await call(`${base}/rooms/${id}?more=${kind}&from=${n}`); ul.append(...x[kind].map(row)); n += x[kind].length; more.hidden = !x[kind + 'More']; } catch (e) { toast(e.message); } } }, '더 보기'); return h('section', {}, h('h2', {}, name), n ? ul : h('p', { class: 'soft none' }, none), more); };
    body.replaceChildren(h('p', {}, h('a', { class: 'text back', href: '/admin/rooms' }, '‹ 방 목록')),
      h('section', { class: 'card' }, h('h2', {}, r.name), h('p', { class: 'soft small' }, [r.host && `방장 ${r.host}`, r.topic, `${say(r.total, r)} / ${say(r.goal, r)}`, `${md(r.endDay)} 마감`, r.phase === 'closed' ? '닫힌 방' : null].filter(Boolean).join(', ')), r.about ? h('p', {}, r.about) : null,
        r.photos.length ? h('div', { class: 'thumbs' }, r.photos.map((p, i) => h('button', { 'aria-label': `방 사진 ${i + 1} 크게 보기`, onclick: () => view(`/p/${id}/${p}`, '방 사진') }, h('img', { src: `/p/${id}/${p}`, alt: '' })))) : null,
        d.reports ? h('p', { class: 'note' }, `방 신고 ${nf(d.reports)}건${r.pub?.hidden ? ', 같이할래요 목록에서 숨겨져 있어요' : ''} `, h('button', { class: 'text', onclick: () => ask('신고를 지울까요?', '문제가 없는 방이면 신고를 비우고 다시 목록에 보여요.', '신고 비우기', () => act({ do: 'clear' }, '신고를 비웠어요')) }, '신고 비우기')) : null,
        h('div', { class: 'acts' }, btn('고치기', '방', editRoom), h('a', { class: 'text back', href: '/r/' + id }, '방 보기'), btn('방 지우기', r.name, () => ask('이 방을 통째로 지울까요?', `"${r.name}"의 기록, 글, 사진이 모두 사라지고 되돌릴 수 없어요.`, '방 지우기', () => act({ do: 'erase' }, '방을 지웠어요')), 'del'))),
      ...(r.phase === 'closed' ? [h('p', { class: 'note' }, '닫힌 방이라 기록과 글은 이미 지워졌어요.')] : [
        group('posts', '게시판', '글이 없어요', (p) => h('li', {}, faceOf(p.face, p.nick), h('div', { class: 'body' }, h('div', {}, h('b', {}, p.nick), ' ', h('span', { class: 'soft tiny' }, md(t.kst(p.at))), ' ', mark(p)), p.text ? h('p', {}, p.text) : null, p.photo ? h('button', { class: 'shot', 'aria-label': '사진 크게 보기', onclick: () => view(`/p/${id}/${p.photo}`, '게시판 사진') }, h('img', { src: `/p/${id}/${p.photo}`, alt: '', loading: 'lazy' })) : null,
          h('div', { class: 'acts low' }, btn('고치기', p.nick + '님 글', () => edit('글 고치기', p.text, 30, { do: 'post', id: p.id }, p.photo ? ['사진 빼기', { photo: false }] : null)), p.hidden || p.flags ? btn(p.hidden ? '다시 보이기' : '신고 비우기', p.nick + '님 글', () => act({ do: 'show', id: p.id }, '바꿨어요').catch((e) => toast(e.message))) : null, btn('지우기', p.nick + '님 글', () => ask('이 글을 지울까요?', '되돌릴 수 없어요.', '지우기', () => act({ do: 'unpost', id: p.id }, '지웠어요')), 'del'))))),
        group('notes', '한마디', '한마디가 없어요', (n) => h('li', {}, faceOf(n.face, n.nick), h('div', { class: 'body' }, h('div', {}, h('b', {}, n.nick), ' ', h('span', { class: 'soft tiny' }, `${md(n.day)}, ${say(n.amount, r)}`), ' ', mark(n)), h('p', {}, n.note), h('div', { class: 'acts low' }, btn('고치기', n.nick + '님 한마디', () => edit('한마디 고치기', n.note, 30, { do: 'note', id: n.id })), btn('지우기', n.nick + '님 한마디', () => ask('이 한마디를 지울까요?', '보탠 숫자는 그대로 두고 한마디만 지워요.', '지우기', () => act({ do: 'note', id: n.id, text: '' }, '지웠어요')), 'del'))))),
        group('people', '닉네임', '참여한 사람이 없어요', (p) => h('li', {}, faceOf(p.face, p.nick), h('div', { class: 'body' }, h('b', {}, p.nick), h('div', { class: 'soft tiny' }, `${p.joined ? '회원' : '가입 전'}, ${say(p.mine, r)}`)), h('div', { class: 'acts' }, btn('고치기', p.nick, () => edit('닉네임 고치기', p.nick, 10, { do: 'nick', id: p.id }, p.face ? ['대표 사진 빼기', { face: false }] : null)))))]), h('br'));
  }
}
