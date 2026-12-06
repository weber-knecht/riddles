import type { Rng } from '../../core/rng'

/** Items per category. Both sizes use five. */
export const ITEMS = 5

/**
 * How a category appears in sentences. `{item}` is replaced by the phrase of
 * one item, or by "either … or …" of two.
 */
interface Wording {
  /** Completes "Each …" in the opening sentence. */
  intro: string
  /** Verb phrase after a subject: "owns {item}". */
  verb: string
  /** Its negation: "does not own {item}". */
  verbNot: string
  /** Refers to the person with this item: "the owner of {item}". */
  who: string
}

export interface ThemeItem {
  /** As written in a sentence, with its article: "the cat". */
  phrase: string
  /** As printed beside the grid, at most nine characters: "cat". */
  label: string
}

export interface PlainCategory extends Wording {
  /** Six or seven items; five are drawn per puzzle, kept in this order. */
  items: ThemeItem[]
}

/** `{v}` is one of the values, `{d}` a difference, `{s}` its plural "s". */
export interface OrderedCategory extends Wording {
  /** Five rising values with equal steps. */
  values: number[]
  phrase: string
  label: string
  less: string
  more: string
  exactLess: string
  exactMore: string
}

export interface Theme {
  id: string
  /** First sentence of the page. */
  setting: string
  plain: [PlainCategory, PlainCategory]
  ordered: OrderedCategory
}

function items(...phrases: (string | [phrase: string, label: string])[]): ThemeItem[] {
  return phrases.map((p) =>
    typeof p === 'string'
      ? { phrase: p, label: p.replace(/^(the|an|a) /, '') }
      : { phrase: p[0], label: p[1] },
  )
}

export const NAMES = [
  'Anna',
  'Ben',
  'Clara',
  'David',
  'Emma',
  'Felix',
  'Greta',
  'Hugo',
  'Ida',
  'Jonas',
  'Karl',
  'Lena',
  'Max',
  'Nora',
  'Otto',
  'Paula',
  'Rosa',
  'Simon',
  'Tom',
  'Vera',
]

