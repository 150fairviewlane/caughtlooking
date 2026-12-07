-- Caught Looking leaderboard: paste this whole file into Supabase > SQL Editor and press Run.
-- It is safe to run again later (it replaces the functions and keeps saved scores).
--
-- What it makes:
--   players  one row per device that claimed a name (display name + optional X handle)
--   scores   one row per device per day (the daily inning result)
--   Four functions the game calls: submit_score, day_standing, set_name, leaderboard.
-- Browsers can ONLY call those functions. They cannot read or change the tables directly,
-- and they never see anyone's device id.

create table if not exists public.players (
  device_id  uuid primary key,
  name       text not null,
  name_key   text not null unique,          -- lowercased name, so "Dave" and "dave" can't both exist
  x_handle   text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- sign-in (added later; safe to re-run)
alter table public.players add column if not exists user_id uuid unique;
alter table public.players add column if not exists provider text;
alter table public.players add column if not exists x_verified boolean not null default false;

create table if not exists public.scores (
  day        date not null,
  device_id  uuid not null,
  score      int  not null,
  correct    int  not null,
  n          int  not null,
  avg_rt     real,
  kinds      text not null,                 -- one letter per pitch: f(ast) s(low) m(iss) n(o call)
  guide      boolean not null default false,
  ip_hash    text,
  created_at timestamptz not null default now(),
  primary key (day, device_id)
);
create index if not exists scores_day_score on public.scores (day, score desc);
create index if not exists scores_day_ip on public.scores (day, ip_hash);

-- Lock the tables: no direct access from the website, only through the functions below.
alter table public.players enable row level security;
alter table public.scores  enable row level security;
revoke all on public.players, public.scores from anon, authenticated;

-- "Today" for the game is the Eastern-time date (new inning at midnight ET).
create or replace function public.cl_today() returns date
language sql stable set search_path = public as $$
  select (now() at time zone 'America/New_York')::date
$$;

-- Where a device stands on a day: rank, how many played, % of umps it beat.
create or replace function public.day_standing(p_device uuid, p_day date)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  me     public.scores;
  total  int;
  below  int;
  above  int;
begin
  select * into me from public.scores where day = p_day and device_id = p_device;
  select count(*) into total from public.scores where day = p_day;
  if me.device_id is null then
    return json_build_object('ok', true, 'played', false, 'total', total);
  end if;
  select count(*) filter (where score < me.score), count(*) filter (where score > me.score)
    into below, above from public.scores where day = p_day;
  return json_build_object(
    'ok', true, 'played', true, 'total', total, 'score', me.score,
    'rank', above + 1,
    'better_than', case when total > 1 then round(100.0 * below / (total - 1)) else null end,
    'named', exists (select 1 from public.players where device_id = p_device)
  );
end $$;

-- Save today's result. Checks that it is possible, keeps only the first result per device
-- per day, and allows at most 10 results per internet connection per day.
create or replace function public.submit_score(
  p_device uuid, p_day date, p_score int, p_correct int, p_n int,
  p_avg_rt real, p_kinds text, p_guide boolean
) returns json language plpgsql volatile security definer set search_path = public as $$
declare
  today    date := public.cl_today();
  et_now   timestamp := now() at time zone 'America/New_York';
  lo       int;
  hi       int;
  usual_n  int;
  ip       text;
  ip_h     text;
  ip_count int;
begin
  if p_device is null or p_day is null then
    return json_build_object('ok', false, 'error', 'missing');
  end if;
  -- today's inning, or yesterday's if it is just after midnight (someone finishing late)
  if not (p_day = today or (p_day = today - 1 and et_now::time < time '01:00')) then
    return json_build_object('ok', false, 'error', 'wrong_day');
  end if;

  -- already saved? Keep the first one and just report the standing.
  if exists (select 1 from public.scores where day = p_day and device_id = p_device) then
    return public.day_standing(p_device, p_day)::jsonb || '{"already": true}'::jsonb;
  end if;

  -- plausibility: an inning is 10-30 pitches, every right call is worth 6-10 points
  if p_n is null or p_n < 10 or p_n > 30
     or p_correct is null or p_correct < 0 or p_correct > p_n
     or p_kinds is null or length(p_kinds) <> p_n or p_kinds !~ '^[fsmn]+$'
     or length(regexp_replace(p_kinds, '[^fs]', '', 'g')) <> p_correct
     or (p_avg_rt is not null and (p_avg_rt < 0.15 or p_avg_rt > 3)) then
    return json_build_object('ok', false, 'error', 'implausible');
  end if;
  lo := floor(60.0 * p_correct / p_n) - 1;
  hi := ceil(100.0 * p_correct / p_n) + 1;
  if p_score is null or p_score < greatest(lo, 0) or p_score > least(hi, 100) then
    return json_build_object('ok', false, 'error', 'implausible');
  end if;

  -- everyone gets the same inning, so the pitch count must match what most players sent
  select n into usual_n from public.scores where day = p_day
    group by n having count(*) >= 3 order by count(*) desc limit 1;
  if usual_n is not null and usual_n <> p_n then
    return json_build_object('ok', false, 'error', 'implausible');
  end if;

  -- at most 10 results per connection per day (stops one person flooding the board)
  begin
    ip := split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1);
  exception when others then ip := '';
  end;
  if ip <> '' then
    ip_h := md5('cl-salt:' || ip);
    select count(*) into ip_count from public.scores where day = p_day and ip_hash = ip_h;
    if ip_count >= 10 then
      return json_build_object('ok', false, 'error', 'too_many');
    end if;
  end if;

  insert into public.scores (day, device_id, score, correct, n, avg_rt, kinds, guide, ip_hash)
  values (p_day, p_device, p_score, p_correct, p_n, p_avg_rt, p_kinds, coalesce(p_guide, false), ip_h)
  on conflict do nothing;

  return public.day_standing(p_device, p_day);
