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
  on('prompt.submit', () => ({ text: '' }))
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
  expect(await ui.find({ type: 'Text', text: /Tests frontend/, in: 'plan' })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Mode hors ligne/, in: 'plan' })).toBeFalsy()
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
  expect(await ui.find({ type: 'Text', text: /Écrire le code/, in: 'plan' })).toBeTruthy()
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

// --- Navigation, listes et loader --------------------------------------------------------

const PLAN_LONG = [
  '# Plan',
  '## Phase 0. Cadrage (J1)',
  '- [x] Cahier des charges validé',
  '- [x] Présentation du projet',
  '## Phase 1. Mise en place technique',
  '- [x] Dossiers du projet',
  '- [ ] (M) Tests frontend avec Vitest',
  '- [ ] Mise sous contrôle de version git',
  '## Phase 2. Socle des comptes',
  '- [ ] Connexion Active Directory',
  '- [ ] Gestion des utilisateurs',
].join('\n')

async function ouvrir($: any, on: any, plan: string = PLAN_LONG, taille = { columns: 60, rows: 20 }) {
  moteur(on, plan)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'plan-panel', args: '/projet/plan.md' })
  const ui = await afficher($)
  await ui.resize({ ...taille, in: 'plan' })
  return ui
}

const texte = (re: RegExp) => ({ type: 'Text', text: re, in: 'plan' }) as const

test('la phase en cours est sélectionnée au départ et ses tâches restantes sont listées', async ($, on) => {
  const ui = await ouvrir($, on)

  expect(await ui.find(texte(/›.*Phase 1\./))).toBeTruthy()
  expect(await ui.find(texte(/☐ .*Tests frontend/))).toBeTruthy()
  expect(await ui.find(texte(/Connexion Active Directory/))).toBeFalsy()
  await ui.unmount()
})

test('les flèches haut et bas déplacent la sélection et changent la liste des tâches', async ($, on) => {
  const ui = await ouvrir($, on)

  await ui.key({ key: 'down', in: 'plan' })

  expect(await ui.find(texte(/›.*Phase 2\./))).toBeTruthy()
  expect(await ui.find(texte(/Connexion Active Directory/))).toBeTruthy()
  expect(await ui.find(texte(/Tests frontend/))).toBeFalsy()

  await ui.key({ key: 'up', in: 'plan' })
  await ui.key({ key: 'up', in: 'plan' })

  expect(await ui.find(texte(/›.*Phase 0\./))).toBeTruthy()
  expect(await ui.find(texte(/Tests frontend/))).toBeFalsy()
  await ui.unmount()
})

test('la sélection reste dans les limites de la liste des phases', async ($, on) => {
  const ui = await ouvrir($, on)

  for (let i = 0; i < 10; i++) await ui.key({ key: 'down', in: 'plan' })
  expect(await ui.find(texte(/›.*Phase 2\./))).toBeTruthy()

  for (let i = 0; i < 10; i++) await ui.key({ key: 'up', in: 'plan' })
  expect(await ui.find(texte(/›.*Phase 0\./))).toBeTruthy()
  await ui.unmount()
})

test('les tâches terminées de la phase sélectionnée ont un rond coché', async ($, on) => {
  const ui = await ouvrir($, on)

  expect(await ui.find(texte(/✔ Dossiers du projet/))).toBeTruthy()
  expect(await ui.find(texte(/✔ Cahier des charges/))).toBeFalsy()

  await ui.key({ key: 'up', in: 'plan' })

  expect(await ui.find(texte(/✔ Cahier des charges validé/))).toBeTruthy()
  expect(await ui.find(texte(/✔ Présentation du projet/))).toBeTruthy()
  await ui.unmount()
})

