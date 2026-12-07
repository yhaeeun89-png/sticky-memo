const id = new URLSearchParams(location.search).get('id');
const ed = document.getElementById('ed');
const menu = document.getElementById('menu');
let note = null;
let saveT = null;
let lastInput = 0;
const IS_WEB = window.api.platform === 'web';

document.execCommand('defaultParagraphSeparator', false, 'div');

// ---------- 저장 ----------
function save() { clearTimeout(saveT); saveT = setTimeout(saveNow, 300); }
function saveNow() { clearTimeout(saveT); updatePlaceholder(); window.api.saveNote(id, { html: ed.innerHTML }); }
window.addEventListener('beforeunload', () => { if (saveT) saveNow(); });

function updatePlaceholder() {
  const empty = ed.textContent.trim() === '' && !ed.querySelector('img,hr,.todo,li');
  ed.classList.toggle('ph', empty);
}

// ---------- 색상 ----------
function setColor(c, persist = true) {
  c = c.toUpperCase();
  note.color = c;
  applyTheme(document.documentElement, c);
  document.body.classList.toggle('dark', isDark(c));
  document.getElementById('colorInput').value = c.toLowerCase();
  document.getElementById('hexInput').value = c;
  markSwatches();
  if (persist) window.api.saveNote(id, { color: c });
}
function getRecent() { try { return JSON.parse(localStorage.getItem('recentColors') || '[]'); } catch { return []; } }
function pushRecent(c) {
  c = c.toUpperCase();
  if (PRESETS.some(p => p.c === c)) return;
  const r = [c, ...getRecent().filter(x => x !== c)].slice(0, 8);
  try { localStorage.setItem('recentColors', JSON.stringify(r)); } catch {}
  renderRecent();
}
function renderSwatches() {
  const box = document.getElementById('swatches');
  box.innerHTML = '';
  PRESETS.forEach(p => {
    const b = document.createElement('div');
    b.className = 'sw'; b.title = p.name; b.style.background = p.c; b.dataset.c = p.c;
    b.style.setProperty('--ck', isDark(p.c) ? '#fff' : '#222');
    b.onclick = () => setColor(p.c);
    box.appendChild(b);
  });
}
function renderRecent() {
  const r = getRecent();
  const wrap = document.getElementById('recentWrap'), box = document.getElementById('recent');
  wrap.hidden = r.length === 0; box.innerHTML = '';
  r.forEach(c => {
    const b = document.createElement('div');
    b.className = 'rsw'; b.style.background = c; b.title = c; b.dataset.c = c;
    b.style.setProperty('--ck', isDark(c) ? '#fff' : '#222');
    b.onclick = () => setColor(c);
    box.appendChild(b);
  });
  markSwatches();
}
function markSwatches() {
  document.querySelectorAll('.sw,.rsw').forEach(s => s.classList.toggle('on', note && s.dataset.c === note.color));
}
const colorInput = document.getElementById('colorInput');
colorInput.addEventListener('input', e => setColor(e.target.value, false));      // 고르는 동안 미리보기
colorInput.addEventListener('change', e => { setColor(e.target.value); pushRecent(e.target.value); });
const hexInput = document.getElementById('hexInput');
hexInput.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  let v = hexInput.value.trim(); if (!v.startsWith('#')) v = '#' + v;
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) {
    if (v.length === 4) v = '#' + v.slice(1).split('').map(x => x + x).join('');
    setColor(v); pushRecent(v);
  } else { hexInput.value = note.color; }
});

// ---------- 고정 ----------
function setPinned(p, persist = true) {
  note.pinned = p;
  document.getElementById('bPin').classList.toggle('on', p);
  document.getElementById('bPin').title = p ? '고정 해제' : '항상 위에 고정';
  document.getElementById('mPinTxt').textContent = p ? '✓ 항상 위에 고정됨' : '항상 위에 고정';
  if (persist) window.api.saveNote(id, { pinned: p });
}

// ---------- 머리띠/메뉴 ----------
document.getElementById('bNew').onclick = () => window.api.newNote();
document.getElementById('bClose').onclick = () => { saveNow(); window.api.closeWindow(); };
document.getElementById('bPin').onclick = () => setPinned(!note.pinned);
document.getElementById('bMenu').onclick = e => { e.stopPropagation(); menu.hidden = !menu.hidden; };
document.getElementById('mPin').onclick = () => { setPinned(!note.pinned); menu.hidden = true; };
document.getElementById('mList').onclick = () => { menu.hidden = true; window.api.openList(); };
document.getElementById('mDel').onclick = () => { menu.hidden = true; saveNow(); window.api.deleteNote(id); };
document.addEventListener('mousedown', e => { if (!menu.hidden && !menu.contains(e.target) && e.target.closest('#bMenu') === null) menu.hidden = true; });
window.addEventListener('focus', () => document.body.classList.add('focused'));
window.addEventListener('blur', () => document.body.classList.remove('focused'));

