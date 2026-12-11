import type { Activite, Phase } from '../types'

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
      groupe = { titre: titre[1] ?? '', jours: titre[2] ?? '', fait: 0, total: 0, restantes: [], terminees: [] }
      phases.push(groupe)
      continue
    }

    const tache = LIGNE_TACHE.exec(ligne)
    if (!tache) continue

    // Cases placées avant tout titre : groupe sans nom.
    if (!groupe) {
      groupe = { titre: 'Tâches', jours: '', fait: 0, total: 0, restantes: [], terminees: [] }
      phases.push(groupe)
    }

    groupe.total += 1
    const texteTache = (tache[2] ?? '').replace(/\s*\((?:M|S|C)\)\s*/, ' ').trim()
    if (tache[1]?.toLowerCase() === 'x') {
      groupe.fait += 1
      groupe.terminees.push(texteTache)
    } else {
      groupe.restantes.push(texteTache)
    }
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

// --- Détection de ce sur quoi Claude travaille -------------------------------------------

const MOTS_VIDES = new Set([
  'dans', 'pour', 'avec', 'sans', 'cette', 'cela', 'sont', 'plus', 'tout', 'tous', 'toute',
  'faire', 'fait', 'etre', 'avoir', 'nous', 'vous', 'leur', 'leurs', 'meme', 'puis', 'vers',
  'tache', 'taches', 'phase', 'plan', 'selon', 'chaque', 'autre', 'autres', 'sous', 'entre', 'dont', 'chez', 'apres', 'avant',
])

function sansAccents(texte: string): string {
  return texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

/** Mots significatifs d'un texte : minuscules, sans accents, 4 lettres ou plus, hors mots vides. */
export function mots(texte: string): Set<string> {
  const brut = sansAccents(texte.toLowerCase()).split(/[^a-z0-9]+/)
  return new Set(brut.filter(m => m.length >= 4 && !MOTS_VIDES.has(m)))
}

const MIN_MOTS_COMMUNS = 2
const SEUIL_RESSEMBLANCE = 0.6

function ressemblance(cible: string, texte: string, motsTexte: Set<string>): number {
  const normalise = sansAccents(texte.toLowerCase())
  const cibleNormalisee = sansAccents(cible.toLowerCase()).trim()
  if (cibleNormalisee.length >= 12 && normalise.includes(cibleNormalisee)) return 1

  const motsCible = mots(cible)
  if (motsCible.size < MIN_MOTS_COMMUNS) return 0
  let communs = 0
  for (const m of motsCible) if (motsTexte.has(m)) communs += 1
  return communs >= MIN_MOTS_COMMUNS ? communs / motsCible.size : 0
}

/**
 * Cherche la tâche (pas encore cochée) ou, à défaut, la phase dont parle ce texte
 * (une commande, un chemin, une description, un message). Retourne null si rien ne ressemble.
 */
export function trouverActivite(phases: Phase[], texte: string): Activite | null {
  if (texte.trim() === '') return null
  const motsTexte = mots(texte)

  let meilleure: { score: number; phase: string; tache: string } | null = null
  for (const p of phases) {
    for (const t of p.restantes) {
      const score = ressemblance(t, texte, motsTexte)
      if (score >= SEUIL_RESSEMBLANCE && (!meilleure || score > meilleure.score)) {
        meilleure = { score, phase: p.titre, tache: t }
      }
    }
  }
  if (meilleure) return { phase: meilleure.phase, tache: meilleure.tache }

  // « phase 2 » dans le texte : la phase dont le titre commence par ce numéro.
  const numero = /phase\s*(\d+)/i.exec(sansAccents(texte))
  if (numero) {
    const visee = phases.find(p => new RegExp('^\\s*phase\\s*' + numero[1] + '\\b', 'i').test(sansAccents(p.titre)))
    if (visee) return { phase: visee.titre, tache: null }
  }

  let phaseProche: { score: number; phase: string } | null = null
  for (const p of phases) {
    if (p.fait >= p.total) continue
    const score = ressemblance(p.titre, texte, motsTexte)
    if (score >= SEUIL_RESSEMBLANCE && (!phaseProche || score > phaseProche.score)) {
      phaseProche = { score, phase: p.titre }
    }
  }
  return phaseProche ? { phase: phaseProche.phase, tache: null } : null
}
