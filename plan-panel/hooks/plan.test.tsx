import { expect, test } from 'claude-code/testing'

const PLAN = [
  '# Plan',
  '## Phase 0. Scoping (J1 to J2)',
  '- [x] Specifications',
  '- [x] Presentation',
  '## Phase 1. Setup (J1 to J2)',
  '- [x] Folders',
  '- [ ] (M) Frontend tests',
  '- [ ] Git',
  '## Out of scope (postponed)',
  '- Offline mode',
].join('\n')

const NO_TASK = '# Notes\nNothing to tick here.'

const PANE = {
  plugin: 'plan-panel',
  component: 'Pane',
  requestId: 'plan-panel',
  props: {
    title: 'Plan',
    isFocused: false,
    bodyColumns: 50,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

function engine(on: any, content: string | Error) {
  on('command.register', () => ({ value: { command: 'plan-panel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', () => ({ text: '' }))
  on('clock.every', () => ({ value: {} }))
  on('prompt.submit', () => ({ text: '' }))
  on('fs.read', () => {
    if (content instanceof Error) throw content
    return { value: content }
  })
  on('fs.stat', () => {
    if (content instanceof Error) throw content
    return { value: { size: 1, version: 1 } }
  })
}

async function mount($: any) {
  return $.ui.mount({ ...PANE, surface: 'terminal' })
}

test('with no plan detected, the panel explains how to load one', async ($, on) => {
  engine(on, new Error('ENOENT'))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await mount($)
  expect(await ui.find({ type: 'Text', text: /No plan/ })).toBeTruthy()
  await ui.unmount()
})

test('/plan-panel with a path loads that file and shows the progress', async ($, on) => {
  engine(on, PLAN)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await $.command.run({ command: 'plan-panel', args: '/project/plan.md' })

  const ui = await mount($)
  expect(await ui.find({ type: 'Text', text: /3 \/ 5 tasks/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Frontend tests/, in: 'plan' })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Offline mode/, in: 'plan' })).toBeFalsy()
  await ui.unmount()
})

test('/plan-panel with an unreadable file says so', async ($, on) => {
  engine(on, new Error('ENOENT'))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const answer = await $.command.run({ command: 'plan-panel', args: '/missing.md' })

  expect(answer.text).toMatch(/unreadable|not found/i)
})

test('a .md file written during the session becomes the current plan', async ($, on) => {
  engine(on, PLAN)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await $.tool.call({ tool: 'Write', file_path: '/project/PLAN.md', content: PLAN })

  const ui = await mount($)
  expect(await ui.find({ type: 'Text', text: /3 \/ 5 tasks/ })).toBeTruthy()
  await ui.unmount()
})

test('a .md file without checkboxes is ignored', async ($, on) => {
  engine(on, NO_TASK)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await $.tool.call({ tool: 'Write', file_path: '/project/notes.md', content: NO_TASK })

  const ui = await mount($)
  expect(await ui.find({ type: 'Text', text: /No plan/ })).toBeTruthy()
  await ui.unmount()
})

test("a task list in the assistant's reply becomes the current plan", async ($, on) => {
  engine(on, new Error('ENOENT'))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await $.turn.complete({
    answer: '## Steps\n- [x] Write the tests\n- [ ] Write the code\n- [ ] Check',
  })

  const ui = await mount($)
  expect(await ui.find({ type: 'Text', text: /1 \/ 3 tasks/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Write the code/, in: 'plan' })).toBeTruthy()
  await ui.unmount()
})

test('a pinned plan is not replaced by another one detected later', async ($, on) => {
  engine(on, PLAN)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'plan-panel', args: '/project/plan.md' })

  await $.turn.complete({ answer: '## Other\n- [ ] A\n- [ ] B\n- [ ] C' })

  const ui = await mount($)
  expect(await ui.find({ type: 'Text', text: /3 \/ 5 tasks/ })).toBeTruthy()
  await ui.unmount()
})

test('/plan-panel auto removes the pin', async ($, on) => {
  engine(on, PLAN)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'plan-panel', args: '/project/plan.md' })
  await $.command.run({ command: 'plan-panel', args: 'auto' })

  await $.turn.complete({ answer: '## Other\n- [ ] A\n- [ ] B\n- [ ] C' })

  const ui = await mount($)
  expect(await ui.find({ type: 'Text', text: /0 \/ 3 tasks/ })).toBeTruthy()
  await ui.unmount()
})

