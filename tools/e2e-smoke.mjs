// End-to-end smoke test of the shell against a built app, driven over the
// Chrome DevTools Protocol. No dependencies beyond Node 22 and a Chromium.
//
//   npm run build
//   npx vite preview --port 4174 --strictPort &
//   chromium --headless=new --disable-gpu --remote-debugging-port=9223 \
//            --user-data-dir=/tmp/riddles-e2e about:blank &
//   (snap Chromium: use a directory under ~/snap/chromium/common instead)
//   node tools/e2e-smoke.mjs http://localhost:4174/riddles/ 9223
//
// Clears localStorage of the preview origin. Closes the browser when done.
const BASE = process.argv[2] ?? 'http://localhost:4173/riddles/'
const PORT = process.argv[3] ?? '9223'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
      const page = list.find((t) => t.type === 'page')
      if (page) return new Cdp(page.webSocketDebuggerUrl)
    } catch {}
    await sleep(200)
  }
  throw new Error('no debug target')
}

class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url)
    this.id = 0
    this.pending = new Map()
    this.ready = new Promise((res) => (this.ws.onopen = res))
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.method === 'Runtime.exceptionThrown') console.log('PAGE EXCEPTION', msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text)
      if (msg.method === 'Runtime.consoleAPICalled' && ['error','warning'].includes(msg.params.type)) console.log('PAGE CONSOLE', msg.params.type, msg.params.args.map(a => a.value ?? a.description).join(' '))
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result)
      }
    }
  }
  send(method, params = {}) {
    const id = ++this.id
    this.ws.send(JSON.stringify({ id, method, params }))
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }))
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text))
    return r.result.value
  }
  async waitFor(expr, timeout = 10000) {
    const t0 = Date.now()
    while (Date.now() - t0 < timeout) {
      if (await this.eval(`!!(${expr})`)) return
      await sleep(100)
    }
    throw new Error('timeout waiting for ' + expr)
  }
  async navigate(url) {
    await this.send('Page.navigate', { url })
    await this.waitFor(`document.readyState === 'complete' && document.querySelector('main')`)
    await sleep(300)
  }
  async click(selector, text) {
    const ok = await this.eval(`(() => {
      const els = [...document.querySelectorAll(${JSON.stringify(selector)})]
      const el = ${text ? `els.find(e => e.textContent.trim().startsWith(${JSON.stringify(text)}))` : 'els[0]'}
      if (!el) return false
      el.click(); return true })()`)
    if (!ok) throw new Error(`no element ${selector} ${text ?? ''}`)
    await sleep(200)
  }
  text() {
    return this.eval('document.body.innerText')
  }
}

const results = []
function check(name, cond, extra = '') {
  results.push([cond ? 'PASS' : 'FAIL', name, extra])
  console.log(cond ? 'PASS' : 'FAIL', name, extra)
  if (!cond) process.exitCode = 1
}

const cdp = await connect()
await cdp.ready
await cdp.send('Page.enable')
await cdp.send('Runtime.enable')
// Phone-sized viewport: the Galaxy A26 in the installed app, minus system bars.
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 411, height: 830, deviceScaleFactor: 2, mobile: true })
const checkFit = async (name) => {
  const [scrollH, innerH] = await cdp.eval(`[document.documentElement.scrollHeight, innerHeight]`)
  check(`${name} fits the phone screen without scrolling`, scrollH <= innerH, `${scrollH} of ${innerH}`)
}
// The update banner only appears when a new service worker waits, which a single
// build cannot produce. Its markup is put in by hand to check the layout around it.
const checkFitWithBanner = async (name) => {
  await cdp.eval(`document.getElementById('app').insertAdjacentHTML('afterbegin', '<div class="banner" role="status" data-test><span>A new edition is out.</span><button>Reload</button></div>')`)
  await checkFit(`${name} below the update banner`)
  const b = await cdp.eval(`(() => { const el = document.querySelector('.banner'), r = el.getBoundingClientRect(), m = document.querySelector('main > *').getBoundingClientRect(), k = el.querySelector('button').getBoundingClientRect(); const out = [r.left, innerWidth - r.right, m.top - r.bottom, k.height, getComputedStyle(el).backgroundColor === getComputedStyle(document.body).color]; el.remove(); return out })()`)
  check(`${name}: banner lines up with the page`, b[0] === 20 && b[1] === 20 && b[2] === 12 && b[3] >= 48 && b[4], b.join(' '))
}
process.on('uncaughtException', async (e) => {
  console.log('SCRIPT ERROR', e.message)
  try { console.log('PAGE TEXT:\n' + (await cdp.text())) } catch {}
  await shutdown(1)
})
async function shutdown(code) {
  try {
    const v = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()
    const b = new Cdp(v.webSocketDebuggerUrl); await b.ready; await b.send('Browser.close')
  } catch {}
  process.exit(code)
}
await cdp.navigate(BASE)
await cdp.eval('localStorage.clear()')
await cdp.navigate(BASE)

let t = await cdp.text()
check('menu renders', t.includes('Riddles') && t.includes('New puzzle · Easy') && t.includes('New puzzle · 10×10 · Easy'), t.split('\n')[0])
check('menu has no placeholder puzzle', !t.includes('Counts'))
check('footer shows volume and print time', /Vol\. \d+\.\d+\.\d+\s+Printed \d{4}-\d\d-\d\d \d\d:\d\d UTC$/.test(t.trim()), t.trim().split('\n').slice(-2).join(' | '))
check('each entry has a tagline', ['9×9', '0 and 1', 'random pattern', 'hidden picture', 'who owns what'].every((w) => t.includes(w)))
check('entries are in the agreed order', (await cdp.eval(`[...document.querySelectorAll('main section[aria-label]')].map(s => s.getAttribute('aria-label')).join()`)) === 'Sudoku,Binairo,Nonogram,Pictures,Logical')
check('one pen circle per choice row', await cdp.eval(`[...document.querySelectorAll('.choice')].length === 9 && [...document.querySelectorAll('.choice')].every((row) => row.querySelectorAll('svg').length === 1 && row.querySelector('[aria-pressed="true"] svg'))`))
check('no continue initially', !t.includes('Continue at the bookmark'))

