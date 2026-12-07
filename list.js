const listEl = document.getElementById('list');
const q = document.getElementById('q');
let all = [];

function fmtDate(ts) {
  const d = new Date(ts), now = new Date();
  if (d.toDateString() === now.toDateString()) {
    const h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0');
    return (h < 12 ? '오전 ' : '오후 ') + ((h % 12) || 12) + ':' + m;
  }
  if (d.getFullYear() === now.getFullYear()) return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
}
function addText(el, text, term) {
  if (!term) { el.textContent = text; return; }
  const low = text.toLowerCase(), t = term.toLowerCase();
  let i = 0, j;
  while ((j = low.indexOf(t, i)) !== -1) {
    el.append(text.slice(i, j));
    const m = document.createElement('mark'); m.textContent = text.slice(j, j + t.length); el.append(m);
    i = j + t.length;
  }
  el.append(text.slice(i));
}
function render() {
  const term = q.value.trim();
  listEl.innerHTML = '';
  const items = all
    .map(n => ({ n, p: htmlToLines(n.html) }))
    .filter(({ n, p }) => !term || p.lines.map(l => l.t || '').join('\n').toLowerCase().includes(term.toLowerCase()))
    .sort((a, b) => b.n.updated - a.n.updated);
  if (items.length === 0) {
    listEl.innerHTML = term ? '<div class="empty">검색 결과가 없어요.</div>' : '<div class="empty">메모가 없어요.<br>왼쪽 위 + 버튼으로 새 메모를 만들어 보세요.</div>';
    return;
  }
  items.forEach(({ n, p }) => {
    const c = n.color || '#FFE5F1';
    const card = document.createElement('div'); card.className = 'card';
    card.style.setProperty('--bg', c); card.style.setProperty('--head', headerColor(c));
    const dark = isDark(c);
    card.style.setProperty('--fg', dark ? '#F5F5F5' : '#1F1F1F');
    card.style.setProperty('--soft', dark ? 'rgba(255,255,255,.6)' : 'rgba(0,0,0,.5)');
    card.style.setProperty('--line', dark ? 'rgba(255,255,255,.3)' : 'rgba(0,0,0,.2)');
    const meta = document.createElement('div'); meta.className = 'meta';
    if (n.open) { const o = document.createElement('span'); o.className = 'open'; o.textContent = '● 열림'; meta.append(o); }
    const dt = document.createElement('span'); dt.textContent = fmtDate(n.updated); meta.append(dt);
    const del = document.createElement('button'); del.className = 'del'; del.title = '메모 삭제';
    del.innerHTML = '<svg viewBox="0 0 16 16"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/></svg>';
    del.onclick = e => { e.stopPropagation(); window.api.deleteNote(n.id); };
    meta.append(del);
    card.append(meta);
    const body = document.createElement('div'); body.className = 'body';
    const lines = p.lines.slice(0, 8);
    lines.forEach(l => {
      const ln = document.createElement('div'); ln.className = 'ln';
      if (l.hr) ln.classList.add('hr');
      else {
        if (l.todo) ln.classList.add('todo');
        if (l.done) ln.classList.add('done');
        addText(ln, l.t, term);
      }
      body.append(ln);
    });
    if (lines.length === 0 && !p.firstImg) { const ln = document.createElement('div'); ln.className = 'ln'; ln.style.opacity = '.5'; ln.textContent = '(빈 메모)'; body.append(ln); }
    card.append(body);
    if (p.firstImg) { const im = document.createElement('img'); im.className = 'thumb'; im.src = p.firstImg; card.append(im); }
    card.ondblclick = card.onclick = () => window.api.openNote(n.id);
    listEl.append(card);
  });
}
async function refresh() { all = await window.api.listNotes(); render(); }
q.addEventListener('input', render);
document.getElementById('bNew').onclick = () => window.api.newNote();
document.getElementById('bClose').onclick = () => window.api.closeWindow();
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyN') { e.preventDefault(); window.api.newNote(); }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') { e.preventDefault(); q.focus(); }
});
window.api.onNotesChanged(refresh);
refresh();

// ---------- 계정·동기화 ----------
const panel = document.getElementById('panel');
const msg = document.getElementById('msg');
const em = document.getElementById('em'), pw = document.getElementById('pw');
let status = { state: 'signed-out' };
function say(t, cls) { msg.textContent = t || ''; msg.className = cls || ''; }
const ST = { synced: '모든 메모가 동기화됐어요', syncing: '동기화 중…', error: '동기화 문제', 'signed-out': '' };
function showStatus(s) {
  status = s;
  const b = document.getElementById('bAcct');
  b.className = 'ic ' + (s.state || '');
  document.getElementById('acctTxt').textContent = s.state === 'signed-out' ? '로그인' : (s.state === 'error' ? '동기화 오류' : (s.state === 'syncing' ? '동기화 중' : '동기화됨'));
  b.title = s.email ? s.email + (s.msg ? ' · ' + s.msg : '') : '로그인해서 다른 기기와 동기화';
  document.getElementById('pOut').hidden = s.state !== 'signed-out';
  document.getElementById('pIn').hidden = s.state === 'signed-out';
  document.getElementById('who').textContent = s.email || '';
  document.getElementById('st').textContent = s.msg || ST[s.state] || '';
}
async function run(type, btn) {
  if (type !== 'signOut' && !em.value.trim()) { say('이메일을 입력해 주세요.', 'err'); em.focus(); return; }
  btn.disabled = true; say('잠시만요…');
  const r = await window.api.auth({ type, email: em.value, pw: pw.value });
  btn.disabled = false;
  if (!r.ok) return say(r.msg, 'err');
  if (type === 'reset') say('비밀번호 재설정 메일을 보냈어요. 메일함을 확인해 주세요.', 'ok');
  else if (type === 'signOut') say('로그아웃했어요. 이 PC의 메모는 그대로 남아 있어요.', 'ok');
  else { pw.value = ''; say(type === 'signUp' ? '가입 완료! 이제 이 PC의 메모가 올라가요.' : '로그인했어요.', 'ok'); }
}
document.getElementById('bAcct').onclick = () => { panel.hidden = !panel.hidden; say(''); if (!panel.hidden && status.state === 'signed-out') em.focus(); };
document.getElementById('pClose').onclick = () => { panel.hidden = true; };
document.getElementById('doIn').onclick = e => run('signIn', e.target);
document.getElementById('doUp').onclick = e => run('signUp', e.target);
document.getElementById('doReset').onclick = e => run('reset', e.target);
document.getElementById('doOut').onclick = e => run('signOut', e.target);
document.getElementById('phoneUrl').onclick = () => window.api.openExternal('https://yhaeeun89-png.github.io/sticky-memo/');
pw.addEventListener('keydown', e => { if (e.key === 'Enter') run('signIn', document.getElementById('doIn')); });
window.api.onSyncStatus(showStatus);
window.api.getSyncStatus().then(showStatus);

window.api.ready().then(async () => { const s = await window.api.getSyncStatus(); if (s.state === 'signed-out') { panel.hidden = false; } });
window.api.onSyncStatus(s => { if (s.state === 'signed-out') panel.hidden = false; else { panel.hidden = true; refresh(); } });
document.getElementById('pClose').addEventListener('click', e => { if (status.state === 'signed-out') { e.stopImmediatePropagation(); panel.hidden = false; say('먼저 로그인해 주세요.', 'err'); } }, true);
