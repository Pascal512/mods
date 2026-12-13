import { expect, test } from 'claude-code/testing'

const REPLY = 'Here is the summary.\n\n**🟡 À vous**\n1. Run `php artisan migrate`.\n2. Confirm the role.'

const message = (text: string) =>
  ({ plugin: 'needs-your-input', surface: 'terminal', component: 'AssistantMessage', props: { text, isFirstOfReply: true } }) as const

test('the "À vous" section is yellow and code keeps its colour', async $ => {
  const ui = await $.ui.mount(message(REPLY))
  const texts = await ui.findAll({ type: 'Text' })
  const colors = texts.map(t => (t.props as { color?: string }).color)

  expect(colors.includes('#FFD700')).toBe(true)
  expect(colors.includes('permission')).toBe(true)
  await ui.unmount()
})

test('a reply without the marker is left to the engine', async ($, on) => {
  const seen: string[] = []
  on('ui.render', { component: 'AssistantMessage' }, (_, e) => {
    seen.push(e.props.text)

    return { type: 'Text', props: {}, children: [e.props.text] }
  })
  const ui = await $.ui.mount(message('Nothing to report.'))

  expect(seen).toEqual(['Nothing to report.'])
  await ui.unmount()
})

test('the English "Your turn" marker is highlighted too', async $ => {
  const ui = await $.ui.mount(message('Done.\n\n**🟡 Your turn**\n1. Confirm the role.'))
  const texts = await ui.findAll({ type: 'Text' })
  const colors = texts.map(t => (t.props as { color?: string }).color)

  expect(colors.includes('#FFD700')).toBe(true)
  await ui.unmount()
})