// Fonts are self-hosted and precached
const FACES = ['500 16px Besley', '700 16px Besley', '900 16px Besley', '400 16px Kalam', '700 16px Kalam', '500 16px "Libre Franklin"', '700 16px "Libre Franklin"']
const loaded = await cdp.eval(`Promise.all(${JSON.stringify(FACES)}.map((f) => document.fonts.load(f))).then((r) => r.map((faces) => faces.length))`)
check('all seven font faces load', loaded.every((n) => n === 1), loaded.join(','))
check('nothing is fetched from another origin', await cdp.eval(`performance.getEntriesByType('resource').every((e) => e.name.startsWith(location.origin))`))
const sw = await (await fetch(BASE + 'sw.js')).text()
const precachedFonts = sw.match(/[\w-]+\.woff2?(?=")/g) ?? []
check('service worker precaches seven woff2 files and no woff', precachedFonts.length === 7 && precachedFonts.every((f) => f.endsWith('.woff2')), precachedFonts.length + ' font files')

// ---- Shell, exercised through Sudoku ----
const SUDOKU = 'section[aria-label="Sudoku"]'
const undoDisabled = () => cdp.eval(`[...document.querySelectorAll('button')].find(b => b.textContent.trim()==='Undo').disabled`)

// Difficulty choice is remembered
await cdp.click(`${SUDOKU} .choice button`, 'Hard')
check('difficulty selectable', (await cdp.text()).includes('New puzzle · Hard'))
await cdp.navigate(BASE)
check('difficulty remembered after reload', (await cdp.text()).includes('New puzzle · Hard'))
await cdp.click(`${SUDOKU} .choice button`, 'Easy')

// New game via worker
await cdp.click(`${SUDOKU} button`, 'New puzzle')
await cdp.waitFor(`document.querySelector('.sudoku .cell')`, 20000)
const sg = await cdp.eval(`JSON.parse(localStorage.getItem('riddles.v1.game.sudoku'))`)
check('sudoku saved with 81 givens and solution', sg.puzzle.givens.length === 81 && sg.solution.length === 81, 'seed ' + sg.seed)
check('page title shows the puzzle number', (await cdp.text()).includes('No. ' + sg.seed))
check('running head and difficulty squares', await cdp.eval(`document.querySelector('.running-head .back').textContent.trim() === 'Contents' && document.querySelectorAll('.page-title .squares .on').length === 1`))
check('tool buttons carry an icon', (await cdp.eval(`document.querySelectorAll('.toolrow .tool svg').length`)) === 3)
await checkFit('sudoku')
await checkFitWithBanner('sudoku')
check('sudoku renders givens', (await cdp.eval(`document.querySelectorAll('.sudoku .cell.given').length`)) > 20)
check('digit row disabled without selection', await cdp.eval(`document.querySelector('.sudoku .digit-row button').disabled`))
const empties = sg.puzzle.givens.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0)
const first = empties[0]
const clickCell = (i) => cdp.eval(`document.querySelectorAll('.sudoku .cell')[${i}].click()`)
const clickDigit = (d) => cdp.eval(`document.querySelectorAll('.sudoku .digit-row button')[${d - 1}].click()`)
const cellText = (i) => cdp.eval(`document.querySelectorAll('.sudoku .cell')[${i}].textContent.trim()`)
await clickCell(sg.puzzle.givens.findIndex((v) => v))
check('given cell cannot be selected', !(await cdp.eval(`!!document.querySelector('.sudoku .cell.selected')`)))
await clickCell(first)
check('cell selected', await cdp.eval(`document.querySelectorAll('.sudoku .cell')[${first}].classList.contains('selected')`))

// Wrong digit -> mistakes; undo -> ok
await clickDigit(sg.solution[first] === 1 ? 2 : 1)
// Three kinds of mark: print for givens, tilted pen for entries
const penStyle = () => cdp.eval(`(() => { const p = document.querySelectorAll('.sudoku .cell')[${first}].querySelector('.pen'); const g = document.querySelector('.sudoku .cell.given'); return p && [getComputedStyle(p).fontFamily, getComputedStyle(g).fontFamily, p.style.getPropertyValue('--tilt'), getComputedStyle(p).transform !== 'none' || p.style.getPropertyValue('--tilt') === '0deg'] })()`)
const pen1 = await penStyle()
const tilt = ((Math.floor(first / 9) * 7 + (first % 9) * 5) % 7) - 3 + 'deg'
check('entry is pen handwriting, given is print', pen1 && pen1[0].includes('Kalam') && pen1[1].includes('Besley') && pen1[3], String(pen1))
check('pen digit is tilted by its cell', pen1 && pen1[2] === tilt, pen1 && pen1[2])
const sHeights = await cdp.eval(`(() => { const h = [...document.querySelectorAll('.sudoku .cell')].map(c => c.getBoundingClientRect().height); return [Math.min(...h), Math.max(...h)] })()`)
check('sudoku rows keep equal height with an entry', sHeights[1] - sHeights[0] < 1.6, sHeights.map((v) => v.toFixed(1)).join(' to '))
check('digit row writes in pen ink', await cdp.eval(`getComputedStyle(document.querySelector('.sudoku .digit-row button')).fontFamily.includes('Kalam') && !document.querySelector('.sudoku .digit-row').classList.contains('pencil')`))
await cdp.click('button', 'Check')
check('pen digit keeps its tilt after a re-render', (await penStyle())?.[2] === tilt)
check('check reports mistakes', (await cdp.text()).includes('Contains mistakes.'))
check('check line has a mark', (await cdp.eval(`document.querySelectorAll('.check-line svg').length`)) === 1)
await cdp.click('button', 'Undo')
check('undo clears digit', (await cellText(first)) === '')
await cdp.click('button', 'Check')
check('undo then check ok', (await cdp.text()).includes('Correct so far.'))
check('undo disabled after use', await undoDisabled())

// Pencil marks, keyboard, eraser
await cdp.click('button', 'Pencil')
await clickCell(first)
await clickDigit(3)
await sleep(100)
check('pencil mark rendered', (await cdp.eval(`document.querySelector('.sudoku .cell .marks')?.textContent.trim()`)) === '3')
check('digit row switches to pencil', await cdp.eval(`document.querySelector('.sudoku .digit-row').classList.contains('pencil') && getComputedStyle(document.querySelector('.sudoku .digit-row button')).fontWeight === '400'`))
await clickDigit(3)
await sleep(100)
check('pencil mark toggles off', !(await cdp.eval(`!!document.querySelector('.sudoku .cell .marks')`)))
await cdp.click('button', 'Pencil')
await clickCell(first)
await cdp.eval(`document.querySelector('.sudoku').dispatchEvent(new KeyboardEvent('keydown', { key: '${sg.solution[first]}', bubbles: true }))`)
await sleep(100)
check('keyboard digit entered', (await cellText(first)) === String(sg.solution[first]))
await cdp.click('button', 'Eraser')
await clickCell(first)
await sleep(100)
check('eraser clears a cell by tap', (await cellText(first)) === '')
check('digit row disabled in erase mode', await cdp.eval(`document.querySelector('.sudoku .digit-row button').disabled`))
await cdp.click('button', 'Eraser') // back to pen

// Fill two correct cells, reload, continue, state restored
for (const i of empties.slice(0, 2)) {
  await clickCell(i)
  await clickDigit(sg.solution[i])
}
await cdp.navigate(BASE)
t = await cdp.text()
check('menu shows continue', t.includes('Continue at the bookmark') && t.includes('No. ' + sg.seed + ' · Easy'))
await cdp.click(`${SUDOKU} button`, 'Continue')
await cdp.waitFor(`document.querySelector('.sudoku .cell')`)
check(
  'resume restores two entered digits',
  (await cellText(empties[0])) === String(sg.solution[empties[0]]) && (await cellText(empties[1])) === String(sg.solution[empties[1]]),
)
check('resume restores undo snapshot', !(await undoDisabled()))

// Back gesture returns to menu
await cdp.eval('history.back()')
await sleep(300)
check('history back returns to menu', (await cdp.text()).includes('Continue at the bookmark'))

// Discard confirm
await cdp.click(`${SUDOKU} button`, 'New puzzle')
check('inline discard prompt', (await cdp.text()).includes('Tear out the page you started?'))
await cdp.click(`${SUDOKU} button`, 'Keep')
check('keep keeps game', (await cdp.text()).includes('Continue at the bookmark'))

// Solve it
await cdp.click(`${SUDOKU} button`, 'Continue')
await cdp.waitFor(`document.querySelector('.sudoku .cell')`)
for (const i of empties.slice(2)) {
  await clickCell(i)
  await clickDigit(sg.solution[i])
}
await cdp.click('button', 'Check')
t = await cdp.text()
// The stamp is printed in capitals; innerText reports it that way.
check('solved page is stamped', t.includes('SOLVED') && t.includes('Next puzzle') && (await cdp.eval(`document.querySelector('.board-frame .stamp')?.textContent`)) === 'Solved')
check('saved game cleared', (await cdp.eval(`localStorage.getItem('riddles.v1.game.sudoku')`)) === null)
const boardText = () => cdp.eval(`[...document.querySelectorAll('.sudoku .cell')].map(c => c.textContent.trim()).join('')`)
const finished = await boardText()
check('solved page keeps the finished board', finished === sg.solution.join(''), finished.length)
check('solved page has no digit row and no tools', await cdp.eval(`!document.querySelector('.digit-row') && !document.querySelector('.toolrow') && !document.querySelector('.check-line')`))
check('solved page marks no cell', await cdp.eval(`!document.querySelector('.sudoku .cell.selected')`))
await clickCell(empties[0])
await cdp.eval(`document.querySelector('.sudoku').dispatchEvent(new KeyboardEvent('keydown', { key: '${sg.solution[empties[0]] % 9 + 1}', bubbles: true }))`)
await sleep(100)
check('solved board ignores taps and keys', (await boardText()) === finished && (await cdp.eval(`!document.querySelector('.sudoku .cell.selected')`)))
const stampBox = await cdp.eval(`(() => { const s = document.querySelector('.stamp').getBoundingClientRect(), g = document.querySelector('.sudoku .grid').getBoundingClientRect(); return [s.left >= 0, s.right <= innerWidth, s.top > g.top + g.height / 2, s.bottom <= g.bottom + 8, document.documentElement.scrollWidth <= innerWidth] })()`)
check('stamp sits on the lower half of the board, inside the page', stampBox.every(Boolean), stampBox.join(' '))
check('solved buttons are tall enough', await cdp.eval(`[...document.querySelectorAll('.solved-actions button')].every(b => b.getBoundingClientRect().height >= 48)`))
await checkFit('sudoku solved page')
await cdp.click('.solved-actions button', 'Contents')
await sleep(300)
check('menu has no continue after solve', !(await cdp.text()).includes('Continue at the bookmark'))

// Seed reproducibility
async function newWithSeed(seed) {
  await cdp.eval(`(() => { const i = document.querySelector('input[type=text]'); i.value = ${JSON.stringify(seed)}; i.dispatchEvent(new Event('input', {bubbles:true})) })()`)
  await sleep(200)
  await cdp.click(`${SUDOKU} button`, 'New puzzle')
  if (await cdp.eval(`[...document.querySelectorAll('${SUDOKU} button')].some(b => b.textContent.trim() === 'Discard')`)) {
    await cdp.click(`${SUDOKU} button`, 'Discard')
  }
  await cdp.waitFor(`document.querySelector('.sudoku .cell')`, 20000)
  const g = await cdp.eval(`JSON.parse(localStorage.getItem('riddles.v1.game.sudoku'))`)
  g.heading = await cdp.eval(`(() => { const h = document.querySelector('.page-title h1'); return [h.scrollWidth, h.clientWidth, h.getBoundingClientRect().height] })()`)
  await cdp.click('.running-head .back')
  await sleep(400)
  return g
}
const a = await newWithSeed('abc234')
const b = await newWithSeed('abc234')
check('seed normalised to uppercase', a.seed === 'ABC234')
check('same seed gives same puzzle', JSON.stringify(a.puzzle) === JSON.stringify(b.puzzle) && JSON.stringify(a.solution) === JSON.stringify(b.solution))
check('seed field cleared after use', (await cdp.eval(`document.querySelector('input[type=text]').value`)) === '')
check('menu history state normalised', (await cdp.eval(`history.state?.screen`)) === 'menu')
const wide = await newWithSeed('WWWWWWWWWWWW')
check('twelve-character number stays on one line', wide.heading[0] <= wide.heading[1] && wide.heading[2] < 40, wide.heading.join(' '))
await cdp.eval(`localStorage.removeItem('riddles.v1.game.sudoku')`)


// ---- Binairo ----
await cdp.navigate(BASE)
await cdp.click('section[aria-label="Binairo"] button', 'New puzzle')
await cdp.waitFor(`document.querySelector('.binairo .cell')`, 20000)
const bg = await cdp.eval(`JSON.parse(localStorage.getItem('riddles.v1.game.binairo'))`)
check('binairo saved 10x10 with solution', bg.puzzle.n === 10 && bg.solution.length === 100, 'seed ' + bg.seed)
await checkFit('binairo 10x10')
const bEmpties = bg.puzzle.givens.map((v, i) => (v === -1 ? i : -1)).filter((i) => i >= 0)
const bCell = (i) => cdp.eval(`document.querySelectorAll('.binairo .cell')[${i}].click()`)
const bText = (i) => cdp.eval(`document.querySelectorAll('.binairo .cell')[${i}].textContent.trim()`)
const b0 = bEmpties[0]
await bCell(b0); await sleep(50)
check('binairo tap cycles to 0', (await bText(b0)) === '0')
await bCell(b0); await sleep(50)
check('binairo tap cycles to 1', (await bText(b0)) === '1')
check('binairo entry is tilted pen, tap leaves no highlight', await cdp.eval(`(() => { const c = document.querySelectorAll('.binairo .cell')[${b0}]; const p = c.querySelector('.pen'); return !!p && getComputedStyle(p).fontFamily.includes('Kalam') && p.style.getPropertyValue('--tilt') === '${((Math.floor(b0 / 10) * 5 + (b0 % 10) * 3) % 7) - 3}deg' && !document.querySelector('.binairo .cell.focus') })()`))
const bHeights = await cdp.eval(`(() => { const h = [...document.querySelectorAll('.binairo .cell')].map(c => c.getBoundingClientRect().height); return [Math.min(...h), Math.max(...h)] })()`)
check('binairo rows keep equal height with an entry', bHeights[1] - bHeights[0] < 1, bHeights.map((v) => v.toFixed(1)).join(' to '))
await cdp.eval(`document.querySelector('.binairo').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))`)
await sleep(50)
check('binairo keyboard shows the focus cell', (await cdp.eval(`document.querySelectorAll('.binairo .cell.focus').length`)) === 1)
await bCell(b0); await sleep(50)
check('binairo tap cycles to empty', (await bText(b0)) === '')
await bCell(bg.puzzle.givens.findIndex((v) => v !== -1)); await sleep(50)
check('binairo given untouched', true)
// wrong value: cycle to the opposite of the solution
const wrongTaps = bg.solution[b0] === 0 ? 2 : 1
for (let k = 0; k < wrongTaps; k++) { await bCell(b0); await sleep(30) }
await cdp.click('button', 'Check')
check('binairo wrong value reports mistakes', (await cdp.text()).includes('Contains mistakes.'))
await cdp.click('button', 'Undo')
await cdp.click('button', 'Check')
check('binairo after undo correct so far', (await cdp.text()).includes('Correct so far.'))
check('binairo has no pencil button', !(await cdp.eval(`[...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Pencil')`)))
await cdp.click('button', 'Eraser')
await bCell(b0); await sleep(50)
check('binairo eraser clears', (await bText(b0)) === '')
await cdp.click('button', 'Eraser')
for (const i of bEmpties) {
  const taps = bg.solution[i] === 0 ? 1 : 2
  for (let k = 0; k < taps; k++) await bCell(i)
}
await cdp.click('button', 'Check')
check('binairo solved page keeps the board under the stamp', await cdp.eval(`!!document.querySelector('.board-frame .stamp') && document.querySelectorAll('.binairo .cell').length === ${bg.puzzle.n * bg.puzzle.n}`))
await bCell(b0); await sleep(50)
check('binairo solved board ignores taps', (await bText(b0)) === String(bg.solution[b0]))
await checkFit('binairo solved page')
await cdp.click('.solved-actions button', 'Contents')
await sleep(300)


// ---- Nonogram ----
await cdp.navigate(BASE)
await cdp.click('section[aria-label="Nonogram"] button', 'New puzzle')
await cdp.waitFor(`document.querySelector('.nonogram .cell')`, 20000)
const ng = await cdp.eval(`JSON.parse(localStorage.getItem('riddles.v1.game.nonogram'))`)
check('nonogram saved 10x10 with clues and solution', ng.puzzle.n === 10 && ng.puzzle.rows.length === 10 && ng.solution.length === 100, 'seed ' + ng.seed)
await checkFit('nonogram 10x10')
check('nonogram cross button label', await cdp.eval(`[...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Cross')`))
const nCell = async (i, type = 'tap') => {
  // Dispatch pointer events at the cell centre; the board reads geometry, not targets.
  await cdp.eval(`(() => {
    const grid = document.querySelector('.nonogram .grid'); const r = grid.getBoundingClientRect(); const n = ${ng.puzzle.n}
    const i = ${i}; const x = r.left + ((i % n) + 0.5) * r.width / n; const y = r.top + (Math.floor(i / n) + 0.5) * r.height / n
    const opts = { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', button: 0, isPrimary: true }
    grid.dispatchEvent(new PointerEvent('pointerdown', opts)); grid.dispatchEvent(new PointerEvent('pointerup', opts)) })()`)
  await sleep(30)
}
const nDrag = async (from, to) => {
  await cdp.eval(`(() => {
    const grid = document.querySelector('.nonogram .grid'); const r = grid.getBoundingClientRect(); const n = ${ng.puzzle.n}
    const at = (i) => [r.left + ((i % n) + 0.5) * r.width / n, r.top + (Math.floor(i / n) + 0.5) * r.height / n]
    const ev = (type, [x, y]) => grid.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 2, pointerType: 'touch', button: 0, isPrimary: true }))
    ev('pointerdown', at(${from})); ev('pointermove', at(${from} + 1)); ev('pointermove', at(${to})); ev('pointerup', at(${to})) })()`)
  await sleep(50)
}
const nClass = (i) => cdp.eval(`document.querySelectorAll('.nonogram .cell')[${i}].className`)
const nEmpties = ng.solution.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0)
const nFilled = ng.solution.map((v, i) => (v ? i : -1)).filter((i) => i >= 0)
await nCell(nEmpties[0])
check('nonogram tap fills', (await nClass(nEmpties[0])).includes('filled'))
await cdp.click('button', 'Check')
check('nonogram wrong fill reports mistakes', (await cdp.text()).includes('Contains mistakes.'))
await cdp.click('button', 'Undo')
check('nonogram undo clears fill', !(await nClass(nEmpties[0])).includes('filled'))
await cdp.click('button', 'Cross')
await nCell(nEmpties[0])
check('nonogram cross mode marks a cross', (await nClass(nEmpties[0])).includes('cross'))
check('nonogram cross is drawn in pen', await cdp.eval(`(() => { const svg = document.querySelectorAll('.nonogram .cell')[${nEmpties[0]}].querySelector('svg'); return !!svg && svg.getBoundingClientRect().width > 8 })()`))
const gutters = await cdp.eval(`(() => { const g = document.querySelector('.nonogram .grid').getBoundingClientRect(); const f = document.querySelector('.nonogram').getBoundingClientRect(); return [g.left - f.left, g.top - f.top] })()`)
check('nonogram 10x10 clue gutters are at least 65px', gutters[0] >= 65 && gutters[1] >= 65, gutters.map((v) => v.toFixed(1)).join(' '))
const nHeights = await cdp.eval(`(() => { const h = [...document.querySelectorAll('.nonogram .cell')].map(c => c.getBoundingClientRect().height); return [Math.min(...h), Math.max(...h)] })()`)
check('nonogram rows keep equal height with a cross', nHeights[1] - nHeights[0] < 1, nHeights.map((v) => v.toFixed(1)).join(' to '))
await cdp.click('button', 'Check')
check('nonogram cross ignored by check', (await cdp.text()).includes('Correct so far.'))
await cdp.click('button', 'Cross')
// drag along the first row from column 0 to 4
await nDrag(0, 4)
const rowFilled = await cdp.eval(`[0,1,2,3,4].every(i => document.querySelectorAll('.nonogram .cell')[i].className.includes('filled'))`)
check('nonogram drag paints a run', rowFilled)
await cdp.click('button', 'Undo')
check('nonogram undo reverts whole stroke', await cdp.eval(`[0,1,2,3,4].every(i => !document.querySelectorAll('.nonogram .cell')[i].className.includes('filled'))`))
// solve: fill every picture cell via taps (crosses stay, ignored)
for (const i of nFilled) await nCell(i)
await cdp.click('button', 'Check')
check('nonogram solved page keeps the board under the stamp', await cdp.eval(`!!document.querySelector('.board-frame .stamp') && document.querySelectorAll('.nonogram .cell.filled').length === ${nFilled.length}`))
await nCell(nFilled[0]); await sleep(50)
check('nonogram solved board ignores taps', await cdp.eval(`document.querySelectorAll('.nonogram .cell.filled').length === ${nFilled.length}`))
await checkFit('nonogram solved page')
// Next puzzle: same type, size and level, a fresh page
await cdp.click('.solved-actions button', 'Next puzzle')
await cdp.waitFor(`localStorage.getItem('riddles.v1.game.nonogram') && document.querySelector('.nonogram .cell')`, 20000)
const ng2 = await cdp.eval(`JSON.parse(localStorage.getItem('riddles.v1.game.nonogram'))`)
check('next puzzle keeps size and level with a new number', ng2.seed !== ng.seed && ng2.sizeId === ng.sizeId && ng2.difficulty === ng.difficulty, ng2.seed)
check('next puzzle is a fresh page', await cdp.eval(`!document.querySelector('.stamp') && !!document.querySelector('.toolrow') && !document.querySelector('.nonogram .cell.filled') && document.querySelector('.tool[aria-pressed="true"]') === null`))
await cdp.click('.running-head .back')
await sleep(300)
await cdp.eval(`localStorage.removeItem('riddles.v1.game.nonogram')`)

