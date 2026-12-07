// 스티커 메모 위젯 (Scriptable)
// - 앱에서 실행: 로그인 / 위젯에 띄울 메모 고르기 / 미리보기
// - 위젯 Parameter: [메모 코드(8자리) 또는 첫 줄 단어] [글자 크기]
//   예) a1b2c3d4 크게   /   장보기 18   /   크게   (메모를 비우면 가장 최근 메모)
//   글자 크기: 아주작게·작게·보통·크게·아주크게 또는 숫자(9~28)
const API_KEY = 'AIzaSyC7Wc3uWFB_gq7MDJQeX8rPKrnsRw8jgxw';
const PROJECT = 'sticky-memo-plus';
const WEB = 'https://yhaeeun89-png.github.io/sticky-memo/';
const KC = 'stickymemo.refresh';
const fm = FileManager.local();
const CACHE = fm.joinPath(fm.cacheDirectory(), 'stickymemo-cache.json');

// ---------- 로그인 ----------
async function signIn() {
  const a = new Alert();
  a.title = '스티커 메모 로그인';
  a.message = 'PC·아이폰 앱과 같은 이메일/비밀번호를 넣어주세요. 비밀번호는 저장하지 않아요.';
  a.addTextField('이메일');
  a.addSecureTextField('비밀번호');
  a.addAction('로그인'); a.addCancelAction('취소');
  if (await a.presentAlert() === -1) return false;
  const r = new Request('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + API_KEY);
  r.method = 'POST'; r.headers = { 'Content-Type': 'application/json' };
  r.body = JSON.stringify({ email: a.textFieldValue(0).trim(), password: a.textFieldValue(1), returnSecureToken: true });
  const j = await r.loadJSON();
  if (!j.refreshToken) {
    const m = new Alert(); m.title = '로그인 실패';
    m.message = /INVALID|EMAIL_NOT_FOUND|PASSWORD/.test(JSON.stringify(j)) ? '이메일 또는 비밀번호가 맞지 않아요.' : JSON.stringify(j.error || j);
    m.addAction('확인'); await m.present(); return false;
  }
  Keychain.set(KC, j.refreshToken);
  return true;
}
async function getToken() {
  if (!Keychain.contains(KC)) return null;
  const r = new Request('https://securetoken.googleapis.com/v1/token?key=' + API_KEY);
  r.method = 'POST'; r.headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
  r.body = 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(Keychain.get(KC));
  const j = await r.loadJSON();
  if (!j.id_token) { if (j.error) Keychain.remove(KC); return null; }
  Keychain.set(KC, j.refresh_token);
  return { token: j.id_token, uid: j.user_id };
}

// ---------- 메모 불러오기 ----------
const val = v => v == null ? undefined : (v.stringValue ?? (v.integerValue != null ? Number(v.integerValue) : undefined) ?? v.doubleValue ?? v.booleanValue);
const BASE = uid => `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/notes`;
const noImg = h => (h || '').replace(/<img[^>]*>/gi, '<img>'); // 사진 데이터는 위젯 메모리를 터뜨려서 버림
// 위젯용 가벼운 목록: 사진이 든 본문은 빼고 날짜·색만
async function listLite(t) {
  let out = [], page = '';
  do {
    const r = new Request(BASE(t.uid) + '?pageSize=300&mask.fieldPaths=updated&mask.fieldPaths=deleted&mask.fieldPaths=color' + (page ? '&pageToken=' + page : ''));
    r.headers = { Authorization: 'Bearer ' + t.token };
    const j = await r.loadJSON();
    for (const d of (j.documents || [])) {
      const f = d.fields || {};
      if (val(f.deleted)) continue;
      out.push({ id: d.name.split('/').pop(), color: val(f.color) || '#FFE5F1', updated: val(f.updated) || 0 });
    }
    page = j.nextPageToken;
  } while (page);
  return out.sort((a, b) => b.updated - a.updated);
}
async function fetchOne(t, id) {
  const r = new Request(BASE(t.uid) + '/' + encodeURIComponent(id));
  r.headers = { Authorization: 'Bearer ' + t.token };
  const txt = noImg(await r.loadString());
  const f = (JSON.parse(txt).fields) || {};
  return { id, html: val(f.html) || '', color: val(f.color) || '#FFE5F1', updated: val(f.updated) || 0 };
}
async function fetchNotes() {
  const t = await getToken();
  if (!t) return { needLogin: true };
  let notes = [], page = '';
  do {
    const r = new Request(BASE(t.uid) + '?pageSize=100' + (page ? '&pageToken=' + page : ''));
    r.headers = { Authorization: 'Bearer ' + t.token };
    const j = JSON.parse(noImg(await r.loadString()));
    for (const d of (j.documents || [])) {
      const f = d.fields || {};
      if (val(f.deleted)) continue;
      notes.push({ id: d.name.split('/').pop(), html: val(f.html) || '', color: val(f.color) || '#FFE5F1', updated: val(f.updated) || 0 });
    }
    page = j.nextPageToken;
  } while (page);
  notes.sort((a, b) => b.updated - a.updated);
  return { notes };
}
// 마지막으로 그린 메모를 저장 (인터넷이 끊겼을 때 사용)
function readCache() { try { return fm.fileExists(CACHE) ? JSON.parse(fm.readString(CACHE)) : {}; } catch (e) { return {}; } }
function saveCache(key, note) { try { const c = readCache(); c[key] = note; fm.writeString(CACHE, JSON.stringify(c)); } catch (e) {} }

// ---------- 메모 HTML → 줄 ----------
function decode(s) {
  return s.replace(/<img[^>]*>/gi, '🖼').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}
function toLines(html) {
  const lines = [];
  const re = /<hr[^>]*>|<li[^>]*>([\s\S]*?)<\/li>|<(div|p)([^>]*)>([\s\S]*?)<\/\2>|([^<]+)|<[^>]*>/gi;
  let m;
  while ((m = re.exec(html))) {
    if (m[0].toLowerCase().startsWith('<hr')) lines.push({ hr: true });
    else if (m[1] != null) lines.push({ t: '• ' + decode(m[1]) });
    else if (m[2]) {
      const cls = (m[3].match(/class="([^"]*)"/) || [])[1] || '';
      const todo = /\btodo\b/.test(cls), done = /\bdone\b/.test(cls);
      const inner = m[4];
      if (/<(div|p|hr)/i.test(inner)) { lines.push(...toLines(inner)); continue; }
      lines.push({ t: decode(inner), todo, done });
    } else if (m[5] && m[5].trim()) lines.push({ t: decode(m[5]) });
  }
  while (lines.length && !lines[0].hr && !(lines[0].t || '').trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].hr && !(lines[lines.length - 1].t || '').trim()) lines.pop();
  return lines;
}
const title = n => { const l = toLines(n.html).find(x => !x.hr && (x.t || '').trim()); return l ? l.t.trim() : '(빈 메모)'; };

