import type { ClientKeyEvent, ClientModule, ClientSurface } from 'claude-code'

import type { ListProps, Phase } from '../types'

/**
 * Interactive area of the panel: list of phases, tasks to do and finished tasks of the
 * selected phase.
 *
 * - up / down: move the `›` cursor in the active list (phases, to do or done);
 * - left / right: switch lists;
 * - Enter: shows the full text of the item under the cursor, in an area at the bottom;
 *   it closes as soon as the focus moves (or on a second Enter);
 * - a loader spins in front of the phase or task being worked on.
 *
 * Drawing module: it stays self-contained (no code imported from the hooks).
 */

type Section = 0 | 1 | 2 // phases, to do, done
type Pair = [number, number]

type State = {
  section: Section
  /** Title of the phase chosen by hand; null while the selection follows the current phase. */
  title: string | null
  /** Item under the cursor in the "to do" and "done" lists. */
  cursor: Pair
  /** First item shown in those two lists. */
  offset: Pair
  /** The full text area is open. */
  detail: boolean
  frame: number
}

const INITIAL_STATE: State = { section: 0, title: null, cursor: [0, 0], offset: [0, 0], detail: false, frame: 0 }
const FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
const LOADER_MS = 120
const FIXED_ROWS = 6 // three list headings, the blank line and the rule under the phases, the help line
const MIN_ROWS = 3
const DEFAULT_PAGE = 5
const HEADINGS = ['Phases', 'To do', 'Done'] as const

// Claude's bullets: not started, in progress, finished. The loader replaces the bullet of what is running.
const TODO_MARK = '☐'
const STARTED_MARK = '◼'
// No emoji selector (U+FE0F): the character stays one column wide and the bars stay aligned.
const DONE_MARK = '✔'

/** Latest data received, read by the key handler. */
let latest: ListProps | null = null

function truncate(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, Math.max(1, max - 1)) + '…'
}

function bar(done: number, total: number, width: number): string {
  const filled = total === 0 ? 0 : Math.round((done / total) * width)
  return '█'.repeat(filled) + '░'.repeat(width - filled)
}

/** Splits a text into lines of at most `width` characters, at spaces when possible. */
function wrap(text: string, width: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    let rest = word
    while (rest.length > width) {
      if (line !== '') {
        lines.push(line)
        line = ''
      }
      lines.push(rest.slice(0, width))
      rest = rest.slice(width)
    }
    if (line === '') line = rest
    else if (line.length + 1 + rest.length <= width) line += ' ' + rest
    else {
      lines.push(line)
      line = rest
    }
  }
  if (line !== '') lines.push(line)
  return lines
}

function currentPhaseIndex(phases: Phase[]): number {
  const i = phases.findIndex(p => p.done > 0 && p.done < p.total)
  if (i >= 0) return i
  const j = phases.findIndex(p => p.done < p.total)
  return j >= 0 ? j : 0
}

function selectionIndex(phases: Phase[], state: State): number {
  const chosen = state.title === null ? -1 : phases.findIndex(p => p.title === state.title)
  return chosen >= 0 ? chosen : currentPhaseIndex(phases)
}

/** Shares `total` rows between the lists, one at a time, never more than each one needs. */
function share(total: number, needs: number[]): number[] {
  const parts = needs.map(() => 0)
  let rest = total
  let moved = true
  while (rest > 0 && moved) {
    moved = false
    for (let i = 0; i < needs.length && rest > 0; i++) {
      if ((parts[i] ?? 0) < (needs[i] ?? 0)) {
        parts[i] = (parts[i] ?? 0) + 1
        rest -= 1
        moved = true
      }
    }
  }
  return parts
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max))
}

type Layout = {
  selection: number
  phase: Phase | undefined
  lists: [Phase[], string[], string[]]
  heights: number[]
  starts: number[]
  cursor: Pair
  /** Lines of the full text, empty when the area is closed. */
  detail: string[]
}

