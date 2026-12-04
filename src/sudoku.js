// Sudoku engine: a fast bitmask solver (for uniqueness), a generator, and a step-by-step solver
// that uses the techniques people use, explains each step in words, and grades a puzzle by the
// hardest technique it needs. Cells are 0..80, row-major; 0 means empty; candidates are 9-bit masks.

export const ROW = (i) => Math.floor(i / 9), COL = (i) => i % 9, BOX = (i) => Math.floor(ROW(i) / 3) * 3 + Math.floor(COL(i) / 3);
export const name = (i) => `r${ROW(i) + 1}c${COL(i) + 1}`;
const bit = (d) => 1 << (d - 1);
const digits = (m) => { const out = []; for (let d = 1; d <= 9; d++) if (m & bit(d)) out.push(d); return out; };
const popcount = (m) => { let c = 0; while (m) { m &= m - 1; c++; } return c; };

export const UNITS = [];
for (let r = 0; r < 9; r++) UNITS.push({ kind: 'row', n: r + 1, cells: Array.from({ length: 9 }, (_, c) => r * 9 + c) });
for (let c = 0; c < 9; c++) UNITS.push({ kind: 'column', n: c + 1, cells: Array.from({ length: 9 }, (_, r) => r * 9 + c) });
for (let b = 0; b < 9; b++) UNITS.push({ kind: 'box', n: b + 1, cells: Array.from({ length: 9 }, (_, k) => (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3)) });
export const PEERS = Array.from({ length: 81 }, (_, i) => [...new Set(UNITS.filter((u) => u.cells.includes(i)).flatMap((u) => u.cells))].filter((j) => j !== i));
const unitLabel = (u) => `${u.kind} ${u.n}`;

export function parse(s) {
  const g = s.replace(/\s/g, '').split('').map((ch) => (/[1-9]/.test(ch) ? +ch : 0));
  if (g.length !== 81) throw new Error('A puzzle has 81 cells');
  return g;
}
export const format = (g) => g.map((d) => d || '.').join('');

export function candidates(g) {
  return g.map((d, i) => {
    if (d) return 0;
    let m = 511;
    for (const j of PEERS[i]) if (g[j]) m &= ~bit(g[j]);
    return m;
  });
}

// Count solutions up to `limit`; returns { count, solution }.
export function solve(grid, limit = 2) {
  const g = grid.slice();
  let count = 0, solution = null;
  const rows = new Array(9).fill(0), cols = new Array(9).fill(0), boxes = new Array(9).fill(0);
  for (let i = 0; i < 81; i++) if (g[i]) {
    const b = bit(g[i]);
    if ((rows[ROW(i)] | cols[COL(i)] | boxes[BOX(i)]) & b) return { count: 0, solution: null };
    rows[ROW(i)] |= b; cols[COL(i)] |= b; boxes[BOX(i)] |= b;
  }
  const rec = () => {
    let best = -1, bestMask = 0, bestN = 10;
    for (let i = 0; i < 81; i++) if (!g[i]) {
      const m = 511 & ~(rows[ROW(i)] | cols[COL(i)] | boxes[BOX(i)]);
      const n = popcount(m);
      if (n < bestN) { best = i; bestMask = m; bestN = n; if (n <= 1) break; }
    }
    if (best < 0) { count++; if (!solution) solution = g.slice(); return count >= limit; }
    if (!bestMask) return false;
    for (const d of digits(bestMask)) {
      const b = bit(d);
      g[best] = d; rows[ROW(best)] |= b; cols[COL(best)] |= b; boxes[BOX(best)] |= b;
      if (rec()) return true;
      g[best] = 0; rows[ROW(best)] &= ~b; cols[COL(best)] &= ~b; boxes[BOX(best)] &= ~b;
    }
    return false;
  };
  rec();
  return { count, solution };
}

// ---------- human techniques ----------
// Each finder returns a step or null. A step: { technique, place: [[cell, digit]], remove: [[cell, digit]],
// focus: cells to highlight, text }.