test('une longue liste de tâches terminées défile sans déborder sur les autres parties', async ($, on) => {
  const nombreTerminees = 30
  const plan = [
    '## Phase A',
    ...Array.from({ length: nombreTerminees }, (_, i) => `- [x] Terminée numéro ${String(i + 1).padStart(2, '0')}`),
    '- [ ] Reste à faire',
  ].join('\n')
  const ui = await ouvrir($, on, plan, { columns: 60, rows: 14 })

  const visibles = async () => (await ui.findAll({ ...texte(/✔/) })).map((e: any) => e.text as string)

  const avant = await visibles()
  expect(avant.length).toBeGreaterThan(0)
  expect(avant.length).toBeLessThan(nombreTerminees)
  expect(avant[0]).toContain('numéro 01')
  expect(await ui.find(texte(/Reste à faire/))).toBeTruthy()

  await ui.key({ key: 'right', in: 'plan' }) // liste « À faire »
  await ui.key({ key: 'right', in: 'plan' }) // liste « Terminées »
  const descentes = 15
  for (let i = 0; i < descentes; i++) await ui.key({ key: 'down', in: 'plan' })

  const apres = await visibles()
  expect(apres.length).toBe(avant.length)
  // Le curseur (15e descente) reste visible : la fenêtre ne défile que pour le suivre.
  expect(apres[0]).toContain(`numéro ${String(descentes - avant.length + 2).padStart(2, '0')}`)
  expect(apres.some(l => l.startsWith('› ') && l.includes(`numéro ${String(descentes + 1).padStart(2, '0')}`))).toBe(true)
  expect(await ui.find(texte(/Reste à faire/))).toBeTruthy()
  await ui.unmount()
})

test('une longue liste de phases défile et garde la phase sélectionnée visible', async ($, on) => {
  const plan = Array.from({ length: 12 }, (_, i) => `## Phase ${i}\n- [ ] Tâche ${i}\n- [ ] Autre ${i}`).join('\n')
  const ui = await ouvrir($, on, plan, { columns: 60, rows: 14 })

  for (let i = 0; i < 9; i++) await ui.key({ key: 'down', in: 'plan' })

  expect(await ui.find(texte(/›.*Phase 9/))).toBeTruthy()
  expect(await ui.find(texte(/Phase 0\b/))).toBeFalsy()
  await ui.unmount()
})

test('un outil qui touche une tâche du plan fait tourner un loader devant elle et sa phase', async ($, on) => {
  const ui = await ouvrir($, on)

  await $.tool.call({ tool: 'Bash', command: 'npm install vitest --save-dev # tests frontend avec Vitest' })

  expect(await ui.find(texte(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] .*Tests frontend/))).toBeTruthy()
  expect(await ui.find(texte(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏].*Phase 1\./))).toBeTruthy()
  expect(await ui.find(texte(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] .*Mise sous contrôle/))).toBeFalsy()
  await ui.unmount()
})

test('le loader est animé', async ($, on) => {
  const ui = await ouvrir($, on)
  await $.tool.call({ tool: 'Bash', command: 'vitest tests frontend avec Vitest' })

  const image = async () => ((await ui.find(texte(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] .*Tests frontend/))) as any)?.text as string
  const debut = await image()
  await ui.advance(250)

  expect(await image()).not.toBe(debut)
  await ui.unmount()
})

test('le loader disparaît à la fin du tour', async ($, on) => {
  const ui = await ouvrir($, on)
  await $.tool.call({ tool: 'Bash', command: 'vitest tests frontend avec Vitest' })

  await $.turn.complete({ answer: 'Terminé.' })

  expect(await ui.find(texte(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/))).toBeFalsy()
  await ui.unmount()
})

test('un message de l’utilisateur qui vise une phase fait tourner le loader sur cette phase', async ($, on) => {
  const ui = await ouvrir($, on)

  await $.prompt.submit({ text: 'Continue avec la phase 2 maintenant' })

  expect(await ui.find(texte(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏].*Phase 2\./))).toBeTruthy()
  expect(await ui.find(texte(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏].*Phase 1\./))).toBeFalsy()
  await ui.unmount()
})

test('un outil sans rapport avec le plan ne déclenche aucun loader', async ($, on) => {
  const ui = await ouvrir($, on)

  await $.tool.call({ tool: 'Bash', command: 'ls -la' })

  expect(await ui.find(texte(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/))).toBeFalsy()
  await ui.unmount()
})

test('le titre de la liste active est mis en évidence et change avec les flèches gauche et droite', async ($, on) => {
  const ui = await ouvrir($, on)

  expect(await ui.find(texte(/▸ Phases/))).toBeTruthy()
  await ui.key({ key: 'right', in: 'plan' })
  expect(await ui.find(texte(/▸ À faire/))).toBeTruthy()
  await ui.key({ key: 'right', in: 'plan' })
  expect(await ui.find(texte(/▸ Terminées/))).toBeTruthy()
  await ui.key({ key: 'left', in: 'plan' })
  expect(await ui.find(texte(/▸ À faire/))).toBeTruthy()
  await ui.unmount()
})

