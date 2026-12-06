import type { PuzzlePlugin } from '../../core/types'
import { logicalLogic, type LogicalPuzzle, type LogicalSolution, type LogicalState } from './logic'
import { LogicalBoard } from './Board'

export const logicalPlugin: PuzzlePlugin<LogicalPuzzle, LogicalSolution, LogicalState> = {
  logic: logicalLogic,
  Board: LogicalBoard,
}
