-- SettleKaro: remember whether a payment was made in cash or by UPI.
-- How to use: Supabase > SQL Editor > New query > paste all of this > Run. Run 001_payments.sql first.
-- Existing groups, expenses and payments are kept. Safe to run twice.
-- If you ever run 001 again, run this one again after it.

begin;

-- 1. A new optional column. Older payments simply have it empty.
alter table public.payments add column if not exists method text check (method in ('cash', 'upi'));

-- 2. Send it back with each payment.
create or replace function public.get_payments(p_code text)
returns json language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(json_agg(json_build_object(
    'id', p.id, 'from', p.from_friend, 'to', p.to_friend,
    'amount', p.amount, 'status', p.status, 'method', p.method, 'created_at', p.created_at) order by p.created_at), '[]'::json)
  from public.payments p join public.trips t on t.id = p.trip_id
  where t.code = p_code and t.deleted_at is null;
$$;

-- 3. Accept it when a payment is added. The old version is replaced, so there is only ever one.
drop function if exists public.add_payment(text, text, text, integer, boolean);
create or replace function public.add_payment(p_code text, p_from text, p_to text, p_amount integer, p_confirmed boolean, p_method text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_trip public.trips%rowtype;
  v_from public.friends.id%type;
  v_to public.friends.id%type;
  v_members jsonb;
begin
  -- "for update" makes two phones take turns, so the same payment can't be added twice at once.
  select * into v_trip from public.trips where code = p_code and deleted_at is null for update;
  if not found then raise exception 'This trip no longer exists.'; end if;

  if p_amount is null or p_amount < 1 or p_amount > 10000000 then
    raise exception 'Enter an amount between ₹1 and ₹1,00,00,000.';
  end if;
  if p_method is not null and p_method not in ('cash', 'upi') then
    raise exception 'Pick Cash or UPI.';
  end if;
  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'Pick two different people.';
  end if;

  -- Both people must be on THIS trip.
  v_members := (public.get_trip(p_code))::jsonb -> 'friends';
  if (select count(*) from jsonb_array_elements(v_members) m where m ->> 'id' in (p_from, p_to)) <> 2 then
    raise exception 'That person is not on this trip.';
  end if;
  select id into strict v_from from public.friends where id::text = p_from;
  select id into strict v_to from public.friends where id::text = p_to;

  if exists (select 1 from public.payments where trip_id = v_trip.id
             and from_friend = v_from and to_friend = v_to and status = 'waiting') then
    raise exception 'A payment between these two is already waiting to be confirmed.';
  end if;
  if (select count(*) from public.payments where trip_id = v_trip.id) >= 300 then
    raise exception 'This trip has reached its limit of 300 payments.';
  end if;

  insert into public.payments (trip_id, from_friend, to_friend, amount, status, method)
  values (v_trip.id, v_from, v_to, p_amount, case when p_confirmed then 'confirmed' else 'waiting' end, p_method);
end $$;

revoke all on function public.add_payment(text, text, text, integer, boolean, text) from public;
grant execute on function public.add_payment(text, text, text, integer, boolean, text) to anon, authenticated;

commit;

-- Tell Supabase to notice the change straight away.
notify pgrst, 'reload schema';
