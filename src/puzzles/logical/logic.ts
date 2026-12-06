import type { CheckResult, Difficulty, PuzzleLogic } from '../../core/types'
import type { Rng } from '../../core/rng'
import type { Clue, ClueType } from './clue'
import { GRADE, solveWithTechniques, type Solution } from './solver'
import { renderClue } from './text'
import { ITEMS, drawCast } from './themes'

export interface LogicalPuzzle {
  /** Number of categories. */
  k: number
  /** Items per category. */
  n: number
  /** Opening sentence: the setting and what differs between the people. */
  intro: string
  /** Category 0 holds the names, the last one is ordered. */
  categories: { labels: string[] }[]
  clues: string[]
}
/** `solution[c][p]`: the item of person `p` in category `c`. */
export type LogicalSolution = Solution
export interface LogicalState {
  /** Marks per item pair at `pairIndex`: 0 empty, 1 cross, 2 tick. */
  cells: number[]
  /** Clues the player has struck through. A note only. */
  struck: boolean[]
}

export const EMPTY = 0
export const CROSS = 1
export const TICK = 2

/** Categories per size. */
export const CATEGORIES: Record<string, number> = { small: 3, large: 4 }
export const MAX_CLUES: Record<number, number> = { 3: 10, 4: 13 }
export const MAX_ATTEMPTS = 600

/** The hardest technique a level may need, and the one it must need. */
export const LEVEL_GRADE: Record<Difficulty, number> = {
  easy: GRADE.direct,
  medium: GRADE.comparison,
  hard: GRADE.indirect,
}
/** How likely each clue type is drawn; 0 keeps the type out of the level. */
export const WEIGHT: Record<Difficulty, Record<ClueType, number>> = {
  easy: { is: 3, not: 2, either: 0, cmp: 0 },
  medium: { is: 1.2, not: 2, either: 1.5, cmp: 3 },
  hard: { is: 0.5, not: 2, either: 2, cmp: 3 },
}
/**
 * Which clues are tried for removal first; types not listed follow in random
 * order. Easy keeps its "is" clues, the other levels give them up first.
 */
export const DROP_FIRST: Record<Difficulty, ClueType[]> = {
  easy: ['not'],
  medium: ['is'],
  hard: ['is'],
}
/** Hard puzzles keep at most this many "is" clues. */
export const HARD_MAX_IS = 1

/**
 * Keeps the text varied: no more than half of the clues, rounded up, may be
 * comparisons, and the same holds for either-or clues.
 */
export function typeQuota(clueCount: number): number {
  return Math.ceil(clueCount / 2)
}

/** Where the mark of the pair (x, y) lives in `LogicalState.cells`. */
export function pairIndex(items: number, x: number, y: number): number {
  return x < y ? x * items + y : y * items + x
}

export interface GenerateStats {
  attempts: number
  grade: number
  indirectSteps: number
  counts: Record<ClueType, number>
}

function countTypes(clues: Clue[]): Record<ClueType, number> {
  const counts: Record<ClueType, number> = { is: 0, not: 0, either: 0, cmp: 0 }
  for (const c of clues) counts[c.type]++
  return counts
}

/** Every true clue of the level's types, for one solution. */
function cluePool(
  rng: Rng,
  k: number,
  n: number,
  solution: Solution,
  weight: Record<ClueType, number>,
): Clue[] {
  const items = k * n
  const ordered = k - 1
  const cat = (x: number) => Math.floor(x / n)
  const person = (x: number) => (solution[cat(x)] as number[]).indexOf(x % n)
  const rank = (x: number) => (solution[ordered] as number[])[person(x)] as number
  const flip = () => rng.int(2) === 0
  const pool: Clue[] = []
  for (let x = 0; x < items; x++) {
    for (let y = x + 1; y < items; y++) {
      if (cat(x) === cat(y)) continue
      // A name is always the subject; otherwise either item may be.
      const [a, b] = cat(x) === 0 || flip() ? [x, y] : [y, x]
      if (person(x) !== person(y)) {
        if (weight.not > 0) pool.push({ type: 'not', a, b })
        continue
      }
      if (weight.is > 0) pool.push({ type: 'is', a, b })
      if (weight.either > 0) {
        for (const [of, truth] of [
          [x, y],
          [y, x],
        ] as const) {
          for (let j = 0; j < n; j++) {
            const decoy = cat(truth) * n + j
            if (decoy === truth) continue
            // The two options are named in grid order, so their order gives nothing away.
            pool.push({ type: 'either', of, a: Math.min(truth, decoy), b: Math.max(truth, decoy) })
          }
        }
      }
    }
  }
  if (weight.cmp > 0) {
    for (let lo = 0; lo < items; lo++) {
      for (let hi = 0; hi < items; hi++) {
        if (cat(lo) === ordered || cat(hi) === ordered || person(lo) === person(hi)) continue
        const diff = rank(hi) - rank(lo)
        if (diff <= 0) continue
        pool.push({ type: 'cmp', lo, hi, diff: null, loFirst: flip() })
        pool.push({ type: 'cmp', lo, hi, diff, loFirst: flip() })
      }
    }
  }
  return pool
}

