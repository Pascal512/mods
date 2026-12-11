import type { ClientKeyEvent, ClientModule, ClientSurface } from 'claude-code'

import type { ListeProps, Phase } from '../types'

/**
 * Zone interactive du panneau : liste des phases, tâches à faire et tâches terminées de la
 * phase sélectionnée.
 *
 * - haut / bas : déplacent le curseur `›` dans la liste active (phases, à faire ou terminées) ;
 * - gauche / droite : changent de liste ;
 * - Entrée : affiche le texte complet de l'élément sous le curseur, dans une zone en bas ;
 *   elle se ferme dès que le focus bouge (ou en rappuyant sur Entrée) ;
 * - un loader tourne devant la phase ou la tâche en cours d'exécution.
 *
 * Module de dessin : il reste autonome (aucun import de code des hooks).
 */

type Section = 0 | 1 | 2 // phases, à faire, terminées
type Paire = [number, number]

type Etat = {
  section: Section
  /** Titre de la phase choisie à la main ; null tant que la sélection suit la phase en cours. */
  titre: string | null
  /** Élément sous le curseur dans les listes « à faire » et « terminées ». */
  curseur: Paire
  /** Premier élément affiché de ces deux listes. */
  decalage: Paire
  /** La zone du texte complet est ouverte. */
  detail: boolean
  image: number
}

const ETAT_INITIAL: Etat = { section: 0, titre: null, curseur: [0, 0], decalage: [0, 0], detail: false, image: 0 }
const IMAGES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
const INTERVALLE_LOADER_MS = 120
const LIGNES_FIXES = 6 // trois titres de liste, la ligne vide et le trait sous les phases, la ligne d'aide
const LIGNES_MIN = 3
const PAGE_PAR_DEFAUT = 5
const TITRES = ['Phases', 'À faire', 'Terminées'] as const

// Puces de Claude : non démarré, en cours, terminé. Le loader remplace la puce de ce qui s'exécute.
const PUCE_A_FAIRE = '☐'
const PUCE_EN_COURS = '◼'
// Sans sélecteur d'emoji (U+FE0F) : le caractère reste sur une colonne et les barres restent alignées.
const PUCE_TERMINEE = '✔'

/** Dernières données reçues, lues par le gestionnaire de touches. */
let courant: ListeProps | null = null

function tronquer(texte: string, max: number): string {
  return texte.length <= max ? texte : texte.slice(0, Math.max(1, max - 1)) + '…'
}

function barre(fait: number, total: number, largeur: number): string {
  const pleins = total === 0 ? 0 : Math.round((fait / total) * largeur)
  return '█'.repeat(pleins) + '░'.repeat(largeur - pleins)
}

/** Coupe un texte en lignes d'au plus `largeur` caractères, aux espaces quand c'est possible. */
function enLignes(texte: string, largeur: number): string[] {
  const lignes: string[] = []
  let ligne = ''
  for (const mot of texte.split(/\s+/).filter(Boolean)) {
    let reste = mot
    while (reste.length > largeur) {
      if (ligne !== '') {
        lignes.push(ligne)
        ligne = ''
      }
      lignes.push(reste.slice(0, largeur))
      reste = reste.slice(largeur)
    }
    if (ligne === '') ligne = reste
    else if (ligne.length + 1 + reste.length <= largeur) ligne += ' ' + reste
    else {
      lignes.push(ligne)
      ligne = reste
    }
  }
  if (ligne !== '') lignes.push(ligne)
  return lignes
}

function phaseEnCours(phases: Phase[]): number {
  const i = phases.findIndex(p => p.fait > 0 && p.fait < p.total)
  if (i >= 0) return i
  const j = phases.findIndex(p => p.fait < p.total)
  return j >= 0 ? j : 0
}

function indexSelection(phases: Phase[], etat: Etat): number {
  const choisie = etat.titre === null ? -1 : phases.findIndex(p => p.titre === etat.titre)
  return choisie >= 0 ? choisie : phaseEnCours(phases)
}

/** Partage `total` lignes entre les listes, une à la fois, sans dépasser le besoin de chacune. */
function repartir(total: number, besoins: number[]): number[] {
  const parts = besoins.map(() => 0)
  let reste = total
  let avance = true
  while (reste > 0 && avance) {
    avance = false
    for (let i = 0; i < besoins.length && reste > 0; i++) {
      if ((parts[i] ?? 0) < (besoins[i] ?? 0)) {
        parts[i] = (parts[i] ?? 0) + 1
        reste -= 1
        avance = true
      }
    }
  }
  return parts
}

function borner(valeur: number, min: number, max: number): number {
  return Math.max(min, Math.min(valeur, max))
}

