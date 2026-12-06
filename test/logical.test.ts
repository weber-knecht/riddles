import { describe, expect, it } from 'vitest'
import { createRng } from '../src/core/rng'
import type { Clue } from '../src/puzzles/logical/clue'
import { ITEMS, NAMES, THEMES, castOf, drawCast } from '../src/puzzles/logical/themes'
import { renderClue } from '../src/puzzles/logical/text'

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