export const THEMES: Theme[] = [
  {
    id: 'neighbours',
    setting: 'Five neighbours live in the same street.',
    plain: [
      {
        intro: 'owns a different pet',
        verb: 'owns {item}',
        verbNot: 'does not own {item}',
        who: 'the owner of {item}',
        items: items(
          'the cat',
          'the dog',
          'the goldfish',
          'the hamster',
          'the parrot',
          'the rabbit',
          'the turtle',
        ),
      },
      {
        intro: 'has a different favourite drink',
        verb: 'drinks {item}',
        verbNot: 'does not drink {item}',
        who: 'the neighbour who drinks {item}',
        items: items('cocoa', 'coffee', 'juice', 'lemonade', 'milk', 'tea', 'water'),
      },
    ],
    ordered: {
      intro: 'lives at a different house number',
      values: [1, 2, 3, 4, 5],
      phrase: 'number {v}',
      label: 'No. {v}',
      verb: 'lives at {item}',
      verbNot: 'does not live at {item}',
      who: 'the neighbour at {item}',
      less: 'lives at a lower number than',
      more: 'lives at a higher number than',
      exactLess: 'lives at a number exactly {d} lower than',
      exactMore: 'lives at a number exactly {d} higher than',
    },
  },
  {
    id: 'holiday',
    setting: 'Five friends are each going on holiday.',
    plain: [
      {
        intro: 'travels to a different city',
        verb: 'travels to {item}',
        verbNot: 'does not travel to {item}',
        who: 'the friend who travels to {item}',
        items: items('Athens', 'Dublin', 'Lisbon', 'Oslo', 'Paris', 'Rome', 'Vienna'),
      },
      {
        intro: 'uses a different means of transport',
        verb: 'goes by {item}',
        verbNot: 'does not go by {item}',
        who: 'the friend who goes by {item}',
        items: items('bicycle', 'bus', 'car', 'coach', 'ferry', 'plane', 'train'),
      },
    ],
    ordered: {
      intro: 'stays a different number of nights',
      values: [3, 5, 7, 9, 11],
      phrase: '{v} nights',
      label: '{v} nights',
      verb: 'stays for {item}',
      verbNot: 'does not stay for {item}',
      who: 'the friend who stays for {item}',
      less: 'stays fewer nights than',
      more: 'stays more nights than',
      exactLess: 'stays exactly {d} fewer nights than',
      exactMore: 'stays exactly {d} more nights than',
    },
  },
  {
    id: 'bakery',
    setting: 'Five customers are queuing at the bakery.',
    plain: [
      {
        intro: 'buys a different pastry',
        verb: 'buys {item}',
        verbNot: 'does not buy {item}',
        who: 'the customer who buys {item}',
        items: items(
          'the bagel',
          'the brownie',
          'the doughnut',
          'the eclair',
          'the muffin',
          'the pretzel',
          'the scone',
        ),
      },
      {
        intro: 'orders a different drink',
        verb: 'orders {item}',
        verbNot: 'does not order {item}',
        who: 'the customer who orders {item}',
        items: items('a cocoa', 'an espresso', 'a juice', 'a latte', 'a mocha', 'a tea'),
      },
    ],
    ordered: {
      intro: 'pays a different amount',
      values: [3, 4, 5, 6, 7],
      phrase: '€{v}',
      label: '€{v}',
      verb: 'pays {item}',
      verbNot: 'does not pay {item}',
      who: 'the customer who pays {item}',
      less: 'pays less than',
      more: 'pays more than',
      exactLess: 'pays exactly €{d} less than',
      exactMore: 'pays exactly €{d} more than',
    },
  },
  {
    id: 'sports-club',
    setting: 'Five members train at the same sports club.',
    plain: [
      {
        intro: 'does a different sport',
        verb: 'does {item}',
        verbNot: 'does not do {item}',
        who: 'the member who does {item}',
        items: items('archery', 'ballet', 'boxing', 'fencing', 'judo', 'karate', 'rowing'),
      },
      {
        intro: 'trains on a different day',
        verb: 'trains on {item}',
        verbNot: 'does not train on {item}',
        who: 'the member who trains on {item}',
        items: items(
          ['Monday', 'Mon'],
          ['Tuesday', 'Tue'],
          ['Wednesday', 'Wed'],
          ['Thursday', 'Thu'],
          ['Friday', 'Fri'],
          ['Saturday', 'Sat'],
        ),
      },
    ],
    ordered: {
      intro: 'is a different age',
      values: [24, 27, 30, 33, 36],
      phrase: '{v}',
      label: '{v}',
      verb: 'is {item}',
      verbNot: 'is not {item}',
      who: 'the {item}-year-old',
      less: 'is younger than',
      more: 'is older than',
      exactLess: 'is exactly {d} years younger than',
      exactMore: 'is exactly {d} years older than',
    },
  },
  {
    id: 'allotment',
    setting: 'Five gardeners each tend a plot on the same allotment.',
    plain: [
      {
        intro: 'grows a different vegetable',
        verb: 'grows {item}',
        verbNot: 'does not grow {item}',
        who: 'the gardener who grows {item}',
        items: items('beans', 'carrots', 'kale', 'leeks', 'onions', 'peas', 'radishes'),
      },
      {
        intro: 'has planted a different flower',
        verb: 'has planted {item}',
        verbNot: 'has not planted {item}',
        who: 'the gardener who has planted {item}',
        items: items('dahlias', 'daisies', 'lilies', 'poppies', 'roses', 'tulips'),
      },
    ],
    ordered: {
      intro: 'has a different plot number',
      values: [1, 2, 3, 4, 5],
      phrase: 'plot {v}',
      label: 'Plot {v}',
      verb: 'tends {item}',
      verbNot: 'does not tend {item}',
      who: 'the gardener on {item}',
      less: 'has a lower plot number than',
      more: 'has a higher plot number than',
      exactLess: 'has a plot number exactly {d} lower than',
      exactMore: 'has a plot number exactly {d} higher than',
    },
  },
  {
    id: 'music-school',
    setting: 'Five pupils take lessons at the music school.',
    plain: [
      {
        intro: 'plays a different instrument',
        verb: 'plays {item}',
        verbNot: 'does not play {item}',
        who: 'the pupil who plays {item}',
        items: items(
          'the cello',
          'the drums',
          'the flute',
          'the guitar',
          'the harp',
          'the piano',
          'the violin',
        ),
      },
      {
        intro: 'has a different favourite composer',
        verb: 'likes {item} best',
        verbNot: 'does not like {item} best',
        who: 'the pupil who likes {item} best',
        items: items('Bach', 'Brahms', 'Chopin', 'Handel', 'Haydn', 'Mozart', 'Verdi'),
      },
    ],
    ordered: {
      intro: 'has been playing for a different number of years',
      values: [2, 4, 6, 8, 10],
      phrase: '{v} years',
      label: '{v} years',
      verb: 'has been playing for {item}',
      verbNot: 'has not been playing for exactly {item}',
      who: 'the pupil who has been playing for {item}',
      less: 'has not been playing as long as',
      more: 'has been playing longer than',
      exactLess: 'has been playing exactly {d} years less than',
      exactMore: 'has been playing exactly {d} years longer than',
    },
  },
  {
    id: 'restaurant',
    setting: 'Five guests are dining at the same restaurant.',
    plain: [
      {
        intro: 'orders a different main course',
        verb: 'orders {item}',
        verbNot: 'does not order {item}',
        who: 'the guest who orders {item}',
        items: items(
          'the burger',
          'the curry',
          'the pasta',
          'the pizza',
          'the risotto',
          'the salad',
          'the steak',
        ),
      },
      {
        intro: 'chooses a different dessert',
        verb: 'chooses {item}',
        verbNot: 'does not choose {item}',
        who: 'the guest who chooses {item}',
        items: items(
          'the mousse',
          'the pie',
          'the pudding',
          'the sorbet',
          'the tiramisu',
          'the trifle',
        ),
      },
    ],
    ordered: {
      intro: 'sits at a different table',
      values: [1, 2, 3, 4, 5],
      phrase: 'table {v}',
      label: 'Table {v}',
      verb: 'sits at {item}',
      verbNot: 'does not sit at {item}',
      who: 'the guest at {item}',
      less: 'sits at a lower table number than',
      more: 'sits at a higher table number than',
      exactLess: 'sits at a table number exactly {d} lower than',
      exactMore: 'sits at a table number exactly {d} higher than',
    },
  },
  {
    id: 'book-club',
    setting: 'Five members of a book club compare their reading.',
    plain: [
      {
        intro: 'prefers a different kind of book',
        verb: 'prefers {item}',
        verbNot: 'does not prefer {item}',
        who: 'the member who prefers {item}',
        items: items('comedy', 'crime', 'fantasy', 'history', 'poetry', 'romance', 'travel'),
      },
      {
        intro: 'has a different favourite place to read',
        verb: 'reads {item}',
        verbNot: 'does not read {item}',
        who: 'the member who reads {item}',
        items: items(
          ['on the balcony', 'balcony'],
          ['in the bath', 'bath'],
          ['in bed', 'bed'],
          ['in the garden', 'garden'],
          ['on the sofa', 'sofa'],
          ['on the train', 'train'],
        ),
      },
    ],
    ordered: {
      intro: 'has read a different number of books this year',
      values: [4, 8, 12, 16, 20],
      phrase: '{v} books',
      label: '{v} books',
      verb: 'has read {item}',
      verbNot: 'has not read exactly {item}',
      who: 'the member who has read {item}',
      less: 'has read fewer books than',
      more: 'has read more books than',
      exactLess: 'has read exactly {d} fewer books than',
      exactMore: 'has read exactly {d} more books than',
    },
  },
  {
    id: 'farmers-market',
    setting: "Five stallholders sell at the farmers' market.",
    plain: [
      {
        intro: 'sells something different',
        verb: 'sells {item}',
        verbNot: 'does not sell {item}',
        who: 'the stallholder who sells {item}',
        items: items('apples', 'bread', 'cheese', 'eggs', 'flowers', 'honey', 'jam'),
      },
      {
        intro: 'has a stall of a different colour',
        verb: 'has {item}',
        verbNot: 'does not have {item}',
        who: 'the stallholder with {item}',
        items: items(
          ['the blue stall', 'blue'],
          ['the green stall', 'green'],
          ['the orange stall', 'orange'],
          ['the red stall', 'red'],
          ['the white stall', 'white'],
          ['the yellow stall', 'yellow'],
        ),
      },
    ],
    ordered: {
      intro: 'has been at the market for a different number of years',
      values: [2, 5, 8, 11, 14],
      phrase: '{v} years',
      label: '{v} years',
      verb: 'has been at the market for {item}',
      verbNot: 'has not been at the market for exactly {item}',
      who: 'the stallholder who has been at the market for {item}',
      less: 'has not been at the market as long as',
      more: 'has been at the market longer than',
      exactLess: 'has been at the market exactly {d} years less than',
      exactMore: 'has been at the market exactly {d} years longer than',
    },
  },
  {
    id: 'zoo-keepers',
    setting: 'Five keepers work at the same zoo.',
    plain: [
      {
        intro: 'looks after a different animal',
        verb: 'looks after {item}',
        verbNot: 'does not look after {item}',
        who: 'the keeper who looks after {item}',
        items: items(
          'the camel',
          'the giraffe',
          'the lion',
          'the otter',
          'the penguin',
          'the tiger',
          'the zebra',
        ),
      },
      {
        intro: 'brings a different snack',
        verb: 'brings {item}',
        verbNot: 'does not bring {item}',
        who: 'the keeper who brings {item}',
        items: items('an apple', 'a banana', 'crisps', 'nuts', 'a sandwich', 'a yoghurt'),
      },
    ],
    ordered: {
      intro: 'feeds the animals at a different time',
      values: [8, 9, 10, 11, 12],
      phrase: "{v} o'clock",
      label: '{v}:00',
      verb: 'feeds at {item}',
      verbNot: 'does not feed at {item}',
      who: 'the keeper who feeds at {item}',
      less: 'feeds earlier than',
      more: 'feeds later than',
      exactLess: 'feeds exactly {d} hour{s} earlier than',
      exactMore: 'feeds exactly {d} hour{s} later than',
    },
  },
  {
    id: 'space-crew',
    setting: 'Five astronauts form the crew of a space station.',
    plain: [
      {
        intro: 'has a different job',
        verb: 'is {item}',
        verbNot: 'is not {item}',
        who: '{item}',
        items: items(
          'the botanist',
          'the cook',
          'the engineer',
          'the geologist',
          'the medic',
          'the navigator',
          'the pilot',
        ),
      },
      {
        intro: 'trained on a different world',
        verb: 'trained on {item}',
        verbNot: 'did not train on {item}',
        who: 'the astronaut who trained on {item}',
        items: items('Ceres', 'Europa', 'Luna', 'Mars', 'Titan', 'Venus'),
      },
    ],
    ordered: {
      intro: 'has spent a different number of days in space',
      values: [100, 200, 300, 400, 500],
      phrase: '{v} days',
      label: '{v} days',
      verb: 'has spent {item} in space',
      verbNot: 'has not spent exactly {item} in space',
      who: 'the astronaut who has spent {item} in space',
      less: 'has spent fewer days in space than',
      more: 'has spent more days in space than',
      exactLess: 'has spent exactly {d} fewer days in space than',
      exactMore: 'has spent exactly {d} more days in space than',
    },
  },
]