type Disposition = {
  selection: number
  phase: Phase | undefined
  listes: [Phase[], string[], string[]]
  hauteurs: number[]
  debuts: number[]
  curseur: Paire
  /** Lignes du texte complet, vides quand la zone est fermée. */
  detail: string[]
}

/** Texte complet de l'élément sous le curseur de la liste active. */
function texteDetail(phase: Phase | undefined, listes: Disposition['listes'], etat: Etat, curseur: Paire): string {
  if (etat.section === 0) {
    if (!phase) return ''
    const jours = phase.jours ? ` (${phase.jours})` : ''
    return `${phase.titre}${jours} — ${phase.fait}/${phase.total} tâches`
  }
  return listes[etat.section][curseur[etat.section - 1] ?? 0] ?? ''
}

function disposer(props: ListeProps, etat: Etat, rows: number, largeur: number): Disposition {
  const selection = indexSelection(props.phases, etat)
  const phase = props.phases[selection]
  const listes: Disposition['listes'] = [props.phases, phase?.restantes ?? [], phase?.terminees ?? []]
  const curseur: Paire = [
    borner(etat.curseur[0], 0, Math.max(0, listes[1].length - 1)),
    borner(etat.curseur[1], 0, Math.max(0, listes[2].length - 1)),
  ]

  const complet = etat.detail ? enLignes(texteDetail(phase, listes, etat, curseur), Math.max(10, largeur - 1)) : []
  const maxDetail = Math.max(2, Math.floor((rows - LIGNES_FIXES) / 2))
  const detail =
    complet.length > maxDetail ? [...complet.slice(0, maxDetail - 1), tronquer(complet.slice(maxDetail - 1).join(' '), largeur - 1)] : complet
  const reserve = detail.length > 0 ? 1 + detail.length : 0

  const budget = Math.max(LIGNES_MIN, rows - LIGNES_FIXES - reserve)
  const hauteurs = repartir(budget, listes.map(l => l.length))

  const fenetreTaches = (k: 0 | 1): number => {
    const n = listes[k + 1].length
    const h = hauteurs[k + 1] ?? 0
    let debut = borner(etat.decalage[k], 0, Math.max(0, n - h))
    if (h > 0 && curseur[k] < debut) debut = curseur[k]
    if (h > 0 && curseur[k] >= debut + h) debut = curseur[k] - h + 1
    return debut
  }

  const debutPhases = borner(selection - Math.floor(((hauteurs[0] ?? 1) - 1) / 2), 0, Math.max(0, listes[0].length - (hauteurs[0] ?? 0)))
  return { selection, phase, listes, hauteurs, debuts: [debutPhases, fenetreTaches(0), fenetreTaches(1)], curseur, detail }
}

function gererTouche(surface: ClientSurface<Etat>, evenement: ClientKeyEvent): void {
  const donnees = courant
  if (!donnees || donnees.phases.length === 0) return
  const etat = surface.state ?? ETAT_INITIAL
  const touche = evenement.key
  const largeur = Math.max(20, surface.columns || 50)
  const rows = surface.rows || donnees.lignes

  if (touche === 'return' || touche === 'enter') {
    surface.setState({ ...etat, detail: !etat.detail })
    return
  }

  if (touche === 'left' || touche === 'right' || touche === 'tab') {
    const pas = touche === 'left' || evenement.shift ? 2 : 1
    surface.setState({ ...etat, section: ((etat.section + pas) % 3) as Section, detail: false })
    return
  }

  const mise = disposer(donnees, etat, rows, largeur)
  const page = Math.max(1, mise.hauteurs[etat.section] ?? PAGE_PAR_DEFAUT)
  const deplacement: Record<string, number> = {
    up: -1,
    down: 1,
    pageup: -page,
    pagedown: page,
    home: -Infinity,
    end: Infinity,
  }
  const delta = deplacement[touche]
  if (delta === undefined) return

  if (etat.section === 0) {
    const nouvelle = borner(mise.selection + delta, 0, donnees.phases.length - 1)
    const titre = donnees.phases[nouvelle]?.titre ?? null
    surface.setState({ ...etat, titre, curseur: [0, 0], decalage: [0, 0], detail: false })
    return
  }

  const k = (etat.section - 1) as 0 | 1
  const n = mise.listes[etat.section].length
  const curseur: Paire = [mise.curseur[0], mise.curseur[1]]
  curseur[k] = borner(mise.curseur[k] + delta, 0, Math.max(0, n - 1))
  const suivant: Etat = { ...etat, curseur, detail: false }
  const decalage: Paire = [mise.debuts[1] ?? 0, mise.debuts[2] ?? 0]
  decalage[k] = disposer(donnees, suivant, rows, largeur).debuts[etat.section] ?? 0
  surface.setState({ ...suivant, decalage })
}

