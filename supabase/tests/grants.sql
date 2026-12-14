-- Visitors (anon) must not reach the pos section at all; signed-in accounts (authenticated) may.
\set ON_ERROR_STOP on
do $$ begin
  if has_schema_privilege('anon', 'pos', 'usage') then raise exception 'FAILED: visitors can enter the pos section'; end if;
  if not has_schema_privilege('authenticated', 'pos', 'usage') then raise exception 'FAILED: signed-in accounts cannot enter pos'; end if;
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'pos' and c.relkind = 'r' and not c.relrowsecurity) then
    raise exception 'FAILED: a pos table has no row level security';
  end if;
  if has_function_privilege('anon', 'pos.create_brand(text, text)', 'execute') then raise exception 'FAILED: visitors can create brands'; end if;
  raise notice 'ok: pos section is closed to visitors and every table has row level security';
end $$;
