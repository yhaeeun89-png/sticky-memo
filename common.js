// 색상 도우미 + 메모 HTML → 텍스트 변환 (메모 창/목록 창 공용)
const PRESETS = [
  { name: '노랑', c: '#FFF7D1' }, { name: '초록', c: '#E4F9E0' }, { name: '분홍', c: '#FFE5F1' },
  { name: '보라', c: '#F2E6FF' }, { name: '파랑', c: '#E2F1FF' }, { name: '회색', c: '#F3F2F1' },
  { name: '먹색', c: '#494745' }
];

function hexToRgb(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(x => x + x).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function isDark(hex) { return luminance(hex) < 0.22; }
// 머리띠 색: 밝은 배경은 살짝 진하게, 어두운 배경은 살짝 밝게
function headerColor(hex) {
  const [r, g, b] = hexToRgb(hex);
  if (isDark(hex)) return rgbToHex(r + (255 - r) * 0.1, g + (255 - g) * 0.1, b + (255 - b) * 0.1);
  // 채도를 살짝 올리며 어둡게
  const avg = (r + g + b) / 3;
  const sat = 1.35, dark = 0.93;
  return rgbToHex((avg + (r - avg) * sat) * dark, (avg + (g - avg) * sat) * dark, (avg + (b - avg) * sat) * dark);
}
function applyTheme(el, hex) {
  const dark = isDark(hex);
  el.style.setProperty('--bg', hex);
  el.style.setProperty('--head', headerColor(hex));
  el.style.setProperty('--fg', dark ? '#F5F5F5' : '#1F1F1F');
  el.style.setProperty('--fg-soft', dark ? 'rgba(255,255,255,.65)' : 'rgba(0,0,0,.55)');
  el.style.setProperty('--line', dark ? 'rgba(255,255,255,.28)' : 'rgba(0,0,0,.18)');
  el.style.setProperty('--hover', dark ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.07)');
}

// 메모 HTML을 줄 단위 텍스트로 (목록 미리보기·검색용)
function htmlToLines(html) {
  const doc = new DOMParser().parseFromString('<div id="r">' + (html || '') + '</div>', 'text/html');
  const root = doc.getElementById('r');
  const lines = [];
  let hasImage = !!root.querySelector('img');
  const firstImg = root.querySelector('img');
  const walkBlock = node => {
    if (node.nodeType === 3) { const t = node.textContent.trim(); if (t) lines.push({ t }); return; }
    if (node.nodeType !== 1) return;
    const tag = node.tagName;
    if (tag === 'HR') { lines.push({ hr: true }); return; }
    if (tag === 'UL' || tag === 'OL') { node.querySelectorAll('li').forEach(li => lines.push({ t: '• ' + li.textContent })); return; }
    if (node.classList.contains('todo')) { lines.push({ t: node.textContent, todo: true, done: node.classList.contains('done') }); return; }
    // 블록 안에 블록이 있으면 재귀
    if (node.querySelector('div,p,hr,ul,ol')) { node.childNodes.forEach(walkBlock); return; }
    const t = node.innerText !== undefined ? node.textContent : '';
    if (t.trim() || tag === 'DIV' || tag === 'P') lines.push({ t });
  };
  root.childNodes.forEach(walkBlock);
  // 앞뒤 빈 줄 정리
  while (lines.length && !lines[0].hr && !(lines[0].t || '').trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].hr && !(lines[lines.length - 1].t || '').trim()) lines.pop();
  return { lines, hasImage, firstImg: firstImg ? firstImg.getAttribute('src') : null };
}
