<div align="center">

# Kontakte DAV

**Modern, offline-first Nextcloud CardDAV contact manager built with Material 3 Expressive design for Desktop and Android.**

![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Express](https://img.shields.io/badge/Express-CardDAV_Proxy-000000?style=flat-square&logo=express&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-Offline--First-5A0FC8?style=flat-square&logo=pwa&logoColor=white)

Comfortably edit, organize, deduplicate, back up, and synchronize your Nextcloud / DAVx⁵ contacts on PC and Android with a native Material 3 Expressive experience, zero CORS headaches, and lossless vCard 3.0 / 4.0 round-tripping.

</div>

---

## Highlights

- **High-Performance CardDAV Sync** — Uses CTag short-circuiting, lightweight `PROPFIND Depth:1` ETag indexing, batched `addressbook-multiget` downloads (chunks of 50, concurrency 4), and partial-success batch uploads.
- **Full Concurrency & Edge-Case Safety** — Handles `ETag` / `If-Match` / `412 Precondition Failed` conflicts with a side-by-side diff resolver, `404` delete-vs-edit races, `401` session-expiry re-authentication (without losing local drafts), read-only/system address book detection, and safe cross-addressbook moves (`PUT` target → verify → `DELETE` source).
- **Lossless vCard 3.0 & 4.0 Engine** — Preserves unknown vendor `X-*` properties, raw `TYPE`/`PREF` parameter ordering, `KIND:group` / `MEMBER` records, 5-part `N` and 7-part `ADR` structures, pure calendar dates (`YYYY-MM-DD` and yearless `--MM-DD` with zero timezone shift), and UTF-8 byte-safe 75-octet line folding for emojis, umlauts, and CJK characters.
- **Smart Contact Tools** — Instant search (`/` shortcut), group management (`CATEGORIES` + `KIND:group`), intelligent duplicate detection & one-click lossless merge (recognizing German phone formatting), multi-format import/export (**vCard `.vcf`**, **CSV `.csv`** with formula-injection protection, **JSON `.json`**), and local IndexedDB recovery snapshots with automatic pre-import backups.
- **Native-Feeling Material 3 Expressive UI** — Built with custom M3 Expressive components (`M3Select`, `M3Switch`, tonal surfaces, spring animations, touch swipe gestures to star/delete, scrollbar-free mobile views), 4 dynamic color palettes (**Fjord**, **Salbei**, **Iris**, **Beere**), Light/Dark/System themes, and full accessibility (adjustable font scale, high contrast, reduced motion, ARIA live announcements, skip links).
- **Offline-First PWA** — Works completely offline using IndexedDB with an automatic sync queue when connectivity returns, installable on Desktop and Android.

---

## Architecture

```text
┌───────────────────────────┐        ┌──────────────────────────┐        ┌────────────────────────┐
│   React 19 + M3 Frontend  │        │  Express CardDAV Proxy   │        │   Nextcloud / SabreDAV │
│                           │  HTTP  │                          │ WebDAV │                        │
│  • Offline IndexedDB      │◄──────►│  • AES-256-GCM RAM token │◄──────►│  • PROPFIND / REPORT   │
│  • Sync Queue & Diff UI   │ Bearer │  • SSRF & Redirect Guard │  Basic │  • CTag & ETag index   │
│  • Avatar JPEG Compressor │        │  • Delta & Batch Engine  │        │  • If-Match PUT/DELETE │
│  • Lossless vCard Parser  │        │  • 12 MB Payload Support │        │  • vCard 3.0 & 4.0     │
└───────────────────────────┘        └──────────────────────────┘        └────────────────────────┘
```

**Security by design:** Nextcloud app passwords are never stored in `localStorage` or `IndexedDB`. They are encrypted in server RAM (`AES-256-GCM`) and referenced only via an opaque in-memory session token. Outbound requests enforce SSRF protection (blocking private/loopback/link-local ranges and cross-origin redirects).

---

## Backend API Overview

| Endpoint | Method | Purpose |
| :--- | :---: | :--- |
| `/api/health` | `GET` | Health & capability check (`deltaSync: true`) |
| `/api/carddav/connect` | `POST` | Validates credentials, discovers address books + read-only privileges, returns ephemeral Bearer token |
| `/api/carddav/session` | `GET` | Checks current active session and address books |
| `/api/carddav/disconnect` | `POST` | Destroys the server-side encrypted session |
| `/api/carddav/sync` | `POST` | CTag + ETag delta sync (`ctag-skip`, `delta`, or `full`) |
| `/api/carddav/fetch` | `POST` | Legacy full address book fetch |
| `/api/carddav/upsert` | `POST` | `If-Match` / `If-None-Match` save with instant `409` conflict diff & post-PUT ETag verification |
| `/api/carddav/delete` | `POST` | Conditional delete with ETag & read-only protection |
| `/api/carddav/move` | `POST` | Safe cross-addressbook move (`PUT` dest → `DELETE` source, `207` on partial success) |
| `/api/carddav/batch` | `POST` | Concurrent (4×) batch mutation endpoint with per-item partial success reporting |

---

## CardDAV & vCard Edge Cases Covered

| Category | Handling |
| :--- | :--- |
| **Concurrency (`412`)** | Sends `If-Match` on updates; on conflict, fetches latest server vCard and opens side-by-side comparison (*Use Server*, *Merge Both*, *Overwrite*). |
| **Delete-vs-Edit (`404`)** | Detects remotely deleted contacts during save and lets users either *Recreate on Nextcloud* or *Discard Locally*. |
| **vCard 3.0 ↔ 4.0** | Keeps original `VERSION`, preserves unknown `X-*` / vendor lines, maintains parameter order, and separates `KIND:group` resources from people. |
| **Encoding & Folding** | CRLF output, single-pass escaping/unescaping for `,`, `;`, `\`, and `\n`, and UTF-8 octet-aware 75-byte line folding. |
| **Dates & Timezones** | Treats `BDAY` and `ANNIVERSARY` as pure calendar dates (`YYYY-MM-DD` and yearless `--MM-DD`), eliminating UTC day shifts. |
| **Avatars (`PHOTO`)** | Client-side Canvas compression to max 512px JPEG data URIs (transparent PNGs filled cleanly on white) and explicit removal stripping stale `PHOTO` lines. |
| **Permissions & Sharing** | Detects `current-user-privilege-set` and system address books, disabling edits/creates when read-only. |
| **Session Expiry (`401`)** | Opens an inline re-auth dialog while keeping all local edits and queued changes intact, then immediately syncs. |

---

## Project Structure

```text
├── server.ts                       # Express backend proxy, encrypted RAM sessions, CardDAV routes
├── server/
│   └── carddav.ts                  # SSRF-safe CardDAV discovery, CTag/ETag delta & multiget engine
├── src/
│   ├── App.tsx                     # App shell, navigation rail/bottom bar, sync orchestrator
│   ├── index.css                   # Material 3 Expressive tokens, themes, animations, scrollbar rules
│   ├── components/
│   │   ├── m3/                     # Custom M3 Expressive UI primitives (M3Select, M3Switch)
│   │   ├── Avatar.tsx              # Squircle/circle avatars with smart German initial extraction
│   │   ├── ConflictModal.tsx       # 412 / 404 side-by-side diff & resolution dialog
│   │   ├── ContactDetailPane.tsx   # Rich contact detail view, quick actions, cross-book move
│   │   ├── ContactEditorModal.tsx  # Full editor with photo upload/remove & lossless metadata
│   │   ├── ContactListItem.tsx     # Swipe-enabled list row (swipe right: star, left: delete)
│   │   ├── DataBackupView.tsx      # vCard/CSV/JSON import, export & recovery snapshots
│   │   ├── DuplicatesView.tsx      # Duplicate review & one-click lossless merge
│   │   ├── GroupsView.tsx          # Group CRUD & member assignment
│   │   ├── PWAInstallButton.tsx    # Install prompt for Desktop & Android
│   │   ├── ReAuthModal.tsx         # 401 session-expiry re-auth keeping local drafts
│   │   └── SettingsView.tsx        # Nextcloud connection, sync stats, palettes & accessibility
│   ├── hooks/                      # Online status & PWA installation hooks
│   ├── lib/
│   │   ├── vcard.ts                # Lossless vCard 3.0/4.0, CSV & JSON backup parser/serializer
│   │   ├── duplicates.ts           # Similarity matching & lossless contact merger
│   │   ├── contactsUtils.ts        # Sorting, filtering, pure-date formatting, safe URL sanitization
│   │   ├── imageUtils.ts           # Client-side avatar resizing & JPEG compression
│   │   ├── storage.ts              # Offline-first IndexedDB persistence with localStorage fallback
│   │   ├── seedData.ts             # Deterministic German demo dataset
│   │   └── logic.test.ts           # Node unit tests for core vCard, CSV, date & merge logic
│   └── types/contacts.ts           # Shared TypeScript interfaces
├── public/                         # PWA icons & SVG mark
└── vite.config.ts                  # Vite 8 + Tailwind v4 + PWA manifest configuration
```

---

## Getting Started

### Prerequisites

- Node.js 20+
- *(Optional)* A public Nextcloud instance with an **App Password** generated under *Settings → Security → Devices & sessions*.

### Installation & Development

```bash
npm install
npm run dev
```

The app runs on `http://localhost:3000`. Without a connected Nextcloud server, it launches smoothly in local offline demo mode with 12 realistic German contacts, 4 groups, and 2 duplicate pairs to explore right away.

### Environment Variables

See `.env.example` for optional configuration:

- `SESSION_SECRET` — Optional key used to derive the in-memory AES-256-GCM encryption key (if omitted, a fresh random key is generated per server boot).
- `PORT` — Server port (defaults to `3000`).

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Express + Vite full-stack development server |
| `npm run build` | Builds the production frontend bundle into `dist/` |
| `npm start` | Starts the production Node server (`node server.ts`) |
| `npm run lint` | Runs strict TypeScript checking (`tsc --noEmit`) |
| `npx tsx --test src/lib/logic.test.ts` | Runs the unit test suite (vCard, UTF-8 folding, dates, CSV, duplicates) |

---

## Connecting Android (DAVx⁵)

1. Connect **Kontakte DAV** on your desktop to your Nextcloud instance using a dedicated App Password.
2. On Android, install **DAVx⁵** (or use your preferred CardDAV client) and sign in to the same Nextcloud server & address book.
3. Edits, groups, avatars, birthdays, and deletions sync cleanly in both directions—with automatic conflict detection if the same contact is edited on both devices simultaneously.

---

## Accessibility & Keyboard Shortcuts

- **`/`** — Jump directly to contact search
- **`Esc`** — Close open dialogs or dropdown menus
- **Arrow keys / Home / End / Enter** — Navigate custom `M3Select` dropdown menus
- **Toggles & screen readers** — Full `role="switch"` / `role="combobox"` / `role="listbox"` semantics, ARIA live announcements, skip-to-content link, 4 font sizes (`14px`–`20px`), high-contrast mode, and reduced-motion respect.

---

## License

Apache-2.0
