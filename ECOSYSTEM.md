# Lezeki Ecosystem: rules for every app

This app is one of five in the Lezeki Ecosystem: Lezeki (the reward app and wallet), POS System, HR App, Movra Studio and Hanpan (games, including Go-Stop). The master plan is the "Lezeki Ecosystem Plan" doc, section 1.1. App names are working names and will change.

The owner is not technical. Explain outcomes in plain business language and only ask business decisions.

## One database, one section per app (decided 14 Dec 2026)
- All apps except Hanpan share ONE Supabase project: **lezeki-pilot** (Singapore region; moves to the Pro plan before real customers). Never create another database or project for an app. The old pos-system project (Sydney) is retired: it never held data, and the POS now uses the `pos` section of lezeki-pilot (14 Dec 2026).
- Each app has its own locked section (Postgres schema) and its own database role:
  - `shared`: members, merchants, outlets, staff. Owned by the Lezeki code (GitHub `reward-wallet`).
  - `wallet`: coins and points ledger, vouchers, stamps. Owned by the Lezeki code (GitHub `reward-wallet`).
  - `pos`: owned by the `pos-system` code.
  - `hr`: owned by the HR App code.
  - `bookings`: owned by the Movra Studio code.
- An app changes only its own section. It may read what it needs from `shared`. Only the code that owns a section writes its migrations.
- Hanpan stays on Firebase and links to the wallet login and prizes later.
- AWS Malaysia is the planned future home of the wallet, if real money or large partners need it. Do not build for AWS now.

## Lezeki is the hub
- One login for everyone: Lezeki's own phone login (SMS code through iSMS) in the Lezeki web app. Other apps let
  customers "Sign in with Lezeki" (OpenID Connect, with a consent screen and a separate customer ID per app).
  Do not build a separate customer login, and do not use Supabase Auth for customers. POS staff keep their tablet PIN.
- Lezeki's customer accounts (`app_users`) are the member list. Every app stores the Lezeki member ID it receives
  on its own records (sales, bookings, staff, players) instead of keeping its own customer list.
- Never change coin or point balances directly. Only the wallet's own functions issue or redeem, so the ledger rules always apply.

## Talk to the wallet only through its fixed functions
- Apps never read or write tables in the `wallet` or `shared` sections directly. They call a small, fixed set of wallet functions, for example: look up member, get shared profile, issue coins, redeem coins, show balance.
- The coin rules live in Lezeki's code (GitHub `reward-wallet`), so these functions are Lezeki's online API. For the POS: `https://lezeki-wallet.vercel.app/api/pos/<function>` with `member`, `earn`, `coins-request`, `coins-status`, `coins-cancel` and `void` (added 15 Dec 2026). The POS sends its tablet's own sign-in token; Lezeki checks it and which outlet the tablet belongs to, and which Lezeki shop that outlet is linked to (`shared.pos_outlets`, kept by Lezeki). If the wallet later moves to AWS Malaysia, the same functions move with it under the same names, so other apps barely change.
- An app gets a customer's name and phone only after the customer taps Allow on the wallet's share screen (consent under Malaysia's PDPA). Otherwise it gets the member ID only.
- Outside partner apps get a member ID made only for them, so they cannot match customers across apps.
- Full sign-in flow: Lezeki Ecosystem Plan, section 1.2.

## Names will change
- Give every module a fixed internal key (for example `stall_portal`) and keep the names people see in one labels or settings file, so a rename never touches data or logic.

## How we work
- Until real customers use lezeki-pilot, build and test there. After that, try every database change on the test project (lezeki-test) first, then on lezeki-pilot.
- One small task per session, tested, then saved with a git commit.
- Never delete data or tables without asking first.
- Keep secret keys and database passwords out of the repository.
- At the end of a session, say which module's status in the Lezeki Ecosystem Plan should change (Not started / Prototype / Building / Live).
