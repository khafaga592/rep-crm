-- ============================================================
-- إجبار تغيير كلمة السر المؤقتة عند أول دخول
-- الاعتماد/الرفض ممنوع على أي حساب لسه ما غيّرش كلمة السر (حتى لو الواجهة اتلفّت)
-- ============================================================
alter table profiles add column if not exists must_change_password boolean not null default true;
alter table profiles add column if not exists password_changed_at timestamptz;

update profiles set must_change_password = true where password_changed_at is null;

create or replace function public.password_change_pending()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce((select must_change_password from profiles where id = auth.uid()), false) $$;

-- إعادة تعريف حارس الزيارة: يضيف منع الاعتماد قبل تغيير كلمة السر
create or replace function public.guard_visit_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status <> old.status and is_staff() and password_change_pending() then
    raise exception 'لازم تغيّر كلمة السر المؤقتة قبل اعتماد أو رفض أي زيارة';
  end if;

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

-- المستخدم يعلّم نفسه أنه غيّر كلمة السر (بعد نجاح التغيير من الواجهة)
create or replace function public.complete_password_change()
returns void language plpgsql security definer set search_path = public as $$
begin
  update profiles set must_change_password = false, password_changed_at = now() where id = auth.uid();
end $$;

revoke all on function public.complete_password_change() from public;
grant execute on function public.complete_password_change() to authenticated;

select count(*) filter (where must_change_password) as pending_change, count(*) as total from profiles;