/** One category of one puzzle: five items and the words to talk about them. */
export interface CastCategory {
  labels: string[]
  phrases: string[]
  verb: string
  verbNot: string
  who: string
  /** Present on the ordered category only. */
  order?: {
    values: number[]
    less: string
    more: string
    exactLess: string
    exactMore: string
  }
}

/** The words of one puzzle. Category 0 holds the names, the last one is ordered. */
export interface Cast {
  intro: string
  categories: CastCategory[]
}

const NAME_CATEGORY = { verb: 'is {item}', verbNot: 'is not {item}', who: '{item}' }

function listOf(parts: string[]): string {
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/**
 * Builds the cast from explicit choices: which plain categories of the theme
 * take part, and which items of each pool (ITEMS indexes each, kept in pool order).
 */
export function castOf(
  theme: Theme,
  names: string[],
  plain: { category: 0 | 1; picks: number[] }[],
): Cast {
  const plainCats = plain.map(({ category, picks }) => {
    const source = theme.plain[category]
    const chosen = [...picks]
      .sort((a, b) => a - b)
      .map((i) => {
        const item = source.items[i]
        if (!item) throw new Error(`Logical: theme ${theme.id} has no item ${i}`)
        return item
      })
    return { source, chosen }
  })
  const o = theme.ordered
  const categories: CastCategory[] = [
    { labels: names, phrases: names, ...NAME_CATEGORY },
    ...plainCats.map(({ source, chosen }) => ({
      labels: chosen.map((i) => i.label),
      phrases: chosen.map((i) => i.phrase),
      verb: source.verb,
      verbNot: source.verbNot,
      who: source.who,
    })),
    {
      labels: o.values.map((v) => o.label.replace('{v}', String(v))),
      phrases: o.values.map((v) => o.phrase.replace('{v}', String(v))),
      verb: o.verb,
      verbNot: o.verbNot,
      who: o.who,
      order: {
        values: o.values,
        less: o.less,
        more: o.more,
        exactLess: o.exactLess,
        exactMore: o.exactMore,
      },
    },
  ]
  const parts = [...plainCats.map((c) => c.source.intro), o.intro]
  return { intro: `${theme.setting} Each ${listOf(parts)}.`, categories }
}

/** Draws theme, names and items for a puzzle with `k` categories (3 or 4). */
export function drawCast(rng: Rng, k: number): Cast {
  if (k !== 3 && k !== 4) throw new Error(`Logical: ${k} categories are not supported`)
  const theme = rng.pick(THEMES)
  const names = rng
    .shuffle([...NAMES])
    .slice(0, ITEMS)
    .sort()
  const which: (0 | 1)[] = k === 4 ? [0, 1] : [rng.int(2) === 0 ? 0 : 1]
  const plain = which.map((category) => ({
    category,
    picks: rng.shuffle(theme.plain[category].items.map((_, i) => i)).slice(0, ITEMS),
  }))
  return castOf(theme, names, plain)
}
