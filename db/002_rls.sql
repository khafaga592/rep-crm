-- ============================================================
-- ريب كوتش — أمان الصفوف (RLS) والصلاحيات
-- شغّل هذا الملف بعد 001_schema.sql
-- الفكرة: كل مستخدم يرى نفسه + كل من تحته في الشجرة، لا أكثر.
-- ============================================================

-- ---------- دوال مساعدة ----------
create or replace function public.my_role()
returns user_role
language sql stable security definer set search_path = public
as $$ select role from profiles where id = auth.uid() $$;

-- شجرة المرؤوسين لأي مستخدم (بما فيهم هو نفسه)
create or replace function public.subtree_ids(root uuid)
returns setof uuid
language sql stable security definer set search_path = public
as $$
  with recursive t as (
    select id from profiles where id = root
    union all
    select p.id from profiles p join t on p.manager_id = t.id
  )
  select id from t
$$;

-- viewer = دور قراءة فقط (تسويق/منتج): يقرأ كل الشركة ولا يكتب شيئًا
create or replace function public.is_viewer()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce(my_role() = 'viewer', false) $$;

create or replace function public.can_view_user(target uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select auth.uid() is not null and (
    target = auth.uid()
    or is_viewer()
    or target in (select subtree_ids(auth.uid()))
  )
$$;

create or replace function public.is_staff()   -- مدير منطقة أو أعلى
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce(my_role() in ('supervisor','manager','admin'), false) $$;

create or replace function public.is_manager_plus()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce(my_role() in ('manager','admin'), false) $$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce(my_role() = 'admin', false) $$;

-- ---------- تشغيل RLS ----------
alter table profiles        enable row level security;
alter table profile_lines   enable row level security;
alter table areas           enable row level security;
alter table lines           enable row level security;
alter table products        enable row level security;
alter table accounts        enable row level security;
alter table account_lines   enable row level security;
alter table account_owners  enable row level security;
alter table physicians      enable row level security;
alter table cycles          enable row level security;
alter table plan_entries    enable row level security;
alter table visits          enable row level security;
alter table visit_products  enable row level security;
alter table targets         enable row level security;
alter table sales           enable row level security;
alter table activities      enable row level security;
alter table audit_log       enable row level security;
alter table settings        enable row level security;

-- ---------- profiles ----------
drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select to authenticated
  using (can_view_user(id) or is_admin());

drop policy if exists profiles_update_self on profiles;
create policy profiles_update_self on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists profiles_write_admin on profiles;
create policy profiles_write_admin on profiles for all to authenticated
  using (is_admin()) with check (is_admin());

-- ---------- profile_lines ----------
drop policy if exists profile_lines_select on profile_lines;
create policy profile_lines_select on profile_lines for select to authenticated
  using (can_view_user(profile_id));

drop policy if exists profile_lines_write on profile_lines;
create policy profile_lines_write on profile_lines for all to authenticated
  using (is_manager_plus()) with check (is_manager_plus());

-- ---------- البيانات الأساسية: قراءة للجميع، كتابة للمديرين ----------
drop policy if exists areas_read on areas;
create policy areas_read on areas for select to authenticated using (true);
drop policy if exists areas_write on areas;
create policy areas_write on areas for all to authenticated using (is_manager_plus()) with check (is_manager_plus());

drop policy if exists lines_read on lines;
create policy lines_read on lines for select to authenticated using (true);
drop policy if exists lines_write on lines;
create policy lines_write on lines for all to authenticated using (is_manager_plus()) with check (is_manager_plus());

drop policy if exists products_read on products;
create policy products_read on products for select to authenticated using (true);
drop policy if exists products_write on products;
create policy products_write on products for all to authenticated using (is_manager_plus()) with check (is_manager_plus());

drop policy if exists cycles_read on cycles;
create policy cycles_read on cycles for select to authenticated using (true);
drop policy if exists cycles_write on cycles;
create policy cycles_write on cycles for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists settings_read on settings;
create policy settings_read on settings for select to authenticated using (true);
drop policy if exists settings_write on settings;
create policy settings_write on settings for update to authenticated using (is_manager_plus()) with check (is_manager_plus());

-- ---------- الحسابات: المندوب يرى حساباته فقط ----------
drop policy if exists accounts_read on accounts;
create policy accounts_read on accounts for select to authenticated
  using (
    is_staff() or is_viewer()
    or exists (select 1 from account_owners ao where ao.account_id = accounts.id and ao.profile_id = auth.uid())
  );

drop policy if exists accounts_write on accounts;
create policy accounts_write on accounts for all to authenticated
  using (is_manager_plus()) with check (is_manager_plus());

drop policy if exists account_lines_read on account_lines;
create policy account_lines_read on account_lines for select to authenticated
  using (exists (select 1 from accounts a where a.id = account_lines.account_id));
drop policy if exists account_lines_write on account_lines;
create policy account_lines_write on account_lines for all to authenticated
  using (is_manager_plus()) with check (is_manager_plus());

drop policy if exists account_owners_read on account_owners;
create policy account_owners_read on account_owners for select to authenticated
  using (profile_id = auth.uid() or is_staff() or is_viewer());
drop policy if exists account_owners_write on account_owners;
create policy account_owners_write on account_owners for all to authenticated
  using (is_manager_plus()) with check (is_manager_plus());

drop policy if exists physicians_read on physicians;
create policy physicians_read on physicians for select to authenticated
  using (exists (select 1 from accounts a where a.id = physicians.account_id));
drop policy if exists physicians_write on physicians;
create policy physicians_write on physicians for all to authenticated
  using (is_manager_plus()) with check (is_manager_plus());

-- ---------- الخطة ----------
drop policy if exists plan_read on plan_entries;
create policy plan_read on plan_entries for select to authenticated
  using (can_view_user(rep_id));

drop policy if exists plan_write on plan_entries;
create policy plan_write on plan_entries for all to authenticated
  using (is_staff() and can_view_user(rep_id)) with check (is_staff() and can_view_user(rep_id));

-- ---------- الزيارات: قلب النظام ----------
drop policy if exists visits_read on visits;
create policy visits_read on visits for select to authenticated
  using (can_view_user(rep_id));

-- المندوب ينشئ زيارته فقط، وبتاعته تبدأ pending
drop policy if exists visits_insert_own on visits;
create policy visits_insert_own on visits for insert to authenticated
  with check (rep_id = auth.uid() and status = 'pending' and approved_by is null);

-- المندوب يعدّل زيارة معلّقة بتاعته فقط (قبل الاعتماد)
drop policy if exists visits_update_own_pending on visits;
create policy visits_update_own_pending on visits for update to authenticated
  using (rep_id = auth.uid() and status = 'pending')
  with check (rep_id = auth.uid());

-- المدير يعتمد/يرفض في نطاقه فقط
drop policy if exists visits_review on visits;
create policy visits_review on visits for update to authenticated
  using (is_staff() and can_view_user(rep_id))
  with check (is_staff() and can_view_user(rep_id));

drop policy if exists visits_delete_admin on visits;
create policy visits_delete_admin on visits for delete to authenticated
  using (is_admin());

drop policy if exists visit_products_read on visit_products;
create policy visit_products_read on visit_products for select to authenticated
  using (exists (select 1 from visits v where v.id = visit_products.visit_id));

drop policy if exists visit_products_write on visit_products;
create policy visit_products_write on visit_products for all to authenticated
  using (exists (select 1 from visits v where v.id = visit_products.visit_id and can_view_user(v.rep_id)))
  with check (exists (select 1 from visits v where v.id = visit_products.visit_id and can_view_user(v.rep_id)));

-- ---------- الأهداف والمبيعات ----------
drop policy if exists targets_read on targets;
create policy targets_read on targets for select to authenticated using (can_view_user(rep_id));
drop policy if exists targets_write on targets;
create policy targets_write on targets for all to authenticated
  using (is_manager_plus()) with check (is_manager_plus());

drop policy if exists sales_read on sales;
create policy sales_read on sales for select to authenticated using (can_view_user(rep_id));
drop policy if exists sales_write on sales;
create policy sales_write on sales for all to authenticated
  using (is_manager_plus()) with check (is_manager_plus());

-- ---------- الأيام غير الزيارة ----------
drop policy if exists activities_read on activities;
create policy activities_read on activities for select to authenticated using (can_view_user(rep_id));
drop policy if exists activities_write on activities;
create policy activities_write on activities for all to authenticated
  using (is_staff() and can_view_user(rep_id)) with check (is_staff() and can_view_user(rep_id));

-- ---------- سجل التدقيق: ينكتب باسم صاحبه فقط، ويُقرأ للمديرين ----------
drop policy if exists audit_insert on audit_log;
create policy audit_insert on audit_log for insert to authenticated
  with check (actor_id = auth.uid());

drop policy if exists audit_read on audit_log;
create policy audit_read on audit_log for select to authenticated
  using (actor_id = auth.uid() or is_staff() or is_viewer());

-- لا يوجد policy للتعديل/الحذف: السجل غير قابل للتغيير من التطبيق.

-- ---------- منع تعديل حالة الزيارة خارج حلقة الاعتماد ----------
create or replace function public.guard_visit_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'approved' and new.status = 'approved'
     and (new.started_at <> old.started_at or new.ended_at <> old.ended_at
          or new.account_id <> old.account_id or new.rep_id <> old.rep_id)
     and not is_admin() then
    raise exception 'الزيارة المعتمدة لا تُعدّل بدون صلاحية مدير عام';
  end if;
  if new.status = 'approved' and new.approved_by is null then
    new.approved_by := auth.uid();
    new.approved_at := now();
  end if;
  if new.status = 'rejected' and coalesce(new.reject_reason,'') = '' then
    raise exception 'الرفض يحتاج سببًا مكتوبًا';
  end if;
  return new;
end $$;

drop trigger if exists visits_guard on visits;
create trigger visits_guard before update on visits for each row execute function guard_visit_update();
