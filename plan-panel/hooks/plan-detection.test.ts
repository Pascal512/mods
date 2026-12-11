import { expect, test } from 'claude-code/testing'

import { analyserPlan, trouverActivite } from './plan'

const PLAN = analyserPlan(
  [
    '## Phase 1. Mise en place technique',
    '- [x] Dossiers du projet',
    '- [ ] (M) Tests frontend avec Vitest',
    '- [ ] Mise sous contrôle de version git',
    '## Phase 2. Socle des comptes',
    '- [ ] Connexion Active Directory',
    '- [ ] Gestion des utilisateurs',
  ].join('\n'),
)

test('retrouve la tâche dont parle une commande', () => {
  expect(trouverActivite(PLAN, 'npm install vitest # tests frontend')).toEqual({
    phase: 'Phase 1. Mise en place technique',
    tache: 'Tests frontend avec Vitest',
  })
})

test('ignore les accents et la casse', () => {
  expect(trouverActivite(PLAN, 'CONTROLE de VERSION: git init')?.tache).toBe('Mise sous contrôle de version git')
})

test('retrouve une phase par son numéro', () => {
  expect(trouverActivite(PLAN, 'on passe à la phase 2')).toEqual({ phase: 'Phase 2. Socle des comptes', tache: null })
})

test('ne retient jamais une tâche déjà terminée', () => {
  expect(trouverActivite(PLAN, 'dossiers du projet')).toBeNull()
})

test('un texte sans rapport ne donne rien', () => {
  expect(trouverActivite(PLAN, 'ls -la')).toBeNull()
  expect(trouverActivite(PLAN, '')).toBeNull()
  expect(trouverActivite([], 'tests frontend')).toBeNull()
})

test('une seule ressemblance de mot ne suffit pas', () => {
  expect(trouverActivite(PLAN, 'utilisateurs')).toBeNull()
})

test('les tâches terminées sont conservées pour l’affichage', () => {
  expect(PLAN[0]?.terminees).toEqual(['Dossiers du projet'])
})
