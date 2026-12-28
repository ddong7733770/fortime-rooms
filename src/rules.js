// 방의 규칙을 한곳에 모았습니다. 숫자를 바꾸고 싶으면 여기만 고치면 됩니다.
export const DAY = 86400000;
export const KST = 9 * 3600000;
export const RULES = {
  maxDays: 90, // 마감일은 오늘부터 최대 며칠
  celebrateDays: 7, // 달성(또는 마감) 뒤 방을 열어 두는 기간
  editHours: 24, // 본인 기록을 지울 수 있는 시간
  backDays: 6, // 며칠 전 기록까지 넣을 수 있는지
  bigShare: 0.3, // 한 번에 목표의 이 비율을 넘으면 되묻기
  guestRecords: 3, // 가입하지 않은 사람이 방마다 남길 수 있는 기록 수
  capMin: 5, capMax: 10000, // '같이할래요' 방의 인원
  publicRooms: 5, // 한 사람이 동시에 참여할 수 있는 '같이할래요' 방
  noticeHours: 24, // 링크로만 열었던 방을 공개로 바꿀 때 참여자에게 먼저 알리는 시간
  idleDays: 7, // 이만큼 기록이 없으면 방장이 내보낼 수 있음
  hideReports: 3, // 이만큼 신고가 쌓이면 목록에서 숨김
  aboutMax: 100, aboutPhotos: 3, // 방 설명과 사진
  postMax: 30, postsPerDay: 20, photosPerDay: 5, // 게시판: 한 사람이 하루에 쓸 수 있는 글과 사진
  roomPhotos: 1000, // 방 하나에 둘 수 있는 게시판 사진
  photoBytes: 500000,
  wordMax: 6,
  checks: [15, 30, 45, 60], checkDefault: 30, graceMinutes: 5, // 타이머 중간 체크 간격(분)과 기다리는 시간
  leaseSeconds: 100, // 공부 타이머: 이만큼 소식이 없으면 다른 곳으로 간 것으로 보고 멈춤
  ranks: 30, // 순위에 보여 주는 사람 수. 내 순위는 따로 붙입니다
  nameMax: 20, nickMax: 10, noteMax: 30,
};
// 저장은 항상 정수로 합니다. 거리는 m, 시간은 분, 횟수는 그대로.
export const UNITS = {
  km: { base: 1000, dayMax: 100000, goalMax: 100000 * 1000 },
  hour: { base: 60, dayMax: 720, goalMax: 100000 * 60 },
  count: { base: 1, dayMax: null, goalMax: 10000000 },
};
// 대표 이모티콘. 여기 있는 것만 고를 수 있습니다
export const FACES = [...'🙂😎🤓🥳😴🤗🐰🐻🐱🐶🐼🦊🐯🐸🐧🐥🦉🐢🌱🌷🌻🍀🌙⭐🔥🏃🚶🚴🏊🧘📚✏🎧🎨☕🍎'];
export const TOPICS = ['달리기', '걷기', '독서', '공부', '봉사활동', '계단 오르기', '기타'];

// 건강 앱에서 무엇을 가져올지. 달리기 방은 달리기 운동만, 걷기 방은 움직인 거리 전체입니다
export function metricOf(room) {
  if (room.unit === 'km') return room.topic === '달리기' ? 'run' : room.topic === '걷기' ? 'walk' : null;
  if (room.unit === 'count') return room.word === '걸음' ? 'steps' : room.word === '층' ? 'floors' : null;
  return null;
}

// '같이할래요' 모집 조건
export function checkPub(b) {
  if (!b || !Number.isInteger(b.cap) || b.cap < RULES.capMin || b.cap > RULES.capMax) throw new Problem(`인원은 ${RULES.capMin}명에서 ${RULES.capMax}명까지 정할 수 있어요`);
  return { cap: b.cap };
}
export const isPublic = (room, now) => Boolean(room.pub && now >= room.pub.from);

export const dayOf = (ms) => new Date(ms + KST).toISOString().slice(0, 10);
export const startOf = (day) => Date.parse(day + 'T00:00:00Z') - KST;
export const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(Date.parse(s)).toISOString().slice(0, 10) === s;

