# Yamie Orders & Repairs

Order Desk (V3.1) and Repair Desk (V1.8) in one app: one login, one icon, one APK, one website.
Started 1 Dec 2026. The old Order Desk and Repair Desk sites keep running until this app is checked.

## How it fits together
- `web/index.html` — **shell**: login (staff name + 4-digit PIN), first-start setup, one auto-lock, and two full-screen frames.
  The sections switch with the burgundy button in each top bar (📋 Orders / 🛠 Repairs, with the other section's task count).
- **Design (1 Dec, Praveen's mock-ups "Yamie Care Desk")**: sign-in page (User ID or mobile + 4-digit PIN, Remember me, Forgot password → ask admin; server `login` accepts `who` = name / staff id / mobile), desktop sidebar + top bar with search, bell and user menu; mobile header, search, bottom nav (Home, Orders, Repairs, Customers, More). Shell pages: Alerts, Ready for Delivery, Pending Approvals, Follow-ups, Due Today, Overdue, Active, Customers (+ customer card), Advances & Payments, Job Calendar, Vendors & Workshops, Reports, Settings, More, Search. Sections send records (`recs`, `pays`, grouped `tasks`) in `YOR.summary`.
- **Sections on a computer inside the shell** (`body.emb.desk`, from 720 px wide with a mouse): full-width web workspace — title bar + tab row (Overview, Orders/Jobs, Reports, More, + Enquiry/New) instead of the old left sidebar, Care Desk colours. Orders list is a sortable full-width table (`tableHtml()` in `src/orders/js/16-shell.js`; click a header to sort); opening an order shows list + detail side by side. Repairs keeps its jobs table + side panel. `test/desk_ui.py` checks it.
- **Home** (in the shell, first screen after login): gold rates, quick actions (new enquiry / repair, Orders, Repairs, Price Check, Grand orders), Orders tiles, Repairs tiles, Today, and one Needs-action list for both. Figures come from the sections (`YOR.summary`, sent with each bell update), so they match the sections' lists and work offline. Tiles open the section at that list (`window.YOR_go` in each section: `{filter}`, `{id}`, `{new:1}`, `{grand:1}`). Each section's ⌂ Home button (badge = everything waiting) and the phone's back button return here.
- `web/orders/` — **Orders** section = Order Desk V3.1. Built from `src/orders/` with `npm run build` (never edit `web/orders/index.html`).
- `web/repairs/index.html` — **Repairs** section = Repair Desk V1.8 (built file, edited in place; `tools/patch-repairs.py` records the changes made when merging).
- Sections find the shell at `window.parent.YOR` (`EMB` in their code): `lock`, `logout`, `show(section)`, `act` (activity for auto-lock), `count` (task badges), `ready`, `native(k)` (phone bridge), `reload`, `version`. Opened on their own (no shell) they work as before.
- Sections keep their own local keys: Orders `yod_*`, Repairs `yrd_*`; the shell writes the token into both (`yor_token`, `yod_token`, `yrd_token`). `localStorage.yor_api` points every part at another server (tests).

## Server (Netlify functions)
- `netlify/functions/orders.mts` → `/api/o/*` (Blobs store `yamie-order`), `netlify/functions/repairs.mts` → `/api/r/*` (store `yamie-repair`). Same code as the old apps apart from paths and the store.
- `netlify/lib/team.mts` — shared staff store `yamie-team`: `cfg/users`, `meta/secret`, `lock/<uid>`, `meta/teamv`. A login token works in both sections; adding / disabling staff or changing a PIN in either section applies to both. **Permissions stay per section** (each section's Settings → Permissions).
- **Users & sign-in** (shell → Settings / sidebar, admin): one staff list for Orders and Repairs — add staff (name, mobile, role, PIN), edit, reset PIN, block/unblock; auto-lock minutes for both; links to each section's role permissions. Saved through the Orders section (`window.YOR_staff` in `src/orders/js/16-shell.js` → `/api/o/user`, `/api/o/settings`). `test/users_ui.py`.
- **Common backup & restore** (shell → Settings → Backup & restore, admin): one `yamie-care-desk-backup-*.zip` (YBK format, appId `care-desk`) with both sections; record keys prefixed `o:` / `r:`, staff logins once; the shell routes calls to `/api/o/bk/*` and `/api/r/bk/*`. Restore takes Care Desk backups and old Order Desk / Repair Desk backups (those go into their own section only). Replace or add & update; staff are merged, never removed. `test/backup_ui.py make|restore`.
- Backup & restore also still per section (Orders: More → Backup; Repairs: More → Settings & backup). A backup also carries the staff list; a restore **merges** staff: same id or name keeps the PIN already here, new names are added, the untouched first-start Admin is replaced. Restores never delete staff. Old Order Desk / Repair Desk backups (`.zip`) restore here as they are.
- Env (Netlify): `ADMIN_PIN` (first start, else 1986), optional `APP_SECRET`, `PC_SHOP_KEY` + optional `PC_URL` (Price Check link for design search, same as Order Desk).
- Price Check still sends orders to the old Order Desk (`/api/pc-order`). The same endpoint exists here at `/api/o/pc-order`; switch Price Check's Order Desk link when the old app is retired. `/new?o=<id>` opens that enquiry in Orders.

## Automatic updates
- Web (everything the staff see): the APK and browsers load the live site, so a new deploy reaches them on the next open. While open, the shell checks `web/version.txt` every 2 min and when the app comes back to the front; it reloads by itself at a safe moment (sign-in page, shell pages, or back from 30 s+ in the background with no section form/sheet open) and shows "Updated to the latest version"; otherwise a Reload bar shows. `test/update_ui.py`.
- Android app itself (only when `android/` changes): the shell asks GitHub releases every 6 h for a newer `orders-repairs-vN` than the installed versionName and offers **Update** (downloads the APK; Android asks once to install, data stays).

## Icons (Service Desk logo, 2 Dec)
- Source `branding/service-desk-logo.png` (circular, transparent corners). `python3 tools/make-icons.py` writes every icon: Android `mipmap-*/ic_launcher.png` + `ic_launcher_round.png` (48 dp, 2 dp margin), adaptive `mipmap-anydpi-v26/` with `ic_launcher_foreground.png` (logo = 66 dp safe zone of 108 dp) on `@color/ic_launcher_background` #FBF4F1; web `icon-192/512.png`, `icon-maskable-512.png` (inner 78 %), `apple-touch-icon.png` (180, ivory, no transparency), `favicon.ico` (16/32/48) + `favicon-32.png`. Shell, Orders and Repairs pages link these files. APK label "Service Desk", PWA name "Yamie Service Desk".

## Android
- `android/` — package `com.yamie.ordersrepairs`, label "Orders & Repairs", keystore `android/app/yamie-orders-repairs.keystore` (alias `yamie`, password `yamieor26`; every update must use it).
- The APK opens the **live site** https://yamie-orders-repairs.netlify.app (no bundled pages, no "Reload app" downloads): web changes reach phones at once. Without internet it opens the copy kept from the last visit and the sections show their saved data.
- Bridge `YamieNative` is the Order Desk one (WhatsApp cards, calls, contacts, Downloads, printing, reminders). The shell merges both sections' reminders into one phone list (`o:` / `r:` keys); a tapped notification opens the right section.
- GitHub Actions on changes under `android/` → Release `orders-repairs-vN` (`Yamie-Orders-Repairs-v1.0.N.apk`).

## Test locally
```
npm install && npm run build
PORT=8788 node test/server.mjs                 # both APIs on an in-memory store; serves web/
node test/shared-login.mjs                     # 23 checks: one login, staff merge on restore, locks, permissions (fresh server)
node test/api-flow.mjs ; node test/noadv.mjs   # Order Desk rule checks (fresh server each)
PORT=8789 node test/server.mjs ; python3 test/shell_ui.py   # shell walkthrough, screenshots /tmp/shots/shell-*
python3 test/ui_flow.py                        # Orders walkthrough (server on 8789 with PC_SHOP_KEY=testkey PC_URL=http://localhost:8792 + node test/pc-mock.mjs; needs /tmp/pc1.jpg and /tmp/ring.jpg)
```

## Diamond Size Calculator (`web/diamond/`)
Lab-grown diamond carat ↔ mm calculator, shared with Yamie Price Check (same files on the `price-check` branch — edit here, copy there).
- `gems.js` — shape master (30 shapes; 14 one-carat presets from the Yamie spec, the rest marked *estimate*), engine (cbrt scaling, round = avg diameter² × depth × 0.0061, fancy = L × W × D × k calibrated to each preset), constant-volume proportion edits, face-up area from real outline, validation, spec / render-prompt text, photoreal asset library slots (all `src: null` = missing).
- `render.js` — 3D faceted mesh per shape and cutting style (brilliant, step, rose, old cut), top / 45° / side / pavilion, true mm scale, overlays (dimensions, grid, ruler, crosshair, girdle outline, shadow). Labelled “3D facet model — not a photographic render”.
- `app.js` — modes Carat→Size, Size→Carat, Custom (constant volume), Compare (5 slots, presets, overlay); fixed 20 px/mm / fit / actual size (per-device calibration by bank card 85.60 mm or ruler, `localStorage.yd_cal`); export PNG / transparent / with dimensions, share, saved configs (`yd_saved`), share link in URL hash.
- `assets/` — render library (YAMIE Photoreal Diamond Library, Dec 2026): one folder per shape with `metadata.json`, `<view>.png` (export master), `<view>.webp` (preview), `thumbnail.webp`. 32 views available: top for all 30 shapes, plus round 45° and side; no pavilion. AI-generated photoreal-style illustrations, not photographs. `manifest.json` is what the app reads; rebuild it with `python3 tools/diamond-assets.py` after adding files (it re-measures each silhouette bounding box from the PNG alpha and applies `overrides.json` display rotations). Library folder names map to shape ids in `GEM.ASSET_IDS`.
- A render is drawn only when it shows the stone as asked: same view and angle (±3°), the shape's standard cut, and for top views a length-to-width within 4.5% of the calculated stone. It is scaled uniformly from its silhouette bounding box (never stretched). Otherwise the 3D model is drawn and the badge says why. At presets this rules out emerald, elongated cushion, rectangular radiant, heart, straight and tapered baguette, trapezoid, bullet, lozenge and star.
- Price Check gets a WebP-only copy (`--out … --png-base https://yamie-orders-repairs.netlify.app/diamond/assets/`); its exports fetch the PNG masters from this site (CORS header in netlify.toml) and fall back to WebP offline.
- Service Desk: sidebar “Diamond Size”, quick tile, More page; iframe `#f-diamond`, loaded on first open.
- Tests: `python3 test/diamond_ui.py` (static server on :8765 serving `web/`), `python3 test/shell_diamond.py` (after `shell_ui.py` on :8789).

## New stock (8 Dec 2026) — Orders section, Orders v3.2
Moved here from Yamie Core at Praveen's request. Orders list → **New stock** (also Vendors & Workshops in the shell; `YOR_go({ns:1})`).
- **Bills** (Yamie / Grand): date, supplier or handmade smith, item, purity 22K/18K/14K/9K, pcs, gross, less tag wt (pcs × wt), less stone wt, net, making %, stone charges, hallmarking (pcs × ₹/pc unless typed), delivery; smith bills also gold rate and polishing. One item at a time → Add to bill → list with Edit / Delete; asks "more of the same item?".
  - Supplier: fine payable = net × making % (25.30 × 95% = 24.035 g).
  - Handmade smith: received weight goes to the smith account at their calculation point; making = weight × making % × rate (118.3 × 2.5% × 11,900 = ₹35,194.25) + polishing.
- **Smith & supplier accounts** (per brand + name): bills post automatically; Issue gold (bullion × purity ÷ calculation point = 108.824; alloy 8.824; total issue 117.647 — Praveen's method), Settle by RTGS (fine ÷ 99.5 × rate + HUID/other + GST 3%), Settle in bullion (fine ÷ 99.9), opening balance, adjustments; running balance; print.
- Math shared: `netlify/lib/newstock.mjs` (server import; `build.mjs` includes it in the Orders page). Client `src/orders/js/17-newstock.js`. API `/api/o/np`, `np/save`, `np/del`, `np/acct` (GET/POST), `np/acct/del`; store keys `np/<YYYY-MM>`, `np/suppliers`, `np/parties`, `np/led/<k>`.
- Permissions (Orders → Permissions): `newStock` (enter, own bills), `newStockAll` (all bills, edit any, delete), `nsAcct` (accounts). Admin has all; managers get newStock by default; newStockAll and nsAcct only when ticked.
- Tests: `node test/newstock.mjs` 11/11 (fresh server), `python3 test/newstock_ui.py`.
- v3.3: **📦 Packing list** on each New stock bill — A4 portrait, weights only (item, purity, pcs, gross, tag, stone, net, note, totals, Packed / Checked / Received by). No making, fine weight or amounts. `nsPack()`.

## CZ → diamond weight converter (23 Dec 2026) — Orders v3.4, shared with Price Check 1.11.25
- **Engine** `netlify/lib/cz.mjs` (one copy, used by the server, the Orders page and Price Check): diamond ct = CZ ct × 3.52 ÷ SG (5.60–6.00, default 5.80); full precision, `czFmt` rounds for display only and adds decimals for tiny stones. **Window** `src/cz/ui.js` + `src/cz/ui.css` (`CZU`). `node build.mjs` puts both in the Orders page and writes `web/cz/cz.js`; copy that file to `web/cz/cz.js` on the `price-check` branch after any change.
- **Where**: Enquiry / Edit items → 10. Stones → Convert CZ Weight (every CZ stone of the item is a stone group: Centre, Side, Halo, Pavé…); shell → CZ to Diamond (sidebar, Home, More); Orders → More.
- **Data** (no migration): the CZ stone row becomes a diamond row, so only one is priced. `stone.cz` = original CZ weight + unit, SG, type, count, estimated ct / g / cents, average, range, rate, value, `at`, `by`, `byId`, `orig` (the CZ row, for Restore CZ); `stone.grp` = group name. The server recalculates the record and stamps time and staff (`czStamp`). `stoneCharge()` uses the full-precision estimate while `ct` still shows its rounded text.
- **Actual weight**: `stone.act` = { ct, at, by }, typed at Receive in store (`recv.dia`) or in Final price; a scanned tag fills it when there is one group. The server refuses `final_ok` while a converted stone has no actual weight. The estimate stays in `stone.cz`; Overview compares both.
- **Diamond rates**: More → Diamond rates (`settings.diaRates` = { natural, lab: [{ upto, rate }] }, by the weight of one stone; permission rates or settings; `/api/o/diarates`). Copy from Price Check reads its `diaCard`.
- **From Price Check**: `/api/o/pc-order` items may carry `cz: [{ grp, wt, unit, sg, type, n, rate }]`.
- Tests: `node test/cz-engine.mjs`, `python3 test/cz_ui.py` (fresh server on :8789); Price Check: `tools/cz_ui.py` on its branch.
