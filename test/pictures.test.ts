import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createRng, puzzleSeedString } from '../src/core/rng'
import type { Difficulty } from '../src/core/types'
import { cluesOf, countSolutions, solveWithTechniques } from '../src/puzzles/nonogram/solver'
import { LIBRARY, decodeCells, picturesLogic, picturesOf } from '../src/puzzles/pictures/logic'

const SIZES = ['10', '15']
const LEVELS: Difficulty[] = ['easy', 'medium', 'hard']
const rngFor = (size: string, level: Difficulty, seed: string) =>
  createRng(puzzleSeedString('pictures', size, level, seed))
const mirror = (cells: number[], n: number) =>
  cells.map((_, i) => cells[i - (i % n) + (n - 1 - (i % n))])

describe('pictures library', () => {
  it('has the two sizes, enough pictures and unique ids', () => {
    expect(Object.keys(LIBRARY).sort()).toEqual(SIZES)
    for (const size of SIZES) {
      const all = LIBRARY[size]!
      expect(all.length, size).toBeGreaterThanOrEqual(120)
      expect(new Set(all.map((p) => p.id)).size, size).toBe(all.length)
      expect(new Set(all.map((p) => p.cells)).size, size).toBe(all.length)
      for (const p of all) {
        expect(p.title, p.id).toMatch(/^[A-Z][A-Za-z' -]+$/)
        expect(LEVELS, p.id).toContain(p.level)
      }
    }
  })

  it('matches the selection in tools/pictures.json', () => {
    const selection = JSON.parse(readFileSync('tools/pictures.json', 'utf8')) as {
      icon: string
      title: string
      sizes: number[]
    }[]
    for (const size of SIZES) {
      const wanted = selection.filter((s) => s.sizes.includes(Number(size)))
      expect(LIBRARY[size]!.map((p) => `${p.id}|${p.title}`).sort()).toEqual(
        wanted.map((s) => `${s.icon}|${s.title}`).sort(),
      )
    }
  })

  for (const size of SIZES) {
    it(`gives every ${size}x${size} picture exactly one solution, and levels that rise with effort`, () => {
      const n = Number(size)
      const effort = new Map<string, number>()
      for (const p of LIBRARY[size]!) {
        const cells = decodeCells(p.cells, n)
        expect(cells.length, p.id).toBe(n * n)
        const filled = cells.reduce((a, b) => a + b, 0) / (n * n)
        expect(filled, p.id).toBeGreaterThanOrEqual(0.2)
        expect(filled, p.id).toBeLessThanOrEqual(0.8)
        const puzzle = cluesOf(n, cells)
        expect(countSolutions(puzzle, 2), p.id).toBe(1)
        const solved = solveWithTechniques(puzzle)
        expect(solved.solved, p.id).toBe(true)
        // Pictures that need a contradiction step rank above every line-solvable one.
        effort.set(p.id, solved.grade * 1e6 + solved.work)
      }
      const of = (level: Difficulty) => picturesOf(size, level).map((p) => effort.get(p.id)!)
      const [easy, medium, hard] = LEVELS.map(of) as [number[], number[], number[]]
      expect(Math.max(...easy)).toBeLessThanOrEqual(Math.min(...medium))
      expect(Math.max(...medium)).toBeLessThanOrEqual(Math.min(...hard))
      const counts = [easy.length, medium.length, hard.length]
      expect(
        Math.max(...counts) - Math.min(...counts),
        `thirds: ${counts.join(', ')}`,
      ).toBeLessThanOrEqual(1)
    })
  }
})

describe('pictures generator', () => {
  it('gives the same puzzle for the same number, as plain JSON', () => {
    const make = (seed: string) =>
      picturesLogic.generate(rngFor('15', 'medium', seed), '15', 'medium')
    const a = make('ABC234')
    expect(make('ABC234')).toEqual(a)
    expect(JSON.parse(JSON.stringify(a))).toEqual(a)
    expect(a.puzzle).toEqual(cluesOf(15, a.solution.cells))
    expect(() => picturesLogic.generate(createRng('x'), '12', 'easy')).toThrow()
  })

  it('names the picture it will draw, reaches every picture and mirrors about half', () => {
    for (const size of SIZES) {
      const n = Number(size)
      for (const level of LEVELS) {
        const list = picturesOf(size, level)
        const seen = new Set<string>()
        let mirrored = 0
        const runs = 3000
        for (let i = 0; i < runs; i++) {
          const seed = `S${i}`
          const id = picturesLogic.identity!(rngFor(size, level, seed), size, level)
          const { puzzle, solution } = picturesLogic.generate(
            rngFor(size, level, seed),
            size,
            level,
          )
          const picture = list.find((p) => p.id === id)!
          expect(picture, `${size} ${level} ${seed}`).toBeDefined()
          expect(solution.title).toBe(picture.title)
          const original = decodeCells(picture.cells, n)
          const isMirror = solution.cells.join('') !== original.join('')
          if (isMirror) expect(solution.cells).toEqual(mirror(original, n))
          if (isMirror) mirrored++
          expect(puzzle.n).toBe(n)
          seen.add(id)
        }
        expect(seen.size, `${size} ${level}`).toBe(list.length)
        // Many pictures are symmetric and look the same mirrored, so the share is well below a half.
        expect(mirrored / runs).toBeGreaterThan(0.1)
        expect(mirrored / runs).toBeLessThan(0.55)
      }
    }
  })

  it('keeps a mirrored picture uniquely solvable', () => {
    for (const size of SIZES) {
      const n = Number(size)
      for (let i = 0; i < 40; i++) {
        const { puzzle } = picturesLogic.generate(rngFor(size, 'hard', `M${i}`), size, 'hard')
        expect(countSolutions(puzzle, 2)).toBe(1)
        expect(puzzle.rows.length).toBe(n)
      }
    }
  })
})

describe('pictures check and caption', () => {
  const { puzzle, solution } = picturesLogic.generate(rngFor('10', 'easy', 'CHECK'), '10', 'easy')

  it('starts empty and reports ok, mistakes and solved like a nonogram', () => {
    const state = picturesLogic.initialState(puzzle)
    expect(state.cells).toEqual(new Array(100).fill(0))
    expect(picturesLogic.check(puzzle, solution, state)).toBe('ok')
    const empty = solution.cells.indexOf(0)
    expect(
      picturesLogic.check(puzzle, solution, {
        cells: state.cells.map((_, i) => (i === empty ? 1 : 0)),
      }),
    ).toBe('mistakes')
    // Crosses are notes: wrong ones are no mistake, and missing ones do not matter.
    const crossed = solution.cells.map((v) => (v === 1 ? 2 : 0))
    expect(picturesLogic.check(puzzle, solution, { cells: crossed })).toBe('ok')
    expect(picturesLogic.check(puzzle, solution, { cells: [...solution.cells] })).toBe('solved')
    expect(
      picturesLogic.check(puzzle, solution, {
        cells: solution.cells.map((v) => (v === 1 ? 1 : 2)),
      }),
    ).toBe('solved')
  })

  it('names the picture for the solved page, and keeps the name out of the puzzle', () => {
    expect(picturesLogic.solvedCaption!(puzzle, solution)).toBe(`${solution.title}.`)
    expect(JSON.stringify(puzzle)).not.toContain(solution.title)
  })
})
