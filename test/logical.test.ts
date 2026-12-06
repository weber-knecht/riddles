import { describe, expect, it } from 'vitest'
import { createRng, puzzleSeedString } from '../src/core/rng'
import type { Difficulty } from '../src/core/types'
import {
  CATEGORIES,
  CROSS,
  HARD_MAX_IS,
  LEVEL_GRADE,
  MAX_CLUES,
  TICK,
  generateLogical,
  logicalLogic,
  pairIndex,
  typeQuota,
} from '../src/puzzles/logical/logic'
import type { Clue } from '../src/puzzles/logical/clue'
import { ITEMS, NAMES, THEMES, castOf, drawCast } from '../src/puzzles/logical/themes'
import { renderClue } from '../src/puzzles/logical/text'
import {
  GRADE,
  NO,
  UNKNOWN,
  YES,
  countSolutions,
  holds,
  markOf,
  solveWithTechniques,
} from '../src/puzzles/logical/solver'

const N = ITEMS
const FIRST_FIVE = [0, 1, 2, 3, 4]
const names = ['Anna', 'Ben', 'Clara', 'David', 'Emma']
/** Item number of category `c`, index `i`. */
const at = (c: number, i: number) => c * N + i

describe('logical themes', () => {
  it('has eleven themes with complete pools', () => {
    expect(THEMES.map((t) => t.id)).toEqual([
      'neighbours',
      'holiday',
      'bakery',
      'sports-club',
      'allotment',
      'music-school',
      'restaurant',
      'book-club',
      'farmers-market',
      'zoo-keepers',
      'space-crew',
    ])
    expect(NAMES.length).toBeGreaterThanOrEqual(20)
    expect(new Set(NAMES).size).toBe(NAMES.length)
    for (const t of THEMES) {
      for (const c of t.plain) {
        expect(c.items.length, t.id).toBeGreaterThanOrEqual(6)
        expect(new Set(c.items.map((i) => i.label)).size, t.id).toBe(c.items.length)
      }
      expect(t.ordered.values.length, t.id).toBe(N)
      const steps = t.ordered.values.slice(1).map((v, i) => v - (t.ordered.values[i] as number))
      expect(new Set(steps).size, `${t.id} has equal steps`).toBe(1)
      expect(steps[0], t.id).toBeGreaterThan(0)
    }
  })

  it('keeps grid labels short', () => {
    for (const t of THEMES) {
      const cast = castOf(t, names, [
        { category: 0, picks: FIRST_FIVE },
        { category: 1, picks: FIRST_FIVE },
      ])
      const pools = [
        ...t.plain.flatMap((c) => c.items.map((i) => i.label)),
        ...(cast.categories[3]?.labels ?? []),
      ]
      for (const label of [...NAMES, ...pools])
        expect(label.length, `${t.id}: ${label}`).toBeLessThanOrEqual(9)
    }
  })

  it('draws five names and five items per category, the same for the same seed', () => {
    for (const k of [3, 4]) {
      const cast = drawCast(createRng(`cast-${k}`), k)
      expect(cast.categories.length).toBe(k)
      for (const c of cast.categories) {
        expect(c.labels.length).toBe(N)
        expect(new Set(c.labels).size).toBe(N)
      }
      expect(cast.categories[0]?.labels).toEqual([...(cast.categories[0]?.labels ?? [])].sort())
      expect(cast.categories[k - 1]?.order).toBeDefined()
      expect(drawCast(createRng(`cast-${k}`), k)).toEqual(cast)
    }
    expect(() => drawCast(createRng('x'), 5)).toThrow()
  })
})