// ---------- 블록 도우미 ----------
function topBlockOf(node) {
  if (!node || node === ed || !ed.contains(node)) return null;
  while (node.parentNode && node.parentNode !== ed) node = node.parentNode;
  return node.parentNode === ed ? node : null;
}
function caretBlock() {
  const s = getSelection(); if (!s.rangeCount) return null;
  return topBlockOf(s.anchorNode);
}
function placeCaret(node, atEnd = false) {
  const r = document.createRange();
  r.selectNodeContents(node); r.collapse(!atEnd);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}
// 최상위에 맨 텍스트/인라인이 있으면 div로 감싸기
function normalize() {
  let changed = false;
  [...ed.childNodes].forEach(n => {
    const inline = n.nodeType === 3 || (n.nodeType === 1 && !['DIV', 'P', 'HR', 'UL', 'OL', 'IMG', 'H1', 'H2', 'H3', 'BLOCKQUOTE', 'PRE'].includes(n.tagName));
    if (!inline) return;
    if (n.nodeType === 3 && !n.textContent.trim() && !n.textContent.includes(' ')) { if (n.textContent === '') { n.remove(); } return; }
    const s = getSelection(); const keep = s.rangeCount && n.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
    const d = document.createElement('div'); n.before(d); d.appendChild(n);
    if (keep) { s.removeAllRanges(); s.addRange(keep); }
    changed = true;
  });
  return changed;
}
function selectedBlocks() {
  normalize();
  const s = getSelection(); if (!s.rangeCount) return [];
  const r = s.getRangeAt(0);
  if (r.collapsed) { const b = topBlockOf(r.startContainer); return b ? [b] : []; }
  return [...ed.childNodes].filter(n => n.nodeType === 1 && r.intersectsNode(n));
}
function isEmptyBlock(b) { return b.textContent.replace(/ /g, ' ').trim() === '' && !b.querySelector('img'); }
function caretAtBlockStart(b) {
  const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return false;
  const r = document.createRange(); r.setStart(b, 0);
  try { r.setEnd(s.anchorNode, s.anchorOffset); } catch { return false; }
  const frag = r.cloneContents();
  return frag.textContent === '' && !frag.querySelector('img');
}

// ---------- 체크박스 ----------
function toggleTodoLines() {
  ed.focus();
  let blocks = selectedBlocks();
  if (blocks.length === 0) { const d = document.createElement('div'); d.innerHTML = '<br>'; ed.appendChild(d); blocks = [d]; placeCaret(d); }
  // 목록(ul/ol)은 항목별로 풀어서 변환
  const expanded = [];
  blocks.forEach(b => {
    if (b.tagName === 'UL' || b.tagName === 'OL') {
      [...b.children].forEach(li => { const d = document.createElement('div'); d.innerHTML = li.innerHTML || '<br>'; b.before(d); expanded.push(d); });
      b.remove();
    } else if (b.tagName !== 'HR') expanded.push(b);
  });
  const allTodo = expanded.every(b => b.classList.contains('todo'));
  expanded.forEach(b => {
    if (allTodo) b.classList.remove('todo', 'done');
    else if (!b.classList.contains('todo')) { b.classList.add('todo'); b.classList.remove('done'); }
  });
  if (expanded.length && !ed.contains(getSelection().anchorNode)) placeCaret(expanded[expanded.length - 1], true);
  save();
}
function groupOf(item) {
  const g = [item];
  let p = item.previousElementSibling; while (p && p.classList.contains('todo')) { g.unshift(p); p = p.previousElementSibling; }
  let n = item.nextElementSibling; while (n && n.classList.contains('todo')) { g.push(n); n = n.nextElementSibling; }
  return g;
}
function toggleDone(item) {
  const nowDone = !item.classList.contains('done');
  item.classList.toggle('done', nowDone);
  const g = groupOf(item);
  if (nowDone) {
    // 체크한 순서대로 맨 아래에 쌓기
    const last = g[g.length - 1];
    if (last !== item) last.after(item);
  } else {
    // 체크 해제 → 체크 안 된 항목들의 맨 아래(체크된 항목들 바로 위)로
    const firstDone = g.find(x => x !== item && x.classList.contains('done'));
    if (firstDone && g.indexOf(firstDone) < g.indexOf(item)) firstDone.before(item);
  }
  item.classList.remove('flash'); void item.offsetWidth; item.classList.add('flash');
  save();
}
function todoHit(target, clientX) {
  const t = target && target.closest && target.closest('.todo');
  if (!t || topBlockOf(t) !== t) return null;
  const x = clientX - t.getBoundingClientRect().left;
  return x >= -4 && x < 26 ? t : null;
}
ed.addEventListener('mousedown', e => {
  if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
  const t = todoHit(e.target, e.clientX);
  if (t) { e.preventDefault(); toggleDone(t); }
});
// 아이폰: 체크박스를 눌러도 키보드가 올라오지 않게
let touchT = null;
ed.addEventListener('touchstart', e => { const p = e.touches[0]; touchT = todoHit(e.target, p.clientX); if (touchT) e.preventDefault(); }, { passive: false });
ed.addEventListener('touchend', e => { if (touchT) { e.preventDefault(); toggleDone(touchT); touchT = null; } }, { passive: false });
ed.addEventListener('mousemove', e => {
  const t = e.target.closest && e.target.closest('.todo');
  ed.style.cursor = t && (e.clientX - t.getBoundingClientRect().left) < 24 ? 'pointer' : '';
});