// ---------- 색 ----------
function lum(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
}

// ---------- Parameter 읽기 ----------
const SIZE_WORDS = { '아주작게': 10.5, '작게': 12, '보통': 0, '크게': 16, '아주크게': 19, '특대': 22 };
const SIZE_NAMES = ['아주작게', '작게', '보통', '크게', '아주크게', '특대'];
function parseParam(param) {
  let size = 0, page = 1; const rest = [];
  for (const tok of (param || '').replace(/아주\s+/g, '아주').split(/[\s,]+/).filter(Boolean)) {
    const k = tok.replace(/\s/g, '');
    if (k in SIZE_WORDS) size = SIZE_WORDS[k];
    else if (/^([2-4])쪽$|^p([2-4])$|^이어(보기)?$/i.test(k)) { const m = k.match(/[2-4]/); page = m ? +m[0] : 2; }
    else if (/^\d{1,2}(\.\d)?(pt|px)?$/i.test(k) && !/^[0-9a-f]{8}$/i.test(k)) size = Math.min(28, Math.max(9, parseFloat(k)));
    else rest.push(tok);
  }
  return { query: rest.join(' '), size, page };
}

// ---------- 위젯 그리기 ----------
function pick(notes, param) {
  const p = (param || '').trim().toLowerCase();
  if (!p) return notes[0];
  return notes.find(n => n.id.toLowerCase().startsWith(p)) || notes.find(n => title(n).toLowerCase().includes(p));
}
function message(text, sub) {
  const w = new ListWidget();
  w.backgroundColor = new Color('#FFE5F1');
  const t = w.addText(text); t.font = Font.semiboldSystemFont(14); t.textColor = new Color('#1F1F1F');
  if (sub) { w.addSpacer(4); const s = w.addText(sub); s.font = Font.systemFont(11); s.textColor = new Color('#1F1F1F', 0.6); }
  w.url = WEB;
  return w;
}
function render(note, family, stale, fontSize) {
  const dark = lum(note.color) < 0.22;
  const fg = new Color(dark ? '#F5F5F5' : '#1F1F1F');
  const line = new Color(dark ? '#FFFFFF' : '#000000', dark ? 0.3 : 0.18);
  const w = new ListWidget();
  w.backgroundColor = new Color(note.color);
  w.url = WEB + 'note.html?id=' + encodeURIComponent(note.id);
  const big = family === 'large' || family === 'extraLarge';
  const small = family === 'small';
  w.setPadding(small ? 12 : 14, small ? 12 : 16, small ? 10 : 12, small ? 12 : 16);
  const size = fontSize || (small ? 12.5 : 13.5);
  // 위젯 높이(대략)에서 글자 크기로 들어갈 줄 수 계산
  const H = big ? 330 : 140;
  const max = Math.max(2, Math.floor((H - 16) / (size * 1.22 + 2)));
  const lines = toLines(note.html);
  let shown = 0, firstText = true;
  for (const l of lines) {
    if (shown >= max) break;
    if (l.hr) {
      w.addSpacer(3);
      const s = w.addStack(); s.size = new Size(0, 1); s.backgroundColor = line; s.addSpacer();
      w.addSpacer(3); shown += 0.5; continue;
    }
    const txt = l.todo ? (l.done ? '☑︎ ' : '☐ ') + l.t : (l.t.trim() ? l.t : ' ');
    const t = w.addText(txt);
    t.lineLimit = 1;
    t.textColor = fg;
    t.font = firstText && !l.todo && l.t.trim() ? Font.semiboldSystemFont(size + 1) : Font.systemFont(size);
    if (l.done) t.textOpacity = 0.4;
    if (l.t.trim()) firstText = false;
    w.addSpacer(2);
    shown++;
  }
  w.addSpacer();
  const rest = lines.filter(l => !l.hr).length - Math.floor(shown);
  const foot = w.addStack(); foot.centerAlignContent();
  if (rest > 0) { const m = foot.addText('+' + rest + '줄'); m.font = Font.systemFont(10); m.textColor = fg; m.textOpacity = 0.5; }
  foot.addSpacer();
  const d = new Date(note.updated); const df = new DateFormatter(); df.locale = 'ko_KR';
  df.dateFormat = new Date().toDateString() === d.toDateString() ? 'a h:mm' : 'M월 d일';
  const u = foot.addText((stale ? '⚠︎ ' : '') + df.string(d)); u.font = Font.systemFont(10); u.textColor = fg; u.textOpacity = 0.5;
  return w;
}

