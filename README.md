# POS System

A point-of-sale app that any business can use: retail shops, cafes and restaurants, and service businesses.
It is the cashier part of the Lezeki Ecosystem and connects to Lezeki (the reward app and wallet) through Lezeki's wallet
functions. Ecosystem rules: [ECOSYSTEM.md](ECOSYSTEM.md).

## What v0.1 does

- **Many businesses on one platform.** Each business has its own products, staff, settings and sales. New businesses register themselves.
- **Staff PIN login** with roles (Owner, Manager, Supervisor, Cashier, Waiter, or your own) and a permission switch per role for discounts, open items, table moves, voids, refunds, till, reports, products and settings.
- **Till**: open with a cash float, pay in / pay out, close with a note-by-note cash count showing over or short.
- **Table map** (F&B): tables by section, open a table, add items, save and come back, move table, takeaway orders.
- **Modifiers**: groups like sugar level or takeaway cup, with prices, pick-one or pick-many, plus preset remarks.
- **Preset discounts** (percent or amount, optional cap, categories and start/end dates) and **payment types** the business sets up, each with its own 5-sen rounding switch.
- **Order screen** for touch screens: category list and item tiles, search, barcode scanner support (scan then Enter), quantity, item notes, item and bill discounts.
- **Payments**: split bills across payment types, change for cash. Card and QR are taken on the existing terminal and recorded here.
- **SST and service charge**, prices with or without tax included.
- **Receipts** on screen and printable on 80 mm printers through the browser.
- **Sales history** with voids (same-day mistakes) and refunds (money given back later), each with a reason; stock goes back.
- **Open items** typed at the till, and **pax** (number of diners) per table.
- **Stock**: deducted on each sale, receive deliveries, stock counts, low-stock warnings.
- **Day report**: net sales, bills, pax, average per bill and per pax, refunds, payment types, categories, sales by hour, items sold, low stock, monthly target progress, CSV export.
- **Works offline**: everything is stored on the device.
- **Lezeki hook**: a member phone or ID can be attached to a sale, ready for coins once Lezeki's wallet functions exist.

- **Cloud (optional)**: Supabase database with per-business access rules. Tablets sync sales, tills and shared table
  orders, download the menu, and keep working offline. Owners get an "All outlets" view. See [docs/cloud-setup.md](docs/cloud-setup.md).

## Not yet (planned next)

1. Hosting the app at a web address for the tablets.
2. Connect to Lezeki's wallet functions so sales with a member issue coins and coins can be spent at the till.
3. Kitchen order printing, combo meals, member pricing levels.
4. Direct receipt printer and cash drawer support, LHDN MyInvois e-invoicing, integrated card and QR payments.

## Running it

Requires Node 20 or newer.

```bash
npm install
npm run dev        # local development at http://localhost:5173
npm test           # unit tests: totals, tax, rounding, sales, voids, refunds, tills, reports, cloud sync
./scripts/test-db.sh  # database access-rule tests on a throwaway Postgres (run as a non-root user)
npm run build      # production build in dist/
npm run build:demo # single-file demo in dist-demo/index.html
```

Demo businesses: Jiak88 SS15 (F&B, real menu with modifiers and 72 tables) and Mini Mart Pandan (retail). PINs: owner 1111, cashier 2222.

## Code layout

- `src/lib/` business logic with no UI: money, bill totals, sales, voids, reports, storage, demo data.
- `src/screens/` one file per screen. `src/components/` shared pieces (modal, receipt).
- Money is stored in sen (whole numbers) everywhere to avoid rounding errors.
