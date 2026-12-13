export type Phase = {
  title: string
  days: string
  done: number
  total: number
  /** Tasks not ticked yet, in plan order. */
  remaining: string[]
  /** Ticked tasks, in plan order. */
  completed: string[]
}

/** Where the displayed plan comes from. `pinned`: chosen by hand, never replaced automatically. */
export type PlanSource =
  | { type: 'file'; path: string; pinned: boolean }
  | { type: 'message'; text: string }

export type PlanSnapshot = {
  phases: Phase[]
  origin: string
  error?: string
}

/** What Claude is working on right now: the phase and/or the task (exact text of the plan). */
export type Activity = {
  phase: string | null
  task: string | null
}

/** Data passed to the list component (hooks/list.tsx). */
export type ListProps = {
  phases: Phase[]
  activity: Activity | null
  /** Height of the area in rows, for the first draw. */
  rows: number
}

declare module 'claude-code' {
  interface PluginState {
    'plan-panel': {
      source: Shaped<PlanSource | null>
      snapshot: Shaped<PlanSnapshot | null>
      activity: Shaped<Activity | null>
    }
  }
}
