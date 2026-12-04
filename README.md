# ninefold

Sudoku that explains itself. A hint doesn't just fill in a cell: it names the technique a person would use, says why it works in a sentence, and highlights the cells involved. Puzzles are graded by the hardest technique they need, not by how many clues they have.

**Live:** https://benbees27.github.io/ninefold/

No install, no dependencies, no build step: plain HTML, CSS and JavaScript modules.

## Run it

```
npm start
```

Then open http://127.0.0.1:8801 (any static file server works).

```
npm test
```

## What it does

- **Four levels:** Gentle, Moderate, Tough and Diabolical. Every puzzle has exactly one solution, and its clues are placed symmetrically.
- **Daily puzzle:** the same puzzle for everyone each day, at the chosen level.
- **Hints:** each one names its technique and explains it in a sentence.
  - The cells the reasoning rests on turn yellow.
  - A cell that gets a digit is outlined.
  - A candidate the hint removes is shown struck out in red.
  - Apply the hint, or dismiss it and do it yourself.
  - A wrong digit is pointed out before any other hint.
- **Notes:** press N, or hold Shift while typing a digit. Fill notes pencils in every candidate. Placing a digit clears it from the notes around it.
- **Board:**
  - clashing digits show in red;
  - the selected cell's row, column, box and matching digits are shaded;
  - the number pad shows how many of each digit are left.
- **Undo** (Ctrl+Z), a timer that pauses when the tab is hidden, and the game is kept between visits.
- **Import and copy:** puzzles move in and out as 81-character strings. An imported puzzle is checked for a single solution and graded.
- **Keyboard:** arrows move, 1–9 enter digits, Backspace erases, H asks for a hint.

## How it works

`src/sudoku.js` (about 270 lines) has three parts:

- **Solver:** a bitmask backtracking solver that always fills the cell with the fewest candidates first. It counts solutions up to two, which is all the uniqueness check needs.
- **Techniques:** each one is a function that looks at the board and the candidates and returns a step: the digits it places, the candidates it removes, the cells to highlight and a sentence. Each level adds techniques to the ones below it:

  | Level | Techniques |
  |---|---|
  | Gentle | naked single, hidden single |
  | Moderate | pointing pair, box/line reduction, naked pair, hidden pair |
  | Tough | naked triple, X-Wing |
  | Diabolical | XY-Wing, Swordfish |

- **Generator:** fills a random grid, then removes clues in symmetric pairs. A removal is kept only if:
  - the puzzle still has one solution;
  - the techniques up to the target level can still solve it.

  A grid that ends up easier than the target is thrown away and another tried. Making a puzzle takes up to half a second.

Hints always take the easiest step available, and grading is the hardest level used along that path.

## Tests

3 tests, all passing (about 1 second):

- **Solver:** finds the single solution of an easy puzzle and of Arto Inkala's "world's hardest sudoku". It also reports more than one solution for an empty grid and none for a broken one.
- **Grading:** Project Euler's first grid is Gentle. Inkala's puzzle defeats the logic, as it should, because it needs techniques beyond Swordfish.
- **Generator and hints:** 16 generated puzzles, 4 per level.
  - Each must have exactly one solution and be graded at the level asked for.
  - Each is replayed hint by hint: every digit placed must match the solution, and no removed candidate may be the solution's digit.
  - The replay must solve the whole puzzle.

## Limits

- ninefold knows no technique beyond XY-Wing and Swordfish: no chains, colouring or uniqueness patterns. For an imported puzzle that needs them, it says "Beyond logic", and when its hints run out it offers to reveal a cell.
- Classic 9×9 only.