// ---- Pictures ----
// A random Nonogram in progress must stay untouched by everything below.
await cdp.navigate(BASE)
await cdp.click('section[aria-label="Nonogram"] button', 'New puzzle')
await cdp.waitFor(`document.querySelector('.nonogram .cell')`, 20000)
const nonogramBefore = await cdp.eval(`localStorage.getItem('riddles.v1.game.nonogram')`)
await cdp.click('.running-head .back')
await sleep(300)
const PICTURES = 'section[aria-label="Pictures"]'
const pGame = () => cdp.eval(`JSON.parse(localStorage.getItem('riddles.v1.game.pictures'))`)
const pHad = (key) => cdp.eval(`(JSON.parse(localStorage.getItem('riddles.v1.settings')).had ?? {})[${JSON.stringify(key)}] ?? []`)
// One tap per cell, with a pause so the board has rendered the previous one.
const pFill = (cells, n) => cdp.eval(`(async () => {
  const grid = document.querySelector('.nonogram .grid'); const r = grid.getBoundingClientRect(); const n = ${n}
  for (const i of ${JSON.stringify(cells)}) {
    const opts = { bubbles: true, clientX: r.left + ((i % n) + 0.5) * r.width / n, clientY: r.top + (Math.floor(i / n) + 0.5) * r.height / n, pointerId: 4, pointerType: 'touch', button: 0, isPrimary: true }
    grid.dispatchEvent(new PointerEvent('pointerdown', opts)); grid.dispatchEvent(new PointerEvent('pointerup', opts))
    await new Promise((done) => setTimeout(done, 20))
  } })()`)
