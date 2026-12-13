# mods

Collection de mods pour Claude Code. Chaque mod vit dans son propre dossier à la racine, et le fichier `.claude-plugin/marketplace.json` les liste tous.

## Mods disponibles

| Mod | Description |
| --- | --- |
| [`plan-panel`](plan-panel/) | Panneau latéral dynamique qui affiche l'avancement d'un plan en cases à cocher (`- [ ]` / `- [x]`). |
| [`needs-your-input`](needs-your-input/) | Affiche en jaune ce que Claude attend de vous à la fin d'une réponse. |

## Installation

Dans une session Claude Code (terminal) :

```
/plugin install plan-panel --marketplace Pascal512/mods
```

Répondre `y` pour ajouter la marketplace, puis choisir la portée.

Depuis un shell :

```
claude plugin install plan-panel --marketplace Pascal512/mods
```

Dans l'application de bureau, où `/plugin` ne fonctionne pas : cliquer sur + à côté de la zone de saisie, puis Plugins, Ajouter une marketplace avec `Pascal512/mods`, puis Ajouter le plugin.

## plan-panel

Ouvrir le panneau avec `/plan-panel`.

- `/plan-panel` : ouvre le panneau et détecte le plan en cours (voir ci-dessous).
- `/plan-panel chemin/du/plan.md` : épingle ce fichier comme plan affiché.
- `/plan-panel auto` : retire l'épingle et revient à la détection automatique.

Le plan est détecté ainsi :

- un fichier `.md` d'au moins 3 cases à cocher, créé ou modifié pendant la session (Write, Edit, MultiEdit) ;
- une réponse de l'assistant contenant une liste d'au moins 3 cases à cocher ;
- à défaut, un fichier par défaut du dossier du projet (`PLAN_DEVELOPPEMENT.md`, `PLAN.md`, `plan.md`, `TODO.md`).

Le panneau affiche la barre globale, une ligne par groupe (titre Markdown) et les tâches restantes du groupe en cours. Le fichier est relu toutes les 3 secondes.

## needs-your-input

Installation :

```
/plugin install needs-your-input --marketplace Pascal512/mods
```

Le mod colore tout ce qui suit une ligne « 🟡 À vous ». Pour que Claude écrive cette ligne, ajouter la règle suivante à `~/.claude/CLAUDE.md` :

```markdown
À la fin d'une tâche, si tu attends quelque chose de moi (commande, question, décision, confirmation),
regroupe tout à la toute fin, sous une ligne contenant exactement **🟡 À vous**.
S'il n'y a rien à me demander, n'écris pas cette section.
```

## Ajouter un mod

1. Créer un dossier `<nom-du-mod>/` à la racine, avec `.claude-plugin/plugin.json` et `hooks/`.
2. Ajouter une entrée dans `.claude-plugin/marketplace.json`, avec `"source": "./<nom-du-mod>"`.
3. Ajouter une ligne dans le tableau ci-dessus.
