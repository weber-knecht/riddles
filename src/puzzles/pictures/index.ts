import type { PuzzlePlugin } from '../../core/types'
import {
  picturesLogic,
  type PicturesPuzzle,
  type PicturesSolution,
  type PicturesState,
} from './logic'
import { NonogramBoard } from '../nonogram/Board'

/** Nonograms that reveal a picture. The board is the Nonogram board. */
export const picturesPlugin: PuzzlePlugin<PicturesPuzzle, PicturesSolution, PicturesState> = {
  logic: picturesLogic,
  Board: NonogramBoard,
}