export function phaseOf(room, now) {
  const end = startOf(room.endDay) + DAY;
  if (room.doneAt) return now >= room.doneAt + RULES.celebrateDays * DAY ? 'closed' : 'done';
  if (now >= end) return now >= end + RULES.celebrateDays * DAY ? 'closed' : 'ended';
  return 'open';
}
export function closeTime(room) {
  return (room.doneAt || startOf(room.endDay) + DAY) + RULES.celebrateDays * DAY;
}

const BAD = ['시발', '씨발', '병신', '개새끼', '좆', '지랄', '느금마', 'fuck', 'shit'];
const CONTACT = /(https?:|www\.|\.(com|net|kr|io|me)\b|@[a-z0-9_.]{3,}|open\.kakao|0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4})/i;
export function cleanText(v, max, label, required = true) {
  const s = typeof v === 'string' ? v.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim() : '';
  if (required && !s) throw new Problem(`${label}을 적어 주세요`);
  if ([...s].length > max) throw new Problem(`${max}자까지 적을 수 있어요 (${label})`);
  if (CONTACT.test(s)) throw new Problem('연락처나 링크는 적을 수 없어요');
  const flat = s.toLowerCase().replace(/[\s.\-_*]/g, '');
  if (BAD.some((w) => flat.includes(w))) throw new Problem('다른 말로 바꿔 주세요');
  return s;
}
export class Problem extends Error { constructor(m, status = 400) { super(m); this.status = status; } }

export function checkRoom(b, now) {
  const unit = UNITS[b.unit]; if (!unit) throw new Problem('단위를 골라 주세요');
  const name = cleanText(b.name, RULES.nameMax, '방 이름');
  const host = cleanText(b.nick, RULES.nickMax, '닉네임');
  const topic = TOPICS.includes(b.topic) ? b.topic : '기타';
  const goal = b.goal;
  if (!Number.isInteger(goal) || goal < unit.base || goal > unit.goalMax) throw new Problem('목표 숫자를 확인해 주세요');
  if (!isDay(b.endDay)) throw new Problem('마감일을 골라 주세요');
  const today = dayOf(now), last = dayOf(now + RULES.maxDays * DAY);
  if (b.endDay < today) throw new Problem('마감일은 오늘부터 고를 수 있어요');
  if (b.endDay > last) throw new Problem(`마감일은 ${RULES.maxDays}일 안에서 고를 수 있어요`);
  let word = '', dayMax = unit.dayMax;
  if (b.unit === 'count') {
    word = cleanText(b.word, RULES.wordMax, '단위'); if (/\d/.test(word)) throw new Problem('단위에는 숫자를 넣을 수 없어요');
    dayMax = b.dayMax;
    if (!Number.isInteger(dayMax) || dayMax < 1 || dayMax > unit.goalMax) throw new Problem('하루 상한을 확인해 주세요');
  }
  const about = cleanText(b.about ?? '', RULES.aboutMax, '방 설명', false);
  const spec = { name, host, topic, about, unit: b.unit, word, goal, dayMax, endDay: b.endDay };
  if (b.unit === 'hour') spec.check = RULES.checks.includes(b.check) ? b.check : RULES.checkDefault;
  // 건강 앱으로 잴 수 있는 방만 '건강 앱 기록만'을 고를 수 있습니다
  return { ...spec, only: b.only === true && metricOf(spec) !== null };
}
export function checkRecord(b, room, now) {
  const nick = cleanText(b.nick, RULES.nickMax, '닉네임');
  const note = cleanText(b.note ?? '', RULES.noteMax, '한마디', false);
  if (!Number.isInteger(b.amount) || b.amount < 1) throw new Problem('보탤 양을 확인해 주세요');
  if (!isDay(b.day)) throw new Problem('날짜를 확인해 주세요');
  const today = dayOf(now);
  if (b.day > today) throw new Problem('앞으로 할 일은 아직 보탤 수 없어요');
  if (b.day < dayOf(now - RULES.backDays * DAY) || b.day < dayOf(room.createdAt)) throw new Problem('너무 지난 날짜예요');
  if (typeof b.id !== 'string' || !/^[0-9a-f-]{36}$/.test(b.id)) throw new Problem('다시 시도해 주세요');
  return { id: b.id, nick, note, amount: b.amount, day: b.day };
}

