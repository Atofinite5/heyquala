# Quala 🐨

**Hey Quala!** — a desktop collaboration workspace built completely from scratch by **Bhargav**.
Original code, original design, original koala brand. Nothing is copied from any other app.

## What's inside

| Area | Features |
| --- | --- |
| **Board** | Four columns (To do → In progress → QA → Done), drag & drop cards, priorities, assignees, descriptions, add/edit/delete tasks |
| **Chat** | Channels (create your own), real-time messages across windows, @mentions, Enter to send |
| **Activity** | Live timeline of everything that happened in the workspace |
| **Settings** | Profile, status, workspace name, light/dark theme, JSON export, data reset |
| **Branding** | Koala mark (`build/logo.svg`), eucalyptus green + cream + charcoal palette, "Hey Quala 👋" |

Everything is persisted locally as JSON in Electron's `userData` folder
(`~/Library/Application Support/Quala/quala-store.json`).

## Run it

```bash
npm install
npm start
```

## Test it

```bash
npx electron test/harness.js   # boots the app, verifies the UI, exits 0/1
```

## Build a release

```bash
npm run pack        # → release/Quala-darwin-arm64/Quala.app
```

The `release/` folder holds the packaged application you can copy anywhere and
double-click. No code signing yet — add your Apple Developer identity later if
you want notarized builds.

## Shortcuts

- `⌘1` Board · `⌘2` Chat · `⌘3` Activity · `⌘4` Settings
- `Enter` sends a chat message, `Shift+Enter` for a new line
- `Esc` closes the task dialog

## Roadmap (for later discussions)

- API credits / billing / provider keys (to be discussed with Bhargav)
- Team sync across machines (a small server) and invites
- Agent handoff notes and webhooks
- Code signing + notarized distribution
