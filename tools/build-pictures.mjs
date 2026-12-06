// Builds the library of the Pictures puzzle from Material Design Icons
// (@mdi/svg, a development dependency). Needs Node 22.18 or later, because it
// imports the Nonogram solver straight from its TypeScript source.
//
//   node tools/build-pictures.mjs
//       reads tools/pictures.json (the selection) and writes
//       src/puzzles/pictures/library.json and docs/puzzles/pictures-<size>.svg
//
//   node tools/build-pictures.mjs --candidates <dir> [size]
//       writes labelled sheets of every usable icon into <dir>, for selecting
//
//   node tools/build-pictures.mjs --try <size> <icon>...
//       says for each icon whether it is usable at that size, and why not
//
// See docs/puzzles/pictures.md.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as prettier from 'prettier'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ICONS = join(ROOT, 'node_modules/@mdi/svg')
const solver = await import(join(ROOT, 'src/puzzles/nonogram/solver.ts'))

export const SIZES = [10, 15]
/** A cell is filled when at least this share of its sample points lies inside the icon. */
const COVERAGE = 0.45
const SAMPLES = 5
/** Pictures outside this share of filled cells are too thin or too solid to be a puzzle. */
const MIN_FILL = 0.2
const MAX_FILL = 0.8
const LEVELS = ['easy', 'medium', 'hard']

// ---- SVG path to polygons ----

/** Flattens an SVG path into closed polygons. Handles every path command. */
function parsePath(d) {
  const tokens = []
  const re = /([MmLlHhVvCcSsQqTtAaZz])|(-?\d*\.?\d+(?:e[-+]?\d+)?)/g
  let m
  while ((m = re.exec(d))) tokens.push(m[1] ?? Number(m[2]))
  const polys = []
  let cur = []
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  let cmd = ''
  let prev = ''
  let ctrlX = 0
  let ctrlY = 0
  let i = 0
  const num = () => {
    const v = tokens[i++]
    if (typeof v !== 'number') throw new Error('number expected in path')
    return v
  }
  const lineTo = (nx, ny) => {
    cur.push([nx, ny])
    x = nx
    y = ny
  }
  const cubicTo = (x1, y1, x2, y2, x3, y3) => {
    const x0 = x
    const y0 = y
    for (let s = 1; s <= 12; s++) {
      const t = s / 12
      const u = 1 - t
      cur.push([
        u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
        u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
      ])
    }
    x = x3
    y = y3
  }
  const quadTo = (qx, qy, ex, ey) =>
    cubicTo(x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey)
  // Endpoint to centre parameterisation, as in the SVG specification.
  const arcTo = (rx, ry, rotation, large, sweep, x2, y2) => {
    const x1 = x
    const y1 = y
    if (rx === 0 || ry === 0) return lineTo(x2, y2)
    const phi = (rotation * Math.PI) / 180
    const c = Math.cos(phi)
    const s = Math.sin(phi)
    const dx = (x1 - x2) / 2
    const dy = (y1 - y2) / 2
    const x1p = c * dx + s * dy
    const y1p = -s * dx + c * dy
    rx = Math.abs(rx)
    ry = Math.abs(ry)
    const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
    if (lambda > 1) {
      rx *= Math.sqrt(lambda)
      ry *= Math.sqrt(lambda)
    }
    const q = Math.max(
      0,
      (rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p) / (rx * rx * y1p * y1p + ry * ry * x1p * x1p),
    )
    const co = (large !== sweep ? 1 : -1) * Math.sqrt(q)
    const cxp = (co * rx * y1p) / ry
    const cyp = (-co * ry * x1p) / rx
    const cx = c * cxp - s * cyp + (x1 + x2) / 2
    const cy = s * cxp + c * cyp + (y1 + y2) / 2
    const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    const t1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
    let dt = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
    if (!sweep && dt > 0) dt -= 2 * Math.PI
    if (sweep && dt < 0) dt += 2 * Math.PI
    const steps = Math.max(4, Math.ceil(Math.abs(dt) / 0.2))
    for (let k = 1; k <= steps; k++) {
      const t = t1 + (dt * k) / steps
      cur.push([cx + rx * Math.cos(t) * c - ry * Math.sin(t) * s, cy + rx * Math.cos(t) * s + ry * Math.sin(t) * c])
    }
    x = x2
    y = y2
  }
  while (i < tokens.length) {
    if (typeof tokens[i] === 'string') cmd = tokens[i++]
    const rel = cmd === cmd.toLowerCase()
    const ox = rel ? x : 0
    const oy = rel ? y : 0
    const upper = cmd.toUpperCase()
    if (upper === 'M') {
      if (cur.length) polys.push(cur)
      cur = []
      x = ox + num()
      y = oy + num()
      startX = x
      startY = y
      cur.push([x, y])
      cmd = rel ? 'l' : 'L'
    } else if (upper === 'L') lineTo(ox + num(), oy + num())
    else if (upper === 'H') lineTo(ox + num(), y)
    else if (upper === 'V') lineTo(x, oy + num())
    else if (upper === 'C') {
      const a = [num(), num(), num(), num(), num(), num()]
      ctrlX = ox + a[2]
      ctrlY = oy + a[3]
      cubicTo(ox + a[0], oy + a[1], ctrlX, ctrlY, ox + a[4], oy + a[5])
    } else if (upper === 'S') {
      const a = [num(), num(), num(), num()]
      const smooth = prev === 'C' || prev === 'S'
      const x1 = smooth ? 2 * x - ctrlX : x
      const y1 = smooth ? 2 * y - ctrlY : y
      ctrlX = ox + a[0]
      ctrlY = oy + a[1]
      cubicTo(x1, y1, ctrlX, ctrlY, ox + a[2], oy + a[3])
    } else if (upper === 'Q') {
      const a = [num(), num(), num(), num()]
      ctrlX = ox + a[0]
      ctrlY = oy + a[1]
      quadTo(ctrlX, ctrlY, ox + a[2], oy + a[3])
    } else if (upper === 'T') {
      const a = [num(), num()]
      const smooth = prev === 'Q' || prev === 'T'
      ctrlX = smooth ? 2 * x - ctrlX : x
      ctrlY = smooth ? 2 * y - ctrlY : y
      quadTo(ctrlX, ctrlY, ox + a[0], oy + a[1])
    } else if (upper === 'A') {
      const a = [num(), num(), num(), num(), num(), num(), num()]
      arcTo(a[0], a[1], a[2], a[3], a[4], ox + a[5], oy + a[6])
    } else if (upper === 'Z') lineTo(startX, startY)
    else throw new Error(`unknown path command ${cmd}`)
    prev = upper
  }
  if (cur.length) polys.push(cur)
  return polys
}

