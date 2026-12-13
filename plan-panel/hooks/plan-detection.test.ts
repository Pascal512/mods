import { expect, test } from 'claude-code/testing'

import { findActivity, parsePlan } from './plan'

const PLAN = parsePlan(
  [
    '## Phase 1. Technical setup',
    '- [x] Project folders',
    '- [ ] (M) Frontend tests with Vitest',
    '- [ ] Review the résumé export module',
    '## Phase 2. Account foundation',
    '- [ ] Active Directory sign-in',
    '- [ ] User management',
  ].join('\n'),
)

test('finds the task a command is about', () => {
  expect(findActivity(PLAN, 'npm install vitest # frontend tests')).toEqual({
    phase: 'Phase 1. Technical setup',
    task: 'Frontend tests with Vitest',
  })
})

test('ignores accents and case', () => {
  expect(findActivity(PLAN, 'RESUME EXPORT module: git init')?.task).toBe('Review the résumé export module')
})

test('finds a phase by its number', () => {
  expect(findActivity(PLAN, 'moving on to phase 2')).toEqual({ phase: 'Phase 2. Account foundation', task: null })
})

test('never picks a finished task', () => {
  expect(findActivity(PLAN, 'project folders')).toBeNull()
})

test('an unrelated text gives nothing', () => {
  expect(findActivity(PLAN, 'ls -la')).toBeNull()
  expect(findActivity(PLAN, '')).toBeNull()
  expect(findActivity([], 'frontend tests')).toBeNull()
})

test('a single word in common is not enough', () => {
  expect(findActivity(PLAN, 'management')).toBeNull()
})

test('finished tasks are kept for display', () => {
  expect(PLAN[0]?.completed).toEqual(['Project folders'])
})
