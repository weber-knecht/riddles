import type { CheckResult, Difficulty, PuzzleLogic } from '../../core/types'
import type { Rng } from '../../core/rng'
import { cluesOf, type NonogramClues } from '../nonogram/solver'
import type { NonogramState } from '../nonogram/logic'
import library from './library.json'

/** The same clue shape as a Nonogram, so the Nonogram board can show it. */
export type PicturesPuzzle = NonogramClues
export interface PicturesSolution {
  /** n*n picture, 1 filled, 0 empty. */
  cells: number[]
  /** What the picture shows, with its article: "A sailboat". */
  title: string
}
export type PicturesState = NonogramState

/** One entry of the generated library, see tools/build-pictures.mjs. */
export interface Picture {
  /** Name of the icon the picture was made from; stable across builds. */
  id: string
  title: string
  level: Difficulty
  /** The cells row by row, four per hex digit, the first cell in the highest bit. */
  cells: string
}

export const LIBRARY = library as Record<string, Picture[]>

export function decodeCells(hex: string, n: number): number[] {
  const cells: number[] = []
  for (const digit of hex) {
    const v = parseInt(digit, 16)
    cells.push((v >> 3) & 1, (v >> 2) & 1, (v >> 1) & 1, v & 1)
  }
  return cells.slice(0, n * n)
}

/** The pictures of one size and level, in library order. */
export function picturesOf(sizeId: string, difficulty: Difficulty): Picture[] {
  const all = LIBRARY[sizeId]
  if (!all) throw new Error(`Pictures: bad size ${sizeId}`)
  return all.filter((p) => p.level === difficulty)
}

/** The number decides the picture and whether it is mirrored left to right. */
function pick(
  rng: Rng,
  sizeId: string,
  difficulty: Difficulty,
): { picture: Picture; mirrored: boolean } {
  const picture = rng.pick(picturesOf(sizeId, difficulty))
  return { picture, mirrored: rng.int(2) === 1 }
}

function generate(rng: Rng, sizeId: string, difficulty: Difficulty) {
  const n = Number(sizeId)
  const { picture, mirrored } = pick(rng, sizeId, difficulty)
  let cells = decodeCells(picture.cells, n)
  if (mirrored) cells = cells.map((_, i) => cells[i - (i % n) + (n - 1 - (i % n))] as number)
  // A mirrored picture has mirrored clues, so it is as unique and as hard as the original.
  const puzzle: PicturesPuzzle = cluesOf(n, cells)
  const solution: PicturesSolution = { cells, title: picture.title }
  return { puzzle, solution }
}

function initialState(puzzle: PicturesPuzzle): PicturesState {
  return { cells: new Array<number>(puzzle.n * puzzle.n).fill(0) }
}

/** As in Nonogram: only filled cells count, crosses are notes. */
function check(
  puzzle: PicturesPuzzle,
  solution: PicturesSolution,
  state: PicturesState,
): CheckResult {
  let complete = true
  for (let i = 0; i < puzzle.n * puzzle.n; i++) {
    const filled = state.cells[i] === 1
    const want = solution.cells[i] === 1
    if (filled && !want) return 'mistakes'
    if (want && !filled) complete = false
  }
  return complete ? 'solved' : 'ok'
}

export const picturesLogic: PuzzleLogic<PicturesPuzzle, PicturesSolution, PicturesState> = {
  id: 'pictures',
  name: 'Pictures',
  tagline: 'hidden picture',
  version: 1,
  sizes: [
    { id: '10', label: '10×10' },
    { id: '15', label: '15×15' },
  ],
  supportsPencil: true,
  pencilLabel: 'Cross',
  pencilIcon: 'cross',
  generate,
  identity: (rng, sizeId, difficulty) => pick(rng, sizeId, difficulty).picture.id,
  solvedCaption: (_puzzle, solution) => `${solution.title}.`,
  initialState,
  check,
}
