import type { ComponentType } from 'preact'
import type { Rng } from './rng'

export type Difficulty = 'easy' | 'medium' | 'hard'
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard']
export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
}

export type Tool = 'pen' | 'pencil' | 'erase'
export type CheckResult = 'solved' | 'mistakes' | 'ok'

export interface SizeOption {
  id: string
  label: string
}

/**
 * Puzzle-specific logic. Must not touch the DOM or import Preact: it runs
 * inside the generation worker and in Node for tests.
 *
 * Puzzle, solution and state must be plain JSON values (objects, arrays,
 * strings, numbers, booleans, null). The shell persists them with JSON.
 */
export interface PuzzleLogic<P = unknown, S = unknown, St = unknown> {
  id: string
  name: string
  /** A few printed words after the name on the contents page. */
  tagline: string
  /** Generator version, stored with saved games for diagnostics. */
  version: number
  sizes: SizeOption[]
  supportsPencil: boolean
  /** Label for the pencil tool when it means something else, e.g. 'Cross'. */
  pencilLabel?: string
  /** Icon for the pencil tool. Defaults to a pencil. */
  pencilIcon?: 'pencil' | 'cross'
  /**
   * The board takes all height left on the puzzle page and scrolls its own
   * overflow, so the page is exactly one screen high. Without it the board is
   * as high as its content and must fit the screen by itself.
   */
  fillsPage?: boolean
  generate(rng: Rng, sizeId: string, difficulty: Difficulty): { puzzle: P; solution: S }
  /**
   * For types that draw from a finite library: names what `generate` will
   * produce for this RNG, without producing it. The shell uses it to avoid
   * handing out the same thing twice when it picks the puzzle number itself.
   */
  identity?(rng: Rng, sizeId: string, difficulty: Difficulty): string
  /** A line for the solved page, such as the name of a revealed picture. */
  solvedCaption?(puzzle: P, solution: S): string
  initialState(puzzle: P): St
  check(puzzle: P, solution: S, state: St): CheckResult
}

export interface BoardProps<P = unknown, St = unknown> {
  puzzle: P
  state: St
  tool: Tool
  onChange(next: St): void
  /** A finished page: the board shows the state, takes no input and marks no cell. */
  readOnly?: boolean
}

export interface PuzzlePlugin<P = unknown, S = unknown, St = unknown> {
  logic: PuzzleLogic<P, S, St>
  Board: ComponentType<BoardProps<P, St>>
}