// ---------- 구분선 ----------
function insertDivider(replaceBlock) {
  ed.focus();
  normalize();
  let b = replaceBlock || caretBlock();
  const hr = document.createElement('hr');
  const next = document.createElement('div'); next.innerHTML = '<br>';
  if (!b) { ed.appendChild(hr); ed.appendChild(next); }
  else if (replaceBlock) { b.replaceWith(hr); hr.after(next); }
  else if (isEmptyBlock(b) && !b.classList.contains('todo')) { b.before(hr); next.remove(); placeCaret(b); save(); return; }
  else { b.after(hr); hr.after(next); }
  placeCaret(next);
  save();
}

// ---------- 키보드 ----------
ed.addEventListener('keydown', e => {
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.shiftKey && e.code === 'KeyC') { e.preventDefault(); toggleTodoLines(); return; }
  if (ctrl && e.shiftKey && e.code === 'KeyL') { e.preventDefault(); insertDivider(); return; }

  const b = caretBlock();
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    if (b && b.tagName === 'DIV' && !b.classList.contains('todo') && b.textContent.trim() === '---') { e.preventDefault(); insertDivider(b); return; }
    if (b && b.classList.contains('todo')) {
      e.preventDefault();
      if (isEmptyBlock(b)) { b.classList.remove('todo', 'done'); if (!b.firstChild) b.innerHTML = '<br>'; save(); return; }
      const s = getSelection(); let r = s.getRangeAt(0);
      if (!r.collapsed) { r.deleteContents(); r = s.getRangeAt(0); }
      const tail = document.createRange(); tail.setStart(r.startContainer, r.startOffset); tail.setEnd(b, b.childNodes.length);
      const frag = tail.extractContents();
      const nd = document.createElement('div'); nd.className = 'todo';
      nd.appendChild(frag);
      [b, nd].forEach(x => { if (isEmptyBlock(x) && !x.querySelector('br')) { x.innerHTML = '<br>'; } });
      // 빈 인라인 껍데기 정리
      nd.querySelectorAll('b,i,u,s,strike,span').forEach(el => { if (!el.textContent && !el.querySelector('img,br')) el.remove(); });
      if (!nd.firstChild) nd.innerHTML = '<br>';
      b.after(nd);
      placeCaret(nd);
      nd.scrollIntoView({ block: 'nearest' });
      save();
      return;
    }
  }
  if (e.key === 'Backspace' && b && b.classList.contains('todo') && caretAtBlockStart(b)) {
    e.preventDefault(); b.classList.remove('todo', 'done'); save(); return;
  }
  // 커서가 구분선 바로 뒤 줄 맨 앞에서 Backspace → 구분선 삭제
  if (e.key === 'Backspace' && b && caretAtBlockStart(b) && b.previousElementSibling && b.previousElementSibling.tagName === 'HR') {
    e.preventDefault(); b.previousElementSibling.remove(); save(); return;
  }
});
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyN') { e.preventDefault(); window.api.newNote(); }
  if (e.key === 'Escape') menu.hidden = true;
});