// ---------- 잠금화면 위젯 ----------
// accessoryRectangular: 시계 아래 넓은 칸 / accessoryInline: 시계 위 한 줄 / accessoryCircular: 동그라미
function renderLock(note, family, fontSize, page) {
  const w = new ListWidget();
  w.url = WEB + 'note.html?id=' + encodeURIComponent(note.id);
  const lines = toLines(note.html).filter(l => !l.hr && (l.t || '').trim());
  if (family === 'accessoryInline') {
    // 한 줄 위젯은 iOS가 글자 크기를 고정해요
    const todo = lines.filter(l => l.todo);
    const first = todo.find(l => !l.done) || lines[0];
    w.addText(first ? (first.todo ? '☐ ' : '') + first.t.trim() : '메모 없음');
    return w;
  }
  if (family === 'accessoryCircular') {
    const todo = lines.filter(l => l.todo), left = todo.filter(l => !l.done).length;
    const t = w.addText(todo.length ? String(left) : '📝'); t.font = Font.boldSystemFont(fontSize ? Math.min(fontSize + 8, 30) : 22); t.centerAlignText();
    const s = w.addText(todo.length ? '남은 일' : (lines[0] ? lines[0].t.trim().slice(0, 4) : '')); s.font = Font.systemFont(9); s.centerAlignText();
    return w;
  }
  // accessoryRectangular (약 158×72pt)
  w.setPadding(0, 0, 0, 0);
  const size = fontSize || 13;
  const max = Math.max(1, Math.floor(70 / (size * 1.2 + 1)));
  // 이어보기: 2쪽이면 1쪽에 들어간 줄 다음부터
  const start = ((page || 1) - 1) * max;
  const part = lines.slice(start);
  let shown = 0, firstText = start === 0;
  for (const l of part) {
    if (shown >= max) break;
    const t = w.addText(l.todo ? (l.done ? '☑︎ ' : '☐ ') + l.t.trim() : l.t.trim());
    t.lineLimit = 1;
    t.font = firstText && !l.todo ? Font.semiboldSystemFont(size) : Font.systemFont(size);
    if (l.done) t.textOpacity = 0.5;
    firstText = false; shown++;
  }
  if (!shown) { const e = w.addText(start ? '' : '빈 메모'); e.font = Font.systemFont(size); }
  w.addSpacer();
  return w;
}