export function generateLogical(
  rng: Rng,
  k: number,
  difficulty: Difficulty,
): { puzzle: LogicalPuzzle; solution: LogicalSolution; clues: Clue[]; stats: GenerateStats } {
  const n = ITEMS
  const cast = drawCast(rng, k)
  const maxGrade = LEVEL_GRADE[difficulty]
  const maxClues = MAX_CLUES[k] as number
  const weight = WEIGHT[difficulty]
  const solves = (clues: Clue[], grade: number) => solveWithTechniques(k, n, clues, grade).solved

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const solution: Solution = [Array.from({ length: n }, (_, i) => i)]
    for (let c = 1; c < k; c++) solution.push(rng.shuffle(Array.from({ length: n }, (_, i) => i)))

    // Draw clues in a weighted random order until the level's techniques finish the grid.
    const pool = cluePool(rng, k, n, solution, weight)
      .map((clue) => ({ clue, key: rng.next() / weight[clue.type] }))
      .sort((p, q) => p.key - q.key)
      .map((p) => p.clue)
    let chosen: Clue[] = []
    const drawn: Record<ClueType, number> = { is: 0, not: 0, either: 0, cmp: 0 }
    let solved = false
    for (const clue of pool) {
      // More than the quota of a full list could not stay anyway.
      if (
        (clue.type === 'cmp' || clue.type === 'either') &&
        drawn[clue.type] >= typeQuota(maxClues)
      )
        continue
      chosen.push(clue)
      drawn[clue.type]++
      if (chosen.length >= k && solves(chosen, maxGrade)) {
        solved = true
        break
      }
    }
    if (!solved) continue

    // Remove every clue the puzzle can do without.
    const first = DROP_FIRST[difficulty]
    const candidates = [
      ...chosen.filter((c) => first.includes(c.type)),
      ...rng.shuffle(chosen.filter((c) => !first.includes(c.type))),
    ]
    for (const clue of candidates) {
      const rest = chosen.filter((c) => c !== clue)
      if (solves(rest, maxGrade)) chosen = rest
    }

    const counts = countTypes(chosen)
    if (chosen.length > maxClues) continue
    if (counts.cmp > typeQuota(chosen.length) || counts.either > typeQuota(chosen.length)) continue
    if (difficulty === 'hard' && counts.is > HARD_MAX_IS) continue
    // The level must need its own technique: the one below must get stuck.
    if (maxGrade > GRADE.direct && solves(chosen, maxGrade - 1)) continue

    const result = solveWithTechniques(k, n, chosen, maxGrade)
    rng.shuffle(chosen)
    return {
      puzzle: {
        k,
        n,
        intro: cast.intro,
        categories: cast.categories.map((c) => ({ labels: c.labels })),
        clues: chosen.map((clue) => renderClue(cast, n, clue)),
      },
      solution,
      clues: chosen,
      stats: {
        attempts: attempt,
        grade: result.grade,
        indirectSteps: result.indirectSteps,
        counts,
      },
    }
  }
  throw new Error(
    `Logical: no ${difficulty} puzzle with ${k} categories found in ${MAX_ATTEMPTS} attempts`,
  )
}

function generate(rng: Rng, sizeId: string, difficulty: Difficulty) {
  const k = CATEGORIES[sizeId]
  if (!k) throw new Error(`Logical: bad size ${sizeId}`)
  const { puzzle, solution } = generateLogical(rng, k, difficulty)
  return { puzzle, solution }
}

function initialState(puzzle: LogicalPuzzle): LogicalState {
  const items = puzzle.k * puzzle.n
  return {
    cells: new Array<number>(items * items).fill(EMPTY),
    struck: new Array<boolean>(puzzle.clues.length).fill(false),
  }
}

/**
 * A wrong tick and a wrong cross are both mistakes. The puzzle is solved when
 * every name is ticked against its item in every other category; the other
 * blocks and all crosses may stay unfinished.
 */
function check(puzzle: LogicalPuzzle, solution: LogicalSolution, state: LogicalState): CheckResult {
  const { k, n } = puzzle
  const items = k * n
  const person = (x: number) => (solution[Math.floor(x / n)] as number[]).indexOf(x % n)
  let complete = true
  for (let x = 0; x < items; x++) {
    for (let y = x + 1; y < items; y++) {
      if (Math.floor(x / n) === Math.floor(y / n)) continue
      const mark = state.cells[pairIndex(items, x, y)] ?? EMPTY
      const together = person(x) === person(y)
      if (mark === TICK && !together) return 'mistakes'
      if (mark === CROSS && together) return 'mistakes'
      if (together && x < n && mark !== TICK) complete = false
    }
  }
  return complete ? 'solved' : 'ok'
}

export const logicalLogic: PuzzleLogic<LogicalPuzzle, LogicalSolution, LogicalState> = {
  id: 'logical',
  name: 'Logical',
  tagline: 'who owns what',
  version: 1,
  sizes: [
    { id: 'small', label: 'Small' },
    { id: 'large', label: 'Large' },
  ],
  supportsPencil: false,
  fillsPage: true,
  generate,
  initialState,
  check,
}