// "[] " 또는 "[ ] " 로 시작하면 체크박스로
ed.addEventListener('input', e => {
  const b = caretBlock();
  if (b && b.tagName === 'DIV' && !b.classList.contains('todo')) {
    const first = b.firstChild;
    if (first && first.nodeType === 3 && /^\[ ?\][\s ]/.test(first.textContent)) {
      first.textContent = first.textContent.replace(/^\[ ?\][\s ]/, '');
      b.classList.add('todo');
      if (!b.textContent) b.innerHTML = '<br>';
      placeCaret(b.firstChild && b.firstChild.nodeType === 3 ? b : b, false);
    }
  }
  if (ed.innerHTML === '' || ed.innerHTML === '<br>') ed.innerHTML = '<div><br></div>';
  lastInput = Date.now();
  refreshTools();
  updatePlaceholder();
  save();
});

// ---------- 서식 버튼 ----------
document.querySelectorAll('.tool[data-cmd]').forEach(btn => {
  btn.addEventListener('mousedown', e => e.preventDefault());
  btn.addEventListener('click', () => { ed.focus(); document.execCommand(btn.dataset.cmd); refreshTools(); save(); });
});
['tTodo', 'tHr', 'tImg'].forEach(i => document.getElementById(i).addEventListener('mousedown', e => e.preventDefault()));
document.getElementById('tTodo').onclick = toggleTodoLines;
document.getElementById('tHr').onclick = () => insertDivider();
function refreshTools() {
  document.querySelectorAll('.tool[data-cmd]').forEach(btn => {
    let on = false; try { on = document.queryCommandState(btn.dataset.cmd); } catch {}
    btn.classList.toggle('on', on);
  });
  const b = caretBlock();
  document.getElementById('tTodo').classList.toggle('on', !!(b && b.classList && b.classList.contains('todo')));
}
document.addEventListener('selectionchange', refreshTools);

// ---------- 이미지 ----------
let savedRange = null;
document.getElementById('tImg').onclick = () => {
  const s = getSelection(); savedRange = s.rangeCount && ed.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
  document.getElementById('fileInput').click();
};
function shrinkImage(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 1000; // 동기화 용량(메모당 1MB)을 넘지 않게 줄여서 저장
        if (img.width <= max && file.size < 200 * 1024) return res(fr.result);
        const k = Math.min(1, max / img.width);
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = rej; img.src = fr.result;
    };
    fr.onerror = rej; fr.readAsDataURL(file);
  });
}
async function insertImageFile(file) {
  const src = await shrinkImage(file);
  ed.focus();
  if (savedRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); savedRange = null; }
  document.execCommand('insertImage', false, src);
  save();
}
document.getElementById('fileInput').addEventListener('change', e => {
  const f = e.target.files[0]; if (f) insertImageFile(f); e.target.value = '';
});
ed.addEventListener('paste', e => {
  const items = [...(e.clipboardData.items || [])];
  const imgItem = items.find(i => i.kind === 'file' && i.type.startsWith('image/'));
  if (imgItem) { e.preventDefault(); insertImageFile(imgItem.getAsFile()); return; }
  // 다른 곳의 글꼴·색이 섞이지 않도록 글자만 붙여넣기
  const text = e.clipboardData.getData('text/plain');
  if (text) { e.preventDefault(); document.execCommand('insertText', false, text); }
});
ed.addEventListener('drop', e => {
  const f = [...(e.dataTransfer.files || [])].find(f => f.type.startsWith('image/'));
  if (f) { e.preventDefault(); insertImageFile(f); }
});

// ---------- 시작 ----------
(async () => {
  note = await window.api.getNote(id);
  if (!note) { window.api.closeWindow(); return; }
  if (IS_WEB) { document.body.classList.add('web', 'focused'); }
  renderSwatches(); renderRecent();
  setColor(note.color || '#FFE5F1', false);
  setPinned(!!note.pinned, false);
  ed.innerHTML = note.html || '<div><br></div>';
  updatePlaceholder();
  if (document.hasFocus()) document.body.classList.add('focused');
  if (!IS_WEB) { ed.focus(); placeCaret(ed, true); }
  // 다른 기기에서 고친 내용 반영 (입력 중일 때는 잠시 미룸)
  let pendingRemote = null;
  const applyRemote = d => {
    if (Date.now() - lastInput < 1500) { pendingRemote = d; setTimeout(() => { if (pendingRemote === d) applyRemote(d); }, 1600); return; }
    pendingRemote = null;
    if (d.html !== ed.innerHTML) { ed.innerHTML = d.html || '<div><br></div>'; updatePlaceholder(); }
    if (d.color && d.color !== note.color) setColor(d.color, false);
  };
  if (window.api.onRemoteUpdate) window.api.onRemoteUpdate(applyRemote);
})();