/** Full text of the item under the cursor of the active list. */
function detailText(phase: Phase | undefined, lists: Layout['lists'], state: State, cursor: Pair): string {
  if (state.section === 0) {
    if (!phase) return ''
    const days = phase.days ? ` (${phase.days})` : ''
    return `${phase.title}${days} — ${phase.done}/${phase.total} tasks`
  }
  return lists[state.section][cursor[state.section - 1] ?? 0] ?? ''
}

function layOut(props: ListProps, state: State, rows: number, width: number): Layout {
  const selection = selectionIndex(props.phases, state)
  const phase = props.phases[selection]
  const lists: Layout['lists'] = [props.phases, phase?.remaining ?? [], phase?.completed ?? []]
  const cursor: Pair = [
    clamp(state.cursor[0], 0, Math.max(0, lists[1].length - 1)),
    clamp(state.cursor[1], 0, Math.max(0, lists[2].length - 1)),
  ]

  const full = state.detail ? wrap(detailText(phase, lists, state, cursor), Math.max(10, width - 1)) : []
  const maxDetail = Math.max(2, Math.floor((rows - FIXED_ROWS) / 2))
  const detail =
    full.length > maxDetail ? [...full.slice(0, maxDetail - 1), truncate(full.slice(maxDetail - 1).join(' '), width - 1)] : full
  const reserved = detail.length > 0 ? 1 + detail.length : 0

  const budget = Math.max(MIN_ROWS, rows - FIXED_ROWS - reserved)
  const heights = share(budget, lists.map(l => l.length))

  const taskWindow = (k: 0 | 1): number => {
    const n = lists[k + 1].length
    const h = heights[k + 1] ?? 0
    let start = clamp(state.offset[k], 0, Math.max(0, n - h))
    if (h > 0 && cursor[k] < start) start = cursor[k]
    if (h > 0 && cursor[k] >= start + h) start = cursor[k] - h + 1
    return start
  }

  const phasesStart = clamp(selection - Math.floor(((heights[0] ?? 1) - 1) / 2), 0, Math.max(0, lists[0].length - (heights[0] ?? 0)))
  return { selection, phase, lists, heights, starts: [phasesStart, taskWindow(0), taskWindow(1)], cursor, detail }
}

function handleKey(surface: ClientSurface<State>, event: ClientKeyEvent): void {
  const data = latest
  if (!data || data.phases.length === 0) return
  const state = surface.state ?? INITIAL_STATE
  const key = event.key
  const width = Math.max(20, surface.columns || 50)
  const rows = surface.rows || data.rows

  if (key === 'return' || key === 'enter') {
    surface.setState({ ...state, detail: !state.detail })
    return
  }

  if (key === 'left' || key === 'right' || key === 'tab') {
    const step = key === 'left' || event.shift ? 2 : 1
    surface.setState({ ...state, section: ((state.section + step) % 3) as Section, detail: false })
    return
  }

  const layout = layOut(data, state, rows, width)
  const page = Math.max(1, layout.heights[state.section] ?? DEFAULT_PAGE)
  const moves: Record<string, number> = {
    up: -1,
    down: 1,
    pageup: -page,
    pagedown: page,
    home: -Infinity,
    end: Infinity,
  }
  const delta = moves[key]
  if (delta === undefined) return

  if (state.section === 0) {
    const selected = clamp(layout.selection + delta, 0, data.phases.length - 1)
    const title = data.phases[selected]?.title ?? null
    surface.setState({ ...state, title, cursor: [0, 0], offset: [0, 0], detail: false })
    return
  }

  const k = (state.section - 1) as 0 | 1
  const n = layout.lists[state.section].length
  const cursor: Pair = [layout.cursor[0], layout.cursor[1]]
  cursor[k] = clamp(layout.cursor[k] + delta, 0, Math.max(0, n - 1))
  const next: State = { ...state, cursor, detail: false }
  const offset: Pair = [layout.starts[1] ?? 0, layout.starts[2] ?? 0]
  offset[k] = layOut(data, next, rows, width).starts[state.section] ?? 0
  surface.setState({ ...next, offset })
}