export function checkHealth(b, room, from, now) {
  const today = dayOf(now), first = [dayOf(now - RULES.backDays * DAY), dayOf(room.createdAt), from].sort().at(-1), last = today < room.endDay || room.doneAt ? today : room.endDay;
  if (!Array.isArray(b.days) || b.days.length > 14) throw new Problem('건강 앱 기록을 읽지 못했어요');
  const seen = new Map();
  for (const d of b.days) {
    if (!d || !isDay(d.day) || !Number.isInteger(d.amount) || d.amount < 0) throw new Problem('건강 앱 기록을 읽지 못했어요');
    if (d.day >= first && d.day <= last) seen.set(d.day, Math.min(d.amount, room.dayMax));
  }
  return seen;
}

/* ---------- 아이폰 단축어 ----------
 * 단축어는 건강 앱 기록을 줄 단위 글자로 보냅니다: 값 목록, 시작일 목록, 출처 목록.
 * 아이폰과 애플워치가 같은 걸음을 각각 적으므로 출처끼리 더하지 않고, 하루마다 가장 큰 출처 하나만 씁니다. */
export const SHORTCUT = ['walk', 'steps', 'floors']; // 단축어로는 달리기만 따로 뽑을 수 없습니다
const lines = (v) => (Array.isArray(v) ? v.map(String) : typeof v === 'number' ? [String(v)] : typeof v === 'string' ? v.split(/\r?\n/) : []).map((x) => x.normalize('NFC').trim()).filter(Boolean);
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function dayIn(t) {
  let m = t.match(/(\d{4})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})/), y, mo, d;
  if (m) [, y, mo, d] = m;
  else if ((m = t.match(/([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/))) { y = m[3]; mo = MONTHS.indexOf(m[1].toLowerCase()) + 1; d = m[2]; }
  else if ((m = t.match(/(\d{1,2}) ([A-Za-z]{3})[a-z]*\.? (\d{4})/))) { y = m[3]; mo = MONTHS.indexOf(m[2].toLowerCase()) + 1; d = m[1]; }
  else return null;
  const s = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return isDay(s) ? s : null;
}
export function readShortcut(b, metric) {
  const amounts = lines(b.amount), days = lines(b.day), from = lines(b.from);
  if (!amounts.length) return [];
  if (amounts.length > 5000) throw new Problem('기록이 너무 많아요. 시작일을 최근 2일로 줄여 주세요');
  if (days.length !== amounts.length) throw new Problem('day 칸에 건강 샘플의 시작일을 넣어 주세요');
  if (from.length !== amounts.length) throw new Problem('from 칸에 건강 샘플의 소스(출처)를 넣어 주세요');
  const sums = new Map();
  amounts.forEach((t, i) => {
    const m = t.replace(/,/g, '').match(/^(\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*(\S*)/i), day = dayIn(days[i]);
    if (!m) throw new Problem('amount 칸에 건강 샘플의 값을 넣어 주세요');
    if (!day) throw new Problem('day 칸에 건강 샘플의 시작일을 넣어 주세요');
    if (/^(건강|health)$/i.test(from[i])) return; // 건강 앱에 손으로 적은 기록
    const unit = m[2].toLowerCase(), scale = metric !== 'walk' ? 1 : unit === 'm' ? 1 : /^mi/.test(unit) ? 1609.344 : 1000;
    const one = sums.get(day) || sums.set(day, new Map()).get(day); one.set(from[i], (one.get(from[i]) || 0) + Number(m[1]) * scale);
  });
  return [...sums].sort((a, b2) => (a[0] < b2[0] ? 1 : -1)).slice(0, 7).map(([day, one]) => ({ day, amount: Math.round(Math.max(...one.values())) }));
}
