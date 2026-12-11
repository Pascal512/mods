export type Phase = {
  titre: string
  jours: string
  fait: number
  total: number
  restantes: string[]
}

/** D'où vient le plan affiché. `epingle` : choisi à la main, jamais remplacé tout seul. */
export type SourcePlan =
  | { type: 'fichier'; chemin: string; epingle: boolean }
  | { type: 'message'; texte: string }

export type PlanSnapshot = {
  phases: Phase[]
  origine: string
  erreur?: string
}

declare module 'claude-code' {
  interface PluginState {
    'plan-panel': {
      source: Shaped<SourcePlan | null>
      snapshot: Shaped<PlanSnapshot | null>
    }
  }
}
