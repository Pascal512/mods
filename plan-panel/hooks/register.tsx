import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Activity, ListProps, PlanSnapshot, PlanSource } from '../types'
import {
  bar,
  findActivity,
  isPlan,
  parsePlan,
  percentage,
  shortName,
  truncate,
} from './plan'

const PANE = 'plan-panel'
const TITLE = 'Current plan'
const REFRESH_MS = 3000
const DEFAULT_FILES = ['PLAN_DEVELOPPEMENT.md', 'PLAN.md', 'plan.md', 'TODO.md', 'docs/PLAN.md']
/** A longer text (the whole content of a written file) does not point to one precise task. */
const MAX_HINT_LENGTH = 800
const HEADER_ROWS = 6
const WRITE_TOOLS = ['Write', 'Edit', 'MultiEdit'] as const

// Change the tag when the shape changes: the old value is then discarded.
const source = atom(
  { plugin: 'plan-panel', key: 'source' } as const,
  null as PlanSource | null,
  { shape: 'source-2' },
)
const snapshot = atom(
  { plugin: 'plan-panel', key: 'snapshot' } as const,
  null as PlanSnapshot | null,
  { shape: 'snapshot-4' },
)
const activity = atom(
  { plugin: 'plan-panel', key: 'activity' } as const,
  null as Activity | null,
  { shape: 'activity-1' },
)

async function readFile($: EngineInterface, path: string): Promise<string | null> {
  try {
    return await $.fs.read(path)
  } catch {
    return null
  }
}

async function computeSnapshot($: EngineInterface, current: PlanSource | null): Promise<PlanSnapshot | null> {
  if (!current) return null

  if (current.type === 'message') {
    return { phases: parsePlan(current.text), origin: "assistant's message" }
  }

  const text = await readFile($, current.path)
  if (text === null) {
    return { phases: [], origin: shortName(current.path), error: 'Unreadable file: ' + current.path }
  }
  const pinned = current.pinned ? ' (pinned)' : ''
  return { phases: parsePlan(text), origin: shortName(current.path) + pinned }
}

async function refresh($: EngineInterface) {
  const next = await computeSnapshot($, await read($, source))
  // Writes only when the content changes, so the panel redraws only when needed.
  await update($, snapshot, previous =>
    JSON.stringify(previous) === JSON.stringify(next) ? previous : next,
  )
}

/** Remembers the phase or task this text is about, so the loader spins on it. */
async function noteActivity($: EngineInterface, text: string): Promise<void> {
  const state = await read($, snapshot)
  if (!state || state.phases.length === 0) return
  const found = findActivity(state.phases, text)
  if (found) await update($, activity, () => found)
}

/** The short text fields of a tool call (command, path, description, replaced text). */
function callHints(e: object): string {
  return Object.entries(e)
    .filter(([key, v]) => key !== 'tool_use_id' && typeof v === 'string' && v.length <= MAX_HINT_LENGTH)
    .map(([, v]) => v as string)
    .join('\n')
}

async function isPinned($: EngineInterface): Promise<boolean> {
  const current = await read($, source)
  return current?.type === 'file' && current.pinned
}

async function findDefaultPlan($: EngineInterface): Promise<void> {
  if (await read($, source)) return
  for (const path of DEFAULT_FILES) {
    const text = await readFile($, path)
    if (text !== null && isPlan(text)) {
      await update($, source, () => ({ type: 'file', path, pinned: false }))
      return
    }
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'plan-panel',
      description: 'Current plan panel (/plan-panel [file.md | auto])',
    })
    $.clock.every(REFRESH_MS, () => refresh($))
    await update($, activity, () => null)

    return next(e)
  })

  on('command.run', { command: 'plan-panel' }, async ($, e) => {
    const argument = e.args.trim().replace(/^["']|["']$/g, '')

    if (argument !== '' && argument !== 'auto') {
      const text = await readFile($, argument)
      if (text === null) return { text: 'File not found or unreadable: ' + argument }
      await update($, source, () => ({ type: 'file', path: argument, pinned: true }))
    } else {
      if (argument === 'auto') {
        await update($, source, () => null)
      }
      await findDefaultPlan($)
    }

    await refresh($)
    await $.ui.open({ id: PANE, title: TITLE, focus: true })

    return { text: 'Plan panel opened.' }
  })

  // What Claude touches (tool called, user message) points to the current phase or task.
  on('tool.call', async ($, e, next) => {
    await noteActivity($, callHints(e))
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    await noteActivity($, e.text)
    return next(e)
  })

  // A .md file with checkboxes, written during the session, becomes the plan.
  for (const tool of WRITE_TOOLS) {
    on('tool.call', { tool }, async ($, e, next) => {
      const result = await next(e)
      const path = (e as unknown as { file_path?: string }).file_path

      if (path && /\.md$/i.test(path) && !(await isPinned($))) {
        const text = await readFile($, path)
        if (text !== null && isPlan(text)) {
          await update($, source, () => ({ type: 'file', path, pinned: false }))
          await refresh($)
        }
      }

      return result
    })
  }

  // A checkbox list in the assistant's reply becomes the plan.
  on('turn.complete', async ($, e, next) => {
    await update($, activity, () => null)
    const reply = (e as unknown as { answer?: string }).answer ?? ''
    if (isPlan(reply) && !(await isPinned($))) {
      await update($, source, () => ({ type: 'message', text: reply }))
      await refresh($)
    }

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Client } = $.ui.resolve(e)
    const state = await read($, snapshot)
    const current = await read($, activity)
    const width = Math.max(20, e.props?.bodyColumns ?? 40)
    const rows = Math.max(10, (e.props?.scroll?.bodyRows ?? e.viewport?.rows ?? 30) - HEADER_ROWS)

    if (!state) {
      return (
        <Box flexDirection="column">
          <Text bold>No plan detected</Text>
          <Text dimColor>Write a plan (.md file with checkboxes)</Text>
          <Text dimColor>or type /plan-panel path/to/plan.md</Text>
        </Box>
      )
    }
    if (state.error) return <Text color="red">{state.error}</Text>

    const done = state.phases.reduce((n, p) => n + p.done, 0)
    const total = state.phases.reduce((n, p) => n + p.total, 0)
    const data: ListProps = { phases: state.phases, activity: current, rows }

    return (
      <Box flexDirection="column">
        <Text dimColor>Source: {truncate(state.origin, width - 10)}</Text>
        <Text bold>Overall progress</Text>
        <Text color="green">
          {bar(done, total, Math.min(30, width - 12))} {percentage(done, total)}%
        </Text>
        <Text dimColor>
          {done} / {total} tasks
        </Text>
        <Text> </Text>
        <Client key="plan" module="./list.tsx" props={data} width="100%" height={rows} autoFocus />
      </Box>
    )
  })
}