test('un trait et une ligne vide séparent la liste des phases de celle des tâches', async ($, on) => {
  const ui = await ouvrir($, on)

  const lignes = (await ui.findAll({ type: 'Text', in: 'plan' })).map((e: any) => String(e.text ?? ''))
  const derniere = lignes.findIndex(l => /Phase 2\./.test(l))
  const trait = lignes.findIndex(l => /^─{10,}$/.test(l))
  const titre = lignes.findIndex(l => /À faire/.test(l))

  expect(derniere).toBeGreaterThanOrEqual(0)
  expect(lignes[derniere + 1]?.trim()).toBe('')
  expect(trait).toBe(derniere + 2)
  expect(titre).toBe(trait + 1)
  await ui.unmount()
})

test('les puces sont celles de Claude : non démarré, en cours (phase commencée), terminé', async ($, on) => {
  const ui = await ouvrir($, on)

  expect(await ui.find(texte(/✔ .*Phase 0\./))).toBeTruthy() // terminée
  expect(await ui.find(texte(/◼ .*Phase 1\./))).toBeTruthy() // commencée
  expect(await ui.find(texte(/☐ .*Phase 2\./))).toBeTruthy() // non démarrée
  expect(await ui.find(texte(/☐ Mise sous contrôle/))).toBeTruthy()
  await ui.unmount()
})

test('les barres de progression de toutes les phases sont alignées, quelle que soit la puce', async ($, on) => {
  const ui = await ouvrir($, on)

  const lignes = (await ui.findAll({ type: 'Text', in: 'plan' })).map((e: any) => String(e.text ?? ''))
  const phases = lignes.filter(l => /Phase \d\./.test(l) && /[█░]/.test(l))
  const colonnes = phases.map(l => l.search(/[█░]/))

  expect(phases.length).toBe(3)
  expect(new Set(colonnes).size).toBe(1)
  expect(phases.some(l => l.includes('✔'))).toBe(true)
  expect(phases.some(l => l.includes('◼'))).toBe(true)
  expect(phases.some(l => l.includes('☐'))).toBe(true)
  for (const l of phases) expect(l).not.toContain('\uFE0F')
  await ui.unmount()
})

// --- Alignement des noms, curseur dans les tâches, texte complet ------------------------

test('les noms de phases commencent tous à la même colonne, même avec des compteurs de largeurs différentes', async ($, on) => {
  const plan = [
    '## Alpha',
    ...Array.from({ length: 10 }, (_, i) => `- [x] Faite ${i}`),
    '- [ ] Reste un',
    '- [ ] Reste deux',
    '## Beta',
    '- [ ] Un',
    '- [ ] Deux',
    '## Gamma',
    '- [x] Seule',
  ].join('\n')
  const ui = await ouvrir($, on, plan, { columns: 60, rows: 24 })

  const lignes = (await ui.findAll({ type: 'Text', in: 'plan' })).map((e: any) => String(e.text ?? ''))
  const phases = lignes.filter(l => /[█░]/.test(l))
  const colonnes = phases.map(l => l.search(/Alpha|Beta|Gamma/))

  expect(phases.length).toBe(3)
  expect(colonnes.every(c => c > 0)).toBe(true)
  expect(new Set(colonnes).size).toBe(1)
  await ui.unmount()
})

test('un curseur parcourt la liste des tâches à faire', async ($, on) => {
  const ui = await ouvrir($, on)

  await ui.key({ key: 'right', in: 'plan' })
  expect(await ui.find(texte(/› ☐ Tests frontend/))).toBeTruthy()

  await ui.key({ key: 'down', in: 'plan' })
  expect(await ui.find(texte(/› ☐ Mise sous contrôle/))).toBeTruthy()
  expect(await ui.find(texte(/› ☐ Tests frontend/))).toBeFalsy()
  expect(await ui.find(texte(/^ {2}☐ Tests frontend/))).toBeTruthy()
  await ui.unmount()
})