// ---- Polygons to an n by n picture ----

/** Fits the icon's bounding box to the grid and fills the cells it covers (non-zero rule). */
function rasterise(polys, n) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const edges = []
  for (const p of polys) {
    for (let i = 0; i < p.length; i++) {
      const [x, y] = p[i]
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      edges.push([p[i], p[(i + 1) % p.length]])
    }
  }
  const size = Math.max(maxX - minX, maxY - minY)
  const left = (minX + maxX) / 2 - size / 2
  const top = (minY + maxY) / 2 - size / 2
  const cell = size / n
  const inside = (px, py) => {
    let winding = 0
    for (const [[x1, y1], [x2, y2]] of edges) {
      if (y1 <= py === y2 <= py) continue
      if (x1 + ((py - y1) / (y2 - y1)) * (x2 - x1) > px) winding += y2 > y1 ? 1 : -1
    }
    return winding !== 0
  }
  const picture = []
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      let hit = 0
      for (let a = 0; a < SAMPLES; a++)
        for (let b = 0; b < SAMPLES; b++)
          if (inside(left + (c + (b + 0.5) / SAMPLES) * cell, top + (r + (a + 0.5) / SAMPLES) * cell)) hit++
      picture.push(hit / (SAMPLES * SAMPLES) >= COVERAGE ? 1 : 0)
    }
  }
  return picture
}

/** One solution, solved by the known techniques, and neither too thin nor too solid; else null. */
function evaluate(picture, n) {
  const fill = picture.reduce((a, b) => a + b, 0) / (n * n)
  if (fill < MIN_FILL || fill > MAX_FILL) return null
  const puzzle = solver.cluesOf(n, picture)
  if (solver.countSolutions(puzzle, 2) !== 1) return null
  const result = solver.solveWithTechniques(puzzle)
  if (!result.solved) return null
  return { grade: result.grade, work: result.work, fill }
}

