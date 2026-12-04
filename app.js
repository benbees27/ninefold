import { parse, format, solve, grade, generate, candidates, nextStep, PEERS, LEVELS, ROW, COL, BOX, name } from './src/sudoku.js';

const $ = (s) => document.querySelector(s);
const board = $('#board'), pad = $('#pad');
const KEY = 'ninefold.game';
const bit = (d) => 1 << (d - 1);
const levelName = (l) => (l < 0 ? 'Beyond logic' : LEVELS[l]);

let S = null;          // { puzzle, solution, grid, notes, removed, level, label, elapsed, hints, done }
let undoStack = [];
let sel = 40, noteMode = false, hint = null, tickFrom = 0;

// ---------- board ----------
const cells = Array.from({ length: 81 }, (_, i) => {
  const b = document.createElement('button');
  b.className = `cell r${ROW(i)} c${COL(i)}`;
  b.setAttribute('role', 'gridcell');
  b.addEventListener('click', () => { select(i); });
  board.append(b);
  return b;
});
for (let d = 1; d <= 9; d++) {
  const b = document.createElement('button');
  b.dataset.d = d;
  b.innerHTML = `${d}<small></small>`;
  b.addEventListener('click', () => input(d, false));
  pad.append(b);
}
LEVELS.forEach((l, i) => $('#level').add(new Option(l, i)));
$('#level').value = localStorage.getItem('ninefold.level') ?? '1';

function select(i) {
  sel = i;
  render();
  cells[i].focus({ preventScroll: true });
}

function render() {
  const g = S.grid, selD = g[sel];
  const focus = new Set(hint?.focus || []);
  const targets = new Map();
  for (const [i, d] of hint?.place || []) targets.set(i, { place: d });
  for (const [i, d] of hint?.remove || []) (targets.get(i)?.remove || targets.set(i, { remove: [] }).get(i).remove).push(d);
  for (let i = 0; i < 81; i++) {
    const c = cells[i], d = g[i];
    const peer = ROW(i) === ROW(sel) || COL(i) === COL(sel) || BOX(i) === BOX(sel);
    const conflict = d && PEERS[i].some((j) => g[j] === d);
    c.className = `cell r${ROW(i)} c${COL(i)}`;
    if (S.done) { c.textContent = d; continue; }
    if (focus.has(i)) c.classList.add('focus');
    else if (hint) { /* keep the board quiet so the hint's cells stand out */ }
    else if (i === sel) c.classList.add('sel');
    else if (selD && d === selD) c.classList.add('same');
    else if (peer) c.classList.add('peer');
    if (targets.has(i)) c.classList.add('target');
    if (d && !S.puzzle[i]) c.classList.add('entry');
    if (conflict) c.classList.add('conflict');
    c.tabIndex = i === sel ? 0 : -1;
    if (d) {
      c.textContent = d;
      c.setAttribute('aria-label', `${name(i)}, ${d}${S.puzzle[i] ? ', given' : ''}${conflict ? ', clashes' : ''}`);
    } else {
      const strike = targets.get(i)?.remove || [];
      let html = '';
      for (let n = 1; n <= 9; n++) {
        const on = S.notes[i] & bit(n);
        const cls = strike.includes(n) ? 'strike' : on && n === selD ? 'hl' : '';
        html += `<span class="${cls}">${on || strike.includes(n) ? n : ''}</span>`;
      }
      c.innerHTML = `<div class="notes">${html}</div>`;
      const marks = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => S.notes[i] & bit(n));
      c.setAttribute('aria-label', `${name(i)}, empty${marks.length ? `, notes ${marks.join(' ')}` : ''}`);
    }
  }
  board.classList.toggle('solved', S.done);
  const counts = new Array(10).fill(0);
  g.forEach((d) => counts[d]++);
  for (const b of pad.children) {
    const left = 9 - counts[b.dataset.d];
    b.querySelector('small').textContent = left > 0 ? left : '';
    b.classList.toggle('used', left <= 0);
    b.setAttribute('aria-label', `${b.dataset.d}, ${left} left`);
  }
  $('#lvl').textContent = levelName(S.level);
  $('#label').textContent = S.label;
  $('#btn-notes').setAttribute('aria-pressed', noteMode);
  $('#btn-undo').disabled = !undoStack.length || S.done;
  showHint();
  showTime();
}

// ---------- editing ----------
const snapshot = () => JSON.stringify({ grid: S.grid, notes: S.notes, removed: S.removed });
function push() { undoStack.push(snapshot()); if (undoStack.length > 400) undoStack.shift(); }
function changed() { hint = null; checkDone(); save(); render(); }

