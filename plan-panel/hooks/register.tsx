import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Activite, ListeProps, PlanSnapshot, SourcePlan } from '../types'
import {
  analyserPlan,
  barre,
  estUnPlan,
  nomCourt,
  pourcentage,
  tronquer,
  trouverActivite,
} from './plan'

const PANE = 'plan-panel'
const TITRE = 'Plan en cours'
const INTERVALLE_MS = 3000
const FICHIERS_PAR_DEFAUT = ['PLAN_DEVELOPPEMENT.md', 'PLAN.md', 'plan.md', 'TODO.md', 'docs/PLAN.md']
/** Un texte plus long (contenu d'un fichier écrit en entier) ne désigne pas une tâche précise. */
const LONGUEUR_MAX_INDICE = 800
const LIGNES_ENTETE = 6
const OUTILS_ECRITURE = ['Write', 'Edit', 'MultiEdit'] as const

// Changer le tag quand la forme change : l'ancienne valeur est alors écartée.
const source = atom(
  { plugin: 'plan-panel', key: 'source' } as const,
  null as SourcePlan | null,
  { shape: 'source-1' },
)
const snapshot = atom(
  { plugin: 'plan-panel', key: 'snapshot' } as const,
  null as PlanSnapshot | null,
  { shape: 'snapshot-3' },
)
const activite = atom(
  { plugin: 'plan-panel', key: 'activite' } as const,
  null as Activite | null,
  { shape: 'activite-1' },
)

function aPlusieursCases(texte: string): boolean {
  return estUnPlan(texte)
}

async function lireFichier($: EngineInterface, chemin: string): Promise<string | null> {
  try {
    return await $.fs.read(chemin)
  } catch {
    return null
  }
}

async function calculer($: EngineInterface, courante: SourcePlan | null): Promise<PlanSnapshot | null> {
  if (!courante) return null

  if (courante.type === 'message') {
    return { phases: analyserPlan(courante.texte), origine: "message de l'assistant" }
  }

  const texte = await lireFichier($, courante.chemin)
  if (texte === null) {
    return { phases: [], origine: nomCourt(courante.chemin), erreur: 'Fichier illisible : ' + courante.chemin }
  }
  const epingle = courante.epingle ? ' (épinglé)' : ''
  return { phases: analyserPlan(texte), origine: nomCourt(courante.chemin) + epingle }
}

async function rafraichir($: EngineInterface) {
  const suivant = await calculer($, await read($, source))
  // N'écrit que si le contenu change, pour ne redessiner qu'à bon escient.
  await update($, snapshot, ancien =>
    JSON.stringify(ancien) === JSON.stringify(suivant) ? ancien : suivant,
  )
}

/** Retient la phase ou la tâche dont parle ce texte, pour y faire tourner le loader. */
async function noterActivite($: EngineInterface, texte: string): Promise<void> {
  const etat = await read($, snapshot)
  if (!etat || etat.phases.length === 0) return
  const trouvee = trouverActivite(etat.phases, texte)
  if (trouvee) await update($, activite, () => trouvee)
}

/** Les champs texte courts d'un appel d'outil (commande, chemin, description, texte remplacé). */
function indicesDeLAppel(e: object): string {
  return Object.entries(e)
    .filter(([cle, v]) => cle !== 'tool_use_id' && typeof v === 'string' && v.length <= LONGUEUR_MAX_INDICE)
    .map(([, v]) => v as string)
    .join('\n')
}

async function estEpingle($: EngineInterface): Promise<boolean> {
  const courante = await read($, source)
  return courante?.type === 'fichier' && courante.epingle
}