function iconPicture(name, n) {
  const svg = readFileSync(join(ICONS, 'svg', `${name}.svg`), 'utf8')
  const d = svg.match(/ d="([^"]+)"/)
  if (!d) throw new Error(`${name}: no path`)
  return rasterise(parsePath(d[1]), n)
}

const toHex = (picture) => {
  let hex = ''
  for (let i = 0; i < picture.length; i += 4)
    hex += ((picture[i] << 3) | ((picture[i + 1] ?? 0) << 2) | ((picture[i + 2] ?? 0) << 1) | (picture[i + 3] ?? 0)).toString(16)
  return hex
}

// ---- Contact sheets ----

const escapeXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

/** An SVG sheet of pictures with a label under each. `sections` is a list of { heading, items: { picture, label } }. */
function sheet(n, sections, { cell, columns }) {
  const tile = n * cell
  const stepX = tile + 18
  const stepY = tile + 22
  const width = columns * stepX + 18
  let y = 14
  let body = ''
  for (const { heading, items } of sections) {
    if (heading) {
      body += `<text x="18" y="${y + 14}" font-size="15" font-weight="700">${escapeXml(heading)}</text>`
      y += 26
    }
    items.forEach(({ picture, label }, i) => {
      const x0 = 18 + (i % columns) * stepX
      const y0 = y + Math.floor(i / columns) * stepY
      let d = ''
      for (let k = 0; k < picture.length; k++)
        if (picture[k]) d += `M${x0 + (k % n) * cell} ${y0 + Math.floor(k / n) * cell}h${cell}v${cell}h-${cell}z`
      body += `<rect x="${x0 - 0.5}" y="${y0 - 0.5}" width="${tile + 1}" height="${tile + 1}" fill="#f4efe3" stroke="#8f887a"/>`
      body += `<path d="${d}" fill="#1d3f8f"/>`
      body += `<text x="${x0}" y="${y0 + tile + 12}" font-size="9">${escapeXml(label)}</text>`
    })
    y += Math.ceil(items.length / columns) * stepY + 8
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${y + 6}" viewBox="0 0 ${width} ${y + 6}" font-family="Georgia, serif" fill="#1c1a17"><rect width="100%" height="100%" fill="#fbf8f0"/>${body}</svg>\n`
}

// ---- Candidates: every icon that could be a puzzle ----

/** Tags whose icons are symbols of an interface, not pictures of things. */
const SYMBOL_TAGS = new Set([
  'Alpha / Numeric', 'Arrow', 'Alert / Error', 'Account / User', 'Arrange', 'Audio', 'Banking', 'Battery', 'Brand / Logo',
  'Cellphone / Phone', 'Cloud', 'Color', 'Currency', 'Database', 'Date / Time', 'Developer / Languages', 'Edit / Modify',
  'Files / Folders', 'Form', 'Geographic Information System', 'Lock', 'Math', 'Navigation', 'Notification', 'Printer',
  'Settings', 'Social Media', 'Text / Content / Format', 'Tooltip', 'Vector', 'Video / Movie', 'View',
])
/** Name endings that mark a variant of another icon. */
const VARIANT =
  /-(outline|off|plus|minus|remove|check|alert|settings|cog|edit|lock|clock|search|star|heart|sync|refresh|multiple|variant|circle|box|question|cancel|key|marker|wrench|account|open|closed|up|down|left|right|add|delete|export|import|send|play|pause|stop|eye|filter|sort|network|wifi|bluetooth|\d+)$|-outline-|-off-|-arrow-|^arrow|^format-|^file-|^folder-|^chart-|^chevron|^menu|^numeric|^alpha/

function candidates() {
  const meta = JSON.parse(readFileSync(join(ICONS, 'meta.json'), 'utf8'))
  return meta
    .filter((m) => !VARIANT.test(m.name) && !m.tags.some((t) => SYMBOL_TAGS.has(t)) && !m.deprecated)
    .map((m) => m.name)
    .sort()
}

function writeCandidates(dir, sizes) {
  mkdirSync(dir, { recursive: true })
  const names = candidates()
  for (const n of sizes) {
    const usable = []
    const seen = new Set()
    for (const name of names) {
      let picture
      try {
        picture = iconPicture(name, n)
      } catch {
        continue
      }
      const key = picture.join('')
      if (seen.has(key) || !evaluate(picture, n)) continue
      seen.add(key)
      usable.push({ picture, label: name.length > 13 ? `${name.slice(0, 12)}…` : name, name })
    }
    const perSheet = 120
    for (let i = 0; i < usable.length; i += perSheet) {
      const part = usable.slice(i, i + perSheet)
      const file = `candidates-${n}-${String(i / perSheet + 1).padStart(2, '0')}`
      writeFileSync(join(dir, `${file}.svg`), sheet(n, [{ items: part }], { cell: n === 15 ? 4 : 5, columns: 12 }))
      writeFileSync(join(dir, `${file}.txt`), part.map((p) => p.name).join('\n') + '\n')
    }
    console.log(`${n}x${n}: ${names.length} icons considered, ${usable.length} usable, ${Math.ceil(usable.length / perSheet)} sheets`)
  }
}

// ---- The library ----

async function buildLibrary() {
  const selection = JSON.parse(readFileSync(join(ROOT, 'tools/pictures.json'), 'utf8'))
  const library = {}
  for (const n of SIZES) {
    const kept = []
    const seen = new Map()
    for (const { icon, title, sizes } of selection) {
      if (!sizes.includes(n)) continue
      const picture = iconPicture(icon, n)
      const result = evaluate(picture, n)
      if (!result) throw new Error(`${icon} at ${n}x${n} has no unique solution or is too thin or too solid`)
      const key = picture.join('')
      if (seen.has(key)) throw new Error(`${icon} and ${seen.get(key)} are the same picture at ${n}x${n}`)
      seen.set(key, icon)
      kept.push({ id: icon, title, picture, ...result })
    }
    // Levels are thirds by effort; pictures that need a contradiction step sort last and so are hard.
    kept.sort((a, b) => a.grade - b.grade || a.work - b.work || a.id.localeCompare(b.id))
    kept.forEach((p, i) => (p.level = LEVELS[Math.min(2, Math.floor((3 * i) / kept.length))]))
    library[n] = kept.map(({ id, title, level, picture }) => ({ id, title, level, cells: toHex(picture) }))
    const sections = LEVELS.map((level) => ({
      heading: `${level[0].toUpperCase()}${level.slice(1)} (${kept.filter((p) => p.level === level).length})`,
      items: kept.filter((p) => p.level === level).map((p) => ({ picture: p.picture, label: p.title })),
    }))
    writeFileSync(join(ROOT, `docs/puzzles/pictures-${n}.svg`), sheet(n, sections, { cell: n === 15 ? 5 : 7, columns: 8 }))
    const hard = kept.filter((p) => p.grade > 0).length
    console.log(`${n}x${n}: ${kept.length} pictures, ${hard} need a contradiction step; per level ${LEVELS.map((l) => kept.filter((p) => p.level === l).length).join(', ')}`)
  }
  const file = join(ROOT, 'src/puzzles/pictures/library.json')
  const json = await prettier.format(JSON.stringify(library), { ...(await prettier.resolveConfig(file)), filepath: file })
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, json)
}

/** Says for each named icon whether it is usable at a size, and why not. */
function tryIcons(n, names) {
  for (const name of names) {
    let picture
    try {
      picture = iconPicture(name, n)
    } catch {
      console.log(`${name}: no such icon`)
      continue
    }
    const fill = picture.reduce((a, b) => a + b, 0) / (n * n)
    const r = evaluate(picture, n)
    const why =
      fill < MIN_FILL || fill > MAX_FILL
        ? `${Math.round(fill * 100)} % filled`
        : solver.countSolutions(solver.cluesOf(n, picture), 2) !== 1
          ? 'more than one solution'
          : 'not solved by the techniques'
    console.log(`${name}: ${r ? `usable, grade ${r.grade}, effort ${r.work}` : why}`)
  }
}

const args = process.argv.slice(2)
if (args[0] === '--candidates') {
  if (!args[1]) throw new Error('usage: build-pictures.mjs --candidates <dir> [size]')
  writeCandidates(args[1], args[2] ? [Number(args[2])] : SIZES)
} else if (args[0] === '--try') tryIcons(Number(args[1]), args.slice(2))
else await buildLibrary()