// --- Navigation, lists and loader --------------------------------------------------------

const LONG_PLAN = [
  '# Plan',
  '## Phase 0. Scoping (J1)',
  '- [x] Specifications approved',
  '- [x] Project presentation',
  '## Phase 1. Technical setup',
  '- [x] Project folders',
  '- [ ] (M) Frontend tests with Vitest',
  '- [ ] Put the code under git version control',
  '## Phase 2. Account foundation',
  '- [ ] Active Directory sign-in',
  '- [ ] User management',
].join('\n')

async function open($: any, on: any, plan: string = LONG_PLAN, size = { columns: 60, rows: 20 }) {
  engine(on, plan)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'plan-panel', args: '/project/plan.md' })
  const ui = await mount($)
  await ui.resize({ ...size, in: 'plan' })
  return ui
}

const line = (re: RegExp) => ({ type: 'Text', text: re, in: 'plan' }) as const

test('the current phase is selected at first and its remaining tasks are listed', async ($, on) => {
  const ui = await open($, on)

  expect(await ui.find(line(/›.*Phase 1\./))).toBeTruthy()
  expect(await ui.find(line(/☐ .*Frontend tests/))).toBeTruthy()
  expect(await ui.find(line(/Active Directory sign-in/))).toBeFalsy()
  await ui.unmount()
})

test('up and down arrows move the selection and change the task list', async ($, on) => {
  const ui = await open($, on)

  await ui.key({ key: 'down', in: 'plan' })

  expect(await ui.find(line(/›.*Phase 2\./))).toBeTruthy()
  expect(await ui.find(line(/Active Directory sign-in/))).toBeTruthy()
  expect(await ui.find(line(/Frontend tests/))).toBeFalsy()

  await ui.key({ key: 'up', in: 'plan' })
  await ui.key({ key: 'up', in: 'plan' })

  expect(await ui.find(line(/›.*Phase 0\./))).toBeTruthy()
  expect(await ui.find(line(/Frontend tests/))).toBeFalsy()
  await ui.unmount()
})

test('the selection stays within the phase list', async ($, on) => {
  const ui = await open($, on)

  for (let i = 0; i < 10; i++) await ui.key({ key: 'down', in: 'plan' })
  expect(await ui.find(line(/›.*Phase 2\./))).toBeTruthy()

  for (let i = 0; i < 10; i++) await ui.key({ key: 'up', in: 'plan' })
  expect(await ui.find(line(/›.*Phase 0\./))).toBeTruthy()
  await ui.unmount()
})

test('finished tasks of the selected phase are ticked', async ($, on) => {
  const ui = await open($, on)

  expect(await ui.find(line(/✔ Project folders/))).toBeTruthy()
  expect(await ui.find(line(/✔ Specifications/))).toBeFalsy()

  await ui.key({ key: 'up', in: 'plan' })

  expect(await ui.find(line(/✔ Specifications approved/))).toBeTruthy()
  expect(await ui.find(line(/✔ Project presentation/))).toBeTruthy()
  await ui.unmount()
})

