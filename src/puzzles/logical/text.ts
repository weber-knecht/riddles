import type { Clue } from './clue'
import type { Cast, CastCategory } from './themes'

function category(cast: Cast, n: number, item: number): CastCategory {
  const c = cast.categories[Math.floor(item / n)]
  if (!c) throw new Error(`Logical: no category for item ${item}`)
  return c
}

function phrase(cast: Cast, n: number, item: number): string {
  const p = category(cast, n, item).phrases[item % n]
  if (p === undefined) throw new Error(`Logical: no phrase for item ${item}`)
  return p
}

/** The person with this item: a name, or a description such as "the owner of the cat". */
function subject(cast: Cast, n: number, item: number): string {
  return category(cast, n, item).who.replace('{item}', phrase(cast, n, item))
}

function sentence(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`
}

/** Renders one clue as an English sentence. No pronouns, so names carry no gender. */
export function renderClue(cast: Cast, n: number, clue: Clue): string {
  switch (clue.type) {
    case 'is':
    case 'not': {
      const c = category(cast, n, clue.b)
      const verb = clue.type === 'is' ? c.verb : c.verbNot
      return sentence(
        `${subject(cast, n, clue.a)} ${verb.replace('{item}', phrase(cast, n, clue.b))}`,
      )
    }
    case 'either': {
      const options = `either ${phrase(cast, n, clue.a)} or ${phrase(cast, n, clue.b)}`
      return sentence(
        `${subject(cast, n, clue.of)} ${category(cast, n, clue.a).verb.replace('{item}', options)}`,
      )
    }
    case 'cmp': {
      const order = cast.categories[cast.categories.length - 1]?.order
      if (!order) throw new Error('Logical: the last category is not ordered')
      let words: string
      if (clue.diff === null) {
        words = clue.loFirst ? order.less : order.more
      } else {
        const d = (order.values[clue.diff] ?? NaN) - (order.values[0] ?? NaN)
        if (!Number.isFinite(d)) throw new Error(`Logical: bad difference ${clue.diff}`)
        words = (clue.loFirst ? order.exactLess : order.exactMore)
          .replace('{d}', String(d))
          .replace('{s}', d === 1 ? '' : 's')
      }
      const [first, second] = clue.loFirst ? [clue.lo, clue.hi] : [clue.hi, clue.lo]
      return sentence(`${subject(cast, n, first)} ${words} ${subject(cast, n, second)}`)
    }
  }
}
