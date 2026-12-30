/* ============================================================
   إعدادات الاتصال — الملف الوحيد اللي بيتغير عند التشغيل السحابي
   mode: 'local'  → بيانات تجريبية على الجهاز (وضع عرض فقط)
   mode: 'cloud'  → Supabase (قاعدة بيانات مركزية + دخول حقيقي)
   المفتاح العام anon آمن للنشر؛ الحماية بتيجي من RLS في قاعدة البيانات.
   ============================================================ */
window.RC_CONFIG = {
  mode: 'cloud',
  supabaseUrl: 'https://yscuiwejtzjwxjemeggd.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlzY3Vpd2VqdHpqd3hqZW1lZ2dkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgzMTk4NjYsImV4cCI6MjExMzg5NTg2Nn0.tbIrLUAp06Fd4Y9FxzMmfMj-xnQQ6_WuUF-Y-5FX2Ng'
};