describe('logical clue text', () => {
  const neighbours = castOf(THEMES[0]!, names, [
    { category: 0, picks: FIRST_FIVE },
    { category: 1, picks: FIRST_FIVE },
  ])
  const say = (clue: Clue) => renderClue(neighbours, N, clue)

  it('opens with the setting and the categories', () => {
    expect(neighbours.intro).toBe(
      'Five neighbours live in the same street. Each owns a different pet, has a different favourite drink and lives at a different house number.',
    )
    const small = castOf(THEMES[0]!, names, [{ category: 1, picks: FIRST_FIVE }])
    expect(small.intro).toBe(
      'Five neighbours live in the same street. Each has a different favourite drink and lives at a different house number.',
    )
  })

  it('renders "is" and "is not" between any two categories', () => {
    expect(say({ type: 'is', a: at(0, 0), b: at(1, 0) })).toBe('Anna owns the cat.')
    expect(say({ type: 'not', a: at(0, 1), b: at(2, 1) })).toBe('Ben does not drink coffee.')
    expect(say({ type: 'is', a: at(1, 1), b: at(2, 2) })).toBe('The owner of the dog drinks juice.')
    expect(say({ type: 'not', a: at(2, 0), b: at(3, 2) })).toBe(
      'The neighbour who drinks cocoa does not live at number 3.',
    )
    expect(say({ type: 'is', a: at(3, 4), b: at(1, 2) })).toBe(
      'The neighbour at number 5 owns the goldfish.',
    )
  })

  it('renders either-or with the alternatives in the verb phrase', () => {
    expect(say({ type: 'either', of: at(0, 0), a: at(1, 0), b: at(1, 1) })).toBe(
      'Anna owns either the cat or the dog.',
    )
    expect(say({ type: 'either', of: at(1, 0), a: at(0, 0), b: at(0, 1) })).toBe(
      'The owner of the cat is either Anna or Ben.',
    )
    expect(say({ type: 'either', of: at(2, 0), a: at(3, 1), b: at(3, 3) })).toBe(
      'The neighbour who drinks cocoa lives at either number 2 or number 4.',
    )
  })

  it('renders comparisons in both directions, with and without a distance', () => {
    expect(say({ type: 'cmp', lo: at(0, 0), hi: at(0, 1), diff: null, loFirst: true })).toBe(
      'Anna lives at a lower number than Ben.',
    )
    expect(say({ type: 'cmp', lo: at(0, 0), hi: at(1, 1), diff: null, loFirst: false })).toBe(
      'The owner of the dog lives at a higher number than Anna.',
    )
    expect(say({ type: 'cmp', lo: at(0, 0), hi: at(0, 1), diff: 2, loFirst: false })).toBe(
      'Ben lives at a number exactly 2 higher than Anna.',
    )
    const club = castOf(THEMES[3]!, names, [{ category: 0, picks: FIRST_FIVE }])
    expect(
      renderClue(club, N, { type: 'cmp', lo: at(0, 2), hi: at(1, 0), diff: 2, loFirst: true }),
    ).toBe('Clara is exactly 6 years younger than the member who does archery.')
    expect(renderClue(club, N, { type: 'is', a: at(2, 0), b: at(1, 4) })).toBe(
      'The 24-year-old does judo.',
    )
    const zoo = castOf(THEMES[9]!, names, [{ category: 0, picks: FIRST_FIVE }])
    expect(
      renderClue(zoo, N, { type: 'cmp', lo: at(0, 0), hi: at(0, 1), diff: 1, loFirst: true }),
    ).toBe('Anna feeds exactly 1 hour earlier than Ben.')
    expect(
      renderClue(zoo, N, { type: 'cmp', lo: at(0, 0), hi: at(0, 1), diff: 3, loFirst: false }),
    ).toBe('Ben feeds exactly 3 hours later than Anna.')
  })

  it('renders every clue type in every theme without leftovers', () => {
    for (const t of THEMES) {
      for (const k of [3, 4]) {
        const plain =
          k === 4
            ? [
                { category: 0 as const, picks: [1, 2, 3, 4, 5] },
                { category: 1 as const, picks: [1, 2, 3, 4, 5] },
              ]
            : [{ category: 1 as const, picks: [1, 2, 3, 4, 5] }]
        const cast = castOf(t, names, plain)
        const ordered = k - 1
        const clues: Clue[] = []
        for (let c1 = 0; c1 < k; c1++) {
          for (let c2 = 0; c2 < k; c2++) {
            if (c1 === c2) continue
            clues.push({ type: 'is', a: at(c1, 0), b: at(c2, 1) })
            clues.push({ type: 'not', a: at(c1, 2), b: at(c2, 3) })
            clues.push({ type: 'either', of: at(c1, 4), a: at(c2, 0), b: at(c2, 2) })
            if (c1 === ordered || c2 === ordered) continue
            for (const loFirst of [true, false]) {
              clues.push({ type: 'cmp', lo: at(c1, 1), hi: at(c2, 3), diff: null, loFirst })
              clues.push({ type: 'cmp', lo: at(c1, 1), hi: at(c2, 3), diff: 1, loFirst })
              clues.push({ type: 'cmp', lo: at(c1, 1), hi: at(c2, 3), diff: 4, loFirst })
            }
          }
        }
        for (const clue of clues) {
          const text = renderClue(cast, N, clue)
          expect(text, `${t.id}: ${text}`).toMatch(/^[A-Z][^{}]*[^ {}]\.$/)
          expect(text, `${t.id}: ${text}`).not.toMatch(/ {2}|undefined|NaN/)
        }
        expect(cast.intro).toMatch(/^Five [^{}]+\. Each [^{}]+\.$/)
      }
    }
  })
})

