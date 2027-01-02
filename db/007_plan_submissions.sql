-- ============================================================
-- خطة اليوم: المندوب يبني خطته ويسلّمها، والمدير يشوف مين سلّم ومين لأ
-- ============================================================
create table if not exists plan_submissions (
  id uuid primary key default gen_random_uuid(),
  rep_id uuid not null references profiles(id) on delete cascade,
  plan_date date not null,
  submitted_at timestamptz,
  entry_count int not null default 0,
  note text,
  updated_at timestamptz not null default now(),
  unique (rep_id, plan_date)
);
create index if not exists plan_sub_date_idx on plan_submissions(plan_date);

alter table plan_submissions enable row level security;

drop policy if exists plan_sub_read on plan_submissions;
create policy plan_sub_read on plan_submissions for select to authenticated
  using (can_view_user(rep_id));

drop policy if exists plan_sub_insert on plan_submissions;
create policy plan_sub_insert on plan_submissions for insert to authenticated
  with check (rep_id = auth.uid() or (is_staff() and can_view_user(rep_id)));

drop policy if exists plan_sub_update on plan_submissions;
create policy plan_sub_update on plan_submissions for update to authenticated
  using (rep_id = auth.uid() or (is_staff() and can_view_user(rep_id)))
  with check (rep_id = auth.uid() or (is_staff() and can_view_user(rep_id)));

grant all on plan_submissions to service_role;
grant select, insert, update, delete on plan_submissions to authenticated;

-- المندوب لازم يقدر يكتب ويحذف بنود خطته هو (كانت للمديرين فقط)
drop policy if exists plan_write on plan_entries;
create policy plan_write on plan_entries for all to authenticated
  using (rep_id = auth.uid() or (is_staff() and can_view_user(rep_id)))
  with check (rep_id = auth.uid() or (is_staff() and can_view_user(rep_id)));

select count(*) as submissions from plan_submissions;