test('a long list of finished tasks scrolls without overflowing the other parts', async ($, on) => {
  const finishedCount = 30
  const plan = [
    '## Phase A',
    ...Array.from({ length: finishedCount }, (_, i) => `- [x] Finished number ${String(i + 1).padStart(2, '0')}`),
    '- [ ] Still to do',
  ].join('\n')
  const ui = await open($, on, plan, { columns: 60, rows: 14 })

  const visible = async () => (await ui.findAll({ ...line(/✔/) })).map((e: any) => e.text as string)

  const before = await visible()
  expect(before.length).toBeGreaterThan(0)
  expect(before.length).toBeLessThan(finishedCount)
  expect(before[0]).toContain('number 01')
  expect(await ui.find(line(/Still to do/))).toBeTruthy()

  await ui.key({ key: 'right', in: 'plan' }) // "To do" list
  await ui.key({ key: 'right', in: 'plan' }) // "Done" list
  const presses = 15
  for (let i = 0; i < presses; i++) await ui.key({ key: 'down', in: 'plan' })

  const after = await visible()
  expect(after.length).toBe(before.length)
  // The cursor (15th press) stays visible: the window only scrolls to follow it.
  expect(after[0]).toContain(`number ${String(presses - before.length + 2).padStart(2, '0')}`)
  expect(after.some(l => l.startsWith('› ') && l.includes(`number ${String(presses + 1).padStart(2, '0')}`))).toBe(true)
  expect(await ui.find(line(/Still to do/))).toBeTruthy()
  await ui.unmount()
})

test('a long list of phases scrolls and keeps the selected phase visible', async ($, on) => {
  const plan = Array.from({ length: 12 }, (_, i) => `## Phase ${i}\n- [ ] Item ${i}\n- [ ] Other ${i}`).join('\n')
  const ui = await open($, on, plan, { columns: 60, rows: 14 })

  for (let i = 0; i < 9; i++) await ui.key({ key: 'down', in: 'plan' })

  expect(await ui.find(line(/›.*Phase 9/))).toBeTruthy()
  expect(await ui.find(line(/Phase 0\b/))).toBeFalsy()
  await ui.unmount()
})

test('a tool that touches a task of the plan spins a loader in front of it and its phase', async ($, on) => {
  const ui = await open($, on)

  await $.tool.call({ tool: 'Bash', command: 'npm install vitest --save-dev # frontend tests with Vitest' })

  expect(await ui.find(line(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] .*Frontend tests/))).toBeTruthy()
  expect(await ui.find(line(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏].*Phase 1\./))).toBeTruthy()
  expect(await ui.find(line(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] .*under git/))).toBeFalsy()
  await ui.unmount()
})

test('the loader is animated', async ($, on) => {
  const ui = await open($, on)
  await $.tool.call({ tool: 'Bash', command: 'vitest frontend tests with Vitest' })

  const frame = async () => ((await ui.find(line(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] .*Frontend tests/))) as any)?.text as string
  const first = await frame()
  await ui.advance(250)

  expect(await frame()).not.toBe(first)
  await ui.unmount()
})

test('the loader disappears at the end of the turn', async ($, on) => {
  const ui = await open($, on)
  await $.tool.call({ tool: 'Bash', command: 'vitest frontend tests with Vitest' })

  await $.turn.complete({ answer: 'Done.' })

  expect(await ui.find(line(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/))).toBeFalsy()
  await ui.unmount()
})

test('a user message aimed at a phase spins the loader on that phase', async ($, on) => {
  const ui = await open($, on)

  await $.prompt.submit({ text: 'Carry on with phase 2 now' })

  expect(await ui.find(line(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏].*Phase 2\./))).toBeTruthy()
  expect(await ui.find(line(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏].*Phase 1\./))).toBeFalsy()
  await ui.unmount()
})

test('a tool unrelated to the plan starts no loader', async ($, on) => {
  const ui = await open($, on)

  await $.tool.call({ tool: 'Bash', command: 'ls -la' })

  expect(await ui.find(line(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/))).toBeFalsy()
  await ui.unmount()
})

