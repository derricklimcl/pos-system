-- Give a tablet account access to one outlet.
-- 1. In Supabase: Authentication > Users > Add user (e.g. ss15-tablet@yourdomain, a strong password, "Auto confirm").
-- 2. Fill in the email and outlet below, then run this in the SQL Editor.
insert into public.members (user_id, brand_id, merchant_id, role)
select u.id, m.brand_id, m.id, 'device'
from auth.users u, public.merchants m
where u.email = 'ss15-tablet@example.com'   -- the tablet account's email
  and m.name = 'Jiak88 SS15';               -- the outlet name as it shows in the POS
