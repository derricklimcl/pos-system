-- Give a manager access to one outlet (merchant_id set) or every outlet in the brand (merchant_id null).
insert into public.members (user_id, brand_id, merchant_id, role)
select u.id, m.brand_id, m.id, 'manager'
from auth.users u, public.merchants m
where u.email = 'manager@example.com'
  and m.name = 'Jiak88 SS15';