test('the heading of the active list is highlighted and changes with left and right arrows', async ($, on) => {
  const ui = await open($, on)

  expect(await ui.find(line(/▸ Phases/))).toBeTruthy()
  await ui.key({ key: 'right', in: 'plan' })
  expect(await ui.find(line(/▸ To do/))).toBeTruthy()
  await ui.key({ key: 'right', in: 'plan' })
  expect(await ui.find(line(/▸ Done/))).toBeTruthy()
  await ui.key({ key: 'left', in: 'plan' })
  expect(await ui.find(line(/▸ To do/))).toBeTruthy()
  await ui.unmount()
})

test('a blank line and a rule separate the phase list from the task list', async ($, on) => {
  const ui = await open($, on)

  const lines = (await ui.findAll({ type: 'Text', in: 'plan' })).map((e: any) => String(e.text ?? ''))
  const lastPhase = lines.findIndex(l => /Phase 2\./.test(l))
  const rule = lines.findIndex(l => /^─{10,}$/.test(l))
  const heading = lines.findIndex(l => /To do/.test(l))

  expect(lastPhase).toBeGreaterThanOrEqual(0)
  expect(lines[lastPhase + 1]?.trim()).toBe('')
  expect(rule).toBe(lastPhase + 2)
  expect(heading).toBe(rule + 1)
  await ui.unmount()
})

test("bullets are Claude's: not started, in progress (phase begun), finished", async ($, on) => {
  const ui = await open($, on)

  expect(await ui.find(line(/✔ .*Phase 0\./))).toBeTruthy() // finished
  expect(await ui.find(line(/◼ .*Phase 1\./))).toBeTruthy() // begun
  expect(await ui.find(line(/☐ .*Phase 2\./))).toBeTruthy() // not started
  expect(await ui.find(line(/☐ Put the code/))).toBeTruthy()
  await ui.unmount()
})

test('progress bars of all phases are aligned, whatever the bullet', async ($, on) => {
  const ui = await open($, on)

  const lines = (await ui.findAll({ type: 'Text', in: 'plan' })).map((e: any) => String(e.text ?? ''))
  const phases = lines.filter(l => /Phase \d\./.test(l) && /[█░]/.test(l))
  const columns = phases.map(l => l.search(/[█░]/))

  expect(phases.length).toBe(3)
  expect(new Set(columns).size).toBe(1)
  expect(phases.some(l => l.includes('✔'))).toBe(true)
  expect(phases.some(l => l.includes('◼'))).toBe(true)
  expect(phases.some(l => l.includes('☐'))).toBe(true)
  for (const l of phases) expect(l).not.toContain('️')
  await ui.unmount()
})

// --- Name alignment, cursor in the tasks, full text -------------------------------------

test('phase names all start in the same column, even with counters of different widths', async ($, on) => {
  const plan = [
    '## Alpha',
    ...Array.from({ length: 10 }, (_, i) => `- [x] Finished ${i}`),
    '- [ ] Left one',
    '- [ ] Left two',
    '## Beta',
    '- [ ] One',
    '- [ ] Two',
    '## Gamma',
    '- [x] Only',
  ].join('\n')
  const ui = await open($, on, plan, { columns: 60, rows: 24 })

  const lines = (await ui.findAll({ type: 'Text', in: 'plan' })).map((e: any) => String(e.text ?? ''))
  const phases = lines.filter(l => /[█░]/.test(l))
  const columns = phases.map(l => l.search(/Alpha|Beta|Gamma/))

  expect(phases.length).toBe(3)
  expect(columns.every(c => c > 0)).toBe(true)
  expect(new Set(columns).size).toBe(1)
  await ui.unmount()
})

test('a cursor moves through the list of tasks to do', async ($, on) => {
  const ui = await open($, on)

  await ui.key({ key: 'right', in: 'plan' })
  expect(await ui.find(line(/› ☐ Frontend tests/))).toBeTruthy()

  await ui.key({ key: 'down', in: 'plan' })
  expect(await ui.find(line(/› ☐ Put the code/))).toBeTruthy()
  expect(await ui.find(line(/› ☐ Frontend tests/))).toBeFalsy()
  expect(await ui.find(line(/^ {2}☐ Frontend tests/))).toBeTruthy()
  await ui.unmount()
})