const Liste: ClientModule<ListeProps, Etat> = (props, surface) => {
  const { Box, Text } = surface.elements
  courant = props

  if (surface.state === undefined) {
    surface.onKey(evenement => gererTouche(surface, evenement))
    surface.every(INTERVALLE_LOADER_MS, () => {
      const etat = surface.state
      if (etat && courant?.activite && !surface.isMotionReduced) {
        surface.setState({ ...etat, image: etat.image + 1 })
      }
    })
    surface.setState(ETAT_INITIAL)
  }

  const etat = surface.state ?? ETAT_INITIAL
  const largeur = Math.max(20, surface.columns || 50)
  const mise = disposer(props, etat, surface.rows || props.lignes, largeur)
  const loader = surface.isMotionReduced ? '…' : (IMAGES[etat.image % IMAGES.length] ?? '⠋')
  const activite = props.activite

  if (props.phases.length === 0) return <Text dimColor>Aucune phase dans ce plan.</Text>

  const trait = '─'.repeat(Math.max(10, largeur - 1))
  const largeurCompte = Math.max(...props.phases.map(p => `${p.fait}/${p.total}`.length))

  const titre = (section: Section, detail: string) => {
    const [n, debut, hauteur] = [mise.listes[section].length, mise.debuts[section] ?? 0, mise.hauteurs[section] ?? 0]
    const fenetre = n > hauteur && hauteur > 0 ? ` · ${debut + 1}–${debut + hauteur}/${n}` : n > 0 ? ` · ${n}` : ''
    const actif = etat.section === section
    return (
      <Text bold={actif} color={actif ? 'cyan' : undefined} dimColor={!actif}>
        {tronquer(`${actif ? '▸' : ' '} ${TITRES[section]}${detail}${fenetre}`, largeur - 1)}
      </Text>
    )
  }

  const visibles = (section: Section) =>
    mise.listes[section].slice(mise.debuts[section], (mise.debuts[section] ?? 0) + (mise.hauteurs[section] ?? 0))
  const nomPhase = mise.phase ? tronquer(mise.phase.titre, Math.max(8, largeur - 24)) : ''

  // Curseur `›` d'une liste de tâches : seulement quand cette liste est la liste active.
  const repere = (section: 1 | 2, i: number) =>
    etat.section === section && (mise.debuts[section] ?? 0) + i === mise.curseur[section - 1] ? '›' : ' '

  return (
    <Box flexDirection="column">
      {titre(0, '')}
      {(visibles(0) as Phase[]).map(p => {
        const choisie = p === mise.phase
        const terminee = p.fait === p.total
        const enCours = activite?.phase === p.titre
        const commencee = p.fait > 0 && !terminee
        const marque = enCours ? loader : terminee ? PUCE_TERMINEE : commencee ? PUCE_EN_COURS : PUCE_A_FAIRE
        const compte = `${p.fait}/${p.total}`.padEnd(largeurCompte)
        const ligne = `${choisie ? '›' : ' '} ${marque} ${barre(p.fait, p.total, 6)} ${compte} ${p.titre}`
        return (
          <Text
            bold={choisie}
            color={enCours ? 'yellow' : terminee ? 'green' : commencee ? 'cyan' : undefined}
            dimColor={!choisie && !terminee && !enCours && !commencee}
          >
            {tronquer(ligne, largeur - 1)}
          </Text>
        )
      })}
      <Text> </Text>
      <Text dimColor>{trait}</Text>
      {titre(1, nomPhase ? ` — ${nomPhase}` : '')}
      {(visibles(1) as string[]).map((t, i) => {
        const enCours = activite?.tache === t && activite.phase === mise.phase?.titre
        const ligne = `${repere(1, i)} ${enCours ? loader : PUCE_A_FAIRE} ${t}`
        return (
          <Text bold={repere(1, i) === '›'} color={enCours ? 'yellow' : undefined}>
            {tronquer(ligne, largeur - 1)}
          </Text>
        )
      })}
      {titre(2, nomPhase ? ` — ${nomPhase}` : '')}
      {(visibles(2) as string[]).map((t, i) => (
        <Text bold={repere(2, i) === '›'} color="green">
          {tronquer(`${repere(2, i)} ${PUCE_TERMINEE} ${t}`, largeur - 1)}
        </Text>
      ))}
      {mise.detail.length > 0 && <Text dimColor>{trait}</Text>}
      {mise.detail.map(ligne => (
        <Text bold>{ligne}</Text>
      ))}
      <Text dimColor>{tronquer('↑↓ parcourir · ←→ changer de liste · Entrée texte complet', largeur - 1)}</Text>
    </Box>
  )
}

export default Liste