function input(d, shift) {
  if (S.done || S.puzzle[sel]) return;
  const asNote = noteMode !== shift;
  push();
  if (asNote) {
    if (S.grid[sel]) { undoStack.pop(); return; }
    S.notes[sel] ^= bit(d);
  } else if (S.grid[sel] === d) {
    S.grid[sel] = 0;
  } else {
    S.grid[sel] = d;
    S.notes[sel] = 0;
    for (const j of PEERS[sel]) S.notes[j] &= ~bit(d);
  }
  changed();
}
function erase() {
  if (S.done || S.puzzle[sel] || (!S.grid[sel] && !S.notes[sel])) return;
  push();
  if (S.grid[sel]) S.grid[sel] = 0; else S.notes[sel] = 0;
  changed();
}
function undo() {
  if (!undoStack.length || S.done) return;
  Object.assign(S, JSON.parse(undoStack.pop()));
  changed();
}
function fillNotes() {
  if (S.done) return;
  push();
  const c = candidates(S.grid);
  for (let i = 0; i < 81; i++) S.notes[i] = S.grid[i] ? 0 : c[i] & ~S.removed[i];
  changed();
  toast('Notes filled with every candidate');
}

// ---------- hints ----------
function findHint() {
  const wrong = S.grid.findIndex((d, i) => d && !S.puzzle[i] && d !== S.solution[i]);
  if (wrong >= 0) return { technique: 'Check this cell', place: [], remove: [], focus: [wrong], erase: wrong,
    text: `${name(wrong)} doesn't hold ${S.grid[wrong]} in the solution. Apply to clear it.` };
  const c = candidates(S.grid).map((m, i) => m & ~S.removed[i]);
  const step = nextStep(S.grid, c);
  if (step) return step;
  const i = S.grid[sel] ? S.grid.indexOf(0) : sel;
  return { technique: 'No logical step', place: [[i, S.solution[i]]], remove: [], focus: [i],
    text: `None of the techniques ninefold knows makes progress from here. Apply to reveal ${name(i)}.` };
}
function showHint() {
  $('#hint-card').hidden = !hint;
  $('#btn-hint').hidden = !!hint || S.done;
  if (!hint) return;
  $('#hint-tech').textContent = hint.technique;
  $('#hint-lvl').textContent = hint.level >= 0 ? LEVELS[hint.level] : '';
  $('#hint-text').textContent = hint.text;
}
function askHint() {
  if (S.done) return;
  hint = findHint();
  render();
  $('#hint-apply').focus();
}
function applyHint() {
  if (!hint) return;
  push();
  if (hint.erase != null) S.grid[hint.erase] = 0;
  for (const [i, d] of hint.place) {
    S.grid[i] = d; S.notes[i] = 0;
    for (const j of PEERS[i]) S.notes[j] &= ~bit(d);
  }
  for (const [i, d] of hint.remove) { S.notes[i] &= ~bit(d); S.removed[i] |= bit(d); }
  const at = hint.place[0]?.[0] ?? hint.erase;
  S.hints++;
  if (at != null) sel = at;
  changed();
}

