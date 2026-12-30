-- ============================================================
-- مطابقة ما بعد الاستيراد — شغّلها بعد 010_import_accounts.sql
-- كل صف: البند، المتوقع، الفعلي، الحالة
-- ============================================================
with checks as (
  select 'الحسابات المستوردة' as item, 2119 as expected, count(*)::int as actual
    from accounts where external_code is not null
  union all
  select 'صفوف الخطوط (account_lines)', 2261, count(*)::int
    from account_lines al join accounts a on a.id = al.account_id where a.external_code is not null
  union all
  select 'إسنادات المناديب (account_owners)', 1641, count(*)::int
    from account_owners ao join accounts a on a.id = ao.account_id where a.external_code is not null
  union all
  select 'حسابات بدون مندوب', 556, count(*)::int
    from accounts a where a.external_code is not null
      and not exists (select 1 from account_owners ao where ao.account_id = a.id)
  union all
  select 'حسابات بأكثر من مندوب', 78, count(*)::int
    from (select account_id from account_owners group by account_id having count(*) > 1) t
  union all
  select 'المستخدمون', 27, count(*)::int from profiles
  union all
  select 'المستخدمون: إدارة', 1, count(*)::int from profiles where role = 'admin'
  union all
  select 'المستخدمون: مدير قطاع/وحدة', 2, count(*)::int from profiles where role = 'manager'
  union all
  select 'المستخدمون: مدير منطقة', 4, count(*)::int from profiles where role = 'supervisor'
  union all
  select 'المستخدمون: مندوب', 18, count(*)::int from profiles where role = 'rep'
  union all
  select 'المستخدمون: قراءة فقط', 2, count(*)::int from profiles where role = 'viewer'
  union all
  select 'الخطوط', 2, count(*)::int from lines where name in ('Line 1','Sales Line')
  union all
  select 'أسماء حسابات مكررة (تطابق حرفي)', 79,
    (select count(*)::int from (select name from accounts where external_code is not null group by name having count(*) > 1) d)
  union all
  select 'مناديب بدون أي حساب مسند', 0,
    (select count(*)::int from profiles p where p.role = 'rep'
       and not exists (select 1 from account_owners ao where ao.profile_id = p.id))
)
select item, expected, actual,
       case when expected = actual then 'PASS' else 'FAIL' end as status
from checks
order by status desc, item;
