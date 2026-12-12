# POS System

A point-of-sale app that any business can use: retail shops, cafes and restaurants, and service businesses.
It is the cashier part of the Jiak88 ecosystem and will connect to the Reward Wallet and other apps through an API.

## What v0.1 does

- **Many businesses on one platform.** Each business has its own products, staff, settings and sales. New businesses register themselves.
- **Staff PIN login** with roles: cashier, manager, owner.
- **Sell screen** for touch screens: product tiles by category, search, barcode scanner support (scan then Enter), quantity, item notes, item and bill discounts.
- **F&B extras** (switch on per business): dine-in or takeaway, table numbers.
- **Payments**: cash (with Malaysian 5-sen rounding and change), DuitNow QR, card, e-wallet, and split bills. Card and QR are taken on the existing terminal and recorded here.
- **SST and service charge**, prices with or without tax included.
- **Receipts** on screen and printable on 80 mm printers through the browser.
- **Sales history** with voids (owner or manager, with a reason; stock goes back).
- **Stock**: deducted on each sale, receive deliveries, stock counts, low-stock warnings.
- **Day report**: net sales, bills, payment methods (cash to expect in the drawer), sales by hour, items sold, low stock.
- **Works offline**: everything is stored on the device.
- **Reward Wallet hook**: a member phone or ID can be attached to a sale, ready for points once the wallet API exists.

## Not yet (planned next)

1. Cloud database and sync across devices (Supabase), so owners see sales from anywhere.
2. Public API and webhooks so the Reward Wallet and other apps can read sales and award points.
3. Product variants and modifiers (sizes, add-ons), open tabs and held orders, kitchen printing.
4. Direct receipt printer and cash drawer support, LHDN MyInvois e-invoicing, integrated card and QR payments.

## Running it

Requires Node 20 or newer.

```bash
npm install
npm run dev        # local development at http://localhost:5173
npm test           # unit tests for totals, tax, rounding, sales, voids and reports
npm run build      # production build in dist/
npm run build:demo # single-file demo in dist-demo/index.html
```

Demo businesses: Kopi Corner (F&B) and Mini Mart Pandan (retail). PINs: owner 1111, cashier 2222.

## Code layout

- `src/lib/` business logic with no UI: money, bill totals, sales, voids, reports, storage, demo data.
- `src/screens/` one file per screen. `src/components/` shared pieces (modal, receipt).
- Money is stored in sen (whole numbers) everywhere to avoid rounding errors.