async function chercherParDefaut($: EngineInterface): Promise<void> {
  if (await read($, source)) return
  for (const chemin of FICHIERS_PAR_DEFAUT) {
    const texte = await lireFichier($, chemin)
    if (texte !== null && aPlusieursCases(texte)) {
      await update($, source, () => ({ type: 'fichier', chemin, epingle: false }))
      return
    }
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'plan-panel',
      description: "Panneau du plan en cours (/plan-panel [fichier.md | auto])",
    })
    $.clock.every(INTERVALLE_MS, () => rafraichir($))
    await update($, activite, () => null)

    return next(e)
  })

  on('command.run', { command: 'plan-panel' }, async ($, e) => {
    const argument = e.args.trim().replace(/^["']|["']$/g, '')

    if (argument !== '' && argument !== 'auto') {
      const texte = await lireFichier($, argument)
      if (texte === null) return { text: 'Fichier introuvable ou illisible : ' + argument }
      await update($, source, () => ({ type: 'fichier', chemin: argument, epingle: true }))
    } else {
      if (argument === 'auto') {
        await update($, source, () => null)
      }
      await chercherParDefaut($)
    }

    await rafraichir($)
    await $.ui.open({ id: PANE, title: TITRE, focus: true })

    return { text: 'Panneau du plan ouvert.' }
  })

  // Ce que Claude touche (outil appelé, message de l'utilisateur) désigne la phase ou la tâche en cours.
  on('tool.call', async ($, e, next) => {
    await noterActivite($, indicesDeLAppel(e))
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    await noterActivite($, e.text)
    return next(e)
  })

  // Un fichier .md contenant des cases à cocher, écrit pendant la session, devient le plan.
  for (const outil of OUTILS_ECRITURE) {
    on('tool.call', { tool: outil }, async ($, e, next) => {
      const resultat = await next(e)
      const chemin = (e as unknown as { file_path?: string }).file_path

      if (chemin && /\.md$/i.test(chemin) && !(await estEpingle($))) {
        const texte = await lireFichier($, chemin)
        if (texte !== null && aPlusieursCases(texte)) {
          await update($, source, () => ({ type: 'fichier', chemin, epingle: false }))
          await rafraichir($)
        }
      }

      return resultat
    })
  }

  // Une liste de cases à cocher dans la réponse de l'assistant devient le plan.
  on('turn.complete', async ($, e, next) => {
    await update($, activite, () => null)
    const reponse = (e as unknown as { answer?: string }).answer ?? ''
    if (aPlusieursCases(reponse) && !(await estEpingle($))) {
      await update($, source, () => ({ type: 'message', texte: reponse }))
      await rafraichir($)
    }

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Client } = $.ui.resolve(e)
    const etat = await read($, snapshot)
    const courante = await read($, activite)
    const largeur = Math.max(20, e.props?.bodyColumns ?? 40)
    const lignes = Math.max(10, (e.props?.scroll?.bodyRows ?? e.viewport?.rows ?? 30) - LIGNES_ENTETE)

    if (!etat) {
      return (
        <Box flexDirection="column">
          <Text bold>Aucun plan détecté</Text>
          <Text dimColor>Écrivez un plan (fichier .md avec des cases à cocher)</Text>
          <Text dimColor>ou tapez /plan-panel chemin/du/plan.md</Text>
        </Box>
      )
    }
    if (etat.erreur) return <Text color="red">{etat.erreur}</Text>

    const fait = etat.phases.reduce((n, p) => n + p.fait, 0)
    const total = etat.phases.reduce((n, p) => n + p.total, 0)
    const donnees: ListeProps = { phases: etat.phases, activite: courante, lignes }

    return (
      <Box flexDirection="column">
        <Text dimColor>Source : {tronquer(etat.origine, largeur - 10)}</Text>
        <Text bold>Avancement global</Text>
        <Text color="green">
          {barre(fait, total, Math.min(30, largeur - 12))} {pourcentage(fait, total)} %
        </Text>
        <Text dimColor>
          {fait} / {total} tâches
        </Text>
        <Text> </Text>
        <Client key="plan" module="./liste.tsx" props={donnees} width="100%" height={lignes} autoFocus />
      </Box>
    )
  })
}
