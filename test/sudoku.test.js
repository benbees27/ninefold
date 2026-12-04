import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, solve, grade, generate, candidates, nextStep, applyStep, PEERS } from '../src/sudoku.js';

const EASY = '003020600900305001001806400008102900700000008006708200002609500800203009005010300';
// Arto Inkala's 2012 puzzle: needs techniques beyond Swordfish, so logic alone must stop.
const INKALA = '8..........36......7..9.2...5...7.......457.....1...3...1....68..85...1..9....4..';

const valid = (g) => g.every((d, i) => d >= 1 && d <= 9 && PEERS[i].every((j) => g[j] !== d));

test('the solver finds the one solution and counts multiple ones', () => {
  for (const s of [EASY, INKALA]) {
    const r = solve(parse(s), 2);
    assert.equal(r.count, 1);
    assert.ok(valid(r.solution));
  }
  assert.equal(solve(new Array(81).fill(0), 2).count, 2);
  const broken = parse(EASY); broken[0] = 2; // clashes with the 2 in row 1
  assert.equal(solve(broken, 2).count, 0);
});

test('grading: singles-only puzzle is Gentle, Inkala defeats the logic', () => {
  const easy = grade(parse(EASY));
  assert.equal(easy.level, 0);
  assert.ok(easy.solved);
  assert.equal(grade(parse(INKALA)).level, -1);
});

test('generated puzzles are unique, graded as asked, and every hint is true', { timeout: 300000 }, () => {
  const seen = {};
  for (let level = 0; level < 4; level++) {
    for (let k = 0; k < 4; k++) {
      const { puzzle, solution, level: got, clues } = generate(level, 1000 * level + k + 1);
      assert.equal(solve(puzzle, 2).count, 1, `level ${level} seed ${k}: not unique`);
      assert.ok(valid(solution));
      assert.ok(puzzle.every((d, i) => !d || d === solution[i]), 'clues match the solution');
      assert.ok(clues >= 17 && clues <= 50, `clues ${clues}`);
      assert.equal(got, level, `asked for ${level}, got ${got}`);
      // Replay the hints: placements must match the solution and no elimination may remove it.
      const g = puzzle.slice(), c = candidates(g);
      for (let s; (s = nextStep(g, c)); ) {
        seen[s.technique] = (seen[s.technique] || 0) + 1;
        for (const [i, d] of s.place) assert.equal(d, solution[i], `${s.technique}: ${s.text}`);
        for (const [i, d] of s.remove) assert.notEqual(d, solution[i], `${s.technique}: ${s.text}`);
        assert.ok(s.text.length > 20 && s.focus.length > 0);
        applyStep(g, c, s);
      }
      assert.deepEqual(g, solution, `level ${level} seed ${k}: logic did not finish`);
    }
  }
  console.log('techniques used:', seen);
  for (const t of ['Naked single', 'Hidden single', 'Pointing pair']) assert.ok(seen[t], `${t} never used`);
});
