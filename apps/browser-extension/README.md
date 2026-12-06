# Apty Browser Extension (`@apty/browser-extension`)

Chrome/Chromium extension (Manifest V3) that assembles the Apty Agent packages:

- `@apty/agent-core` (agent framework)
- `@apty/browser-runtime` (Chrome/extension runtime implementations)
- `@apty/ui` (React UI)

Built with Vite + `@crxjs/vite-plugin`.

## What this extension does

- **Side panel**: runs the main Apty Agent chat UI
- **Content script**: provides an Omni command menu and page-side helpers (e.g. element capture, fake mouse)
- **Options page**: configure providers, models, and UI settings

## Architecture (MV3)

### Background service worker (`src/entrypoints/background/`)

- Opens the side panel when the extension action icon is clicked
- Handles keyboard commands (see `manifest.json` → `commands`)
- Relays element capture events and persists the latest event to `chrome.storage.local`

### Content script (`src/entrypoints/content/`)

- Injects a React UI into the page context (using Shadow DOM + inline Tailwind CSS)
- Listens for messages such as `{ request: "open-apty-agent" }` (sent by the background command handler)
- Implements element capture mode and publishes results via `chrome.runtime.sendMessage`

### Side panel (`src/entrypoints/sidepanel/`)

- Hosts the main chat experience
- Uses workspace packages directly during development via Vite aliases (see `vite.config.ts`)

### Options page (`src/entrypoints/options/`)

- Uses `SettingsPage` from `@apty/ui`
- Wraps i18n and theme providers (`@apty/ui/i18n/context`, `@apty/ui/theme/context`)
- Persists settings with `ChromeStorageAdapter` (`@apty/browser-runtime`)

## Development

From the repository root:

```bash
pnpm install
pnpm dev
```

Or run just this workspace:

```bash
pnpm --filter @apty/browser-extension dev
```

### Load unpacked (dev)

- Open `chrome://extensions`
- Enable **Developer mode**
- Click **Load unpacked**
- Select the Vite output directory (by default `apps/browser-extension/dist/`)
- Keep the dev server running for HMR

## Build

```bash
pnpm --filter @apty/browser-extension build
```

Vite outputs to `dist/` by default (unless `build.outDir` is configured).
Load the built extension by selecting the build output directory in `chrome://extensions`.

## Reload after a rebuild

After every `pnpm build`, open `chrome://extensions` and click the reload
icon on the Apty Agent's card; reopen the side panel. Your settings survive
the reload.

## Knowledge base

Ask Dapty, Apty's built-in KB, is the only KB (owner U-3, 2026-12-05); see
[`docs/development/ask-dapty.md`](../../docs/development/ask-dapty.md). The
extension keeps no KB packs or card text.

Where the KB shows in the side panel:

- Ask Dapty's answer, as guidance, in a case's result.
- Under each cause of a check's verdict card, a "KB card <id>" link to the
  card's Confluence page, and **Open in Confluence** in the result card's
  ⋯ menu. Only the link: no card text.
- **Ask AI anyway** when Ask Dapty gave up, errored or is not set up and
  the checks found nothing; there is then no Ask Dapty answer to send. The
  policy key `kbToModel` (Preflight row "Ask Dapty text to AI") would allow
  Ask Dapty's text to an approved destination, but no current path sends
  it.
- A 4.x verdict with no files offers **Capture and reload** and the steps
  to save a HAR from the 4.x Client's service worker.

At background start-up the extension deletes what the removed KB packs
left behind: the IndexedDB databases `apty-kb-db` and `apty-kb-egress-db`,
the `kb-pack-sync` alarm and the `apty_kb_packs_changed` storage key
(`src/entrypoints/background/removed-kb-packs.ts`).

## Project structure

- `manifest.json`: MV3 manifest
- `src/entrypoints/background/`: service worker
- `src/entrypoints/content/`: content scripts (`frame-responder.ts` in every
  frame, `index.tsx` UI in the top frame, `console-bridge.ts` in the page's
  own world). The console bridge is not in `manifest.json`: the build emits
  it as `content/console-bridge.js` and the service worker registers it
  (`runtime/page-hooks-registration.ts`), so Settings can turn it off.
- `src/entrypoints/sidepanel/`: side panel UI
- `src/entrypoints/options/`: Options page

## Permissions

The extension requests powerful permissions for automation and context gathering.
See `manifest.json` for the full list (e.g. `tabs`, `scripting`, `storage`, `debugger`, `downloads`, ...); `bookmarks`, `history` and `management` are optional and requested only when turned on. Each one is justified in `docs/security/PERMISSIONS.md`.

## Testing

```bash
pnpm --filter @apty/browser-extension test
```

## License

MIT (see repository root)