function nakedSingle(g, c) {
  for (let i = 0; i < 81; i++) if (!g[i] && popcount(c[i]) === 1) {
    const d = digits(c[i])[0];
    return { technique: 'Naked single', place: [[i, d]], remove: [], focus: [i], text: `${name(i)} can only be ${d}: every other digit already appears in its row, column or box.` };
  }
  return null;
}
function hiddenSingle(g, c) {
  for (const u of UNITS) for (let d = 1; d <= 9; d++) {
    if (u.cells.some((i) => g[i] === d)) continue;
    const spots = u.cells.filter((i) => c[i] & bit(d));
    if (spots.length === 1) return { technique: 'Hidden single', place: [[spots[0], d]], remove: [], focus: u.cells, text: `In ${unitLabel(u)}, ${d} fits in only one cell: ${name(spots[0])}.` };
  }
  return null;
}
function lockedCandidates(g, c) {
  // Pointing: within a box, a digit confined to one row/column clears that line outside the box.
  // Claiming: within a row/column, a digit confined to one box clears the rest of the box.
  for (const u of UNITS) for (let d = 1; d <= 9; d++) {
    const spots = u.cells.filter((i) => c[i] & bit(d));
    if (spots.length < 2) continue;
    const others = u.kind === 'box'
      ? [['row', ROW], ['column', COL]]
      : [['box', BOX]];
    for (const [kind, key] of others) {
      const k = key(spots[0]);
      if (!spots.every((i) => key(i) === k)) continue;
      const target = UNITS.find((v) => v.kind === kind && v.n === k + 1);
      const remove = target.cells.filter((i) => !u.cells.includes(i) && c[i] & bit(d)).map((i) => [i, d]);
      if (!remove.length) continue;
      return {
        technique: u.kind === 'box' ? 'Pointing pair' : 'Box/line reduction', place: [], remove, focus: spots,
        text: u.kind === 'box'
          ? `In ${unitLabel(u)}, ${d} can only go in ${spots.map(name).join(', ')}, all in ${kind} ${k + 1}. So ${d} can't be anywhere else in ${kind} ${k + 1}.`
          : `In ${unitLabel(u)}, ${d} can only go in box ${k + 1}. So ${d} can be removed from the rest of box ${k + 1}.`,
      };
    }
  }
  return null;
}
function nakedSubset(size) {
  return (g, c) => {
    for (const u of UNITS) {
      const open = u.cells.filter((i) => c[i] && popcount(c[i]) <= size);
      for (const combo of combos(open, size)) {
        const m = combo.reduce((a, i) => a | c[i], 0);
        if (popcount(m) !== size) continue;
        const remove = u.cells.filter((i) => !combo.includes(i) && c[i] & m).flatMap((i) => digits(c[i] & m).map((d) => [i, d]));
        if (!remove.length) continue;
        const word = size === 2 ? 'pair' : 'triple';
        return { technique: `Naked ${word}`, place: [], remove, focus: combo, text: `${combo.map(name).join(', ')} in ${unitLabel(u)} hold only ${digits(m).join(', ')} between them, so those digits belong to these cells and can be removed from the rest of the ${u.kind}.` };
      }
    }
    return null;
  };
}
function hiddenPair(g, c) {
  for (const u of UNITS) {
    const where = {};
    for (let d = 1; d <= 9; d++) where[d] = u.cells.filter((i) => c[i] & bit(d));
    for (let a = 1; a <= 9; a++) for (let b = a + 1; b <= 9; b++) {
      if (where[a].length !== 2 || where[b].length !== 2 || where[a][0] !== where[b][0] || where[a][1] !== where[b][1]) continue;
      const keep = bit(a) | bit(b);
      const remove = where[a].flatMap((i) => digits(c[i] & ~keep).map((d) => [i, d]));
      if (!remove.length) continue;
      return { technique: 'Hidden pair', place: [], remove, focus: where[a], text: `In ${unitLabel(u)}, ${a} and ${b} can only go in ${where[a].map(name).join(' and ')}, so those two cells can't hold anything else.` };
    }
  }
  return null;
}
function fish(size) {
  // X-Wing (2) and Swordfish (3): a digit confined to the same `size` columns in `size` rows.
  return (g, c) => {
    for (const [base, cover] of [['row', 'column'], ['column', 'row']]) {
      const lines = UNITS.filter((u) => u.kind === base);
      const pos = (u, d) => u.cells.filter((i) => c[i] & bit(d)).map((i) => (base === 'row' ? COL(i) : ROW(i)));
      for (let d = 1; d <= 9; d++) {
        const cand = lines.map((u) => ({ u, p: pos(u, d) })).filter((x) => x.p.length >= 2 && x.p.length <= size);
        for (const set of combos(cand, size)) {
          const coverIdx = [...new Set(set.flatMap((x) => x.p))];
          if (coverIdx.length !== size) continue;
          const baseCells = new Set(set.flatMap((x) => x.u.cells));
          const remove = coverIdx.flatMap((k) => UNITS.find((u) => u.kind === cover && u.n === k + 1).cells).filter((i) => !baseCells.has(i) && c[i] & bit(d)).map((i) => [i, d]);
          if (!remove.length) continue;
          const label = size === 2 ? 'X-Wing' : 'Swordfish';
          return { technique: label, place: [], remove, focus: set.flatMap((x) => x.u.cells.filter((i) => c[i] & bit(d))),
            text: `${label} on ${d}: in ${base}s ${set.map((x) => x.u.n).join(', ')}, ${d} can only go in ${cover}s ${coverIdx.map((k) => k + 1).join(', ')}. One of those cells in each ${cover} must be ${d}, so ${d} can be removed from the rest of those ${cover}s.` };
        }
      }
    }
    return null;
  };
}
function xyWing(g, c) {
  const pairs = [];
  for (let i = 0; i < 81; i++) if (popcount(c[i]) === 2) pairs.push(i);
  for (const p of pairs) {
    const [x, y] = digits(c[p]);
    const wings = PEERS[p].filter((j) => popcount(c[j]) === 2 && c[j] !== c[p] && popcount(c[j] & c[p]) === 1);
    for (const a of wings) for (const b of wings) {
      if (a >= b) continue;
      const za = c[a] & ~c[p], zb = c[b] & ~c[p];
      if (za !== zb || !(c[a] & bit(x) ? c[b] & bit(y) : c[a] & bit(y) && c[b] & bit(x))) continue;
      const z = digits(za)[0];
      const remove = PEERS[a].filter((j) => j !== b && j !== p && PEERS[b].includes(j) && c[j] & za).map((j) => [j, z]);
      if (!remove.length) continue;
      return { technique: 'XY-Wing', place: [], remove, focus: [p, a, b], text: `${name(p)} is ${x} or ${y}. Either way one of ${name(a)} and ${name(b)} becomes ${z}, so any cell that sees both of them can't be ${z}.` };
    }
  }
  return null;
}
function* combos(arr, k, start = 0, acc = []) {
  if (acc.length === k) { yield acc.slice(); return; }
  for (let i = start; i < arr.length; i++) { acc.push(arr[i]); yield* combos(arr, k, i + 1, acc); acc.pop(); }
}

