import { createRng, newSeed, puzzleSeedString } from './rng'
import type { Settings } from './storage'
import type { Difficulty, PuzzleLogic } from './types'

/**
 * For puzzle types that draw from a finite library (`PuzzleLogic.identity`):
 * choosing a puzzle number that gives something the player has not had yet.
 * Types without `identity` get a plain random number.
 */

/** How many numbers to try before deciding that everything has been had. */
export const MAX_TRIES = 5000

/** Where the identities of one size and level of a puzzle type are remembered. */
export const hadKey = (puzzleId: string, sizeId: string, difficulty: Difficulty) =>
  `${puzzleId}/${sizeId}/${difficulty}`

/** What this number will produce, or null for a type that does not say. */
export function identityOf(
  logic: PuzzleLogic,
  sizeId: string,
  difficulty: Difficulty,
  seed: string,
): string | null {
  if (!logic.identity) return null
  const rng = createRng(puzzleSeedString(logic.id, sizeId, difficulty, seed))
  return logic.identity(rng, sizeId, difficulty)
}

/**
 * Draws puzzle numbers until one gives something not in `had`. Each try costs
 * a few microseconds, so missing an unseen item by chance is practically
 * impossible; when every try was a miss, the library is used up.
 */
export function pickSeed(
  logic: PuzzleLogic,
  sizeId: string,
  difficulty: Difficulty,
  had: readonly string[],
  draw: () => string = newSeed,
): { seed: string; usedUp: boolean } {
  let seed = draw()
  if (!logic.identity) return { seed, usedUp: false }
  const seen = new Set(had)
  for (let tries = 1; ; tries++) {
    const id = identityOf(logic, sizeId, difficulty, seed)
    if (id === null || !seen.has(id)) return { seed, usedUp: false }
    if (tries >= MAX_TRIES) return { seed, usedUp: true }
    seed = draw()
  }
}

/**
 * Chooses the number of a new puzzle and notes what it gives. A typed number
 * is kept as it is; otherwise a fresh one is drawn, and when the library of
 * that size and level is used up, its list starts over. Returns the number
 * and the settings to save (the same object when nothing changed).
 */
export function startNumber(
  logic: PuzzleLogic,
  sizeId: string,
  difficulty: Difficulty,
  typed: string | null,
  settings: Settings,
  draw: () => string = newSeed,
): { seed: string; settings: Settings } {
  if (!logic.identity) return { seed: typed ?? draw(), settings }
  const key = hadKey(logic.id, sizeId, difficulty)
  let had = settings.had?.[key] ?? []
  let seed = typed
  if (seed === null) {
    const picked = pickSeed(logic, sizeId, difficulty, had, draw)
    seed = picked.seed
    if (picked.usedUp) had = []
  }
  const id = identityOf(logic, sizeId, difficulty, seed)
  if (id === null || had.includes(id)) {
    return { seed, settings: had === settings.had?.[key] ? settings : withHad(settings, key, had) }
  }
  return { seed, settings: withHad(settings, key, [...had, id]) }
}

function withHad(settings: Settings, key: string, had: string[]): Settings {
  return { ...settings, had: { ...settings.had, [key]: had } }
}
