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

1. **Create the Supabase project.** Sign up at supabase.com, then New project. Region: Southeast Asia (Singapore).
   Plan: Pro, as decided in the plan.
2. **Create the database.** In the project open SQL Editor, paste everything in
   `supabase/migrations/20261212000000_init.sql`, and press Run.
3. **Turn on email sign-in.** Authentication > Sign In / Providers > Email is on by default. Phone login with iSMS
   can be added later.
4. **Copy two values** from Project Settings > API: the Project URL and the `anon` public key. These are safe to
   share; the service role key is not, so never paste that one anywhere.
5. **Put the first outlet online.** On the tablet that has the outlet: log in as owner, Settings > Cloud >
   Put this outlet online. Enter the URL and anon key, create the owner account, enter the brand name.
   Do the same for each other outlet, choosing the same brand.
6. **Add each outlet's tablets.** Create a tablet account (Authentication > Users > Add user), then run
   `supabase/snippets/add_outlet_tablet.sql` with its email and outlet name. On each tablet: on the first screen tap
   "Set up this tablet from the cloud", sign in with the tablet account, and pick the outlet.

## Checking the access rules

`scripts/test-db.sh` builds the database on a throwaway local Postgres and checks that a tablet sees only its
outlet, cannot change prices, cannot write into another outlet, that another business sees nothing, and more.

## Known limits

- Stock counts entered on the owner's device overwrite the cloud figure for that item.
- Removing a product is done by hiding it ("Show on the sell screen" off), not deleting.
- Two tablets editing the same table at the same moment: the last one to sync wins.
