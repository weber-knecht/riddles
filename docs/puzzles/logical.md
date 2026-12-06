# Logical (logic grid puzzle)

Also known as Einstein or zebra puzzle. Plugin id `logical`. Sizes "Small" (three categories) and "Large" (four categories), always five items per category. Code in `src/puzzles/logical/`.

Rules: five people each have exactly one item of every category, and no two people share an item. The clues say which items belong together and which do not. The player marks the cross-out grid until it is clear who has what.

## Data

- Items are numbered across categories: `item = category * 5 + index`. Category 0 holds the names, the last category is the ordered one (ages, prices, house numbers).
- Puzzle: `{ k, n, intro, categories: { labels }[], clues: string[] }`. The clue text is rendered when the puzzle is generated, so the board only prints it.
- Solution: `number[][]`, `solution[c][p]` is the item of person `p` in category `c`.
- State: `{ cells: number[], struck: boolean[] }`. `cells` holds one mark per item pair at `pairIndex` (0 empty, 1 cross, 2 tick). `struck` records the clues the player has struck through; it is a note and never affects Check.

## Clues (`clue.ts`)

| Type | Meaning | Example |
|------|---------|---------|
| `is` | two items belong to the same person | Anna owns the cat. |
| `not` | two items belong to different people | The owner of the dog does not drink tea. |
| `either` | an item belongs with one of two items of another category | Anna owns either the cat or the dog. |
| `cmp` | one person has a lower value in the ordered category than another, optionally by an exact distance | Ben is exactly 6 years older than the owner of the cat. |

Any two categories may be linked. A comparison never names an item of the ordered category itself.

## Themes and text (`themes.ts`, `text.ts`)

A theme is data only: an opening sentence, two plain categories and one ordered category. Each category brings a verb phrase ("owns {item}"), its negation, and a way to refer to a person ("the owner of {item}"). The ordered category adds five rising values with equal steps and the comparison wording. First names come from one pool shared by all themes.

`drawCast` picks the theme, five names (shown in alphabetical order) and five items from each pool of six or seven (kept in pool order). Small uses the ordered category and one of the two plain ones.

`renderClue` builds every sentence as subject plus verb phrase. A subject is a name or a description of a person. Either-or puts both options into the verb phrase and names them in grid order, so the order gives nothing away. No pronouns are used, so names carry no further meaning.

Themes: neighbours, holiday, bakery, sports club, allotment, music school, restaurant, book club, farmers' market, zoo keepers, space crew. Adding or changing a theme changes what a seed generates and must bump `version`.

## Solver (`solver.ts`)

`solveWithTechniques(k, n, clues, maxGrade)` keeps a mark (unknown, no, yes) for every pair of items from different categories and applies human techniques until nothing changes. Cheaper techniques are always exhausted before a dearer one is tried.

| Grade | Technique | What it does |
|-------|-----------|--------------|
| 0 | direct | marks what an "is", "is not" or either-or clue says; a tick excludes the rest of its row and column; a row or column with one open cell gets the tick; a ticked pair is one person, so both items share their marks with all other items |
| 1 | comparison | a comparison between items of different categories excludes that pair; a value is excluded when the other person has no possible value that fits the direction or the exact distance |
| 2 | indirect exclusion | two items cannot belong together when some third category has no item that is still possible for both; one such pair is crossed out at a time |

`countSolutions` enumerates all assignments with early pruning. It shares no code with the techniques and is used by the tests to confirm uniqueness.

## Difficulty

| Level | Clue types | Must need |
|-------|-----------|-----------|
| easy | is, is not | grade 0 only |
| medium | all four | at least one comparison step: grade 0 alone gets stuck |
| hard | all four, at most one "is" clue | at least one indirect exclusion: grades 0 and 1 get stuck |

Limits for every level: at most 10 clues in Small and 13 in Large. Neither comparisons nor either-or clues may be more than half of the clues (rounded up), which keeps the text varied.

## Generator (`logic.ts`, `generateLogical`)

1. Draw the cast and a random solution (one permutation per category).
2. List every true clue of the level's types and order the list by a weighted random key (`WEIGHT`).
3. Take clues from the list until the level's techniques solve the grid.
4. Try to remove each clue in turn and keep the removal when the grid is still solved. "Is" clues go first on medium and hard, "is not" clues first on easy, the rest in random order. After this pass no clue is spare.
5. Accept when the limits hold and, for medium and hard, the grade below gets stuck. Otherwise start again with a new solution, up to 600 attempts.

Uniqueness: every technique only marks what holds in every solution of the clues. A grid the solver completes therefore has exactly one solution. The tests confirm this with `countSolutions` for every generated puzzle.

Measured on the development machine over 200 seeds per level and size: easy and medium take a few milliseconds and one or two attempts. Hard needs a median of 8 to 10 attempts and up to 77; hard Small averages 28 ms, hard Large 106 ms with a worst case near 480 ms. All 1200 generations succeeded.

Changing the techniques, the weights, the limits, the themes or the wording changes the output for existing seeds and must bump `version`.

## Check

`mistakes` if a tick is on a pair that does not belong together or a cross is on a pair that does. `solved` if there is no mistake and every name is ticked against its item in every other category. The remaining blocks and all crosses may stay unfinished. Otherwise `ok`.

## Board (`Board.tsx`)

The plugin sets `fillsPage`, so the puzzle page is exactly one screen high and the board gets the height between title and tool row. It splits that height into the clue window, which scrolls, and the grid, which never moves.

- Clue window: the opening sentence, then the numbered clues. A tap on a clue strikes it through with a pen line; it stays readable.
- Grid: the triangular magazine layout. Columns run through categories 1 to k-1, rows through the names and then categories k-1 down to 2, so every pair of categories meets in exactly one block. Row labels sit to the left, column labels read upwards above the grid. Blocks are outlined in print.
- Small gives up a little width (cells of about 26 px on the phone) so the clue window shows about four clues. Large uses the full width (cells of about 20 px) and prints the clues one size smaller.

Input: a tap cycles a cell through empty, cross and tick. A drag crosses out the empty cells of a run along the row or column chosen by the first movement and never changes a tick. The eraser clears with a tap or a drag. A stroke is previewed locally and committed on release as one undo step. A tick never marks any other cell. The grid uses `touch-action: none`. Keyboard on desktop: arrows move a focus cell, Space cycles, X toggles a cross, Backspace clears.
