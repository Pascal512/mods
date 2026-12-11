import type { Phase } from '../types'

const LIGNE_TITRE = /^#{1,4}\s+(.*?)\s*(?:\((J[^)]*)\))?\s*$/
const LIGNE_TACHE = /^\s*[-*+]\s+\[( |x|X)\]\s+(.*)$/

/** Nombre minimal de cases à cocher pour qu'un texte soit considéré comme un plan. */
export const MIN_TACHES = 3

export function compterTaches(texte: string): number {
  return texte.split(/\r?\n/).filter(l => LIGNE_TACHE.test(l)).length
}

export function estUnPlan(texte: string): boolean {
  return compterTaches(texte) >= MIN_TACHES
}

/** Lit un texte Markdown et retourne l'avancement de chaque groupe (titre + cases à cocher). */
export function analyserPlan(texte: string): Phase[] {
  const phases: Phase[] = []
  let groupe: Phase | undefined

  for (const ligne of texte.split(/\r?\n/)) {
    const titre = LIGNE_TITRE.exec(ligne)
    if (titre) {
      groupe = { titre: titre[1] ?? '', jours: titre[2] ?? '', fait: 0, total: 0, restantes: [] }
      phases.push(groupe)
      continue
    }

    const tache = LIGNE_TACHE.exec(ligne)
    if (!tache) continue

    // Cases placées avant tout titre : groupe sans nom.
    if (!groupe) {
      groupe = { titre: 'Tâches', jours: '', fait: 0, total: 0, restantes: [] }
      phases.push(groupe)
    }

    groupe.total += 1
    if (tache[1]?.toLowerCase() === 'x') groupe.fait += 1
    else groupe.restantes.push((tache[2] ?? '').replace(/\s*\((?:M|S)\)\s*/, ' ').trim())
  }

  return phases.filter(p => p.total > 0)
}

export function barre(fait: number, total: number, largeur: number): string {
  const pleins = total === 0 ? 0 : Math.round((fait / total) * largeur)
  return '█'.repeat(pleins) + '░'.repeat(largeur - pleins)
}

export function pourcentage(fait: number, total: number): number {
  return total === 0 ? 0 : Math.round((fait / total) * 100)
}

/** Le groupe en cours : le premier commencé mais pas terminé, sinon le premier à faire. */
export function phaseEnCours(phases: Phase[]): Phase | undefined {
  return (
    phases.find(p => p.fait > 0 && p.fait < p.total) ??
    phases.find(p => p.fait < p.total)
  )
}

export function tronquer(texte: string, max: number): string {
  return texte.length <= max ? texte : texte.slice(0, Math.max(1, max - 1)) + '…'
}

export function nomCourt(chemin: string): string {
  return chemin.split(/[\\/]/).pop() ?? chemin
}
