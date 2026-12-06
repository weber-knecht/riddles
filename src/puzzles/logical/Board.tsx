import { useRef, useState } from 'preact/hooks'
import type { BoardProps } from '../../core/types'
import { CROSS, EMPTY, TICK, pairIndex, type LogicalPuzzle, type LogicalState } from './logic'

/** A cell of the cross-out grid by row and column. */
interface Cell {
  r: number
  c: number
}

interface Stroke {
  pointerId: number
  start: Cell
  axis: 'row' | 'col' | null
  /** The run from the start to the pointer; only the start until the pointer leaves it. */
  cells: Cell[]
  moved: boolean
}

const next = (mark: number) => (mark === EMPTY ? CROSS : mark === CROSS ? TICK : EMPTY)

export function LogicalBoard({
  puzzle,
  state,
  tool,
  onChange,
  readOnly,
}: BoardProps<LogicalPuzzle, LogicalState>) {
  const { k, n } = puzzle
  const items = k * n
  // The triangular grid: columns run through categories 1 … k-1, rows through
  // the names and then categories k-1 … 2, so every pair of categories meets once.
  const side = (k - 1) * n
  const colCat = (c: number) => Math.floor(c / n) + 1
  const rowCat = (r: number) => (r < n ? 0 : k - Math.floor(r / n))
  const colItem = (c: number) => colCat(c) * n + (c % n)
  const rowItem = (r: number) => rowCat(r) * n + (r % n)
  const exists = (r: number, c: number) =>
    r >= 0 && c >= 0 && r < side && c < side && (r < n || rowCat(r) > colCat(c))
  const indexOf = (cell: Cell) => pairIndex(items, rowItem(cell.r), colItem(cell.c))
  const labelOf = (item: number) => puzzle.categories[Math.floor(item / n)]?.labels[item % n] ?? ''

  const gridRef = useRef<HTMLDivElement>(null)
  const strokeRef = useRef<Stroke | null>(null)
  /** What the stroke in progress would change: cell index to new mark. */
  const [preview, setPreview] = useState<Map<number, number> | null>(null)
  const [focus, setFocus] = useState<Cell | null>(null)
  // The focus cell is only marked while the keyboard is in use; a tap leaves no trace.
  const [keys, setKeys] = useState(false)

  /**
   * A tap cycles one cell: empty, cross, tick. A drag crosses out the empty
   * cells of a run and never touches a tick. The eraser clears either way.
   */
  function changesOf(stroke: Stroke): Map<number, number> {
    const changes = new Map<number, number>()
    for (const cell of stroke.cells) {
      const i = indexOf(cell)
      const mark = state.cells[i] ?? EMPTY
      const to =
        tool === 'erase' ? EMPTY : stroke.moved ? (mark === EMPTY ? CROSS : mark) : next(mark)
      if (to !== mark) changes.set(i, to)
    }
    return changes
  }

  function commit(changes: Map<number, number>) {
    if (changes.size === 0) return
    const cells = [...state.cells]
    for (const [i, mark] of changes) cells[i] = mark
    onChange({ cells, struck: state.struck })
  }

  function cellAt(clientX: number, clientY: number): Cell | null {
    const el = gridRef.current
    if (!el) return null
    const rect = el.getBoundingClientRect()
    const c = Math.floor(((clientX - rect.left) / rect.width) * side)
    const r = Math.floor(((clientY - rect.top) / rect.height) * side)
    return exists(r, c) ? { r, c } : null
  }

  function onPointerDown(e: PointerEvent) {
    if (readOnly) return
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const start = cellAt(e.clientX, e.clientY)
    if (!start) return
    e.preventDefault()
    try {
      gridRef.current?.setPointerCapture(e.pointerId)
    } catch {
      // Synthetic events have no active pointer; geometry-based tracking still works.
    }
    const stroke: Stroke = {
      pointerId: e.pointerId,
      start,
      axis: null,
      cells: [start],
      moved: false,
    }
    strokeRef.current = stroke
    setFocus(start)
    setKeys(false)
    setPreview(changesOf(stroke))
  }

  function onPointerMove(e: PointerEvent) {
    const stroke = strokeRef.current
    if (!stroke || stroke.pointerId !== e.pointerId) return
    const cell = cellAt(e.clientX, e.clientY)
    if (!cell) return
    const { start } = stroke
    if (cell.r === start.r && cell.c === start.c && !stroke.moved) return
    stroke.moved = true
    if (!stroke.axis)
      stroke.axis = Math.abs(cell.c - start.c) >= Math.abs(cell.r - start.r) ? 'row' : 'col'
    // The straight run from the start towards the pointer, as far as the grid goes.
    const cells: Cell[] = [start]
    const [dr, dc, steps] =
      stroke.axis === 'row'
        ? [0, Math.sign(cell.c - start.c), Math.abs(cell.c - start.c)]
        : [Math.sign(cell.r - start.r), 0, Math.abs(cell.r - start.r)]
    for (let s = 1; s <= steps; s++) {
      const r = start.r + dr * s
      const c = start.c + dc * s
      if (!exists(r, c)) break
      cells.push({ r, c })
    }
    stroke.cells = cells
    setPreview(changesOf(stroke))
  }

  function onPointerUp(e: PointerEvent) {
    const stroke = strokeRef.current
    if (!stroke || stroke.pointerId !== e.pointerId) return
    strokeRef.current = null
    setPreview(null)
    if (e.type !== 'pointercancel') commit(changesOf(stroke))
  }

  function onKeyDown(e: KeyboardEvent) {
    if (readOnly) return
    setKeys(true)
    if (focus === null) {
      if (!e.key.startsWith('Arrow')) return
      setFocus({ r: 0, c: 0 })
      e.preventDefault()
      return
    }
    const i = indexOf(focus)
    const mark = state.cells[i] ?? EMPTY
    if (e.key === ' ') {
      commit(new Map([[i, next(mark)]]))
    } else if (e.key === 'x' || e.key === 'X') {
      commit(new Map([[i, mark === CROSS ? EMPTY : CROSS]]))
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      commit(new Map([[i, EMPTY]]))
    } else if (e.key.startsWith('Arrow')) {
      const r = focus.r + (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0)
      const c = focus.c + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0)
      if (exists(r, c)) setFocus({ r, c })
    } else return
    e.preventDefault()
  }

  function strike(i: number) {
    if (readOnly) return
    const struck = puzzle.clues.map((_, j) => (j === i ? !state.struck[j] : !!state.struck[j]))
    onChange({ cells: state.cells, struck })
  }

  const cells = []
  for (let r = 0; r < side; r++) {
    for (let c = 0; c < side; c++) {
      if (!exists(r, c)) {
        cells.push(<div key={`${r}-${c}`} />)
        continue
      }
      const i = indexOf({ r, c })
      const mark = preview?.get(i) ?? state.cells[i] ?? EMPTY
      const classes = ['cell']
      if (mark === CROSS) classes.push('cross')
      if (mark === TICK) classes.push('tick')
      if (keys && !readOnly && focus?.r === r && focus.c === c) classes.push('focus')
      if (c % n === n - 1) classes.push('edge-r')
      if (r % n === n - 1) classes.push('edge-b')
      if (c === 0) classes.push('first-c')
      if (r === 0) classes.push('first-r')
      cells.push(
        <div
          key={`${r}-${c}`}
          class={classes.join(' ')}
          role="gridcell"
          aria-label={`${labelOf(rowItem(r))} and ${labelOf(colItem(c))}${mark === TICK ? ', tick' : mark === CROSS ? ', cross' : ''}`}
        >
          {mark === CROSS && (
            <svg aria-hidden="true" viewBox="0 0 16 16">
              <path d="M3 3.5l10 9.5M13 3L3.5 13" />
            </svg>
          )}
          {mark === TICK && (
            <svg aria-hidden="true" viewBox="0 0 16 16">
              <path d="M2.5 9c1.8 1.2 3 2.8 3.8 4.6C8 9 10.6 5 13.8 2.2" />
            </svg>
          )}
        </div>,
      )
    }
  }

  const lines = Array.from({ length: side }, (_, i) => i)
  return (
    <div class={`logical${k > 3 ? ' large' : ''}`} style={`--side: ${side}`}>
      <div class="clues" role="group" aria-label="Clues">
        <p class="intro">{puzzle.intro}</p>
        <ol>
          {puzzle.clues.map((text, i) => (
            <li key={i}>
              <button
                type="button"
                class={state.struck[i] ? 'struck' : ''}
                aria-pressed={!!state.struck[i]}
                onClick={() => strike(i)}
              >
                <span class="num">{i + 1}.</span>
                <span class="text">{text}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div class="sheet" tabIndex={readOnly ? undefined : 0} onKeyDown={onKeyDown}>
        <div class="corner" />
        <div class="col-labels" aria-hidden="true">
          {lines.map((c) => (
            <span key={c}>{labelOf(colItem(c))}</span>
          ))}
        </div>
        <div class="row-labels" aria-hidden="true">
          {lines.map((r) => (
            <span key={r}>{labelOf(rowItem(r))}</span>
          ))}
        </div>
        <div
          ref={gridRef}
          class="grid"
          role="grid"
          aria-label="Logical grid"
          aria-readonly={readOnly}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {cells}
        </div>
      </div>
    </div>
  )
}