end $$;

-- Claim (or change) the name shown on the leaderboard. Needs at least one saved inning.
create or replace function public.set_name(p_device uuid, p_name text, p_x text)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  nm  text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  nk  text;
  xh  text := nullif(regexp_replace(btrim(coalesce(p_x, '')), '^@', ''), '');
  bad text[] := array['fuck','shit','cunt','nigg','fag','bitch','whore','slut','rape','nazi','hitler','kike','spic','chink','retard','porn','cock','dick','pussy','admin','official','caughtlooking'];
  w   text;
begin
  if p_device is null then return json_build_object('ok', false, 'error', 'missing'); end if;
  if length(nm) < 2 or length(nm) > 18 or nm !~ '^[A-Za-z0-9 _.''-]+$' then
    return json_build_object('ok', false, 'error', 'bad_name');
  end if;
  if xh is not null and xh !~ '^[A-Za-z0-9_]{1,15}$' then
    return json_build_object('ok', false, 'error', 'bad_x');
  end if;
  nk := lower(nm);
  foreach w in array bad loop
    if position(w in regexp_replace(translate(nk, '013457', 'oieast'), '[^a-z]', '', 'g')) > 0
       or (xh is not null and position(w in regexp_replace(translate(lower(xh), '013457', 'oieast'), '[^a-z]', '', 'g')) > 0) then
      return json_build_object('ok', false, 'error', 'not_allowed');
    end if;
  end loop;
  if not exists (select 1 from public.scores where device_id = p_device) then
    return json_build_object('ok', false, 'error', 'play_first');
  end if;
  if exists (select 1 from public.players where name_key = nk and device_id <> p_device) then
    return json_build_object('ok', false, 'error', 'taken');
  end if;
  insert into public.players (device_id, name, name_key, x_handle)
  values (p_device, nm, nk, xh)
  on conflict (device_id) do update
    set name = excluded.name, name_key = excluded.name_key,
        x_handle = case when players.x_verified then players.x_handle else excluded.x_handle end,
        updated_at = now();
  select x_handle into xh from public.players where device_id = p_device;
  return json_build_object('ok', true, 'name', nm, 'x', xh);
end $$;

