-- إزالة البيانات التجريبية من النظام الحقيقي (منتجات/خطوط/مناطق وهمية)
-- آمن: بيمسح بس اللي مش مستخدم ومش من Live Rep
begin;
delete from products where line_id in (select id from lines where name not in ('Line 1','Sales Line'));
delete from lines where name not in ('Line 1','Sales Line');
delete from areas where id not in (select area_id from profiles where area_id is not null)
                   and id not in (select area_id from accounts where area_id is not null);
commit;
select (select count(*) from products) as products,
       (select count(*) from lines) as lines,
       (select count(*) from areas) as areas,
       (select count(*) from accounts) as accounts,
       (select count(*) from profiles) as profiles;