export const TECHNIQUES = [
  { fn: nakedSingle, level: 0 }, { fn: hiddenSingle, level: 0 },
  { fn: lockedCandidates, level: 1 }, { fn: nakedSubset(2), level: 1 }, { fn: hiddenPair, level: 1 },
  { fn: nakedSubset(3), level: 2 }, { fn: fish(2), level: 2 },
  { fn: xyWing, level: 3 }, { fn: fish(3), level: 3 },
];
export const LEVELS = ['Gentle', 'Moderate', 'Tough', 'Diabolical'];

// The easiest next step. `cands` are the current pencil marks (eliminations already made).
export function nextStep(g, cands) {
  for (const t of TECHNIQUES) {
    const s = t.fn(g, cands);
    if (s) return { ...s, level: t.level };
  }
  return null;
}

export function applyStep(g, c, step) {
  for (const [i, d] of step.place) {
    g[i] = d; c[i] = 0;
    for (const j of PEERS[i]) c[j] &= ~bit(d);
  }
  for (const [i, d] of step.remove) c[i] &= ~bit(d);
}

// Solve by logic alone; returns the hardest level used (or -1 if logic gets stuck) and the steps.
export function grade(puzzle) {
  const g = puzzle.slice(), c = candidates(g);
  const steps = [];
  let level = 0;
  for (let guard = 0; guard < 2000 && g.includes(0); guard++) {
    const s = nextStep(g, c);
    if (!s) return { level: -1, steps };
    level = Math.max(level, s.level);
    steps.push(s);
    applyStep(g, c, s);
  }
  return { level, steps, solved: !g.includes(0) };
}

// ---------- generation ----------
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function fullGrid(r) {
  const g = new Array(81).fill(0);
  const fill = (i) => {
    if (i === 81) return true;
    for (const d of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], r)) {
      if (PEERS[i].some((j) => g[j] === d)) continue;
      g[i] = d;
      if (fill(i + 1)) return true;
    }
    g[i] = 0;
    return false;
  };
  fill(0);
  return g;
}

// Make a puzzle with a unique solution at the requested level (0..3). Clues are removed in
// 180-degree symmetric pairs. Tries several grids and keeps the closest match.
export function generate(level, seed = Date.now(), tries = 400) {
  const r = rng(seed);
  let best = null;
  for (let t = 0; t < tries; t++) {
    const solution = fullGrid(r);
    const p = solution.slice();
    for (const i of shuffle([...Array(41).keys()], r)) {
      const j = 80 - i;
      const keep = [p[i], p[j]];
      p[i] = 0; p[j] = 0;
      if (solve(p, 2).count !== 1) { p[i] = keep[0]; p[j] = keep[1]; continue; }
      const gr = grade(p);
      if (gr.level < 0 || gr.level > level) { p[i] = keep[0]; p[j] = keep[1]; }
    }
    const gr = grade(p);
    const result = { puzzle: p, solution, level: gr.level, clues: p.filter(Boolean).length };
    if (gr.level === level) return result;
    if (!best || Math.abs(gr.level - level) < Math.abs(best.level - level)) best = result;
  }
  return best;
}
