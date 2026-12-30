-- ============================================================
-- ريب كوتش — مخطط قاعدة البيانات (Supabase / Postgres)
-- شغّل هذا الملف أولًا في SQL Editor، ثم 002_rls.sql
-- ============================================================
create extension if not exists "pgcrypto";

-- ---------- الأنواع ----------
do $$ begin create type user_role as enum ('admin','manager','supervisor','rep','viewer'); exception when duplicate_object then null; end $$;
do $$ begin create type account_type as enum ('PM','PH','AM'); exception when duplicate_object then null; end $$;
do $$ begin create type account_class as enum ('A+','A','B','C'); exception when duplicate_object then null; end $$;
do $$ begin create type visit_status as enum ('pending','approved','rejected'); exception when duplicate_object then null; end $$;
do $$ begin create type plan_status as enum ('planned','done','missed'); exception when duplicate_object then null; end $$;
do $$ begin create type activity_kind as enum ('training','leave','travel','admin','meeting'); exception when duplicate_object then null; end $$;

-- ---------- البيانات الأساسية ----------
create table if not exists areas (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  governorate text,
  lat double precision,
  lng double precision,
  created_at timestamptz not null default now()
);

create unique index if not exists areas_name_idx on areas(name);

create table if not exists lines (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  line_id uuid not null references lines(id) on delete restrict,
  name text not null,
  ingredient text,
  pack text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- المستخدمون (مرتبطون بـ auth.users) ----------
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role user_role not null default 'rep',
  manager_id uuid references profiles(id) on delete set null,
  area_id uuid references areas(id) on delete set null,
  phone text,
  email text,
  active boolean not null default true,
  joined_at date default current_date,
  created_at timestamptz not null default now()
);
create index if not exists profiles_manager_idx on profiles(manager_id);
create index if not exists profiles_role_idx on profiles(role);

create table if not exists profile_lines (
  profile_id uuid not null references profiles(id) on delete cascade,
  line_id uuid not null references lines(id) on delete cascade,
  primary key (profile_id, line_id)
);

-- ---------- الحسابات والأطباء ----------
create table if not exists accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type account_type not null default 'PM',
  class account_class not null default 'B',
  area_id uuid references areas(id) on delete set null,
  address text,
  lat double precision,
  lng double precision,
  specialities text[] not null default '{}',
  active boolean not null default true,
  notes text,
  external_code text,          -- كود الحساب في Live Rep عند الترحيل
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists accounts_area_idx on accounts(area_id);
create index if not exists accounts_type_idx on accounts(type);
create unique index if not exists accounts_external_code_idx on accounts(external_code);

create table if not exists account_lines (
  account_id uuid not null references accounts(id) on delete cascade,
  line_id uuid not null references lines(id) on delete cascade,
  freq_per_cycle int not null default 2,   -- عدد الزيارات المستحقة في الدورة
  primary key (account_id, line_id)
);

