import { expect, test } from 'claude-code/testing'

const PLAN = [
  '# Plan',
  '## Phase 0. Cadrage (J1 à J2)',
  '- [x] Cahier des charges',
  '- [x] Présentation',
  '## Phase 1. Mise en place (J1 à J2)',
  '- [x] Dossiers',
  '- [ ] (M) Tests frontend',
  '- [ ] Git',
  '## Hors périmètre (reporté)',
  '- Mode hors ligne',
].join('\n')

const SANS_TACHE = '# Notes\nRien à cocher ici.'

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

function moteur(on: any, contenu: string | Error) {
  on('command.register', () => ({ value: { command: 'plan-panel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', () => ({ text: '' }))
  on('clock.every', () => ({ value: {} }))
  on('fs.read', () => {
    if (contenu instanceof Error) throw contenu
    return { value: contenu }
  })
  on('fs.stat', () => {
    if (contenu instanceof Error) throw contenu
    return { value: { size: 1, version: 1 } }
  })
}

async function afficher($: any) {
  return $.ui.mount({ ...PANE, surface: 'terminal' })
}

test('sans plan détecté, le panneau explique comment en charger un', async ($, on) => {
  moteur(on, new Error('ENOENT'))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await afficher($)
  expect(await ui.find({ type: 'Text', text: /Aucun plan/ })).toBeTruthy()
  await ui.unmount()
})

test('/plan-panel avec un chemin charge ce fichier et affiche l’avancement', async ($, on) => {
  moteur(on, PLAN)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await $.command.run({ command: 'plan-panel', args: '/projet/plan.md' })

  const ui = await afficher($)
  expect(await ui.find({ type: 'Text', text: /3 \/ 5 tâches/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Tests frontend/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Mode hors ligne/ })).toBeFalsy()
  await ui.unmount()
})

test('/plan-panel avec un fichier illisible le signale', async ($, on) => {
  moteur(on, new Error('ENOENT'))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const retour = await $.command.run({ command: 'plan-panel', args: '/absent.md' })

  expect(retour.text).toMatch(/illisible|introuvable/i)
})

test('un fichier .md écrit pendant la session devient le plan courant', async ($, on) => {
  moteur(on, PLAN)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await $.tool.call({ tool: 'Write', file_path: '/projet/PLAN.md', content: PLAN })

  const ui = await afficher($)
  expect(await ui.find({ type: 'Text', text: /3 \/ 5 tâches/ })).toBeTruthy()
  await ui.unmount()
})

test('un fichier .md sans cases à cocher est ignoré', async ($, on) => {
  moteur(on, SANS_TACHE)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await $.tool.call({ tool: 'Write', file_path: '/projet/notes.md', content: SANS_TACHE })

  const ui = await afficher($)
  expect(await ui.find({ type: 'Text', text: /Aucun plan/ })).toBeTruthy()
  await ui.unmount()
})

test('une liste de tâches dans la réponse de l’assistant devient le plan courant', async ($, on) => {
  moteur(on, new Error('ENOENT'))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await $.turn.complete({
    answer: '## Étapes\n- [x] Écrire les tests\n- [ ] Écrire le code\n- [ ] Vérifier',
  })

  const ui = await afficher($)
  expect(await ui.find({ type: 'Text', text: /1 \/ 3 tâches/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Écrire le code/ })).toBeTruthy()
  await ui.unmount()
})

test('un plan épinglé n’est pas remplacé par un autre détecté ensuite', async ($, on) => {
  moteur(on, PLAN)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'plan-panel', args: '/projet/plan.md' })

  await $.turn.complete({ answer: '## Autre\n- [ ] A\n- [ ] B\n- [ ] C' })

  const ui = await afficher($)
  expect(await ui.find({ type: 'Text', text: /3 \/ 5 tâches/ })).toBeTruthy()
  await ui.unmount()
})

test('/plan-panel auto retire l’épingle', async ($, on) => {
  moteur(on, PLAN)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'plan-panel', args: '/projet/plan.md' })
  await $.command.run({ command: 'plan-panel', args: 'auto' })

  await $.turn.complete({ answer: '## Autre\n- [ ] A\n- [ ] B\n- [ ] C' })

  const ui = await afficher($)
  expect(await ui.find({ type: 'Text', text: /0 \/ 3 tâches/ })).toBeTruthy()
  await ui.unmount()
})