// ---------- game lifecycle ----------
function start(puzzle, solution, level, label) {
  S = { puzzle, solution, grid: puzzle.slice(), notes: new Array(81).fill(0), removed: new Array(81).fill(0), level, label, elapsed: 0, hints: 0, done: false };
  undoStack = []; hint = null; tickFrom = performance.now();
  sel = puzzle.indexOf(0);
  $('#done').hidden = true;
  save(); render();
}
function newPuzzle(daily) {
  const level = +$('#level').value;
  localStorage.setItem('ninefold.level', level);
  toast('Making a puzzle…');
  setTimeout(() => {
    const now = new Date();
    const day = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
    const r = generate(level, daily ? day * 4 + level : (Math.random() * 2 ** 32) >>> 0);
    const label = daily ? `Daily · ${now.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : `${r.clues} clues`;
    start(r.puzzle, r.solution, r.level, label);
  }, 30);
}
function checkDone() {
  if (S.done || S.grid.some((d, i) => d !== S.solution[i])) return;
  S.done = true;
  pauseClock();
  const h = S.hints === 1 ? '1 hint' : `${S.hints} hints`;
  $('#done').innerHTML = `Solved in ${clock(S.elapsed)}<span class="sub">${levelName(S.level)} · ${S.hints ? h : 'no hints'}</span>`;
  $('#done').hidden = false;
}

// ---------- time ----------
const clock = (ms) => { const s = Math.floor(ms / 1000); return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function pauseClock() { if (tickFrom) { S.elapsed += performance.now() - tickFrom; tickFrom = 0; } }
function showTime() { $('#timer').textContent = clock(S.elapsed + (tickFrom ? performance.now() - tickFrom : 0)); }
setInterval(() => S && showTime(), 500);
document.addEventListener('visibilitychange', () => {
  if (!S) return;
  if (document.hidden) { pauseClock(); save(); } else if (!S.done) tickFrom = performance.now();
});
window.addEventListener('pagehide', () => { pauseClock(); save(); });

// ---------- storage ----------
function save() {
  const elapsed = S.elapsed + (tickFrom ? performance.now() - tickFrom : 0);
  try { localStorage.setItem(KEY, JSON.stringify({ ...S, elapsed })); } catch { /* storage full or blocked: the game still works */ }
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    const is81 = (a, max) => Array.isArray(a) && a.length === 81 && a.every((v) => Number.isInteger(v) && v >= 0 && v <= max);
    if (!s || !is81(s.puzzle, 9) || !is81(s.solution, 9) || !is81(s.grid, 9) || !is81(s.notes, 511) || !is81(s.removed, 511)) return false;
    const r = solve(s.puzzle, 2);
    if (r.count !== 1 || r.solution.some((d, i) => d !== s.solution[i])) return false;
    if (s.grid.some((d, i) => s.puzzle[i] && d !== s.puzzle[i])) return false;
    S = { ...s, level: Number.isInteger(s.level) ? s.level : 0, label: String(s.label || ''), elapsed: +s.elapsed || 0, hints: +s.hints || 0, done: !!s.done };
    sel = Math.max(0, S.grid.indexOf(0));
    tickFrom = S.done ? 0 : performance.now();
    if (S.done) { S.done = false; checkDone(); }
    render();
    return true;
  } catch { return false; }
}

// ---------- import / copy ----------
const dlg = $('#dlg');
$('#btn-import').addEventListener('click', () => { $('#dlg-err').textContent = ''; $('#dlg-text').value = ''; dlg.showModal(); });
$('#dlg-ok').addEventListener('click', (e) => {
  const text = $('#dlg-text').value.replace(/[^0-9.]/g, '');
  let p;
  try { p = parse(text); } catch { e.preventDefault(); $('#dlg-err').textContent = `That has ${text.length} cells; a puzzle needs 81.`; return; }
  const r = solve(p, 2);
  if (r.count !== 1) { e.preventDefault(); $('#dlg-err').textContent = r.count ? 'That puzzle has more than one solution.' : 'That puzzle has no solution.'; return; }
  start(p, r.solution, grade(p).level, `Imported · ${p.filter(Boolean).length} clues`);
});
$('#btn-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(format(S.puzzle)); toast('Puzzle copied'); }
  catch { toast(format(S.puzzle)); }
});

// ---------- controls ----------
$('#btn-new').addEventListener('click', () => newPuzzle(false));
$('#btn-daily').addEventListener('click', () => newPuzzle(true));
$('#btn-notes').addEventListener('click', () => { noteMode = !noteMode; render(); });
$('#btn-erase').addEventListener('click', erase);
$('#btn-undo').addEventListener('click', undo);
$('#btn-fill').addEventListener('click', fillNotes);
$('#btn-hint').addEventListener('click', askHint);
$('#hint-apply').addEventListener('click', applyHint);
$('#hint-close').addEventListener('click', () => { hint = null; render(); cells[sel].focus(); });

document.addEventListener('keydown', (e) => {
  if (!S || e.target.closest?.('dialog, textarea, select')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const r = ROW(sel), c = COL(sel);
  const move = { ArrowUp: [(r + 8) % 9, c], ArrowDown: [(r + 1) % 9, c], ArrowLeft: [r, (c + 8) % 9], ArrowRight: [r, (c + 1) % 9] }[e.key];
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
  if (move) { e.preventDefault(); select(move[0] * 9 + move[1]); }
  else if (digit) { e.preventDefault(); input(+digit[1], e.shiftKey); }
  else if (['Backspace', 'Delete'].includes(e.key) || e.code === 'Digit0') { e.preventDefault(); erase(); }
  else if (e.key === 'n' || e.key === 'N') { noteMode = !noteMode; render(); }
  else if (e.key === 'h' || e.key === 'H') askHint();
  else if (e.key === 'Escape' && hint) { hint = null; render(); }
});

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 2600);
}

if (!load()) newPuzzle(false);