create table if not exists account_owners (
  account_id uuid not null references accounts(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  primary key (account_id, profile_id)
);
create index if not exists account_owners_profile_idx on account_owners(profile_id);

create table if not exists physicians (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  full_name text not null,
  specialty text,
  class account_class not null default 'B',
  ladder text,                -- Heavy / Frequent / Light
  kol boolean not null default false,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists physicians_account_idx on physicians(account_id);

-- ---------- الدورات والخطة ----------
create table if not exists cycles (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  starts_on date not null,
  ends_on date not null,
  closed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists plan_entries (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references cycles(id) on delete cascade,
  rep_id uuid not null references profiles(id) on delete cascade,
  plan_date date not null,
  account_id uuid not null references accounts(id) on delete cascade,
  physician_id uuid references physicians(id) on delete set null,
  visit_type text not null default 'single',   -- single / double / triple
  goal text,
  status plan_status not null default 'planned',
  created_at timestamptz not null default now()
);
create index if not exists plan_rep_date_idx on plan_entries(rep_id, plan_date);
create index if not exists plan_cycle_idx on plan_entries(cycle_id);

-- ---------- الزيارات ----------
create table if not exists visits (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default gen_random_uuid(),  -- مفتاح فريد من الجهاز يمنع التكرار عند إعادة الإرسال
  rep_id uuid not null references profiles(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete restrict,
  physician_id uuid references physicians(id) on delete set null,
  plan_id uuid references plan_entries(id) on delete set null,
  visited_on date not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  lat double precision,
  lng double precision,
  accuracy_m int,
  distance_m int,
  in_range boolean,
  visit_type text not null default 'single',
  notes text,
  next_goal text,
  status visit_status not null default 'pending',
  approved_by uuid references profiles(id) on delete set null,
  approved_at timestamptz,
  reject_reason text,
  fake_app text,
  fake_score int not null default 0,
  source text not null default 'mobile',
  created_at timestamptz not null default now()
);
create unique index if not exists visits_client_id_idx on visits(client_id);
create index if not exists visits_rep_date_idx on visits(rep_id, visited_on);
create index if not exists visits_status_idx on visits(status);
create index if not exists visits_account_idx on visits(account_id);

create table if not exists visit_products (
  visit_id uuid not null references visits(id) on delete cascade,
  product_id uuid not null references products(id) on delete restrict,
  samples int not null default 0,
  primary key (visit_id, product_id)
);

-- ---------- الأهداف والمبيعات ----------
create table if not exists targets (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references cycles(id) on delete cascade,
  rep_id uuid not null references profiles(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  am numeric(12,2) not null default 0,
  pm numeric(12,2) not null default 0,
  ph numeric(12,2) not null default 0,
  unique (cycle_id, rep_id, product_id)
);

create table if not exists sales (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references cycles(id) on delete cascade,
  rep_id uuid not null references profiles(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  amount numeric(12,2) not null default 0,
  source text,
  unique (cycle_id, rep_id, product_id)
);

-- ---------- الأيام غير الزيارة ----------
create table if not exists activities (
  id uuid primary key default gen_random_uuid(),
  rep_id uuid not null references profiles(id) on delete cascade,
  activity_date date not null,
  kind activity_kind not null,
  half_day boolean not null default false,
  note text,
  unique (rep_id, activity_date)
);

-- ---------- سجل التدقيق ----------
create table if not exists audit_log (
  id bigserial primary key,
  actor_id uuid references profiles(id) on delete set null,
  action text not null,
  entity text,
  entity_id text,
  detail text,
  device text,
  at timestamptz not null default now()
);
create index if not exists audit_actor_idx on audit_log(actor_id, at desc);

-- ---------- الإعدادات ----------
create table if not exists settings (
  id int primary key default 1 check (id = 1),
  geofence_m int not null default 200,
  min_daily_visits int not null default 6,
  late_start time not null default '11:30',
  workdays text not null default 'السبت - الخميس',
  updated_at timestamptz not null default now()
);
insert into settings (id) values (1) on conflict (id) do nothing;

-- ---------- views للتقارير ----------
create or replace view v_rep_daily as
select rep_id,
       visited_on,
       count(*) filter (where status <> 'rejected') as visits,
       count(*) filter (where status = 'pending')   as pending,
       count(*) filter (where fake_app is not null) as fake,
       count(*) filter (where in_range = false)     as out_of_range,
       avg(extract(epoch from (ended_at - started_at))/60)::int as avg_minutes
from visits
group by rep_id, visited_on;

create or replace view v_coverage as
select ao.profile_id as rep_id,
       a.id as account_id,
       al.line_id,
       al.freq_per_cycle,
       count(v.id) filter (where v.status <> 'rejected') as visits_in_cycle
from account_owners ao
join accounts a on a.id = ao.account_id
join account_lines al on al.account_id = a.id
left join visits v on v.account_id = a.id and v.rep_id = ao.profile_id
group by ao.profile_id, a.id, al.line_id, al.freq_per_cycle;

-- ---------- updated_at trigger ----------
create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists accounts_touch on accounts;
create trigger accounts_touch before update on accounts for each row execute function touch_updated_at();

-- ---------- الصلاحيات على مستوى الجداول ----------
-- RLS هي اللي بتحكم الصفوف؛ الدي جرانتس دي بس بتسمح للأدوار توصل للجداول.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
