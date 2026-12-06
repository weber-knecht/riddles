# Pictures

Nonograms whose solution is a recognisable picture. Plugin id `pictures`, sizes 10×10 and 15×15. Code in `src/puzzles/pictures/`. The rules, the solver and the board are those of the Nonogram (`docs/puzzles/nonogram.md`); only where the picture comes from differs.

The random Nonogram remains its own puzzle type. Pictures exists beside it so the player can choose.

## Data

- Puzzle: the Nonogram clue shape `{ n, rows, cols }`.
- Solution: `{ cells, title }`. `cells` is the picture, 1 filled and 0 empty. `title` says what it shows, with its article ("A sailboat"). The title is in the solution so the board never receives it.
- State: `{ cells }` as in Nonogram.

## The library (`library.json`)

A generated file, committed, with one list per size. Each entry has the id (the name of the icon it was made from), the title, the level and the cells packed as hex digits, four cells per digit, row by row.

It holds 368 pictures at 15×15 and 251 at 10×10. The contact sheets `pictures-15.svg` and `pictures-10.svg` in this folder show all of them by level.

Never edit the file by hand. Change `tools/pictures.json` and run the tool.

## Source and licence

The pictures are derived from [Material Design Icons](https://pictogrammers.com/library/mdi/) by the Pictogrammers icon group, package `@mdi/svg` 7.4.47, a development dependency. The icons are under the Pictogrammers Free License (icons: Apache 2.0). The credit, the statement of changes and the licence texts are in `THIRD-PARTY-NOTICES.md` and in `public/third-party-notices.txt`, which is shipped and cached with the app. The icon files themselves are not part of the built app.

## The tool (`tools/build-pictures.mjs`)

Run by hand with Node 22.18 or later; it imports the Nonogram solver from its TypeScript source.

| Command | What it does |
|---------|--------------|
| `node tools/build-pictures.mjs` | reads the selection `tools/pictures.json`, writes `library.json` and the two contact sheets |
| `node tools/build-pictures.mjs --candidates <dir> [size]` | writes labelled sheets of every usable icon into a folder, for selecting |
| `node tools/build-pictures.mjs --try <size> <icon>…` | says for each icon whether it is usable, and why not |

How an icon becomes a picture:

1. The icon's single SVG path is flattened into polygons (lines, curves and arcs).
2. Its bounding box is fitted to the grid, centred, keeping the proportions.
3. A cell is filled when at least 45 % of 25 sample points inside it lie inside the icon (non-zero fill rule).
4. The picture is usable when it has exactly one solution (`countSolutions`), the Nonogram techniques solve it, and 20 to 80 % of its cells are filled. The build stops with an error when a selected icon is not usable or two icons give the same picture.

## Selection (`tools/pictures.json`)

One entry per kept icon: `icon`, `title`, and the `sizes` it is kept for. The selection is a judgement: of about 1,450 usable icons at 15×15, the ones kept are those that still read as the thing they show. 10×10 is stricter, because most icons turn into blobs there. Jakob reviews the contact sheets and names pictures to drop.

To add a picture, find a usable icon with `--candidates` or `--try`, add it to the selection with a title, and rebuild. Changing the library changes what a number gives and must bump `version`.

## Levels

Each size's library is sorted by the grade the Nonogram solver reports and then by its effort (the number of single-line solves), and cut into thirds: easy, medium, hard. Pictures that need a contradiction step have the higher grade and therefore all land in hard: 32 of the 122 hard pictures at 15×15 and 15 of the 83 at 10×10.

This differs from the random Nonogram, where hard always needs a contradiction step. Here hard means the most laborious third.

## Generator (`logic.ts`)

The RNG picks one picture of the chosen size and level and decides whether to mirror it left to right. The clues are derived with `cluesOf`. A mirrored picture has mirrored clues, so it has one solution and the same level. There is nothing to search, so generation takes no measurable time.

`identity` makes the same pick and returns the picture's id, without mirroring: a mirrored picture counts as the same picture.

`solvedCaption` returns the title with a full stop.

## No repeats

The shell uses `identity` to skip pictures the player has had (see `docs/architecture.md`, "Not handing out the same thing twice"). When all pictures of a size and level have been had, the list starts over. A typed number always gives its picture.

## Check and board

As in Nonogram: only filled cells count, crosses are notes. The board is `NonogramBoard`, unchanged.
