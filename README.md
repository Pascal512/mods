# mods

A collection of mods for Claude Code. Each mod lives in its own folder at the root, and `.claude-plugin/marketplace.json` lists them all.

## Available mods

| Mod | Description |
| --- | --- |
| [`plan-panel`](plan-panel/) | Live side panel showing the progress of a checkbox plan (`- [ ]` / `- [x]`). |
| [`needs-your-input`](needs-your-input/) | Shows in yellow what Claude is waiting for from you at the end of a reply. |

## Installation

In a Claude Code session (terminal):

```
/plugin install plan-panel --marketplace Pascal512/mods
```

Answer `y` to add the marketplace, then choose the scope.

From a shell:

```
claude plugin install plan-panel --marketplace Pascal512/mods
```

In the desktop app, where `/plugin` does not work: click + next to the input box, then Plugins, add the marketplace `Pascal512/mods`, then add the plugin.

## plan-panel

Open the panel with `/plan-panel`.

- `/plan-panel`: opens the panel and detects the current plan (see below).
- `/plan-panel path/to/plan.md`: pins this file as the displayed plan.
- `/plan-panel auto`: removes the pin and goes back to automatic detection.

The plan is detected from:

- a `.md` file with at least 3 checkboxes, created or edited during the session (Write, Edit, MultiEdit);
- an assistant reply containing a list of at least 3 checkboxes;
- otherwise, a default file in the project folder (`PLAN_DEVELOPPEMENT.md`, `PLAN.md`, `plan.md`, `TODO.md`, `docs/PLAN.md`).

The panel shows the overall progress bar, one line per group (Markdown heading) and the remaining tasks of the current group. The file is read again every 3 seconds.

## needs-your-input

Installation:

```
/plugin install needs-your-input --marketplace Pascal512/mods
```

The mod colours everything that follows a "🟡 Your turn" line (the French "🟡 À vous" works too). To have Claude write that line, add this rule to `~/.claude/CLAUDE.md`:

```markdown
At the end of a task, if you are waiting for something from me (command, question, decision, confirmation),
group it all at the very end, under a line containing exactly **🟡 Your turn**.
If there is nothing to ask me, do not write that section.
```

## Adding a mod

1. Create a `<mod-name>/` folder at the root, with `.claude-plugin/plugin.json` and `hooks/`.
2. Add an entry to `.claude-plugin/marketplace.json`, with `"source": "./<mod-name>"`.
3. Add a row to the table above.
