// ---------- 한국어 날짜·시간 인식 ----------
// 날짜(12/10, 12월 10일, 2027.1.5)·상대(오늘/내일/모레/글피)·요일(화요일, (화), 다음주 화요일)이 있어야 일정으로 봄.
// 시간만 있는 줄은 무시(예: "3:3 경찰과 도둑" 같은 오인식 방지).
const WD = { '일': 0, '월': 1, '화': 2, '수': 3, '목': 4, '금': 5, '토': 6 };
function parseWhen(text, now) {
  now = now || new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let date = null, spans = [];
  const take = (m) => spans.push([m.index, m.index + m[0].length]);
  let m;
  // 1) 연.월.일 / 월/일 / 월.일
  // 슬래시(12/10)는 느슨하게, 점(12.10)은 앞뒤가 띄어쓰기일 때만 (v1.2, 3.5배속 같은 오인식 방지)
  if ((m = /(?<![\w.])((20\d{2})[./-])?(1[0-2]|0?[1-9])\s*\/\s*(3[01]|[12]\d|0?[1-9])(?![\d:.\/])/.exec(text)) ||
      (m = /(?<![\w.])((20\d{2})[.-])?(1[0-2]|0?[1-9])\.(3[01]|[12]\d|0?[1-9])\.?(?=$|\s|\()/.exec(text))) {
    const y = m[2] ? +m[2] : null, mo = +m[3] - 1, d = +m[4];
    date = new Date(y || today.getFullYear(), mo, d);
    if (!y && date < new Date(today.getTime() - 30 * 864e5)) date.setFullYear(date.getFullYear() + 1);
    take(m);
  }
  // 2) N월 N일
  if (!date && (m = /((20\d{2})\s*년\s*)?(1[0-2]|0?[1-9])\s*월\s*(3[01]|[12]\d|0?[1-9])\s*일/.exec(text))) {
    const y = m[2] ? +m[2] : null;
    date = new Date(y || today.getFullYear(), +m[3] - 1, +m[4]);
    if (!y && date < new Date(today.getTime() - 30 * 864e5)) date.setFullYear(date.getFullYear() + 1);
    take(m);
  }
  // 3) 오늘·내일·모레·글피
  if (!date && (m = /(오늘|내일|낼|모레|글피)/.exec(text))) {
    const add = { '오늘': 0, '내일': 1, '낼': 1, '모레': 2, '글피': 3 }[m[1]];
    date = new Date(today.getTime()); date.setDate(date.getDate() + add); take(m);
  }
  // 4) (이번주|다음주|다다음주)? X요일 / (X)
  if (!date && (m = /(이번\s*주|담주|다음\s*주|다다음\s*주)?\s*([월화수목금토일])요일|(이번\s*주|담주|다음\s*주|다다음\s*주)?\s*\(([월화수목금토일])\)/.exec(text))) {
    const wk = (m[1] || m[3] || '').replace(/\s/g, '');
    const target = WD[m[2] || m[4]];
    let d = new Date(today.getTime());
    if (wk === '다음주' || wk === '담주' || wk === '다다음주') {
      // 다음 주 월요일 기준
      const toMon = ((8 - d.getDay()) % 7) || 7;
      d.setDate(d.getDate() + toMon + (wk === '다다음주' ? 7 : 0));
      d.setDate(d.getDate() + ((target + 6) % 7)); // 월=0 … 일=6
    } else if (wk === '이번주') {
      const mon = new Date(d.getTime()); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      d = mon; d.setDate(mon.getDate() + ((target + 6) % 7));
    } else {
      d.setDate(d.getDate() + ((target - d.getDay() + 7) % 7)); // 오늘 포함 다가오는 그 요일
    }
    date = d; take(m);
  } else if (date && (m = /\(?([월화수목금토일])(요일|\))/.exec(text))) {
    take(m); // "12/10(수)" 의 요일 표기는 지우기만
  }
  if (!date) return null;

  // 시간
  let h = null, mi = 0;
  if ((m = /(오전|오후|아침|낮|저녁|밤|새벽)?\s*(2[0-3]|[01]?\d):([0-5]\d)(?!\d)/.exec(text))) {
    h = +m[2]; mi = +m[3]; h = ampm(m[1], h, true); take(m);
  } else if ((m = /(오전|오후|아침|낮|저녁|밤|새벽)?\s*(1[0-2]|[1-9]|1[3-9]|2[0-4])\s*시\s*(?:(반)|([0-5]?\d)\s*분)?/.exec(text))) {
    h = +m[2]; mi = m[3] ? 30 : (m[4] ? +m[4] : 0); h = ampm(m[1], h, false); take(m);
  }
  if (h != null) date.setHours(h, mi, 0, 0);

  // 제목: 날짜·시간 표기를 뺀 나머지
  let title = text;
  spans.sort((a, b) => b[0] - a[0]).forEach(([a, b]) => { title = title.slice(0, a) + ' ' + title.slice(b); });
  title = title.replace(/[@~\-–,·|]+\s*$/, '').replace(/^\s*[@~\-–,·|]+/, '').replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').trim();
  return { date, hasTime: h != null, title: title || text.trim() };
}
function ampm(word, h, colon) {
  if (word === '오후' || word === '저녁' || word === '밤') return h < 12 ? h + 12 : h;
  if (word === '낮') return h < 6 ? h + 12 : h;
  if (word === '오전' || word === '아침' || word === '새벽') return h === 12 ? 0 : h;
  if (colon) return h;
  if (h >= 1 && h <= 8) return h + 12; // 오전·오후 없으면: 9~11시 오전, 12~8시 오후
  return h === 24 ? 0 : h;
}
