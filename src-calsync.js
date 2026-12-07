// ---------- 일정 연동: 메모 ⇄ 미리 알림 + 캘린더 ----------
const SYNC_STATE = fm.joinPath(fm.documentsDirectory(), 'stickymemo-calsync.json');
const MARK = '🗒 스티커 메모 #';
function loadState() { try { return fm.fileExists(SYNC_STATE) ? JSON.parse(fm.readString(SYNC_STATE)) : { seen: {}, map: {}, last: 0, lock: 0 }; } catch (e) { return { seen: {}, map: {}, last: 0, lock: 0 }; } }
function saveState(st) { try { fm.writeString(SYNC_STATE, JSON.stringify(st)); } catch (e) {} }
function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(16); }
const norm = s => (s || '').replace(/\s+/g, ' ').trim();

// 메모에서 날짜 있는 줄 뽑기 → {key, title, date, hasTime, todo, done}
function datedLines(note) {
  const out = [], count = {};
  for (const l of toLines(note.html)) {
    if (l.hr || !(l.t || '').trim()) continue;
    const w = parseWhen(l.t);
    if (!w) continue;
    const base = note.id + ':' + norm(w.title);
    count[base] = (count[base] || 0) + 1;
    const key = hash(base + '#' + count[base]);
    out.push({ key, noteId: note.id, title: w.title, date: w.date, hasTime: w.hasTime, todo: !!l.todo, done: !!l.done, raw: norm(decode(l.t)) });
  }
  return out;
}

// 메모 HTML 안 해당 체크박스 줄의 완료 상태 바꾸기 (사진 포함 원본 그대로 보존)
function setDoneInHtml(html, noteId, key, done) {
  const count = {};
  let changed = false;
  const out = html.replace(/<div class="(todo[^"]*)"([^>]*)>([\s\S]*?)<\/div>/g, (all, cls, rest, inner) => {
    const text = decode(inner);
    const w = parseWhen(text);
    if (!w) return all;
    const base = noteId + ':' + norm(w.title);
    count[base] = (count[base] || 0) + 1;
    if (hash(base + '#' + count[base]) !== key) return all;
    const isDone = /\bdone\b/.test(cls);
    if (isDone === done) return all;
    changed = true;
    const c = done ? cls + ' done' : cls.replace(/\s*\bdone\b/g, '');
    return `<div class="${c}"${rest}>${inner}</div>`;
  });
  return changed ? out : null;
}
async function patchHtml(t, id, html) {
  const r = new Request(BASE(t.uid) + '/' + encodeURIComponent(id) + '?updateMask.fieldPaths=html&updateMask.fieldPaths=updated');
  r.method = 'PATCH'; r.headers = { Authorization: 'Bearer ' + t.token, 'Content-Type': 'application/json' };
  const now = Date.now();
  r.body = JSON.stringify({ fields: { html: { stringValue: html }, updated: { integerValue: String(now) } } });
  await r.loadJSON();
  return now;
}
async function fetchRawHtml(t, id) {
  const r = new Request(BASE(t.uid) + '/' + encodeURIComponent(id));
  r.headers = { Authorization: 'Bearer ' + t.token };
  const j = await r.loadJSON();
  return (j.fields && j.fields.html && j.fields.html.stringValue) || '';
}

function endOf(d, hasTime) { return hasTime ? new Date(d.getTime() + 60 * 60 * 1000) : d; }
function sameDue(m, it) { return m.due === it.date.getTime() && !!m.hasTime === !!it.hasTime; }

