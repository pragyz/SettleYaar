-- SettleKaro: record payments between friends ("I've paid" and "Got it").
-- How to use: Supabase > SQL Editor > New query > paste all of this > Run.
-- It only ADDS things. Existing trips, friends and expenses are not changed. Safe to run twice.

begin;

-- 1. The new tab. The id types are copied from the existing tabs so they always match.
do $$
declare trip_type text; friend_type text;
begin
  select format_type(atttypid, atttypmod) into strict trip_type
    from pg_attribute where attrelid = 'public.trips'::regclass and attname = 'id';
  select format_type(atttypid, atttypmod) into strict friend_type
    from pg_attribute where attrelid = 'public.friends'::regclass and attname = 'id';
  execute format($t$
    create table if not exists public.payments (
      id uuid primary key default gen_random_uuid(),
      trip_id %s not null references public.trips(id) on delete cascade,
      from_friend %s not null references public.friends(id),
      to_friend %s not null references public.friends(id),
      amount integer not null check (amount between 1 and 10000000),
      status text not null check (status in ('waiting', 'confirmed')),
      created_at timestamptz not null default now(),
      check (from_friend <> to_friend)
    )$t$, trip_type, friend_type, friend_type);
end $$;

create index if not exists payments_trip_idx on public.payments (trip_id);

-- 2. Lock the tab: the app can't read or write it directly.
alter table public.payments enable row level security;
revoke all on public.payments from public, anon, authenticated;

-- 3. The only four requests the app can make. Each one must show the trip's code.
create or replace function public.get_payments(p_code text)
returns json language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(json_agg(json_build_object(
    'id', p.id, 'from', p.from_friend, 'to', p.to_friend,
    'amount', p.amount, 'status', p.status, 'created_at', p.created_at) order by p.created_at), '[]'::json)
  from public.payments p join public.trips t on t.id = p.trip_id
  where t.code = p_code and t.deleted_at is null;
$$;

create or replace function public.add_payment(p_code text, p_from text, p_to text, p_amount integer, p_confirmed boolean)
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

  insert into public.payments (trip_id, from_friend, to_friend, amount, status)
  values (v_trip.id, v_from, v_to, p_amount, case when p_confirmed then 'confirmed' else 'waiting' end);
end $$;

create or replace function public.confirm_payment(p_code text, p_payment_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.payments p set status = 'confirmed' from public.trips t
   where p.id = p_payment_id and t.id = p.trip_id and t.code = p_code and t.deleted_at is null;
  if not found then raise exception 'That payment is no longer there.'; end if;
end $$;

create or replace function public.delete_payment(p_code text, p_payment_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.payments p using public.trips t
   where p.id = p_payment_id and t.id = p.trip_id and t.code = p_code and t.deleted_at is null;
  if not found then raise exception 'That payment is no longer there.'; end if;
end $$;

revoke all on function public.get_payments(text), public.add_payment(text, text, text, integer, boolean),
  public.confirm_payment(text, uuid), public.delete_payment(text, uuid) from public;
grant execute on function public.get_payments(text), public.add_payment(text, text, text, integer, boolean),
  public.confirm_payment(text, uuid), public.delete_payment(text, uuid) to anon, authenticated;

commit;

-- Tell Supabase to notice the new requests straight away.
notify pgrst, 'reload schema';