describe('logical solver', () => {
  /** Item number in a puzzle with `n` items per category. */
  const item = (n: number) => (c: number, i: number) => c * n + i

  it('carries ticks over to the other blocks', () => {
    const n = 3
    const x = item(n)
    // Names against pets and names against drinks are given; pets against drinks follows.
    const clues: Clue[] = [
      { type: 'is', a: x(0, 0), b: x(1, 1) },
      { type: 'is', a: x(0, 1), b: x(1, 2) },
      { type: 'is', a: x(0, 0), b: x(2, 2) },
      { type: 'is', a: x(0, 1), b: x(2, 0) },
    ]
    const r = solveWithTechniques(3, n, clues, GRADE.direct)
    expect(r.solved).toBe(true)
    expect(r.grade).toBe(GRADE.direct)
    expect(markOf(r.grid, 9, x(1, 1), x(2, 2))).toBe(YES)
    expect(markOf(r.grid, 9, x(1, 0), x(2, 1))).toBe(YES)
    expect(markOf(r.grid, 9, x(0, 2), x(1, 0))).toBe(YES)
    expect(markOf(r.grid, 9, x(1, 2), x(2, 2))).toBe(NO)
    expect(countSolutions(3, n, clues)).toBe(1)
  })

  it('ticks the last open cell of a row', () => {
    const n = 4
    const x = item(n)
    const clues: Clue[] = [0, 1, 2].map((i) => ({ type: 'not', a: x(0, 0), b: x(1, i) }))
    const r = solveWithTechniques(3, n, clues, GRADE.direct)
    expect(markOf(r.grid, 12, x(0, 0), x(1, 3))).toBe(YES)
    expect(markOf(r.grid, 12, x(0, 1), x(1, 3))).toBe(NO)
    expect(r.solved).toBe(false)
  })

  it('reads either-or as crosses on the other items', () => {
    const n = 5
    const x = item(n)
    const r = solveWithTechniques(
      3,
      n,
      [{ type: 'either', of: x(0, 0), a: x(1, 1), b: x(1, 3) }],
      GRADE.direct,
    )
    expect([0, 1, 2, 3, 4].map((i) => markOf(r.grid, 15, x(0, 0), x(1, i)))).toEqual([
      NO,
      UNKNOWN,
      NO,
      UNKNOWN,
      NO,
    ])
  })

  it('uses comparisons only from the comparison grade on', () => {
    const n = 5
    const x = item(n)
    const o = 2
    const younger: Clue = { type: 'cmp', lo: x(0, 0), hi: x(1, 0), diff: null, loFirst: true }
    const plain = solveWithTechniques(3, n, [younger], GRADE.direct)
    expect(plain.grid.every((m) => m === UNKNOWN)).toBe(true)
    expect(plain.grade).toBe(-1)
    const r = solveWithTechniques(3, n, [younger], GRADE.comparison)
    expect(r.grade).toBe(GRADE.comparison)
    expect(markOf(r.grid, 15, x(0, 0), x(o, 4))).toBe(NO)
    expect(markOf(r.grid, 15, x(1, 0), x(o, 0))).toBe(NO)
    expect(markOf(r.grid, 15, x(0, 0), x(1, 0))).toBe(NO)
    expect(markOf(r.grid, 15, x(0, 0), x(o, 3))).toBe(UNKNOWN)
  })

  it('follows a chain of comparisons and exact distances', () => {
    const n = 5
    const x = item(n)
    const o = 2
    const chain: Clue[] = [
      { type: 'cmp', lo: x(0, 0), hi: x(0, 1), diff: null, loFirst: true },
      { type: 'cmp', lo: x(0, 1), hi: x(0, 2), diff: null, loFirst: true },
    ]
    const r = solveWithTechniques(3, n, chain, GRADE.comparison)
    expect([0, 1, 2, 3, 4].map((i) => markOf(r.grid, 15, x(0, 0), x(o, i)))).toEqual([
      UNKNOWN,
      UNKNOWN,
      UNKNOWN,
      NO,
      NO,
    ])
    expect([0, 1, 2, 3, 4].map((i) => markOf(r.grid, 15, x(0, 2), x(o, i)))).toEqual([
      NO,
      NO,
      UNKNOWN,
      UNKNOWN,
      UNKNOWN,
    ])
    const exact = solveWithTechniques(
      3,
      n,
      [{ type: 'cmp', lo: x(0, 0), hi: x(0, 1), diff: 3, loFirst: true }],
      GRADE.comparison,
    )
    expect([0, 1, 2, 3, 4].map((i) => markOf(exact.grid, 15, x(0, 0), x(o, i)))).toEqual([
      UNKNOWN,
      UNKNOWN,
      NO,
      NO,
      NO,
    ])
    expect([0, 1, 2, 3, 4].map((i) => markOf(exact.grid, 15, x(0, 1), x(o, i)))).toEqual([
      NO,
      NO,
      NO,
      UNKNOWN,
      UNKNOWN,
    ])
  })

  it('excludes a pair indirectly when no third item fits both', () => {
    const n = 4
    const x = item(n)
    // Anna can only have drink 0 or 1, the cat owner only drink 2 or 3.
    const clues: Clue[] = [
      { type: 'not', a: x(0, 0), b: x(2, 2) },
      { type: 'not', a: x(0, 0), b: x(2, 3) },
      { type: 'not', a: x(1, 0), b: x(2, 0) },
      { type: 'not', a: x(1, 0), b: x(2, 1) },
    ]
    const without = solveWithTechniques(3, n, clues, GRADE.comparison)
    expect(markOf(without.grid, 12, x(0, 0), x(1, 0))).toBe(UNKNOWN)
    const r = solveWithTechniques(3, n, clues, GRADE.indirect)
    expect(markOf(r.grid, 12, x(0, 0), x(1, 0))).toBe(NO)
    expect(r.grade).toBe(GRADE.indirect)
    expect(r.indirectSteps).toBe(1)
  })

  it('rejects contradictory clues', () => {
    const x = item(3)
    expect(() =>
      solveWithTechniques(
        3,
        3,
        [
          { type: 'is', a: x(0, 0), b: x(1, 0) },
          { type: 'not', a: x(0, 0), b: x(1, 0) },
        ],
        GRADE.direct,
      ),
    ).toThrow()
  })

  it('judges clues against a solution and counts solutions', () => {
    const n = 3
    const x = item(n)
    // Person 0 has pet 1 and rank 2, person 1 pet 2 and rank 0, person 2 pet 0 and rank 1.
    const solution = [
      [0, 1, 2],
      [1, 2, 0],
      [2, 0, 1],
    ]
    expect(holds(n, { type: 'is', a: x(0, 0), b: x(1, 1) }, solution)).toBe(true)
    expect(holds(n, { type: 'is', a: x(1, 1), b: x(2, 2) }, solution)).toBe(true)
    expect(holds(n, { type: 'not', a: x(0, 0), b: x(1, 1) }, solution)).toBe(false)
    expect(holds(n, { type: 'either', of: x(0, 1), a: x(1, 0), b: x(1, 2) }, solution)).toBe(true)
    expect(holds(n, { type: 'either', of: x(0, 1), a: x(1, 0), b: x(1, 1) }, solution)).toBe(false)
    expect(
      holds(n, { type: 'cmp', lo: x(0, 1), hi: x(0, 0), diff: null, loFirst: true }, solution),
    ).toBe(true)
    expect(
      holds(n, { type: 'cmp', lo: x(0, 1), hi: x(0, 0), diff: 2, loFirst: true }, solution),
    ).toBe(true)
    expect(
      holds(n, { type: 'cmp', lo: x(0, 1), hi: x(0, 0), diff: 1, loFirst: true }, solution),
    ).toBe(false)
    expect(
      holds(n, { type: 'cmp', lo: x(1, 1), hi: x(0, 2), diff: null, loFirst: true }, solution),
    ).toBe(false)

    expect(countSolutions(3, n, [])).toBe(2)
    expect(countSolutions(3, n, [], 100)).toBe(36)
    expect(countSolutions(3, n, [{ type: 'is', a: x(0, 0), b: x(1, 1) }], 100)).toBe(12)
    expect(
      countSolutions(
        3,
        n,
        [
          { type: 'cmp', lo: x(0, 1), hi: x(0, 2), diff: null, loFirst: true },
          { type: 'cmp', lo: x(0, 2), hi: x(0, 0), diff: null, loFirst: true },
        ],
        100,
      ),
    ).toBe(6)
  })
})