const List: ClientModule<ListProps, State> = (props, surface) => {
  const { Box, Text } = surface.elements
  latest = props

  if (surface.state === undefined) {
    surface.onKey(event => handleKey(surface, event))
    surface.every(LOADER_MS, () => {
      const state = surface.state
      if (state && latest?.activity && !surface.isMotionReduced) {
        surface.setState({ ...state, frame: state.frame + 1 })
      }
    })
    surface.setState(INITIAL_STATE)
  }

  const state = surface.state ?? INITIAL_STATE
  const width = Math.max(20, surface.columns || 50)
  const layout = layOut(props, state, surface.rows || props.rows, width)
  const loader = surface.isMotionReduced ? '…' : (FRAMES[state.frame % FRAMES.length] ?? '⠋')
  const activity = props.activity

  if (props.phases.length === 0) return <Text dimColor>No phase in this plan.</Text>

  const rule = '─'.repeat(Math.max(10, width - 1))
  const countWidth = Math.max(...props.phases.map(p => `${p.done}/${p.total}`.length))

  const heading = (section: Section, detail: string) => {
    const [n, start, height] = [layout.lists[section].length, layout.starts[section] ?? 0, layout.heights[section] ?? 0]
    const range = n > height && height > 0 ? ` · ${start + 1}–${start + height}/${n}` : n > 0 ? ` · ${n}` : ''
    const active = state.section === section
    return (
      <Text bold={active} color={active ? 'cyan' : undefined} dimColor={!active}>
        {truncate(`${active ? '▸' : ' '} ${HEADINGS[section]}${detail}${range}`, width - 1)}
      </Text>
    )
  }

  const visible = (section: Section) =>
    layout.lists[section].slice(layout.starts[section], (layout.starts[section] ?? 0) + (layout.heights[section] ?? 0))
  const phaseName = layout.phase ? truncate(layout.phase.title, Math.max(8, width - 24)) : ''

  // `›` cursor of a task list: only when that list is the active one.
  const pointer = (section: 1 | 2, i: number) =>
    state.section === section && (layout.starts[section] ?? 0) + i === layout.cursor[section - 1] ? '›' : ' '

  return (
    <Box flexDirection="column">
      {heading(0, '')}
      {(visible(0) as Phase[]).map(p => {
        const chosen = p === layout.phase
        const finished = p.done === p.total
        const running = activity?.phase === p.title
        const started = p.done > 0 && !finished
        const mark = running ? loader : finished ? DONE_MARK : started ? STARTED_MARK : TODO_MARK
        const count = `${p.done}/${p.total}`.padEnd(countWidth)
        const line = `${chosen ? '›' : ' '} ${mark} ${bar(p.done, p.total, 6)} ${count} ${p.title}`
        return (
          <Text
            bold={chosen}
            color={running ? 'yellow' : finished ? 'green' : started ? 'cyan' : undefined}
            dimColor={!chosen && !finished && !running && !started}
          >
            {truncate(line, width - 1)}
          </Text>
        )
      })}
      <Text> </Text>
      <Text dimColor>{rule}</Text>
      {heading(1, phaseName ? ` — ${phaseName}` : '')}
      {(visible(1) as string[]).map((t, i) => {
        const running = activity?.task === t && activity.phase === layout.phase?.title
        const line = `${pointer(1, i)} ${running ? loader : TODO_MARK} ${t}`
        return (
          <Text bold={pointer(1, i) === '›'} color={running ? 'yellow' : undefined}>
            {truncate(line, width - 1)}
          </Text>
        )
      })}
      {heading(2, phaseName ? ` — ${phaseName}` : '')}
      {(visible(2) as string[]).map((t, i) => (
        <Text bold={pointer(2, i) === '›'} color="green">
          {truncate(`${pointer(2, i)} ${DONE_MARK} ${t}`, width - 1)}
        </Text>
      ))}
      {layout.detail.length > 0 && <Text dimColor>{rule}</Text>}
      {layout.detail.map(line => (
        <Text bold>{line}</Text>
      ))}
      <Text dimColor>{truncate('↑↓ browse · ←→ switch list · Enter full text', width - 1)}</Text>
    </Box>
  )
}

export default List