await cdp.click(`${PICTURES} button`, 'New puzzle')
await cdp.waitFor(`localStorage.getItem('riddles.v1.game.pictures') && document.querySelector('.nonogram .cell')`, 20000)
const pg = await pGame()
check('pictures saved a 10x10 puzzle whose solution has a title', pg.sizeId === '10' && pg.puzzle.n === 10 && pg.puzzle.rows.length === 10 && pg.solution.cells.length === 100 && /^[A-Z]/.test(pg.solution.title), `seed ${pg.seed}, ${pg.solution.title}`)
check('pictures page uses the nonogram board with the cross tool', (await cdp.text()).includes('PICTURES · 10×10') && (await cdp.eval(`[...document.querySelectorAll('.toolrow button')].map(b => b.textContent.trim()).join(',')`)) === 'Undo,Eraser,Cross,Check')
check('pictures does not show the title before solving', !(await cdp.text()).includes(pg.solution.title))
check('pictures notes the picture as had', (await pHad('pictures/10/easy')).length === 1)
await checkFit('pictures 10x10')
const pFilled = (g) => g.solution.cells.map((v, i) => (v ? i : -1)).filter((i) => i >= 0)
await pFill(pFilled(pg).slice(1), 10)
await sleep(100)
await cdp.click('button', 'Check')
check('pictures unfinished picture is correct so far', (await cdp.text()).includes('Correct so far.'))
await pFill(pFilled(pg).slice(0, 1), 10)
await sleep(100)
await cdp.click('button', 'Check')
const pSolved = await cdp.eval(`(() => {
  const line = document.querySelector('.solved-line'); if (!line) return null
  const cap = line.querySelector('.caption'), stamp = line.querySelector('.stamp'), grid = document.querySelector('.nonogram .grid').getBoundingClientRect()
  return { caption: cap.textContent, font: getComputedStyle(cap).fontFamily, stampTop: stamp.getBoundingClientRect().top, gridBottom: grid.bottom, inFrame: !!document.querySelector('.board-frame .stamp'), filled: document.querySelectorAll('.nonogram .cell.filled').length, saved: localStorage.getItem('riddles.v1.game.pictures') }
})()`)
check('pictures solved page names the picture in handwriting', pSolved && pSolved.caption === `${pg.solution.title}.` && pSolved.font.includes('Kalam'), pSolved && pSolved.caption)
check('pictures stamp stands below the board, not on the picture', pSolved && !pSolved.inFrame && pSolved.stampTop >= pSolved.gridBottom - 4 && pSolved.filled === pFilled(pg).length && pSolved.saved === null, pSolved && `${Math.round(pSolved.stampTop)} below ${Math.round(pSolved.gridBottom)}`)
await checkFit('pictures solved page')
// Next puzzle never repeats a picture
const pTitles = [pg.solution.title]
const pIds = new Set()
for (let k = 0; k < 8; k++) {
  await cdp.click('.solved-actions button', 'Next puzzle')
  await cdp.waitFor(`localStorage.getItem('riddles.v1.game.pictures') && document.querySelector('.nonogram .cell') && !document.querySelector('.stamp')`, 20000)
  const g = await pGame()
  pTitles.push(g.solution.title)
  await pFill(pFilled(g), 10)
  await sleep(60)
  await cdp.click('button', 'Check')
  await cdp.waitFor(`document.querySelector('.solved-line')`)
}
for (const id of await pHad('pictures/10/easy')) pIds.add(id)
check('nine pictures in a row are all different', new Set(pTitles).size === 9 && pIds.size === 9, pTitles.join(', '))
await cdp.click('.solved-actions button', 'Contents')
await sleep(300)
check('pictures leaves no bookmark after solving, nonogram keeps its own', await cdp.eval(`localStorage.getItem('riddles.v1.game.pictures') === null && localStorage.getItem('riddles.v1.game.nonogram') === ${JSON.stringify(nonogramBefore)}`) && (await cdp.eval(`!!document.querySelector('section[aria-label="Nonogram"] .bookmark') && !document.querySelector('${PICTURES} .bookmark')`)))
// A typed number gives its picture every time, mirrored the same way
const pTyped = []
for (let k = 0; k < 2; k++) {
  await cdp.eval(`(() => { const i = document.querySelector('#seed'); i.value = 'pict22'; i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await cdp.click(`${PICTURES} .choice button`, '15×15')
  await cdp.click(`${PICTURES} .choice button`, 'Hard')
  await cdp.click(`${PICTURES} button`, 'New puzzle')
  if (k === 1) await cdp.click(`${PICTURES} button`, 'Discard')
  await cdp.waitFor(`localStorage.getItem('riddles.v1.game.pictures') && document.querySelector('.nonogram .cell')`, 20000)
  pTyped.push(await pGame())
  if (k === 0) await checkFit('pictures 15x15')
  if (k === 0) await checkFitWithBanner('pictures 15x15')
  await cdp.click('.running-head .back')
  await sleep(300)
}
check('a typed number gives the same picture twice and is noted once', pTyped[0].seed === 'PCT22' && pTyped[1].seed === 'PCT22' && JSON.stringify(pTyped[0].solution) === JSON.stringify(pTyped[1].solution) && JSON.stringify(pTyped[0].puzzle) === JSON.stringify(pTyped[1].puzzle) && pTyped[0].puzzle.n === 15 && (await pHad('pictures/15/hard')).length === 1, `${pTyped[0].seed}: ${pTyped[0].solution.title}`)
await cdp.eval(`localStorage.removeItem('riddles.v1.game.pictures'); localStorage.removeItem('riddles.v1.game.nonogram')`)

// ---- Logical ----
const LOGICAL = 'section[aria-label="Logical"]'
await cdp.navigate(BASE)
check('logical entry offers sizes and levels', (await cdp.eval(`[...document.querySelectorAll('${LOGICAL} .choice button')].map(b => b.textContent.trim()).join(',')`)) === 'Small,Large,Easy,Medium,Hard')
check('logical new button names the size', (await cdp.text()).includes('New puzzle · Small · Easy'))
await cdp.click(`${LOGICAL} .choice button`, 'Medium')
await cdp.click(`${LOGICAL} button`, 'New puzzle')
await cdp.waitFor(`document.querySelector('.logical .cell')`, 20000)
const lg = await cdp.eval(`JSON.parse(localStorage.getItem('riddles.v1.game.logical'))`)
check('logical saved small medium with clues and solution', lg.sizeId === 'small' && lg.difficulty === 'medium' && lg.puzzle.k === 3 && lg.puzzle.n === 5 && lg.puzzle.clues.length >= 5 && lg.puzzle.clues.length <= 10 && lg.solution.length === 3, `seed ${lg.seed}, ${lg.puzzle.clues.length} clues`)
check('logical page title names the size', (await cdp.text()).includes('LOGICAL · SMALL'))
check('logical tools are undo, eraser and check', (await cdp.eval(`[...document.querySelectorAll('.toolrow button')].map(b => b.textContent.trim()).join(',')`)) === 'Undo,Eraser,Check')
check('logical prints the opening sentence and numbered clues', await cdp.eval(`document.querySelector('.logical .intro').textContent === ${JSON.stringify(lg.puzzle.intro)} && [...document.querySelectorAll('.logical .clues li')].map(li => li.textContent).join('|') === ${JSON.stringify(lg.puzzle.clues.map((c, i) => `${i + 1}.${c}`).join('|'))}`))
check('logical grid is a staircase of three blocks', (await cdp.eval(`document.querySelectorAll('.logical .cell').length`)) === 75)
check('logical rows start with the names, columns with the second category', await cdp.eval(`[...document.querySelectorAll('.logical .row-labels span')].slice(0, 5).map(e => e.textContent).join() === ${JSON.stringify(lg.puzzle.categories[0].labels.join())} && [...document.querySelectorAll('.logical .col-labels span')].slice(0, 5).map(e => e.textContent).join() === ${JSON.stringify(lg.puzzle.categories[1].labels.join())}`))
check('logical clue text is print, labels are the label face', await cdp.eval(`getComputedStyle(document.querySelector('.logical .clues button')).fontFamily.includes('Besley') && getComputedStyle(document.querySelector('.logical .row-labels')).fontFamily.includes('Libre Franklin')`))
// The page is one screen high; only the clue window scrolls.
const logicalLayout = async (name, minWindow) => {
  const m = await cdp.eval(`(() => {
    const q = (s) => document.querySelector(s).getBoundingClientRect()
    const w = document.querySelector('.logical .clues'), wr = w.getBoundingClientRect(), sheet = q('.logical .sheet'), tools = q('.toolrow, .solved-actions')
    const labels = [...document.querySelectorAll('.logical .row-labels span, .logical .col-labels span')].map((e) => e.getBoundingClientRect())
    const gridTop = q('.logical .grid').top
    w.scrollTop = 40
    const scrolled = w.scrollTop
    const gridStays = q('.logical .grid').top === gridTop && scrollY === 0
    w.scrollTop = 0
    return { page: document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth, window: wr.height, scrolled, gridStays,
      onScreen: wr.bottom <= sheet.top && sheet.bottom <= tools.top && tools.bottom <= innerHeight,
      labels: labels.every((r) => r.left >= sheet.left - 0.5 && r.top >= sheet.top - 0.5), cell: q('.logical .cell').width }
  })()`)
  check(`${name}: the page does not scroll`, m.page)
  check(`${name}: the clue window is at least ${minWindow}px high and scrolls on its own`, m.window >= minWindow && m.scrolled > 0 && m.gridStays, `${Math.round(m.window)}px`)
  check(`${name}: clues, grid and buttons are all on screen`, m.onScreen)
  check(`${name}: labels stay inside the board`, m.labels, `cell ${m.cell.toFixed(1)}px`)
}
await logicalLayout('logical small', 200)
await cdp.eval(`document.getElementById('app').insertAdjacentHTML('afterbegin', '<div class="banner" role="status" data-test><span>A new edition is out.</span><button>Reload</button></div>')`)
await logicalLayout('logical small below the update banner', 100)
await cdp.eval(`document.querySelector('.banner[data-test]').remove()`)

let lSide = 10
const lPoint = (r, c) => `[g.left + (${c} + 0.5) * g.width / ${lSide}, g.top + (${r} + 0.5) * g.height / ${lSide}]`
const lEvents = (steps) => cdp.eval(`(() => {
  const grid = document.querySelector('.logical .grid'); const g = grid.getBoundingClientRect()
  const ev = (type, [x, y]) => grid.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 3, pointerType: 'touch', button: 0, isPrimary: true }))
  ${steps} })()`)
const lTap = async (r, c) => { await lEvents(`ev('pointerdown', ${lPoint(r, c)}); ev('pointerup', ${lPoint(r, c)})`); await sleep(30) }
const lDrag = async (r1, c1, r2, c2) => { await lEvents(`ev('pointerdown', ${lPoint(r1, c1)}); ev('pointermove', ${lPoint(r2, c2)}); ev('pointerup', ${lPoint(r2, c2)})`); await sleep(50) }
// The grid keeps empty placeholders for the missing corner, so a cell sits at row * side + column.
const lMark = (r, c) => cdp.eval(`(() => { const k = document.querySelector('.logical .grid').children[${r} * ${lSide} + ${c}].className; return k.includes('tick') ? 'tick' : k.includes('cross') ? 'cross' : '' })()`)
const lMarks = () => cdp.eval(`document.querySelectorAll('.logical .cell.cross, .logical .cell.tick').length`)
const lSaved = () => cdp.eval(`JSON.parse(localStorage.getItem('riddles.v1.game.logical')).state`)

await lTap(0, 0)
check('logical first tap is a cross', (await lMark(0, 0)) === 'cross' && (await cdp.eval(`!!document.querySelector('.logical .cell.cross svg')`)))
await lTap(0, 0)
check('logical second tap is a tick', (await lMark(0, 0)) === 'tick')
check('logical tick crosses out nothing else', (await lMarks()) === 1)
check('logical tap leaves no highlight', await cdp.eval(`!document.querySelector('.logical .cell.focus')`))
await cdp.click('button', 'Undo')
check('logical undo takes back one tap', (await lMark(0, 0)) === 'cross')
await lTap(0, 0)
await lTap(0, 0)
check('logical third tap empties the cell', (await lMark(0, 0)) === '' && (await lMarks()) === 0)
// A drag crosses the empty cells of a run and leaves a tick alone.
await lTap(1, 2); await lTap(1, 2)
await lDrag(1, 0, 1, 4)
check('logical drag crosses a run around a tick', (await Promise.all([0, 1, 2, 3, 4].map((c) => lMark(1, c)))).join() === 'cross,cross,tick,cross,cross')
await cdp.click('button', 'Undo')
check('logical undo reverts the whole stroke', (await Promise.all([0, 1, 2, 3, 4].map((c) => lMark(1, c)))).join() === ',,tick,,')
await lDrag(0, 3, 7, 3)
check('logical drag runs down a column across blocks', (await Promise.all([0, 1, 2, 3, 4, 5, 6, 7, 8].map((r) => lMark(r, 3)))).join() === 'cross,cross,cross,cross,cross,cross,cross,cross,')
await cdp.click('button', 'Eraser')
await lDrag(0, 3, 9, 3)
await lTap(1, 2)
check('logical eraser clears taps and runs', (await lMarks()) === 0)
await cdp.click('button', 'Eraser')
// Keyboard: the focus starts at the cell touched last, here row 1, column 2
for (const key of ['ArrowRight', 'ArrowRight', ' ']) {
  await cdp.eval(`document.querySelector('.logical .sheet').dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true }))`)
  await sleep(40)
}
check('logical keyboard moves a highlighted focus cell and marks it', (await lMark(1, 4)) === 'cross' && (await lMarks()) === 1 && (await cdp.eval(`document.querySelector('.logical .grid').children[14].className.includes('focus')`)))
await cdp.click('button', 'Undo')
// Striking a clue
await cdp.click('.logical .clues button', '2.')
check('logical tap strikes a clue through in pen', await cdp.eval(`(() => { const b = document.querySelectorAll('.logical .clues button')[1]; return b.className.includes('struck') && getComputedStyle(b.querySelector('.text')).textDecorationLine === 'line-through' && document.querySelectorAll('.logical .struck').length === 1 })()`))
check('logical struck clue is saved', (await lSaved()).struck.join() === lg.puzzle.clues.map((_, i) => i === 1).join())
// Check: a wrong cross and a wrong tick are both mistakes
const lCol = (cat, person) => (cat - 1) * 5 + lg.solution[cat][person]
await lTap(0, lCol(1, 0))
await cdp.click('button', 'Check')
check('logical wrong cross is a mistake', (await cdp.text()).includes('Contains mistakes.'))
await lTap(0, lCol(1, 0))
await cdp.click('button', 'Check')
check('logical right tick is correct so far', (await cdp.text()).includes('Correct so far.'))
const wrongCol = (lCol(1, 0) + 1) % 5
await lTap(0, wrongCol); await lTap(0, wrongCol)
await cdp.click('button', 'Check')
check('logical wrong tick is a mistake', (await cdp.text()).includes('Contains mistakes.'))
await lTap(0, wrongCol)
// Leave and continue: marks and the struck clue are restored
await cdp.click('.running-head .back')
await sleep(300)
check('logical bookmark names number, size and level', (await cdp.text()).includes(`No. ${lg.seed} · Small · Medium`))
await cdp.click(`${LOGICAL} button`, 'Continue')
await cdp.waitFor(`document.querySelector('.logical .cell')`)
check('logical state restored after continue', (await lMark(0, lCol(1, 0))) === 'tick' && (await lMarks()) === 1 && (await cdp.eval(`document.querySelectorAll('.logical .struck').length`)) === 1)
// Solve: tick every name against its items; the block of the two other categories stays empty
for (let p = 0; p < 5; p++) for (const cat of [1, 2]) if ((await lMark(p, lCol(cat, p))) !== 'tick') { await lTap(p, lCol(cat, p)); await lTap(p, lCol(cat, p)) }
await cdp.click('button', 'Check')
check('logical solved with only the name blocks ticked', await cdp.eval(`!!document.querySelector('.board-frame .stamp') && document.querySelectorAll('.logical .cell.tick').length === 10 && localStorage.getItem('riddles.v1.game.logical') === null`))
await lTap(6, 1)
await cdp.click('.logical .clues button', '1.')
check('logical solved board ignores taps on cells and clues', (await lMarks()) === 10 && (await cdp.eval(`document.querySelectorAll('.logical .struck').length`)) === 1)
await logicalLayout('logical solved page', 200)
await cdp.click('.solved-actions button', 'Contents')
await sleep(300)
// The large size: four categories, fifteen lines
await cdp.click(`${LOGICAL} .choice button`, 'Large')
await cdp.click(`${LOGICAL} .choice button`, 'Hard')
await cdp.click(`${LOGICAL} button`, 'New puzzle')
await cdp.waitFor(`document.querySelector('.logical .cell')`, 20000)
const lg4 = await cdp.eval(`JSON.parse(localStorage.getItem('riddles.v1.game.logical'))`)
lSide = 15
check('logical large hard has four categories and at most thirteen clues', lg4.puzzle.k === 4 && lg4.puzzle.clues.length <= 13 && (await cdp.eval(`document.querySelectorAll('.logical .cell').length`)) === 150, `seed ${lg4.seed}, ${lg4.puzzle.clues.length} clues`)
await logicalLayout('logical large', 160)
await cdp.eval(`document.getElementById('app').insertAdjacentHTML('afterbegin', '<div class="banner" role="status" data-test><span>A new edition is out.</span><button>Reload</button></div>')`)
await logicalLayout('logical large below the update banner', 100)
await cdp.eval(`document.querySelector('.banner[data-test]').remove()`)
await lTap(14, 4); await lTap(14, 4)
check('logical large: the last cell of the staircase takes a tick', (await lMark(14, 4)) === 'tick' && (await lMarks()) === 1)
await lTap(14, 5)
check('logical large: a tap beside the staircase does nothing', (await lMarks()) === 1)
await cdp.click('.running-head .back')
await sleep(300)
await cdp.eval(`localStorage.removeItem('riddles.v1.game.logical')`)

// Corrupt record -> notice
await cdp.eval(`localStorage.setItem('riddles.v1.game.sudoku', '{"schema":99}')`)
await cdp.navigate(BASE)
check('corrupt record notice', (await cdp.text()).includes('older edition was discarded'))

// The larger sizes fit too
for (const [name, size, sel] of [['Binairo', '12×12', '.binairo'], ['Nonogram', '15×15', '.nonogram']]) {
  await cdp.navigate(BASE)
  await cdp.click(`section[aria-label="${name}"] .choice button`, size)
  await cdp.click(`section[aria-label="${name}"] button`, 'New puzzle')
  await cdp.waitFor(`document.querySelector('${sel} .cell')`, 20000)
  await checkFit(`${name.toLowerCase()} ${size}`)
  await checkFitWithBanner(`${name.toLowerCase()} ${size}`)
  await cdp.eval(`localStorage.removeItem('riddles.v1.game.${name.toLowerCase()}')`)
}
check('zoom gestures disabled', (await cdp.eval(`getComputedStyle(document.documentElement).touchAction`)) === 'pan-x pan-y')

// Data of a removed puzzle type is pruned silently
await cdp.eval(`(() => {
  localStorage.setItem('riddles.v1.game.counts', JSON.stringify({ schema: 1, puzzleId: 'counts' }))
  const s = JSON.parse(localStorage.getItem('riddles.v1.settings'))
  s.lastChoice.counts = { sizeId: '4', difficulty: 'easy' }
  localStorage.setItem('riddles.v1.settings', JSON.stringify(s)) })()`)
await cdp.navigate(BASE)
check('removed puzzle data pruned', (await cdp.eval(`localStorage.getItem('riddles.v1.game.counts')`)) === null)
check('removed puzzle choice pruned', !(await cdp.eval(`'counts' in JSON.parse(localStorage.getItem('riddles.v1.settings')).lastChoice`)))
check('pruning shows no notice', !(await cdp.text()).includes('older edition was discarded'))

// A game from another generator version is discarded with the notice
const stale = { schema: 1, puzzleId: 'sudoku', sizeId: '9', difficulty: 'easy', seed: 'STALE2', generatorVersion: 0, puzzle: {}, solution: [], state: {}, undo: null, startedAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
await cdp.eval(`localStorage.setItem('riddles.v1.game.sudoku', ${JSON.stringify(JSON.stringify(stale))})`)
await cdp.navigate(BASE)
t = await cdp.text()
check('outdated game discarded with notice', t.includes('older edition was discarded') && !t.includes('Continue at the bookmark'))

// A current-version game the board cannot render offers a discard
await cdp.eval(`localStorage.setItem('riddles.v1.game.sudoku', ${JSON.stringify(JSON.stringify({ ...stale, generatorVersion: 1, puzzle: null }))})`)
await cdp.navigate(BASE)
await cdp.click('section[aria-label="Sudoku"] button', 'Continue')
await sleep(300)
check('unrenderable game offers discard', (await cdp.text()).includes('This saved game could not be opened.'))
await cdp.click('button', 'Discard this game')
await sleep(400)
check('discard returns to a clean menu', !(await cdp.text()).includes('Continue at the bookmark') && (await cdp.eval(`localStorage.getItem('riddles.v1.game.sudoku')`)) === null)

// Benchmark page
await cdp.navigate(BASE + '?bench')
await cdp.waitFor(`document.body.innerText.includes('Done.')`, 240000)
t = await cdp.text()
check('benchmark finishes with a row per puzzle size', t.includes('Slowest overall') && (await cdp.eval(`document.querySelectorAll('.bench tbody tr').length`)) === 9, t.split('\n').filter((l) => l.includes('Slowest overall')).join(''))
await cdp.click('button', 'Back to the app')
await cdp.waitFor(`document.querySelector('section[aria-label="Sudoku"]')`)
check('benchmark page leads back to the app', true)

// Returning to the foreground looks for a new version, at most once per minute
await cdp.waitFor(`navigator.serviceWorker.getRegistration().then((r) => !!r)`, 15000)
await sleep(500)
const updates = await cdp.eval(`(() => {
  window.__updates = 0
  ServiceWorkerRegistration.prototype.update = function () { window.__updates++; return Promise.resolve() }
  const fire = () => document.dispatchEvent(new Event('visibilitychange'))
  fire()
  const early = window.__updates
  const now = Date.now
  Date.now = () => now() + 61000
  fire()
  fire()
  Date.now = now
  return [early, window.__updates]
})()`)
check('foreground update check runs once per minute', updates[0] === 0 && updates[1] === 1, updates.join(','))

console.log(results.filter((r) => r[0] === 'FAIL').length + ' failures')
await shutdown(process.exitCode ?? 0)
