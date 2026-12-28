-- 16. aşama: oyunların kendi gönderdiği oyuncu sayıları (ilk oyun: PackShop 1.0.9).
-- Oyun, sadece istatistiğe "Olur" diyen oyuncular için dakikada bir "ingest_play" kapısını çağırır.
-- Gelen: kuruluma özel rastgele numara, platform, sürüm, cihaz modeli, süre, seviye, öğretici adımı ve neyin kaç kez
-- kullanıldığı. İsim, e-posta, reklam kimliği yok; IP adresi yazılmaz (yalnız Cloudflare'in söylediği ülke kodu).
-- Kapı herkese açıktır (oyunun içine gizli anahtar konamaz): sadece aşağıdaki oyunları kabul eder, her değeri sınırlar,
-- hiçbir şey okutmaz. Supabase › SQL Editor'da bir kez çalıştır; tekrar çalıştırmak zararsızdır.

-- Kurulum başına bir satır
create table if not exists public.play_players (
  app text not null,                               -- Android paket adı, ör. com.voogamestudio.packshop (iOS da aynı adla yollar)
  install uuid not null,
  platform text not null,
  country text,
  version text,
  device text,
  level int not null default 1,
  tutorial int not null default 0,                 -- 99 = bitti
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (app, install)
);
create index if not exists play_players_seen on public.play_players (app, last_seen);

-- Oyuncu başına günde bir satır (İstanbul günü)
create table if not exists public.play_days (
  app text not null,
  date date not null,
  install uuid not null,
  platform text not null,
  country text,
  seconds int not null default 0,
  sessions int not null default 0,
  is_new boolean not null default false,
  primary key (app, date, install),
  foreign key (app, install) references public.play_players (app, install) on delete cascade
);

-- Neyin kaç kez kullanıldığı: oyuncuya bağlı değildir, günlük toplam
create table if not exists public.play_actions (
  app text not null,
  date date not null,
  what text not null,
  thing text not null,
  n bigint not null default 0,
  primary key (app, date, what, thing)
);

alter table public.play_players enable row level security;
alter table public.play_days enable row level security;
alter table public.play_actions enable row level security;
revoke all on public.play_players, public.play_days, public.play_actions from anon, authenticated;

create or replace function public.ingest_play(p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app text := p->>'app';
  v_id uuid;
  v_os text := p->>'os';
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  v_country text := upper(coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'cf-ipcountry', ''));
  v_sec int := least(greatest(coalesce((p->>'sec')::int, 0), 0), 3600);
  v_ses int := least(greatest(coalesce((p->>'ses')::int, 0), 0), 20);
  v_level int := least(greatest(coalesce((p->>'level')::int, 1), 1), 999);
  v_tut int := least(greatest(coalesce((p->>'tut')::int, 0), 0), 99);
  v_new boolean := false;
  a jsonb;
  v_what text;
  v_thing text;
  v_n int;
  v_kinds int;
begin
  if v_app is null or v_app not in ('com.voogamestudio.packshop') or v_os is null or v_os not in ('android', 'ios') then return; end if;
  if length(p::text) > 60000 then return; end if;
  v_id := (p->>'id')::uuid;
  if v_id is null then return; end if;

  -- Oyuncu istatistiği kapattı: numarası ve günleri silinir
  if coalesce((p->>'forget')::boolean, false) then
    delete from play_players where app = v_app and install = v_id;
    return;
  end if;

  if v_country !~ '^[A-Z]{2}$' or v_country in ('XX', 'T1') then v_country := null; end if;

  if not exists (select 1 from play_players where app = v_app and install = v_id) then
    -- Uydurma kurulumlarla veritabanı doldurulamasın
    if (select count(*) from play_players where app = v_app and first_seen > now() - interval '1 day') >= 50000 then return; end if;
    v_new := coalesce((p->>'new')::boolean, false);
  end if;

  insert into play_players (app, install, platform, country, version, device, level, tutorial)
  values (v_app, v_id, v_os, v_country, left(p->>'ver', 20), left(p->>'dev', 60), v_level, v_tut)
  on conflict (app, install) do update set
    country = coalesce(excluded.country, play_players.country), version = excluded.version, device = excluded.device,
    level = greatest(play_players.level, excluded.level), tutorial = greatest(play_players.tutorial, excluded.tutorial),
    last_seen = now();

  insert into play_days as d (app, date, install, platform, country, seconds, sessions, is_new)
  values (v_app, v_today, v_id, v_os, v_country, v_sec, v_ses, v_new)
  on conflict (app, date, install) do update set
    seconds = least(d.seconds + excluded.seconds, 86400), sessions = least(d.sessions + excluded.sessions, 1000),
    country = coalesce(excluded.country, d.country);

  if jsonb_typeof(p->'acts') = 'array' then
    select count(*) into v_kinds from play_actions where app = v_app and date = v_today;
    for a in select x from jsonb_array_elements(p->'acts') with ordinality t(x, i) order by x->>'w', x->>'t' limit 300 loop
      v_what := left(a->>'w', 20);
      v_thing := left(a->>'t', 60);
      v_n := least(greatest(coalesce((a->>'n')::int, 0), 0), 5000);
      if v_what is null or v_thing is null or v_n = 0 then continue; end if;
      if v_kinds >= 3000 then
        update play_actions set n = n + v_n where app = v_app and date = v_today and what = v_what and thing = v_thing;
      else
        insert into play_actions as t (app, date, what, thing, n) values (v_app, v_today, v_what, v_thing, v_n)
        on conflict (app, date, what, thing) do update set n = t.n + excluded.n;
        v_kinds := v_kinds + 1;
      end if;
    end loop;
  end if;
end $$;

revoke all on function public.ingest_play(jsonb) from public;
grant execute on function public.ingest_play(jsonb) to anon, authenticated;

-- Panelin okuduğu tek özet. Sadece adminler (iki adımlı doğrulama dahil).
create or replace function public.play_overview(p_app text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if not public.is_admin() then raise exception 'Yetkisiz' using errcode = '28000'; end if;
  return jsonb_build_object(
    'online', (select count(*) from play_players where app = p_app and last_seen > now() - interval '3 minutes'),
    'last_seen', (select max(last_seen) from play_players where app = p_app),
    'total', (select count(*) from play_players where app = p_app),
    'days', (select coalesce(jsonb_agg(x order by x.date), '[]') from (
      select date, count(*) as players, count(*) filter (where is_new) as fresh, sum(sessions) as sessions, sum(seconds) as seconds,
             count(*) filter (where platform = 'ios') as ios, count(*) filter (where platform = 'android') as android
      from play_days where app = p_app and date > v_today - 30 group by date) x),
    'countries', (select coalesce(jsonb_agg(x order by x.week desc), '[]') from (
      select coalesce(country, '??') as country, count(distinct install) as week, count(distinct install) filter (where date = v_today) as today
      from play_days where app = p_app and date > v_today - 7 group by 1 order by 2 desc limit 30) x),
    -- Son 30 günde başlayanların ulaştığı en ileri öğretici adımı
    'tutorial', (select coalesce(jsonb_agg(x order by x.step), '[]') from (
      select tutorial as step, count(*) as players from play_players where app = p_app and first_seen > now() - interval '30 days' group by 1) x),
    'versions', (select coalesce(jsonb_agg(x order by x.players desc), '[]') from (
      select coalesce(version, '?') as version, count(*) as players from play_players where app = p_app and last_seen > now() - interval '7 days' group by 1) x),
    'actions', (select coalesce(jsonb_agg(jsonb_build_object('what', what, 'thing', thing, 'n', n) order by what, n desc), '[]') from (
      select what, thing, sum(n) as n, row_number() over (partition by what order by sum(n) desc) as r
      from play_actions where app = p_app and date > v_today - 7 group by what, thing) x where r <= 15)
  );
end $$;

revoke all on function public.play_overview(text) from public, anon;
grant execute on function public.play_overview(text) to authenticated;

-- 13 aydan eski satırlar her gece silinir
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'oyuncu-temizlik';
    perform cron.schedule('oyuncu-temizlik', '20 1 * * *', $job$
      delete from public.play_players where last_seen < now() - interval '13 months';
      delete from public.play_days where date < current_date - 395;
      delete from public.play_actions where date < current_date - 395;
    $job$);
  end if;
end $$;
