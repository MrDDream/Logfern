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
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-5FAF7C"></a>
</p>

---

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/viewer-dark.png">
    <img src="docs/screenshots/viewer-light.png" alt="The logfern viewer: level filters, timeline, log lines and the details panel with a diagnosis">
  </picture>
</p>

Drop a log file on the page: logfern detects the format, colours the levels, merges repeated messages,
draws a timeline you can select, and explains the errors it recognises with concrete things to check.

## Highlights

- **Automatic format detection** — plain text with levels, JSON lines, logfmt, syslog, web access logs, container, database and Windows event logs, even mixed in one file.
- **Windows event logs, natively** — open `.evtx` files directly (built-in binary decoder), or Event Viewer exports (CSV, TXT, XML) and PowerShell `Get-WinEvent | ConvertTo-Json`. Common events get readable, translated messages and a structured view (event ID, provider, log, computer, user, event data); coded values are spelled out (logon types, status codes, well-known SIDs, privileges, access rights). **User sessions** pair each logon with its logoff.
- **Diagnosis** — more than 60 built-in rules for Windows (services, logons, Active Directory, SQL Server, Hyper-V, Remote Desktop, scheduled tasks, BitLocker, DNS, DHCP, printing), Linux, containers and Kubernetes, web servers, applications and databases (crashing services, unexpected reboots, failed logons, OOM killer, full disks, SSH brute force, TLS certificates, 5xx errors, image pull failures, connection pools, deadlocks…). Each one explains what it means, lists what to check with ready-to-run commands, and offers search links. The **Diagnose** view summarises every issue found in the file, filters to its entries in one click and exports a Markdown report. You can add **your own rules** (a text or a Windows event ID, with your explanation and checks); error bursts and pinned lines are marked on the timeline.
- **Search that scales with you** — type words (all required), `"exact phrases"`, `-exclusions`, and field filters such as `level:>=warn`, `source:nginx` or `status:>=500`; or switch to a regular expression. Level chips, a source filter with suggestions, a time range dragged on the histogram, a **day and time-of-day filter** (one day or several, between two hours, before or after) and, for Windows logs, an **event ID filter** complete it.
- **Several files at once** — open or drop multiple files (or a `.zip`); each one gets its own tab with its own filters. **All files** merges them into a single timeline to correlate, say, an application error with the system log.
- **Incidents and novelties** — error bursts are detected and summarised (when, how many, which messages); pick a period to list the messages that appear in it for the first time, and spot rare warnings and errors.
- **Follow an identifier** — click a request, session or logon ID to see its thread across lines, and across files in the merged view.
- **Charts and comparisons** — plot a numeric field over time (average, 95th percentile, maximum…), compare a period with the one before it, or two files of the merged view.
- **Statistics, in tabs** — most frequent sources, messages, IPs, paths, HTTP statuses or event IDs among the filtered entries (click a value to filter on it), the chart, the comparisons and, for Windows logs, sessions, security and processes.
- **Windows investigation** — a **security summary** (failed logons by account, origin and reason, lockouts, account and group changes, new services and tasks, cleared logs), the **process tree** (events 4688/4689 and Sysmon 1/5, with command lines and durations) and **Remote Desktop sessions** (connection, disconnection, reconnection, sign-out).
- **See what matters** — group messages that only differ by numbers, IDs or hex values; pin entries and attach notes (included in the report); show the gap since the previous line; jump to a time; view the lines around an entry.
- **Comfortable to read** — dark and light themes, adjustable spacing, text size and log font, local time or UTC, details panel on the right or below, resizable columns, custom highlights, saved filters, indented JSON and SQL, stack traces with library frames folded. Works on a phone, and passes an automated accessibility check in both themes.
- **Export** — the filtered entries as text, CSV (one column per field) or JSON; the diagnosis as a Markdown report or a **printable page** (or PDF) with the timeline; and your **settings** (saved filters, highlights, line formats, rules, display) as a file to move to another computer.
- **Big files** — up to 250,000 entries. Parsing runs in a background worker and the list scrolls continuously, so the page stays responsive.
- **Works offline** — installable; once loaded, it runs without a connection. Installed, it can be chosen in “Open with” for log files. Paste a log with Ctrl+V on the home page, or drop a whole folder. In Chrome and Edge it also lists recent files with their last filters (kept on your device), opens a whole folder, and follows a file live as it grows.
- **Private by design** — no server, no account, no tracking, fonts bundled locally. A Content Security Policy (`connect-src 'none'`) makes the browser itself refuse any network request from the page. Search links open only when you click them, with personal data (IPs, e-mails, IDs, user paths) stripped from the query.

## Supported formats

