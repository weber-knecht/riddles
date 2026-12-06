import type { Clue } from './clue'

/** Marks of the deduction grid. */
export const UNKNOWN = 0
export const NO = 1
export const YES = 2

/**
 * Techniques in the order a solver reaches for them.
 *
 * - direct: mark what an "is", "is not" or "either … or" clue says; a tick
 *   crosses out the rest of its row and column; a row or column with one cell
 *   left gets the tick; a ticked pair shares every mark with the other blocks.
 * - comparison: everything a comparison clue gives, such as "younger than
 *   somebody" ruling out the highest age.
 * - indirect: two items cannot belong together when a third category has no
 *   item that is still possible for both.
 */
export const GRADE = { direct: 0, comparison: 1, indirect: 2 } as const

export interface SolveResult {
  solved: boolean
  /** Hardest technique that made progress, or -1 when nothing could be deduced. */
  grade: number
  /** How often the indirect technique was needed. */
  indirectSteps: number
  /** Marks of all item pairs, (k*n) squared and symmetric. Pairs within a category stay unknown. */
  grid: Uint8Array
}

/** Mark of the pair (x, y) in a grid of `k * n` items. */
export function markOf(grid: Uint8Array, items: number, x: number, y: number): number {
  return grid[x * items + y] as number
}

/**
 * Solves as far as the techniques up to `maxGrade` reach. Cheaper techniques
 * are always exhausted before a dearer one is tried, so `grade` is the
 * hardest step a careful solver needs.
 *
 * Every technique is a sound deduction: when the result is solved, the clues
 * have exactly one solution. Throws on contradictory clues.
 */
export function solveWithTechniques(
  k: number,
  n: number,
  clues: Clue[],
  maxGrade: number,
): SolveResult {
  const items = k * n
  const ordered = k - 1
  const grid = new Uint8Array(items * items)
  const cat = (x: number) => Math.floor(x / n)
  const get = (x: number, y: number) => grid[x * items + y] as number
  let changed = false
  const set = (x: number, y: number, v: number) => {
    const old = get(x, y)
    if (old === v) return
    if (old !== UNKNOWN) throw new Error('Logical: the clues contradict each other')
    grid[x * items + y] = v
    grid[y * items + x] = v
    changed = true
  }

  for (const c of clues) {
    if (c.type === 'is') set(c.a, c.b, YES)
    else if (c.type === 'not') set(c.a, c.b, NO)
    else if (c.type === 'either') {
      const base = cat(c.a) * n
      for (let j = 0; j < n; j++) if (base + j !== c.a && base + j !== c.b) set(c.of, base + j, NO)
    }
  }

  /** Rows and columns: a tick excludes the rest, a single open cell is the tick. */
  function complete() {
    for (let x = 0; x < items; x++) {
      for (let c = 0; c < k; c++) {
        if (c === cat(x)) continue
        let yes = -1
        let open = -1
        let openCount = 0
        for (let j = 0; j < n; j++) {
          const m = get(x, c * n + j)
          if (m === YES) yes = c * n + j
          else if (m === UNKNOWN) {
            open = c * n + j
            openCount++
          }
        }
        if (yes >= 0) {
          for (let j = 0; j < n; j++) if (c * n + j !== yes) set(x, c * n + j, NO)
        } else if (openCount === 1) set(x, open, YES)
        else if (openCount === 0) throw new Error('Logical: the clues contradict each other')
      }
    }
  }

  /** A ticked pair is one person: both items share their marks with every other item. */
  function carryOver() {
    for (let x = 0; x < items; x++) {
      for (let y = x + 1; y < items; y++) {
        if (get(x, y) !== YES) continue
        for (let z = 0; z < items; z++) {
          if (cat(z) === cat(x) || cat(z) === cat(y)) continue
          const mx = get(x, z)
          const my = get(y, z)
          if (mx !== UNKNOWN && my === UNKNOWN) set(y, z, mx)
          else if (my !== UNKNOWN && mx === UNKNOWN) set(x, z, my)
          else if (mx !== my) throw new Error('Logical: the clues contradict each other')
        }
      }
    }
  }

  function compare() {
    for (const c of clues) {
      if (c.type !== 'cmp') continue
      if (cat(c.lo) === ordered || cat(c.hi) === ordered)
        throw new Error('Logical: bad comparison clue')
      if (cat(c.lo) !== cat(c.hi)) set(c.lo, c.hi, NO)
      const fits = (low: number, high: number) =>
        c.diff === null ? high > low : high - low === c.diff
      const possible = (x: number, rank: number) => get(x, ordered * n + rank) !== NO
      for (let r = 0; r < n; r++) {
        if (possible(c.lo, r)) {
          let ok = false
          for (let w = 0; w < n; w++) if (possible(c.hi, w) && fits(r, w)) ok = true
          if (!ok) set(c.lo, ordered * n + r, NO)
        }
        if (possible(c.hi, r)) {
          let ok = false
          for (let v = 0; v < n; v++) if (possible(c.lo, v) && fits(v, r)) ok = true
          if (!ok) set(c.hi, ordered * n + r, NO)
        }
      }
    }
  }

  /** Finds one pair that no item of some third category can serve, and crosses it out. */
  function excludeIndirectly(): boolean {
    for (let x = 0; x < items; x++) {
      for (let y = x + 1; y < items; y++) {
        if (cat(x) === cat(y) || get(x, y) !== UNKNOWN) continue
        for (let c = 0; c < k; c++) {
          if (c === cat(x) || c === cat(y)) continue
          let shared = false
          for (let j = 0; j < n; j++)
            if (get(x, c * n + j) !== NO && get(y, c * n + j) !== NO) shared = true
          if (!shared) {
            set(x, y, NO)
            return true
          }
        }
      }
    }
    return false
  }

  // Marking what the clues say is a direct step too.
  let grade = changed ? GRADE.direct : -1
  let indirectSteps = 0
  for (;;) {
    do {
      changed = false
      complete()
      carryOver()
      if (changed) grade = Math.max(grade, GRADE.direct)
    } while (changed)
    if (maxGrade >= GRADE.comparison) {
      changed = false
      compare()
      if (changed) {
        grade = Math.max(grade, GRADE.comparison)
        continue
      }
    }
    if (maxGrade >= GRADE.indirect && excludeIndirectly()) {
      grade = GRADE.indirect
      indirectSteps++
      continue
    }
    break
  }

  let solved = true
  for (let x = 0; x < items && solved; x++) {
    for (let y = 0; y < items; y++) {
      if (cat(x) !== cat(y) && get(x, y) === UNKNOWN) {
        solved = false
        break
      }
    }
  }
  return { solved, grade, indirectSteps, grid }
}

