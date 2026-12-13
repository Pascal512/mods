import type { Activity, Phase } from '../types'

const HEADING_LINE = /^#{1,4}\s+(.*?)\s*(?:\((J[^)]*)\))?\s*$/
const TASK_LINE = /^\s*[-*+]\s+\[( |x|X)\]\s+(.*)$/

/** Minimum number of checkboxes for a text to count as a plan. */
export const MIN_TASKS = 3

export function countTasks(text: string): number {
  return text.split(/\r?\n/).filter(l => TASK_LINE.test(l)).length
}

export function isPlan(text: string): boolean {
  return countTasks(text) >= MIN_TASKS
}

/** Reads a Markdown text and returns the progress of each group (heading + checkboxes). */
export function parsePlan(text: string): Phase[] {
  const phases: Phase[] = []
  let group: Phase | undefined

  for (const line of text.split(/\r?\n/)) {
    const heading = HEADING_LINE.exec(line)
    if (heading) {
      group = { title: heading[1] ?? '', days: heading[2] ?? '', done: 0, total: 0, remaining: [], completed: [] }
      phases.push(group)
      continue
    }

    const task = TASK_LINE.exec(line)
    if (!task) continue

    // Checkboxes placed before any heading: unnamed group.
    if (!group) {
      group = { title: 'Tasks', days: '', done: 0, total: 0, remaining: [], completed: [] }
      phases.push(group)
    }

    group.total += 1
    const taskText = (task[2] ?? '').replace(/\s*\((?:M|S|C)\)\s*/, ' ').trim()
    if (task[1]?.toLowerCase() === 'x') {
      group.done += 1
      group.completed.push(taskText)
    } else {
      group.remaining.push(taskText)
    }
  }

  return phases.filter(p => p.total > 0)
}

export function bar(done: number, total: number, width: number): string {
  const filled = total === 0 ? 0 : Math.round((done / total) * width)
  return '█'.repeat(filled) + '░'.repeat(width - filled)
}

export function percentage(done: number, total: number): number {
  return total === 0 ? 0 : Math.round((done / total) * 100)
}

/** The current group: the first one started but not finished, otherwise the first one left to do. */
export function currentPhase(phases: Phase[]): Phase | undefined {
  return (
    phases.find(p => p.done > 0 && p.done < p.total) ??
    phases.find(p => p.done < p.total)
  )
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, Math.max(1, max - 1)) + '…'
}

export function shortName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

// --- Detecting what Claude is working on -------------------------------------------------

// Plans can be written in French or in English: the words below carry no meaning on their own.
const STOP_WORDS = new Set([
  'dans', 'pour', 'avec', 'sans', 'cette', 'cela', 'sont', 'plus', 'tout', 'tous', 'toute',
  'faire', 'fait', 'etre', 'avoir', 'nous', 'vous', 'leur', 'leurs', 'meme', 'puis', 'vers',
  'tache', 'taches', 'phase', 'plan', 'selon', 'chaque', 'autre', 'autres', 'sous', 'entre', 'dont', 'chez', 'apres', 'avant',
  'with', 'from', 'this', 'that', 'into', 'then', 'each', 'when', 'task', 'tasks',
])

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

/** Meaningful words of a text: lower case, no accents, 4 letters or more, stop words left out. */
export function words(text: string): Set<string> {
  const raw = stripAccents(text.toLowerCase()).split(/[^a-z0-9]+/)
  return new Set(raw.filter(w => w.length >= 4 && !STOP_WORDS.has(w)))
}

const MIN_SHARED_WORDS = 2
const SIMILARITY_THRESHOLD = 0.6

function similarity(target: string, text: string, textWords: Set<string>): number {
  const normalized = stripAccents(text.toLowerCase())
  const normalizedTarget = stripAccents(target.toLowerCase()).trim()
  if (normalizedTarget.length >= 12 && normalized.includes(normalizedTarget)) return 1

  const targetWords = words(target)
  if (targetWords.size < MIN_SHARED_WORDS) return 0
  let shared = 0
  for (const w of targetWords) if (textWords.has(w)) shared += 1
  return shared >= MIN_SHARED_WORDS ? shared / targetWords.size : 0
}

/**
 * Looks for the task (not ticked yet) or, failing that, the phase this text is about
 * (a command, a path, a description, a message). Returns null when nothing is close enough.
 */
export function findActivity(phases: Phase[], text: string): Activity | null {
  if (text.trim() === '') return null
  const textWords = words(text)

  let best: { score: number; phase: string; task: string } | null = null
  for (const p of phases) {
    for (const t of p.remaining) {
      const score = similarity(t, text, textWords)
      if (score >= SIMILARITY_THRESHOLD && (!best || score > best.score)) {
        best = { score, phase: p.title, task: t }
      }
    }
  }
  if (best) return { phase: best.phase, task: best.task }

  // "phase 2" in the text: the phase whose heading starts with that number.
  const number = /phase\s*(\d+)/i.exec(stripAccents(text))
  if (number) {
    const aimed = phases.find(p => new RegExp('^\\s*phase\\s*' + number[1] + '\\b', 'i').test(stripAccents(p.title)))
    if (aimed) return { phase: aimed.title, task: null }
  }

  let closest: { score: number; phase: string } | null = null
  for (const p of phases) {
    if (p.done >= p.total) continue
    const score = similarity(p.title, text, textWords)
    if (score >= SIMILARITY_THRESHOLD && (!closest || score > closest.score)) {
      closest = { score, phase: p.title }
    }
  }
  return closest ? { phase: closest.phase, task: null } : null
}
