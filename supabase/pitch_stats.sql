-- Caught Looking: Pitch Stats (private, for you only). Paste this whole file into
-- Supabase > SQL Editor and press Run. Safe to run again later. Needs setup.sql to have been run first.
--
-- What it adds:
--   pitch_stats(...)    for each pitch of each day: how many players called it right, wrong, or not at all.
--                       Totals only: it never returns names, device ids or single players' answers.
--   stats_login_log     a small log of password attempts (10 wrong tries in an hour locks that connection out).
--
-- The stats page asks for a password. Set it ONCE, in a separate query (see supabase/STATS.md):
--   select vault.create_secret('YOUR-LONG-PASSWORD-HERE', 'stats_admin_secret');
-- It lives in Supabase Vault, like the Resend key. It is never in this file or in the game's code.

create table if not exists public.stats_login_log (
  id      bigserial primary key,
  ip_hash text,
  ok      boolean not null,
  at      timestamptz not null default now()
);
create index if not exists stats_login_log_at on public.stats_login_log (at);
alter table public.stats_login_log enable row level security;
revoke all on public.stats_login_log from anon, authenticated;

-- Checks the stats password. Returns 'ok', 'bad', 'locked' or 'no_password' (none set in Vault yet).
create or replace function public.cl_stats_check(p_secret text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  k     text;
  ip    text := public.cl_client_ip();
  ip_h  text := case when ip <> '' then md5('cl-stats:' || ip) end;
  fails int;
  good  boolean;
begin
  delete from public.stats_login_log where at < now() - interval '7 days';
  select count(*) into fails from public.stats_login_log
    where not ok and at > now() - interval '1 hour' and ip_hash is not distinct from ip_h;
  if fails >= 10 then return 'locked'; end if;
  begin
    select decrypted_secret into k from vault.decrypted_secrets where name = 'stats_admin_secret' limit 1;
  exception when others then k := null;
  end;
  if k is null or length(btrim(k)) < 12 then return 'no_password'; end if;
  good := p_secret is not null and p_secret = btrim(k);
  insert into public.stats_login_log (ip_hash, ok) values (ip_h, good);
  return case when good then 'ok' else 'bad' end;
end $$;

-- Per-pitch totals for every day from p_from to p_to (at most 31 days at a time).
-- Only daily-inning results are stored, so practice innings never count.
-- p_include_guide: also count players who had the zone guide switched on (off by default,
-- since the guide shows them the zone and makes the calls easier).
create or replace function public.pitch_stats(p_secret text, p_from date, p_to date, p_include_guide boolean default false)
returns json language plpgsql volatile security definer set search_path = public as $$
declare
  chk    text := public.cl_stats_check(p_secret);
  d_to   date := least(coalesce(p_to, p_from, public.cl_today()), public.cl_today());
  d_from date := coalesce(p_from, d_to);
  res    json;
begin
  if chk <> 'ok' then return json_build_object('ok', false, 'error', chk); end if;
  if d_from > d_to then return json_build_object('ok', false, 'error', 'bad_range'); end if;
  if d_to - d_from > 30 then d_from := d_to - 30; end if;

  with usual as (   -- everyone gets the same inning; ignore any odd result with a different pitch count
    select day, n from (
      select day, n, row_number() over (partition by day order by count(*) desc, n) as rn
      from public.scores where day between d_from and d_to group by day, n
    ) q where rn = 1
  ), s as (
    select sc.day, sc.kinds from public.scores sc join usual u on u.day = sc.day and u.n = sc.n
    where sc.day between d_from and d_to and (coalesce(p_include_guide, false) or not sc.guide)
  ), per as (
    select s.day, g.i, substr(s.kinds, g.i, 1) as k from s, generate_series(1, length(s.kinds)) as g(i)
  ), agg as (
    select day, i,
           count(*) as total,
           count(*) filter (where k in ('f', 's')) as right_n,
           count(*) filter (where k = 'm') as wrong_n,
           count(*) filter (where k = 'n') as none_n,
           count(*) filter (where k = 'f') as fast_n
    from per group by day, i
  ), days as (
    select day, count(*) as players from s group by day
  )
  select json_build_object(
    'ok', true, 'from', d_from, 'to', d_to, 'include_guide', coalesce(p_include_guide, false),
    'days', coalesce((
      select json_agg(json_build_object(
        'day', d.day, 'players', d.players,
        'pitches', (select json_agg(json_build_object(
                      'i', a.i - 1, 'total', a.total, 'right', a.right_n, 'wrong', a.wrong_n,
                      'none', a.none_n, 'fast', a.fast_n) order by a.i)
                    from agg a where a.day = d.day)
      ) order by d.day) from days d), '[]'::json)
  ) into res;
  return res;
end $$;

-- Only pitch_stats is open to the website, and it does nothing without the password.
revoke all on function public.cl_stats_check(text) from public, anon, authenticated;
revoke all on function public.pitch_stats(text, date, date, boolean) from public, anon, authenticated;
grant execute on function public.pitch_stats(text, date, date, boolean) to anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

notify pgrst, 'reload schema';