-- The boards. p_period: 'day' (that day's inning) or 'week' (Monday-Sunday total).
-- Ranks count everyone who played; only players who claimed a name are listed.
create or replace function public.leaderboard(p_day date, p_period text, p_device uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  d      date := least(coalesce(p_day, public.cl_today()), public.cl_today());
  wk     date := d - ((extract(isodow from d)::int) - 1);
  rows_j json;
  me_j   json;
  total  int;
begin
  if p_period = 'week' then
    with t as (
      select device_id, sum(score)::int as pts, count(*)::int as days, round(avg(score))::int as avg_score
      from public.scores where day between wk and wk + 6 group by device_id
    ), r as (
      select t.*, rank() over (order by pts desc) as rnk from t
    )
    select
      (select count(*) from r),
      (select coalesce(json_agg(q order by q.rank, q.name), '[]'::json) from (
         select r.rnk as rank, p.name, p.x_handle as x, (p.user_id is not null) as v, r.pts as score, r.days, r.avg_score,
                (r.device_id = p_device) as me
         from r join public.players p using (device_id)
         order by r.rnk, p.name limit 25) q),
      (select json_build_object('rank', r.rnk, 'score', r.pts, 'days', r.days) from r where r.device_id = p_device)
    into total, rows_j, me_j;
    return json_build_object('ok', true, 'period', 'week', 'from', wk, 'to', wk + 6,
                             'total', total, 'rows', rows_j, 'me', me_j);
  end if;

  with r as (
    select s.*, rank() over (order by score desc) as rnk from public.scores s where s.day = d
  )
  select
    (select count(*) from r),
    (select coalesce(json_agg(q order by q.rank, q.rt nulls last, q.name), '[]'::json) from (
       select r.rnk as rank, p.name, p.x_handle as x, (p.user_id is not null) as v, r.score, r.correct, r.n,
              round(r.avg_rt::numeric, 2) as rt, (r.device_id = p_device) as me
       from r join public.players p using (device_id)
       order by r.rnk, r.avg_rt nulls last, p.name limit 25) q),
    (select json_build_object('rank', r.rnk, 'score', r.score) from r where r.device_id = p_device)
  into total, rows_j, me_j;
  return json_build_object('ok', true, 'period', 'day', 'day', d, 'total', total, 'rows', rows_j, 'me', me_j);
end $$;


-- Called right after a player signs in (Google, X, ...). Ties the sign-in to this device's
-- scores. If the account was already used on another device, this device's scores move
-- over to that account and the game switches to the account's id.
create or replace function public.link_account(p_device uuid)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  uid   uuid := auth.uid();
  meta  jsonb;
  prov  text;
  canon uuid;
  xh    text;
  nm    text;
  base  text;
  i     int := 1;
  pl    public.players;
begin
  if uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  if p_device is null then return json_build_object('ok', false, 'error', 'missing'); end if;
  select coalesce(u.raw_user_meta_data, '{}'::jsonb), coalesce(u.raw_app_meta_data ->> 'provider', '')
    into meta, prov from auth.users u where u.id = uid;
  if prov in ('x', 'twitter') then
    xh := nullif(regexp_replace(coalesce(meta ->> 'user_name', meta ->> 'preferred_username', ''), '[^A-Za-z0-9_]', '', 'g'), '');
    if xh is not null and length(xh) > 15 then xh := null; end if;
  end if;

  select device_id into canon from public.players where user_id = uid;

  if canon is not null and canon <> p_device then
    -- account already has a home: bring this device's scores over (days not already played there)
    update public.scores s set device_id = canon
      where s.device_id = p_device
        and not exists (select 1 from public.scores t where t.device_id = canon and t.day = s.day);
    delete from public.scores where device_id = p_device;
    delete from public.players where device_id = p_device and user_id is null;
  elsif canon is null then
    canon := p_device;
    if exists (select 1 from public.players where device_id = p_device and user_id is not null) then
      -- this device belongs to a different signed-in account: give this account its own id
      canon := gen_random_uuid();
    end if;
    if exists (select 1 from public.players where device_id = canon) then
      update public.players set user_id = uid, provider = prov,
             x_handle = coalesce(xh, x_handle), x_verified = (xh is not null), updated_at = now()
        where device_id = p_device;
    else
      -- no name yet: start from the account's name, made safe and unique
      base := regexp_replace(coalesce(xh, meta ->> 'full_name', meta ->> 'name', ''), '[^A-Za-z0-9 _.''-]', '', 'g');
      base := btrim(left(regexp_replace(btrim(base), '\s+', ' ', 'g'), 15));
      if length(base) < 2 then base := 'Ump'; end if;
      nm := base;
      while exists (select 1 from public.players where name_key = lower(nm)) loop
        i := i + 1; nm := base || ' ' || i;
      end loop;
      insert into public.players (device_id, name, name_key, x_handle, user_id, provider, x_verified)
      values (canon, nm, lower(nm), xh, uid, prov, xh is not null);
    end if;
  end if;

  if xh is not null then
    update public.players set x_handle = xh, x_verified = true where device_id = canon;
  end if;
  select * into pl from public.players where device_id = canon;
  return json_build_object('ok', true, 'device', canon, 'name', pl.name, 'x', pl.x_handle, 'provider', prov);
end $$;

-- Only these functions are open to the website.
revoke all on function public.cl_today() from public;
revoke all on function public.day_standing(uuid, date) from public;
revoke all on function public.submit_score(uuid, date, int, int, int, real, text, boolean) from public;
revoke all on function public.set_name(uuid, text, text) from public;
revoke all on function public.leaderboard(date, text, uuid) from public;
revoke all on function public.link_account(uuid) from public;
grant execute on function public.day_standing(uuid, date) to anon, authenticated;
grant execute on function public.submit_score(uuid, date, int, int, int, real, text, boolean) to anon, authenticated;
grant execute on function public.set_name(uuid, text, text) to anon, authenticated;
grant execute on function public.leaderboard(date, text, uuid) to anon, authenticated;
grant execute on function public.link_account(uuid) to authenticated;

notify pgrst, 'reload schema';
