<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/logo-dark.svg">
    <img src="docs/logo/logo-light.svg" alt="" width="96" height="96">
  </picture>
</p>

<h1 align="center">logfern</h1>

<p align="center">
  <b>Your logs, finally readable.</b><br>
  A fast log viewer that runs entirely in your browser — nothing is uploaded, ever.
</p>

<p align="center">
  <a href="https://mrddream.github.io/Logfern/"><b>Open logfern →</b></a>
  &nbsp;·&nbsp;
  <a href="README.fr.md">Lire en français</a>
</p>

<p align="center">
  <a href="https://github.com/MrDDream/Logfern/actions/workflows/deploy.yml"><img alt="Build and deploy" src="https://github.com/MrDDream/Logfern/actions/workflows/deploy.yml/badge.svg"></a>
  <img alt="100% client-side" src="https://img.shields.io/badge/100%25-client--side-86D6A0">
  <img alt="English and French" src="https://img.shields.io/badge/i18n-EN%20%7C%20FR-5FAF7C">
</p>

---

Drop a log file on the page: logfern detects the format, colours the levels, merges repeated messages,
draws a timeline you can select, and explains the errors it recognises with concrete things to check.

## Highlights

- **Automatic format detection** — plain text with levels, JSON lines, logfmt, syslog, web access logs, IIS and Windows event logs, even mixed in one file.
- **Windows event logs, natively** — open `.evtx` files directly (built-in binary decoder), or Event Viewer exports (CSV, TXT, XML) and PowerShell `Get-WinEvent | ConvertTo-Json`. Common events get readable, translated messages and a structured view (event ID, provider, log, computer, user, event data).
- **Diagnosis** — 40+ built-in rules for Windows, Linux, web servers, applications and databases (crashing services, unexpected reboots, failed logons, OOM killer, full disks, SSH brute force, TLS certificates, 5xx errors, connection pools, deadlocks…). Each one explains what it means, lists what to check with ready-to-run commands, and offers search links. A **Diagnose** view summarises every issue found in the file and filters to its entries in one click.
- **Filters in one gesture** — text or regex search with highlighting, level chips (click one to isolate it, click others to add them), source filter with suggestions, and a time range dragged on the histogram.
- **See what matters** — group messages that only differ by numbers, IDs or hex values, with their count and time span.
- **Follow the thread** — jump to the lines around an entry, filters ignored, non-matching lines dimmed.
- **Comfortable to read** — dark and light themes, adjustable spacing, text size and log font, optional line numbers, resizable details panel, keyboard navigation.
- **Several files at once** — open or drop multiple files; each one gets its own tab with its own filters and selection.
- **Big files** — up to 250,000 entries, with a progress bar while reading and parsing.
- **Private by design** — no server, no account, no tracking, fonts bundled locally. Search links open only when you click them, with personal data (IPs, e-mails, IDs, user paths) stripped from the query.

## Supported formats

| Family | Details |
| --- | --- |
| Text | `date level [thread] logger - message`, with Java/Python stack traces attached to their entry |
| JSON lines | pino / bunyan (numeric levels), Caddy access logs, Docker `json-file` wrapper |
| logfmt | `time=… level=… msg=…` |
| Syslog | RFC 3164, RFC 5424, `journalctl -o short-iso` |
| Web access | Nginx / Apache *combined*, IIS (W3C `#Fields:`) |
| Windows | native `.evtx`, Event Viewer CSV / TXT / XML exports, PowerShell JSON |
| Compression | `.gz` (decompressed in the browser) |

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `↑` `↓` or `j` `k` | Move between entries |
| `/` | Focus the search |
| `c` | Show the context of the selected entry |
| `Esc` | Close the panel / clear the search |

## Run it locally

```bash
npm install
npm run dev        # development server
npm test           # unit and UI tests (Vitest + jsdom)
npm run build      # type check + static build in dist/
```

The build is a static site: host `dist/` anywhere. Every push to `main` runs the tests and publishes
to GitHub Pages (`.github/workflows/deploy.yml`).

## Project structure

```
src/
  lib/            pure logic, no UI
    parse.ts        text, JSON, logfmt, syslog, access and IIS parsers
    windows.ts      .evtx (BinXML) decoder and Windows exports
    winEvents.ts    labels and message templates for common Windows events (EN/FR)
    diagnose.ts     diagnosis rules and search links
    view.ts         filters, grouping, histogram
    load.ts         file / text → displayable data, with progress
    samples.ts      generated sample files
  i18n/           English and French dictionaries
  components/     viewer, details and diagnosis panels, settings…
  prefs.tsx       language, theme and display preferences
docs/logo/        logo and icon (SVG)
```

### Adding a diagnosis rule

Rules live in `src/lib/diagnose.ts`. A rule has an `id`, a `platform`, a `severity`, a `test`
(a Windows provider + event IDs, or a regular expression on the message), a bilingual title,
explanation and list of steps, and a `query` used for the search links. Add a test case in
`src/lib/parse.test.ts`.

## Tech

React 19, TypeScript, Vite, Vitest. No backend.
