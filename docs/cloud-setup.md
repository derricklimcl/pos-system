# Putting the POS online

The POS works on its own on each tablet. The cloud (Supabase) adds: sales backed up, the owner seeing every
outlet from anywhere, several tablets in one outlet sharing table orders, and the menu edited once for all tablets.

## How it fits together

- **Brand**: your business group, e.g. Jiak88. The owner account sees every outlet in it.
- **Outlet**: one shop or restaurant, e.g. Jiak88 SS15. Menu, tables, staff, sales and tills belong to an outlet.
- **Tablet account**: one login per outlet for its tablets. It can upload sales but cannot change the menu.
- Staff still log in on the tablet with their 4-digit PIN.
- If the internet drops, tablets keep selling and upload when it returns. The top bar shows "Offline, 3 to upload".

## One-time setup

1. **The database is lezeki-pilot** (Singapore), shared by all Lezeki Ecosystem apps. The POS keeps its tables in
   its own locked `pos` section. Do not create another Supabase project for the POS.
2. **Create the POS section's tables** (already done on lezeki-pilot, 14 Dec 2026). For a new database: run
   `database/platform/001_sections.sql` from the reward-wallet repo, then paste
   `supabase/migrations/20261214000000_pos_section.sql` into the SQL Editor and press Run. Then in
   Integrations > Data API > Settings, add `pos` to the exposed schemas.
3. **Email sign-in** for owners and tablets is on (Authentication > Sign In / Providers > Email). The Site URL
   (Authentication > URL Configuration) is the live POS address, so confirmation links open the POS.
   Customers never use this login: they sign in with Lezeki.
4. **Two values** connect the POS: the Project URL (in `.env.production`) and the `anon` public key from
   Project Settings > API Keys, set in Vercel as `VITE_SUPABASE_ANON_KEY`. The service role key must never be
   pasted anywhere.
5. **Put the first outlet online.** On the tablet that has the outlet: log in as owner, Settings > Cloud >
   Put this outlet online. Enter the URL and anon key, create the owner account, enter the brand name.
   Do the same for each other outlet, choosing the same brand.
6. **Add each outlet's tablets.** Create a tablet account (Authentication > Users > Add user), then run
   `supabase/snippets/add_outlet_tablet.sql` with its email and outlet name. On each tablet: on the first screen tap
   "Set up this tablet from the cloud", sign in with the tablet account, and pick the outlet.

## Lezeki coins at the till

- Needs the outlet online (Settings > Cloud), and the outlet linked to its Lezeki shop. Lezeki keeps that link
  (`shared.pos_outlets` in lezeki-pilot); Jiak88 SS15 (`m-jiak88-ss15`) is linked. Ask Lezeki to link another outlet.
- Find the member: tap **Scan** and hold up the customer's Lezeki code (Lezeki app, My code), or type their phone
  number and press Enter. A handheld barcode scanner pointed at the code also works.
- The sale earns the shop's cashback in coins (5% at the pilot shops, more in off-peak hours) on the part paid in
  money. If the internet is down, the coins are sent when it is back.
- **Pay with coins**: pick "Lezeki coins" when paying, enter the amount (100 coins = RM1), and the customer
  approves on their phone. The till waits and records it when approved.
- Voiding a sale takes back the coins it earned and returns the coins the customer paid with. A sale partly paid
  with coins is voided, not refunded.

## Checking the access rules

`scripts/test-db.sh` builds the database on a throwaway local Postgres and checks that a tablet sees only its
outlet, cannot change prices, cannot write into another outlet, that another business sees nothing, and more.

## Known limits

- Stock counts entered on the owner's device overwrite the cloud figure for that item.
- Removing a product is done by hiding it ("Show on the sell screen" off), not deleting.
- Two tablets editing the same table at the same moment: the last one to sync wins.