describe('logical generator', () => {
  const LEVELS: Difficulty[] = ['easy', 'medium', 'hard']

  for (const [size, k] of Object.entries(CATEGORIES)) {
    for (const level of LEVELS) {
      it(`makes ${size} ${level} puzzles with one solution that need the level's technique`, () => {
        for (let i = 0; i < 12; i++) {
          const g = generateLogical(createRng(`gen-${size}-${level}-${i}`), k, level)
          const { clues, solution, puzzle, stats } = g
          const where = `${size} ${level} #${i}`

          for (const clue of clues) expect(holds(N, clue, solution), where).toBe(true)
          expect(countSolutions(k, N, clues), where).toBe(1)

          const grade = LEVEL_GRADE[level]
          expect(solveWithTechniques(k, N, clues, grade).solved, where).toBe(true)
          if (grade > GRADE.direct)
            expect(solveWithTechniques(k, N, clues, grade - 1).solved, where).toBe(false)
          expect(stats.grade, where).toBe(grade)

          expect(clues.length, where).toBeLessThanOrEqual(MAX_CLUES[k] as number)
          expect(stats.counts.cmp, where).toBeLessThanOrEqual(typeQuota(clues.length))
          expect(stats.counts.either, where).toBeLessThanOrEqual(typeQuota(clues.length))
          if (level === 'easy') expect(stats.counts.cmp + stats.counts.either, where).toBe(0)
          if (level === 'hard') expect(stats.counts.is, where).toBeLessThanOrEqual(HARD_MAX_IS)
          for (const clue of clues)
            if (clue.type === 'either') expect(clue.a, where).toBeLessThan(clue.b)
          // No clue is spare: without it the level's techniques get stuck.
          for (const clue of clues) {
            const rest = clues.filter((c) => c !== clue)
            expect(solveWithTechniques(k, N, rest, grade).solved, where).toBe(false)
          }

          expect(puzzle.k).toBe(k)
          expect(puzzle.n).toBe(N)
          expect(puzzle.categories.length).toBe(k)
          expect(puzzle.clues.length).toBe(clues.length)
          expect(new Set(puzzle.clues).size, where).toBe(clues.length)
          for (const text of puzzle.clues) expect(text, where).toMatch(/^[A-Z][^{}]*\.$/)
          expect(solution[0]).toEqual([0, 1, 2, 3, 4])
          for (const perm of solution) expect([...perm].sort()).toEqual([0, 1, 2, 3, 4])
        }
      })
    }
  }

  it('gives the same puzzle for the same seed and plain JSON data', () => {
    const make = (seed: string) =>
      logicalLogic.generate(
        createRng(puzzleSeedString('logical', 'large', 'medium', seed)),
        'large',
        'medium',
      )
    const a = make('ABC234')
    expect(make('ABC234')).toEqual(a)
    expect(make('ABC235')).not.toEqual(a)
    expect(JSON.parse(JSON.stringify(a))).toEqual(a)
    expect(() => logicalLogic.generate(createRng('x'), 'huge', 'easy')).toThrow()
  })

  it('uses every theme sooner or later', () => {
    const intros = new Set<string>()
    for (let i = 0; i < 150; i++) {
      const { puzzle } = generateLogical(createRng(`theme-${i}`), 3, 'easy')
      intros.add(puzzle.intro.split('.')[0] as string)
    }
    expect(intros.size).toBe(THEMES.length)
  })
})