/**
 * A solution lists, per category, the item index of each person:
 * `solution[c][p]` is what person `p` has in category `c`. Category 0 is the
 * people themselves, so `solution[0]` is 0, 1, 2, ….
 */
export type Solution = number[][]

/** Whether a clue holds in a solution. */
export function holds(n: number, clue: Clue, solution: Solution): boolean {
  const ordered = solution.length - 1
  const person = (x: number) => (solution[Math.floor(x / n)] as number[]).indexOf(x % n)
  const rank = (x: number) => (solution[ordered] as number[])[person(x)] as number
  switch (clue.type) {
    case 'is':
      return person(clue.a) === person(clue.b)
    case 'not':
      return person(clue.a) !== person(clue.b)
    case 'either':
      return person(clue.of) === person(clue.a) || person(clue.of) === person(clue.b)
    case 'cmp':
      return clue.diff === null
        ? rank(clue.lo) < rank(clue.hi)
        : rank(clue.hi) - rank(clue.lo) === clue.diff
  }
}

/**
 * Counts the solutions of a clue set by trying every assignment, up to
 * `limit`. Independent of the techniques above; used by the tests to confirm
 * that a generated puzzle has exactly one solution.
 */
export function countSolutions(k: number, n: number, clues: Clue[], limit = 2): number {
  const ordered = k - 1
  const cat = (x: number) => Math.floor(x / n)
  // A clue can be judged once every category it touches has been assigned.
  const due: Clue[][] = Array.from({ length: k }, () => [])
  for (const c of clues) {
    const touched =
      c.type === 'cmp'
        ? [cat(c.lo), cat(c.hi), ordered]
        : c.type === 'either'
          ? [cat(c.of), cat(c.a)]
          : [cat(c.a), cat(c.b)]
    ;(due[Math.max(...touched)] as Clue[]).push(c)
  }
  const solution: Solution = [Array.from({ length: n }, (_, i) => i)]
  let count = 0
  const assign = (c: number) => {
    if (count >= limit) return
    if (c === k) {
      count++
      return
    }
    const perm: number[] = []
    const used = new Array<boolean>(n).fill(false)
    const place = (p: number) => {
      if (count >= limit) return
      if (p === n) {
        solution[c] = perm
        if ((due[c] as Clue[]).every((clue) => holds(n, clue, solution))) assign(c + 1)
        solution.length = c
        return
      }
      for (let i = 0; i < n; i++) {
        if (used[i]) continue
        used[i] = true
        perm[p] = i
        place(p + 1)
        used[i] = false
      }
      perm.length = p
    }
    place(0)
  }
  if ((due[0] as Clue[]).length > 0) throw new Error('Logical: a clue touches only the names')
  assign(1)
  return count
}
