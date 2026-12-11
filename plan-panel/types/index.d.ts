export type Phase = {
  titre: string
  jours: string
  fait: number
  total: number
  /** Tâches pas encore cochées, dans l'ordre du plan. */
  restantes: string[]
  /** Tâches cochées, dans l'ordre du plan. */
  terminees: string[]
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

/** Ce sur quoi Claude travaille en ce moment : la phase et/ou la tâche (texte exact du plan). */
export type Activite = {
  phase: string | null
  tache: string | null
}

/** Données passées au composant de listes (hooks/liste.tsx). */
export type ListeProps = {
  phases: Phase[]
  activite: Activite | null
  /** Hauteur de la zone en lignes, pour le premier dessin. */
  lignes: number
}

declare module 'claude-code' {
  interface PluginState {
    'plan-panel': {
      source: Shaped<SourcePlan | null>
      snapshot: Shaped<PlanSnapshot | null>
      activite: Shaped<Activite | null>
    }
  }
}
