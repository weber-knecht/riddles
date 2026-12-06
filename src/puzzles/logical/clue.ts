/**
 * The clue model shared by the generator, the solver and the text.
 *
 * Items are numbered across categories: item = category * n + index, where n
 * is the number of items per category. Category 0 holds the names and the
 * last category is the ordered one.
 */
export type Clue =
  /** `a` and `b` belong to the same person. In the text `a` is the subject. */
  | { type: 'is'; a: number; b: number }
  /** `a` and `b` belong to different people. In the text `a` is the subject. */
  | { type: 'not'; a: number; b: number }
  /** `of` belongs with `a` or with `b`, two items of one other category. */
  | { type: 'either'; of: number; a: number; b: number }
  /**
   * The person with `lo` has a lower value in the ordered category than the
   * person with `hi`. `diff` is the exact distance in steps of that category,
   * or null when only the direction is given. `loFirst` picks the wording:
   * "lo is younger than hi" or "hi is older than lo".
   */
  | { type: 'cmp'; lo: number; hi: number; diff: number | null; loFirst: boolean }

export type ClueType = Clue['type']