async function buildWidget(param, family) {
  const { query, size, page } = parseParam(param);
  const key = (query || '(최근)') + '|' + family;
  const draw = (n, stale) => String(family).startsWith('accessory') ? renderLock(n, family, size, page) : render(n, family, stale, size);
  let note = null;
  try {
    const t = await getToken();
    if (!t) return message('로그인이 필요해요', 'Scriptable 앱에서 이 스크립트를 한 번 실행해 로그인하세요.');
    const q = query.trim().toLowerCase();
    if (!q || /^[0-9a-f]{4,}$/.test(q)) {
      const list = await listLite(t);
      if (!list.length) return message('메모가 없어요', '눌러서 새 메모를 만들어 보세요.');
      const hit = q ? list.find(n => n.id.toLowerCase().startsWith(q)) : list[0];
      if (!hit) return message('메모를 찾을 수 없어요', '"' + query + '" 메모가 지워졌거나 없어요. 앱에서 다시 골라주세요.');
      note = await fetchOne(t, hit.id);
    } else {
      const res = await fetchNotes();
      note = pick(res.notes || [], query);
      if (!note) return message('메모를 찾을 수 없어요', '"' + query + '"에 맞는 메모가 없어요. 앱에서 다시 골라주세요.');
    }
    saveCache(key, note);
    return draw(note, false);
  } catch (e) {
    const c = readCache()[key];
    if (c) return draw(c, true);
    return message('불러오지 못했어요', String(e && e.message || e).slice(0, 80));
  }
}

// ---------- 실행 ----------
if (config.runsInWidget) {
  let w;
  try { w = await buildWidget(args.widgetParameter, config.widgetFamily); }
  catch (e) { w = message('위젯 오류', String(e && e.message || e).slice(0, 80)); }
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  Script.setWidget(w);
} else {
  if (!Keychain.contains(KC)) await signIn();
  if (Keychain.contains(KC)) {
    const res = await fetchNotes().catch(() => ({}));
    if (res.needLogin) { await signIn(); }
    const notes = (await fetchNotes().catch(() => ({}))).notes || [];
    const a = new Alert();
    a.title = '위젯에 띄울 메모';
    a.message = '메모를 고르면 코드가 복사돼요.\n홈 화면 위젯을 길게 눌러 → 위젯 편집 → Parameter 칸에 붙여넣으세요.';
    const list = notes.slice(0, 30);
    list.forEach(n => a.addAction(title(n).slice(0, 40)));
    a.addDestructiveAction('로그아웃');
    a.addCancelAction('닫기');
    const i = await a.presentSheet();
    if (i >= 0 && i < list.length) {
      const n = list[i];
      const fs = new Alert(); fs.title = '글자 크기'; fs.message = '위젯에 보일 글자 크기를 고르세요.';
      const labels = ['아주 작게', '작게', '보통', '크게', '아주 크게', '특대'];
      labels.forEach(l => fs.addAction(l));
      let si = await fs.presentSheet(); if (si < 0) si = 2;
      const word = SIZE_NAMES[si];
      const code = n.id.slice(0, 8) + (word === '보통' ? '' : ' ' + word);
      Pasteboard.copy(code);
      const ok = new Alert(); ok.title = '복사했어요: ' + code;
      ok.message = '「' + title(n) + '」 · 글자 ' + labels[si] + '\n\n위젯 편집 → Parameter 에 붙여넣으세요.\n나중에 크기만 바꾸려면 코드 뒤의 단어를 작게·크게·아주크게 또는 숫자(예: 18)로 고치면 돼요.';
      ok.addAction('미리보기'); ok.addCancelAction('확인');
      if (await ok.presentAlert() === 0) { const w = render(n, 'medium', false, SIZE_WORDS[word]); await w.presentMedium(); }
    } else if (i === list.length) { Keychain.remove(KC); const o = new Alert(); o.title = '로그아웃했어요'; o.addAction('확인'); await o.present(); }
  }
}
Script.complete();