| Family | Details |
| --- | --- |
| Text | `date level [thread] logger - message`, with Java/Python stack traces attached to their entry; or your own format, described once with a regular expression |
| Tables | CSV and TSV with a header row: every column becomes a searchable field |
| JSON lines | pino / bunyan (numeric levels), Caddy and Traefik access logs, Docker `json-file`, `journalctl -o json`, AWS CloudTrail |
| logfmt | `time=… level=… msg=…` |
| Syslog | RFC 3164, RFC 5424, `journalctl -o short-iso`, HAProxy |
| Web | Nginx / Apache *combined* access logs, Apache error log, IIS (W3C `#Fields:`) |
| Containers | Kubernetes CRI container logs, klog (kubelet, API server) |
| Databases | PostgreSQL, MySQL / MariaDB error logs |
| Mobile | Android logcat (`threadtime`, `brief`) |
| Windows | native `.evtx`, Event Viewer CSV / TXT / XML exports, PowerShell JSON |
| Archives | `.gz` and `.zip` (decompressed in the browser) |

## Search syntax

| Example | Meaning |
| --- | --- |
| `error timeout` | entries containing both words |
| `"connection refused"` | exact phrase |
| `-healthcheck` | exclude a word |
| `level:error` · `level:>=warn` | a level, or that level and above |
| `source:nginx` · `-source:cron` | filter or exclude a source |
| `status:>=500` · `method:POST` | any field of the file (`:` contains, `:=` equals, `>` `>=` `<` `<=` compare) |
| `id:4625` · `-id:4624` | a Windows event ID |
| `file:app.log` | one file, in the merged view |

## Screenshots

| Home | Detected issues |
| --- | --- |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.png"><img src="docs/screenshots/home-light.png" alt="Home page with the drop zone and sample files"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/diagnosis-dark.png"><img src="docs/screenshots/diagnosis-light.png" alt="Diagnose panel listing the issues found in the file"></picture> |

Regenerate them with `npm run screenshots` (they are also produced by each CI run).

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `↑` `↓` or `j` `k` | Move between entries |
| `/` | Focus the search |
| `c` | Show the context of the selected entry |
| `b` | Pin or unpin the selected entry |
| `Esc` | Close the suggestions, the panel, then clear the search |
| `?` | Help, shortcuts and the guided tour |
| `←` `→` on a tab | Switch file; `Delete` closes it |

## Run it locally

```bash
npm install
npm run dev        # development server
npm run lint       # oxlint
npm test           # unit and UI tests (Vitest + jsdom)
npm run build      # type check + static build in dist/
npm run e2e        # browser tests against the build (Playwright: features, accessibility, mobile)
```

The build is a static site: host `dist/` anywhere. Every push to `main` runs lint, unit tests, the
build and the browser tests, then publishes to GitHub Pages (`.github/workflows/deploy.yml`).

## Project structure

```
src/
  lib/            pure logic, no UI
    parse.ts        text, JSON, logfmt, syslog, access and IIS parsers
    formats.ts      Kubernetes, logcat, Apache error, PostgreSQL, MySQL, HAProxy, Traefik, CloudTrail
    windows.ts      .evtx (BinXML) decoder and Windows exports
    winEvents.ts    labels and message templates for common Windows events (EN/FR)
    diagnose.ts     diagnosis rules and search links
    query.ts        search syntax
    view.ts         filters, grouping, histogram
    stats.ts        most frequent values
    merge.ts        merged view of several files
    report.ts       Markdown diagnosis report
    zip.ts          .zip reader
    load.ts         file / text → displayable data, with progress
    loadWorker.ts   the same, in a Web Worker (driven by loadClient.ts)
    incidents.ts    error bursts, new and rare messages, identifiers to follow
    series.ts       field chart data, period and file comparison
    sessions.ts     Windows logon and Remote Desktop sessions
    winSecurity.ts  security summary of a Windows log
    processes.ts    process tree (4688 / 4689, Sysmon)
    csv.ts          CSV / TSV tables
    customFormat.ts user-defined line format
    suggest.ts      search suggestions
    pretty.ts       JSON / XML / SQL formatting, stack-trace folding
    export.ts       CSV and JSON export
    download.ts     file downloads created in the browser
    recent.ts       recent files (IndexedDB, Chromium)
    samples.ts      generated sample files
  i18n/           English and French dictionaries
  components/     viewer (Viewer assembles Toolbar, FilterBar, Histogram, LogList and the side panels), tabs, settings…
  saved.ts        saved filters, highlights, formats and rules; settings export / import
  whatsnew.ts     release notes shown after an update
  prefs.tsx       language, theme and display preferences
  saved.ts        saved filters, highlights and search history
e2e/              Playwright tests
docs/logo/        logo and icon (SVG)
```

### Adding a diagnosis rule

For a rule of your own, use “Add a rule” in the Diagnose panel: it is stored in your browser and travels with
the exported settings. The steps below are for rules built into logfern.

Rules live in `src/lib/diagnose.ts`. A rule has an `id`, a `platform`, a `severity`, a `test`
(a Windows provider + event IDs, or a regular expression on the message), a bilingual title,
explanation and list of steps, and a `query` used for the search links. Add a sample line to the table in
`src/lib/diagnose.test.ts`: every rule must have one.

## Tech

React 19, TypeScript, Vite, Vitest, Playwright. No backend, no runtime dependency besides React and the bundled fonts.

## License

[MIT](LICENSE). The test fixture `src/lib/fixtures/security.evtx` comes from the
[evtx](https://github.com/omerbenamram/evtx) project (Apache-2.0).
