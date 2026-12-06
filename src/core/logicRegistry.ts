import type { PuzzleLogic } from './types'
import { sudokuLogic } from '../puzzles/sudoku/logic'
import { binairoLogic } from '../puzzles/binairo/logic'
import { nonogramLogic } from '../puzzles/nonogram/logic'
import { picturesLogic } from '../puzzles/pictures/logic'
import { logicalLogic } from '../puzzles/logical/logic'

/** Logic-only registry. The worker imports this file; it must never pull in Preact. */
export const logicById: Record<string, PuzzleLogic> = {
  [sudokuLogic.id]: sudokuLogic as PuzzleLogic,
  [binairoLogic.id]: binairoLogic as PuzzleLogic,
  [nonogramLogic.id]: nonogramLogic as PuzzleLogic,
  [picturesLogic.id]: picturesLogic as PuzzleLogic,
  [logicalLogic.id]: logicalLogic as PuzzleLogic,
}