async function calSync(opts) {
  opts = opts || {};
  const st = loadState();
  const now = Date.now();
  if (!opts.force && now - (st.last || 0) < 4 * 60 * 1000) return { skipped: 'recent' };  // 위젯 여러 개가 동시에 돌 때 한 번만
  if (now - (st.lock || 0) < 90 * 1000) return { skipped: 'busy' };
  st.lock = now; saveState(st);
  const log = { added: 0, updated: 0, removed: 0, completed: 0, memo: 0 };
  try {
    const t = await getToken();
    if (!t) return { skipped: 'login' };
    const remCal = await Calendar.defaultForReminders();
    const evCal = await Calendar.defaultForEvents();
    const reminders = await Reminder.all([remCal]);
    const remById = {}, remByMark = {};
    for (const r of reminders) { remById[r.identifier] = r; const k = (r.notes || '').split(MARK)[1]; if (k) remByMark[k.trim()] = r; }
    const evFrom = new Date(now - 120 * 864e5), evTo = new Date(now + 500 * 864e5);
    const events = await CalendarEvent.between(evFrom, evTo, [evCal]);
    const evById = {}, evByMark = {};
    for (const e of events) { evById[e.identifier] = e; const k = (e.notes || '').split(MARK)[1]; if (k) evByMark[k.trim()] = e; }

    // ① 미리 알림에서 완료/해제한 것 → 메모에 반영할 목록
    const writeback = {}; // noteId → [{key, done}]
    for (const [key, m] of Object.entries(st.map)) {
      const r = m.rid && remById[m.rid] || remByMark[key];
      if (!r) continue;
      if (m.todo && r.isCompleted !== !!m.done) (writeback[m.noteId] = writeback[m.noteId] || []).push({ key, done: r.isCompleted });
    }

    // ② 바뀐 메모만 다시 읽기
    const list = await listLite(t);
    const alive = new Set(list.map(n => n.id));
    let budget = opts.full ? 9999 : 6;
    for (const n of list) {
      const changed = (st.seen[n.id] || 0) !== n.updated;
      if (!changed && !writeback[n.id]) continue;
      if (budget-- <= 0) break;
      let updated = n.updated;
      if (writeback[n.id]) {
        let html = await fetchRawHtml(t, n.id), dirty = false;
        for (const wb of writeback[n.id]) { const h = setDoneInHtml(html, n.id, wb.key, wb.done); if (h) { html = h; dirty = true; } }
        if (dirty) { updated = await patchHtml(t, n.id, html); log.memo++; }
        html = null;
      }
      const note = await fetchOne(t, n.id);
      const items = datedLines(note);
      const keys = new Set(items.map(i => i.key));
      for (const it of items) {
        let m = st.map[it.key];
        const mark = MARK + it.key;
        const notes = '메모: ' + it.raw + '\n' + mark;
        // 미리 알림
        let r = (m && m.rid && remById[m.rid]) || remByMark[it.key];
        const userDeletedR = m && m.rid && !r;  // 미리 알림 앱에서 직접 지운 건 다시 만들지 않음
        if (!r && !it.done && !userDeletedR && !(m && m.rOff)) { r = new Reminder(); r.calendar = remCal; log.added++; }
        if (r) {
          const due = new Date(it.date.getTime());
          if (r.title !== it.title || !m || !sameDue(m, it) || r.notes !== notes) {
            r.title = it.title; r.notes = notes; r.dueDate = due; r.dueDateIncludesTime = it.hasTime;
            if (it.hasTime && !(m && sameDue(m, it))) { try { r.removeAllAlarms && r.removeAllAlarms(); r.addAlarm(Alarm.absolute(due)); } catch (e) {} }
            if (m) log.updated++;
          }
          if (it.todo && r.isCompleted !== it.done) { r.isCompleted = it.done; if (it.done) log.completed++; }
          r.save();
        }
        // 캘린더
        let e = (m && m.eid && evById[m.eid]) || evByMark[it.key];
        const inRange = it.date >= evFrom && it.date <= evTo;
        const userDeletedE = m && m.eid && !e && inRange;  // 캘린더에서 직접 지운 건 다시 만들지 않음
        if (!e && !(it.done && !m) && !userDeletedE && !(m && m.eOff)) { e = new CalendarEvent(); e.calendar = evCal; }
        if (e) {
          if (e.title !== it.title || !m || !sameDue(m, it) || e.notes !== notes) {
            e.title = it.title; e.notes = notes; e.isAllDay = !it.hasTime;
            e.startDate = new Date(it.date.getTime()); e.endDate = endOf(it.date, it.hasTime);
            e.save();
          }
        }
        st.map[it.key] = { noteId: n.id, rid: r ? r.identifier : null, eid: e ? e.identifier : null, rOff: !!(userDeletedR || (m && m.rOff)), eOff: !!(userDeletedE || (m && m.eOff)), due: it.date.getTime(), hasTime: it.hasTime, todo: it.todo, done: it.done };
      }
      // 메모에서 지워진 줄 → 일정도 삭제
      for (const [key, m] of Object.entries(st.map)) {
        if (m.noteId !== n.id || keys.has(key)) continue;
        const r = (m.rid && remById[m.rid]) || remByMark[key]; if (r) { try { r.remove(); } catch (e) {} }
        const e = (m.eid && evById[m.eid]) || evByMark[key]; if (e) { try { e.remove(); } catch (er) {} }
        delete st.map[key]; log.removed++;
      }
      st.seen[n.id] = updated;
    }
    // ③ 지운 메모 → 그 메모의 일정 모두 삭제
    for (const [key, m] of Object.entries(st.map)) {
      if (alive.has(m.noteId)) continue;
      const r = (m.rid && remById[m.rid]) || remByMark[key]; if (r) { try { r.remove(); } catch (e) {} }
      const e = (m.eid && evById[m.eid]) || evByMark[key]; if (e) { try { e.remove(); } catch (er) {} }
      delete st.map[key]; delete st.seen[m.noteId]; log.removed++;
    }
    st.last = Date.now();
    return log;
  } finally {
    st.lock = 0; saveState(st);
  }
}
