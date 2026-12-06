import { describe, expect, it } from 'vitest'
import { MAX_TRIES, hadKey, identityOf, pickSeed, startNumber } from '../src/core/fresh'
import { createRng, puzzleSeedString } from '../src/core/rng'
import { SCHEMA, createStore, type Settings } from '../src/core/storage'
import type { PuzzleLogic } from '../src/core/types'
import { picturesLogic, picturesOf } from '../src/puzzles/pictures/logic'
import { sudokuLogic } from '../src/puzzles/sudoku/logic'

const pictures = picturesLogic as PuzzleLogic
const sudoku = sudokuLogic as PuzzleLogic
/** A deterministic stand-in for random numbers: N0, N1, N2, … */
const counter = (prefix = 'N') => {
  let i = 0
  return () => `${prefix}${i++}`
}
const empty: Settings = { schema: SCHEMA, lastChoice: {} }
const all = picturesOf('10', 'easy').map((p) => p.id)

describe('picking a fresh puzzle number', () => {
  it('names what a number gives, as generate does', () => {
    for (const seed of ['AAA222', 'BBB333', 'K7QF2M']) {
      const id = identityOf(pictures, '15', 'hard', seed)
      const { solution } = picturesLogic.generate(
        createRng(puzzleSeedString('pictures', '15', 'hard', seed)),
        '15',
        'hard',
      )
      expect(picturesOf('15', 'hard').find((p) => p.id === id)?.title).toBe(solution.title)
    }
    expect(identityOf(sudoku, '9', 'easy', 'AAA222')).toBeNull()
  })

  it('takes the first number for a type without a library', () => {
    expect(pickSeed(sudoku, '9', 'easy', ['anything'], counter())).toEqual({
      seed: 'N0',
      usedUp: false,
    })
  })

  it('never gives a picture already had while another is left', () => {
    for (const last of [all[0]!, all[17]!, all[all.length - 1]!]) {
      const had = all.filter((id) => id !== last)
      const picked = pickSeed(pictures, '10', 'easy', had, counter())
      expect(picked.usedUp).toBe(false)
      expect(identityOf(pictures, '10', 'easy', picked.seed)).toBe(last)
    }
  })

  it('reports a used-up library after trying long enough', () => {
    let draws = 0
    const draw = () => `U${draws++}`
    const picked = pickSeed(pictures, '10', 'easy', all, draw)
    expect(picked.usedUp).toBe(true)
    expect(draws).toBe(MAX_TRIES)
  })
})

describe('starting a new puzzle', () => {
  const key = hadKey('pictures', '10', 'easy')

  it('leaves types without a library alone', () => {
    const r = startNumber(sudoku, '9', 'easy', null, empty, counter())
    expect(r).toEqual({ seed: 'N0', settings: empty })
    expect(startNumber(sudoku, '9', 'easy', 'TYPED2', empty).seed).toBe('TYPED2')
  })

  it('goes through the whole library without a repeat, then starts over', () => {
    let settings = empty
    const draw = counter('R')
    const given: string[] = []
    for (let i = 0; i < all.length; i++) {
      const r = startNumber(pictures, '10', 'easy', null, settings, draw)
      settings = r.settings
      given.push(identityOf(pictures, '10', 'easy', r.seed)!)
    }
    expect(new Set(given).size).toBe(all.length)
    expect([...(settings.had?.[key] ?? [])].sort()).toEqual([...all].sort())
    // Everything has been had: the next puzzle starts a new round.
    const again = startNumber(pictures, '10', 'easy', null, settings, draw)
    const id = identityOf(pictures, '10', 'easy', again.seed)!
    expect(again.settings.had?.[key]).toEqual([id])
    expect(empty.had).toBeUndefined()
  })

  it('keeps a typed number, notes its picture once, and keeps other lists', () => {
    const other = hadKey('pictures', '15', 'hard')
    const start: Settings = { ...empty, had: { [other]: ['cat'] } }
    const first = startNumber(pictures, '10', 'easy', 'K7QF2M', start)
    const id = identityOf(pictures, '10', 'easy', 'K7QF2M')!
    expect(first.seed).toBe('K7QF2M')
    expect(first.settings.had).toEqual({ [other]: ['cat'], [key]: [id] })
    const second = startNumber(pictures, '10', 'easy', 'K7QF2M', first.settings)
    expect(second.seed).toBe('K7QF2M')
    expect(second.settings).toBe(first.settings)
  })
})

describe('settings with the list of pictures had', () => {
  const memory = () => {
    const m = new Map<string, string>()
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      keys: () => [...m.keys()],
    }
  }

  it('saves and loads the list, and still reads settings written without one', () => {
    const store = createStore(memory())
    const settings: Settings = { ...empty, had: { 'pictures/10/easy': ['cat', 'key'] } }
    expect(store.saveSettings(settings)).toBe(true)
    expect(store.loadSettings()).toEqual(settings)
    const old = createStore(memory())
    old.saveSettings(empty)
    expect(old.loadSettings()).toEqual(empty)
  })

  it('drops the lists of puzzle types that no longer exist', () => {
    const store = createStore(memory())
    store.saveSettings({
      schema: SCHEMA,
      lastChoice: { pictures: { sizeId: '10', difficulty: 'easy' } },
      had: { 'pictures/10/easy': ['cat'], 'gone/5/hard': ['x'] },
    })
    store.pruneUnknown(['pictures'])
    expect(store.loadSettings().had).toEqual({ 'pictures/10/easy': ['cat'] })
  })
})
