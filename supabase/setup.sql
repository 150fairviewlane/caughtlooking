-- Caught Looking leaderboard: paste this whole file into Supabase > SQL Editor and press Run.
-- It is safe to run again later (it replaces the functions and keeps saved scores).
--
-- What it makes:
--   (plus daily email reminders: reminders tables + functions, near the end)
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

-- The visitor's internet address, used only (hashed) for the per-connection limits.
-- Prefers the header Cloudflare sets itself (cf-connecting-ip), which a visitor can't fake;
-- the first x-forwarded-for entry can be typed in by anyone calling the API directly.
create or replace function public.cl_client_ip() returns text
language plpgsql stable set search_path = public as $$
declare h json;
begin
  begin
    h := current_setting('request.headers', true)::json;
  exception when others then return '';
  end;
  if h is null then return ''; end if;
  return btrim(coalesce(nullif(h ->> 'cf-connecting-ip', ''),
                        split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1)));
end $$;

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
  ip := public.cl_client_ip();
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
  -- keep the daily email pointed at the account's id (so played days are skipped)
  if canon <> p_device and to_regclass('public.reminders') is not null then
    execute 'update public.reminders set device_id = $1 where device_id = $2' using canon, p_device;
  end if;
  select * into pl from public.players where device_id = canon;
  return json_build_object('ok', true, 'device', canon, 'name', pl.name, 'x', pl.x_handle, 'provider', prov);
end $$;

-- =====================================================================================
-- Daily email reminders (added 2026-12-07; safe to re-run)
-- Players type their email, get one "confirm" email, and then one short email each morning
-- when the new inning is up (skipped on days they already played). Every email has a
-- one-tap unsubscribe link. Emails go out through Resend (free: 100 a day, 3,000 a month).
-- The Resend key lives in Supabase Vault under the name  resend_api_key  (never in this file).
-- Until that key exists, nothing is sent and sign-ups just wait.
-- =====================================================================================
create extension if not exists pg_net with schema extensions;   -- lets the database call Resend
create extension if not exists pg_cron with schema pg_catalog;  -- runs the hourly check

-- One row of settings. Change them in Table Editor > reminder_settings.
create table if not exists public.reminder_settings (
  id             int primary key default 1 check (id = 1),
  site_url       text not null default 'https://caughtlookinggame.com',
  from_address   text not null default 'Caught Looking <reminders@caughtlookinggame.com>',
  send_hour_et   int  not null default 9 check (send_hour_et between 0 and 23),
  daily_cap      int  not null default 85,  -- daily reminder emails (Resend free = 100/day in total)
  confirm_cap    int  not null default 15,  -- confirm emails per day
  paused         boolean not null default false
);
insert into public.reminder_settings (id) values (1) on conflict do nothing;

create table if not exists public.reminders (
  email          text primary key,              -- lowercased
  token          uuid not null unique default gen_random_uuid(),  -- secret, only in this person's emails
  device_id      uuid,
  status         text not null default 'pending' check (status in ('pending', 'on', 'off')),
  ip_hash        text,
  created_at     timestamptz not null default now(),
  confirmed_at   timestamptz,
  confirm_day    date,
  confirm_sends  int not null default 0,
  confirm_at     timestamptz,
  last_sent      date,
  sends          int not null default 0,
  off_at         timestamptz
);
create index if not exists reminders_device on public.reminders (device_id);

create table if not exists public.reminder_log (
  id         bigserial primary key,
  day        date not null,
  kind       text not null,          -- confirm | daily | skipped | no_key
  n          int  not null default 1,
  request_id bigint,
  at         timestamptz not null default now()
);
create index if not exists reminder_log_day on public.reminder_log (day, kind);

alter table public.reminder_settings enable row level security;
alter table public.reminders         enable row level security;
alter table public.reminder_log      enable row level security;
revoke all on public.reminder_settings, public.reminders, public.reminder_log from anon, authenticated;

-- Hand a batch of emails (a JSON array, up to 100) to Resend. Returns the request id, or null
-- if the Resend key hasn't been added to Vault yet.
create or replace function public.cl_send_emails(p_batch jsonb)
returns bigint language plpgsql volatile security definer set search_path = public as $$
declare
  k   text;
  rid bigint;
begin
  if p_batch is null or jsonb_array_length(p_batch) = 0 then return null; end if;
  begin
    select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  exception when others then k := null;
  end;
  if k is null or btrim(k) = '' then return null; end if;
  select net.http_post(
    url := 'https://api.resend.com/emails/batch',
    body := p_batch,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || btrim(k)),
    timeout_milliseconds := 15000
  ) into rid;
  return rid;