describe('logical check', () => {
  const { puzzle, solution } = generateLogical(createRng('check'), 4, 'easy')
  const items = puzzle.k * puzzle.n
  const person = (x: number) => (solution[Math.floor(x / N)] as number[]).indexOf(x % N)
  /** State with a mark on every pair the callback names. */
  const stateWith = (mark: (x: number, y: number, together: boolean) => number) => {
    const state = logicalLogic.initialState(puzzle)
    for (let x = 0; x < items; x++) {
      for (let y = x + 1; y < items; y++) {
        if (Math.floor(x / N) === Math.floor(y / N)) continue
        state.cells[pairIndex(items, x, y)] = mark(x, y, person(x) === person(y))
      }
    }
    return state
  }

  it('starts empty', () => {
    const state = logicalLogic.initialState(puzzle)
    expect(state.cells.length).toBe(items * items)
    expect(state.cells.every((m) => m === 0)).toBe(true)
    expect(state.struck).toEqual(puzzle.clues.map(() => false))
    expect(logicalLogic.check(puzzle, solution, state)).toBe('ok')
  })

  it('is solved once every name is ticked against its items', () => {
    const namesOnly = stateWith((x, _y, together) => (together && x < N ? TICK : 0))
    expect(logicalLogic.check(puzzle, solution, namesOnly)).toBe('solved')
    const everything = stateWith((_x, _y, together) => (together ? TICK : CROSS))
    expect(logicalLogic.check(puzzle, solution, everything)).toBe('solved')
  })

  it('is not solved while a name block is unfinished, even with all other blocks done', () => {
    let skipped = false
    const state = stateWith((x, _y, together) => {
      if (!together) return CROSS
      if (x < N && !skipped) {
        skipped = true
        return 0
      }
      return TICK
    })
    expect(logicalLogic.check(puzzle, solution, state)).toBe('ok')
  })

  it('reports a wrong tick and a wrong cross, in any block', () => {
    for (const lowerBlock of [false, true]) {
      const inBlock = (x: number) => (lowerBlock ? x >= N : x < N)
      let done = false
      const wrongTick = stateWith((x, _y, together) => {
        if (!together && inBlock(x) && !done) {
          done = true
          return TICK
        }
        return 0
      })
      expect(logicalLogic.check(puzzle, solution, wrongTick)).toBe('mistakes')
      done = false
      const wrongCross = stateWith((x, _y, together) => {
        if (together && inBlock(x) && !done) {
          done = true
          return CROSS
        }
        return 0
      })
      expect(logicalLogic.check(puzzle, solution, wrongCross)).toBe('mistakes')
    }
  })

  it('ignores struck clues', () => {
    const state = logicalLogic.initialState(puzzle)
    state.struck[0] = true
    expect(logicalLogic.check(puzzle, solution, state)).toBe('ok')
  })
})