test('le curseur de la liste des tâches terminées se déplace aussi', async ($, on) => {
  const ui = await ouvrir($, on)
  await ui.key({ key: 'up', in: 'plan' }) // Phase 0 : deux tâches terminées
  await ui.key({ key: 'right', in: 'plan' })
  await ui.key({ key: 'right', in: 'plan' })

  expect(await ui.find(texte(/› ✔ Cahier des charges validé/))).toBeTruthy()
  await ui.key({ key: 'down', in: 'plan' })
  expect(await ui.find(texte(/› ✔ Présentation du projet/))).toBeTruthy()
  await ui.unmount()
})

const LONGUE = 'Une tâche au libellé très long qui dépasse largement la largeur disponible du panneau entier'
const PLAN_LONG_TEXTE = ['## Phase longue', `- [ ] ${LONGUE}`, '- [ ] Courte', '- [x] Faite'].join('\n')

const traits = async (ui: any) =>
  (await ui.findAll({ type: 'Text', in: 'plan' })).filter((e: any) => /^─{10,}$/.test(String(e.text ?? ''))).length

test('Entrée sur une tâche affiche son texte complet dans une zone séparée par un trait', async ($, on) => {
  const ui = await ouvrir($, on, PLAN_LONG_TEXTE, { columns: 40, rows: 24 })
  await ui.key({ key: 'right', in: 'plan' })

  expect(await ui.find(texte(/panneau entier/))).toBeFalsy() // tronquée dans la liste
  expect(await traits(ui)).toBe(1)

  await ui.key({ key: 'return', in: 'plan' })

  expect(await ui.find(texte(/panneau entier/))).toBeTruthy()
  expect(await ui.find(texte(/^Une tâche au libellé/))).toBeTruthy()
  expect(await traits(ui)).toBe(2)
  await ui.unmount()
})

test('Entrée sur une phase affiche son titre complet et son avancement', async ($, on) => {
  const plan = ['## Phase au titre exceptionnellement long pour le panneau étroit', '- [x] A', '- [ ] B', '- [ ] C'].join('\n')
  const ui = await ouvrir($, on, plan, { columns: 30, rows: 24 })

  expect(await ui.find(texte(/étroit — 1\/3 tâches/))).toBeFalsy()
  await ui.key({ key: 'return', in: 'plan' })

  expect(await ui.find(texte(/^Phase au titre$/))).toBeTruthy() // titre complet, retourné à la ligne
  expect(await ui.find(texte(/^exceptionnellement long pour$/))).toBeTruthy()
  expect(await ui.find(texte(/^le panneau étroit — 1\/3$/))).toBeTruthy()
  expect(await ui.find(texte(/^tâches$/))).toBeTruthy() // avancement
  expect(await traits(ui)).toBe(2)
  await ui.unmount()
})

test('la zone du texte complet disparaît quand le focus bouge', async ($, on) => {
  const ui = await ouvrir($, on, PLAN_LONG_TEXTE, { columns: 40, rows: 24 })
  await ui.key({ key: 'right', in: 'plan' })

  for (const touche of ['down', 'up', 'left', 'right']) {
    await ui.key({ key: 'return', in: 'plan' })
    expect(await traits(ui)).toBe(2)

    await ui.key({ key: touche, in: 'plan' })

    expect(await traits(ui)).toBe(1)
  }
  await ui.unmount()
})

test('Entrée une seconde fois referme la zone du texte complet', async ($, on) => {
  const ui = await ouvrir($, on, PLAN_LONG_TEXTE, { columns: 40, rows: 24 })
  await ui.key({ key: 'return', in: 'plan' })
  expect(await traits(ui)).toBe(2)

  await ui.key({ key: 'return', in: 'plan' })

  expect(await traits(ui)).toBe(1)
  await ui.unmount()
})

test('la zone du texte complet ne fait pas disparaître les listes', async ($, on) => {
  const ui = await ouvrir($, on, PLAN_LONG_TEXTE, { columns: 40, rows: 16 })
  await ui.key({ key: 'right', in: 'plan' })
  await ui.key({ key: 'return', in: 'plan' })

  expect(await ui.find(texte(/▸ À faire/))).toBeTruthy()
  expect(await ui.find(texte(/Courte/))).toBeTruthy()
  expect(await ui.find(texte(/Terminées/))).toBeTruthy()
  await ui.unmount()
})