end $$;

-- Shared email look: cream card, dark ink, yellow button.
create or replace function public.cl_email_html(p_title text, p_body text, p_button text, p_link text, p_foot text)
returns text language sql immutable set search_path = public as $$
  select '<!doctype html><html><body style="margin:0;background:#2a1307;padding:24px 12px;font-family:Helvetica,Arial,sans-serif">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#f4efe3;border-radius:18px">'
    || '<tr><td style="padding:26px 24px 22px;color:#10181c">'
    || '<div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#1d6f72">CAUGHT LOOKING</div>'
    || '<h1 style="font-size:26px;line-height:1.15;margin:8px 0 12px;color:#10181c">' || p_title || '</h1>'
    || '<p style="font-size:16px;line-height:1.5;margin:0 0 20px;color:#1b262b">' || p_body || '</p>'
    || '<a href="' || p_link || '" style="display:inline-block;background:#fdb913;color:#10181c;font-weight:800;font-size:18px;text-decoration:none;padding:14px 24px;border-radius:14px">' || p_button || '</a>'
    || '<p style="font-size:12px;line-height:1.5;margin:24px 0 0;color:#6d7377">' || p_foot || '</p>'
    || '</td></tr></table></td></tr></table></body></html>'
$$;

-- How many days in a row this device played, ending yesterday (today doesn't count yet).
create or replace function public.cl_streak(p_device uuid, p_day date)
returns int language plpgsql stable security definer set search_path = public as $$
declare
  d date := p_day - 1;
  n int := 0;
begin
  if p_device is null then return 0; end if;
  while n < 3650 and exists (select 1 from public.scores where device_id = p_device and day = d) loop
    n := n + 1; d := d - 1;
  end loop;
  return n;
end $$;

-- Sign up for the daily email. Sends a confirm email; nothing daily goes out until they tap it.
create or replace function public.remind_subscribe(p_email text, p_device uuid)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  em    text := lower(btrim(coalesce(p_email, '')));
  cfg   public.reminder_settings;
  today date := public.cl_today();
  r     public.reminders;
  ip    text;
  ip_h  text;
  n     int;
  link  text;
  rid   bigint;
begin
  if length(em) > 254 or em !~ '^[a-z0-9._%+''-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' then
    return json_build_object('ok', false, 'error', 'bad_email');
  end if;
  select * into cfg from public.reminder_settings where id = 1;
  if cfg.paused then return json_build_object('ok', false, 'error', 'busy'); end if;

  ip := public.cl_client_ip();
  ip_h := case when ip <> '' then md5('cl-salt:' || ip) end;

  select * into r from public.reminders where email = em;

  -- This device already signed this address up: say so (only it knows its secret device id).
  if r.email is not null and r.status = 'on' and r.device_id = p_device then
    return json_build_object('ok', true, 'status', 'on');
  end if;
  -- Everyone else gets the same "check your email" answer whether or not the address is
  -- already signed up, so the form can't be used to find out who gets the reminder.

  -- room left? (keeps us inside Resend's free 100 emails a day)
  if r.email is null or r.status <> 'pending' then
    select count(*) into n from public.reminders
      where status = 'on' or (status = 'pending' and created_at > now() - interval '2 days');
    if n >= cfg.daily_cap then return json_build_object('ok', false, 'error', 'full'); end if;
  end if;

  -- limits: 5 sign-ups per connection a day, 3 confirm emails per address a day, 1 per 2 minutes
  if ip_h is not null then
    select count(*) into n from public.reminders where ip_hash = ip_h and confirm_day = today and email <> em;
    if n >= 5 then return json_build_object('ok', false, 'error', 'too_many'); end if;
  end if;
  if r.email is not null and r.confirm_day = today
     and (r.confirm_sends >= 3 or r.confirm_at > now() - interval '2 minutes') then
    return json_build_object('ok', true, 'status', 'pending');   -- one is already on its way
  end if;
  select coalesce(sum(l.n), 0) into n from public.reminder_log l where l.day = today and l.kind = 'confirm';
  if n >= cfg.confirm_cap then return json_build_object('ok', false, 'error', 'busy'); end if;

  -- already getting the daily email (signed up from another device): send nothing new,
  -- just remember this device so days played here get skipped.
  if r.email is not null and r.status = 'on' then
    if p_device is not null and r.device_id is null then
      update public.reminders set device_id = p_device where email = em;
    end if;
    return json_build_object('ok', true, 'status', 'pending');
  end if;

  insert into public.reminders (email, device_id, status, ip_hash)
  values (em, p_device, 'pending', ip_h)
  on conflict (email) do update
    set status = case when reminders.status = 'on' then 'on' else 'pending' end,
        device_id = coalesce(excluded.device_id, reminders.device_id),
        ip_hash = coalesce(excluded.ip_hash, reminders.ip_hash),
        off_at = null
  returning * into r;

  link := rtrim(cfg.site_url, '/') || '/?remind=' || r.token;
  rid := public.cl_send_emails(jsonb_build_array(jsonb_build_object(
    'from', cfg.from_address,
    'to', em,
    'subject', 'Tap to confirm your daily Caught Looking reminder',
    'html', public.cl_email_html(
      'One tap and you''re in',
      'Confirm below and we''ll send you one short email each morning when the new inning is up. Same pitches for everyone, new inning every day at midnight ET.',
      'YES, REMIND ME DAILY', link,
      'Didn''t ask for this? Just ignore this email and you won''t hear from us again.'),
    'text', 'Confirm your daily Caught Looking reminder: ' || link || E'\n\nDidn''t ask for this? Ignore this email and you won''t hear from us again.'
  )));
  if rid is null then
    insert into public.reminder_log (day, kind) values (today, 'no_key');
    return json_build_object('ok', false, 'error', 'not_ready');
  end if;
  update public.reminders
    set confirm_sends = case when confirm_day = today then confirm_sends + 1 else 1 end,
        confirm_day = today, confirm_at = now()
    where email = em;
  insert into public.reminder_log (day, kind, request_id) values (today, 'confirm', rid);
  return json_build_object('ok', true, 'status', 'pending');
end $$;

-- The link in the confirm email.
create or replace function public.remind_confirm(p_token uuid)
returns json language plpgsql volatile security definer set search_path = public as $$
declare r public.reminders;
begin
  update public.reminders set status = 'on', confirmed_at = coalesce(confirmed_at, now()), off_at = null
    where token = p_token and status <> 'off' returning * into r;
  if r.email is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  return json_build_object('ok', true, 'status', 'on');
end $$;

-- The unsubscribe link in every email.
create or replace function public.remind_unsubscribe(p_token uuid)
returns json language plpgsql volatile security definer set search_path = public as $$
declare r public.reminders;
begin
  update public.reminders set status = 'off', off_at = now() where token = p_token returning * into r;
  if r.email is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  return json_build_object('ok', true, 'status', 'off');
end $$;

-- Runs every hour (see the schedule below); sends once a day at send_hour_et, Eastern time.
create or replace function public.cl_send_daily_reminders(p_force boolean default false)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  cfg    public.reminder_settings;
  today  date := public.cl_today();
  hr     int := extract(hour from (now() at time zone 'America/New_York'))::int;
  inning int := (public.cl_today() - date '2026-12-07') + 1;
  site   text;
  batch  jsonb := '[]'::jsonb;
  emails text[] := '{}';
  sent   int := 0;
  skipped int;
  rec    record;
  st     int;
  unsub  text;
  body   text;
  rid    bigint;
begin
  select * into cfg from public.reminder_settings where id = 1;
  if cfg.paused then return json_build_object('ok', true, 'sent', 0, 'why', 'paused'); end if;
  if not p_force and hr <> cfg.send_hour_et then return json_build_object('ok', true, 'sent', 0, 'why', 'not_time'); end if;
  if exists (select 1 from public.reminder_log where day = today and kind = 'daily') then
    return json_build_object('ok', true, 'sent', 0, 'why', 'already_sent');
  end if;
  site := rtrim(cfg.site_url, '/');

  for rec in
    select r.* from public.reminders r
    where r.status = 'on' and r.last_sent is distinct from today
      and not (r.device_id is not null and exists (select 1 from public.scores s where s.device_id = r.device_id and s.day = today))
    order by r.last_sent nulls first, r.created_at
    limit greatest(cfg.daily_cap, 0)
  loop
    st := public.cl_streak(rec.device_id, today);
    unsub := site || '/?unsub=' || rec.token;
    body := case when st >= 2 then 'You''re on a ' || st || '-day streak. Call today''s half-inning to keep it alive.'
                 else 'Today''s half-inning is ready behind the plate. Same pitches for everyone, so see how your calls stack up.' end;
    batch := batch || jsonb_build_object(
      'from', cfg.from_address,
      'to', rec.email,
      'subject', '⚾ Inning #' || inning || ' is up' || case when st >= 2 then ' · keep your ' || st || '-day streak' else '' end,
      'html', public.cl_email_html('Inning #' || inning || ' is ready, ump', body, 'CALL TODAY''S INNING', site || '/',
        'You asked for a daily reminder at CaughtLookingGame.com. <a href="' || unsub || '" style="color:#1d6f72">Unsubscribe</a> with one tap.'),
      'text', 'Inning #' || inning || ' is ready. ' || body || E'\n\nPlay: ' || site || E'/\n\nUnsubscribe: ' || unsub,
      'headers', jsonb_build_object('List-Unsubscribe', '<' || unsub || '>')
    );
    emails := emails || rec.email;
    if jsonb_array_length(batch) = 100 then
      rid := public.cl_send_emails(batch);
      if rid is null then exit; end if;
      update public.reminders set last_sent = today, sends = sends + 1 where email = any(emails);
      sent := sent + jsonb_array_length(batch);
      insert into public.reminder_log (day, kind, n, request_id) values (today, 'daily', jsonb_array_length(batch), rid);
      batch := '[]'::jsonb; emails := '{}';
    end if;
  end loop;

  if jsonb_array_length(batch) > 0 then
    rid := public.cl_send_emails(batch);
    if rid is not null then
      update public.reminders set last_sent = today, sends = sends + 1 where email = any(emails);
      sent := sent + jsonb_array_length(batch);
      insert into public.reminder_log (day, kind, n, request_id) values (today, 'daily', jsonb_array_length(batch), rid);
    end if;
  end if;
  if sent = 0 and rid is null and jsonb_array_length(batch) > 0 then
    insert into public.reminder_log (day, kind) values (today, 'no_key');
    return json_build_object('ok', false, 'sent', 0, 'why', 'no_key');
  end if;
  if sent = 0 then insert into public.reminder_log (day, kind, n) values (today, 'daily', 0); end if;

  select count(*) into skipped from public.reminders r
    where r.status = 'on' and r.last_sent is distinct from today
      and not (r.device_id is not null and exists (select 1 from public.scores s where s.device_id = r.device_id and s.day = today));
  if skipped > 0 then insert into public.reminder_log (day, kind, n) values (today, 'skipped', skipped); end if;
  return json_build_object('ok', true, 'sent', sent, 'over_cap', skipped);
end $$;

-- Check every hour at :05 (the function itself decides whether it's send time in Eastern time).
do $$ begin
  perform cron.schedule('cl-daily-reminders', '5 * * * *', 'select public.cl_send_daily_reminders()');
exception when others then raise notice 'cron schedule skipped: %', sqlerrm;
end $$;

revoke all on function public.cl_send_emails(jsonb) from public, anon, authenticated;
revoke all on function public.cl_email_html(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.cl_streak(uuid, date) from public, anon, authenticated;
revoke all on function public.cl_send_daily_reminders(boolean) from public, anon, authenticated;
revoke all on function public.remind_subscribe(text, uuid) from public, anon, authenticated;
revoke all on function public.remind_confirm(uuid) from public, anon, authenticated;
revoke all on function public.remind_unsubscribe(uuid) from public, anon, authenticated;
grant execute on function public.remind_subscribe(text, uuid) to anon, authenticated;
grant execute on function public.remind_confirm(uuid) to anon, authenticated;
grant execute on function public.remind_unsubscribe(uuid) to anon, authenticated;


-- Only these functions are open to the website. (Supabase lets the website run every new
-- function unless it is taken away from anon and authenticated by name, so each one is.)
revoke all on function public.cl_client_ip() from public, anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on function public.cl_today() from public, anon, authenticated;
revoke all on function public.day_standing(uuid, date) from public, anon, authenticated;
revoke all on function public.submit_score(uuid, date, int, int, int, real, text, boolean) from public, anon, authenticated;
revoke all on function public.set_name(uuid, text, text) from public, anon, authenticated;
revoke all on function public.leaderboard(date, text, uuid) from public, anon, authenticated;
revoke all on function public.link_account(uuid) from public, anon, authenticated;
grant execute on function public.day_standing(uuid, date) to anon, authenticated;
grant execute on function public.submit_score(uuid, date, int, int, int, real, text, boolean) to anon, authenticated;
grant execute on function public.set_name(uuid, text, text) to anon, authenticated;
grant execute on function public.leaderboard(date, text, uuid) to anon, authenticated;
grant execute on function public.link_account(uuid) to authenticated;

notify pgrst, 'reload schema';