test('the cursor of the finished task list moves too', async ($, on) => {
  const ui = await open($, on)
  await ui.key({ key: 'up', in: 'plan' }) // Phase 0: two finished tasks
  await ui.key({ key: 'right', in: 'plan' })
  await ui.key({ key: 'right', in: 'plan' })

  expect(await ui.find(line(/› ✔ Specifications approved/))).toBeTruthy()
  await ui.key({ key: 'down', in: 'plan' })
  expect(await ui.find(line(/› ✔ Project presentation/))).toBeTruthy()
  await ui.unmount()
})

const LONG_TASK = 'A task with a very long label that goes far beyond the available width of the whole panel'
const WRAPPING_PLAN = ['## Long phase', `- [ ] ${LONG_TASK}`, '- [ ] Short', '- [x] Finished'].join('\n')

const rules = async (ui: any) =>
  (await ui.findAll({ type: 'Text', in: 'plan' })).filter((e: any) => /^─{10,}$/.test(String(e.text ?? ''))).length

test('Enter on a task shows its full text in an area set off by a rule', async ($, on) => {
  const ui = await open($, on, WRAPPING_PLAN, { columns: 40, rows: 24 })
  await ui.key({ key: 'right', in: 'plan' })

  expect(await ui.find(line(/whole panel/))).toBeFalsy() // truncated in the list
  expect(await rules(ui)).toBe(1)

  await ui.key({ key: 'return', in: 'plan' })

  expect(await ui.find(line(/whole panel/))).toBeTruthy()
  expect(await ui.find(line(/^A task with a very long/))).toBeTruthy()
  expect(await rules(ui)).toBe(2)
  await ui.unmount()
})

test('Enter on a phase shows its full title and progress', async ($, on) => {
  const plan = ['## Phase with an exceptionally long title for the narrow panel', '- [x] A', '- [ ] B', '- [ ] C'].join('\n')
  const ui = await open($, on, plan, { columns: 30, rows: 24 })

  expect(await ui.find(line(/1\/3 tasks/))).toBeFalsy()
  await ui.key({ key: 'return', in: 'plan' })

  expect(await ui.find(line(/^Phase with an exceptionally$/))).toBeTruthy() // full title, wrapped
  expect(await ui.find(line(/^long title for the narrow$/))).toBeTruthy()
  expect(await ui.find(line(/^panel — 1\/3 tasks$/))).toBeTruthy() // progress
  expect(await rules(ui)).toBe(2)
  await ui.unmount()
})

test('the full text area closes when the focus moves', async ($, on) => {
  const ui = await open($, on, WRAPPING_PLAN, { columns: 40, rows: 24 })
  await ui.key({ key: 'right', in: 'plan' })

  for (const key of ['down', 'up', 'left', 'right']) {
    await ui.key({ key: 'return', in: 'plan' })
    expect(await rules(ui)).toBe(2)

    await ui.key({ key, in: 'plan' })

    expect(await rules(ui)).toBe(1)
  }
  await ui.unmount()
})

test('a second Enter closes the full text area', async ($, on) => {
  const ui = await open($, on, WRAPPING_PLAN, { columns: 40, rows: 24 })
  await ui.key({ key: 'return', in: 'plan' })
  expect(await rules(ui)).toBe(2)

  await ui.key({ key: 'return', in: 'plan' })

  expect(await rules(ui)).toBe(1)
  await ui.unmount()
})

test('the full text area does not push the lists out', async ($, on) => {
  const ui = await open($, on, WRAPPING_PLAN, { columns: 40, rows: 16 })
  await ui.key({ key: 'right', in: 'plan' })
  await ui.key({ key: 'return', in: 'plan' })

  expect(await ui.find(line(/▸ To do/))).toBeTruthy()
  expect(await ui.find(line(/Short/))).toBeTruthy()
  expect(await ui.find(line(/Done/))).toBeTruthy()
  await ui.unmount()
})
