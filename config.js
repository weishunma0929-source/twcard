// 只放「公開」金鑰(anon key)。這把金鑰本來就會出現在網頁裡,安全靠資料庫的權限規則。
// 絕對不要把「私密金鑰」(secret)貼在這裡。
window.TWCARD = {
  SUPABASE_URL: 'https://qgzsifnxepyoqsabybel.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFnenNpZm54ZXB5b3FzYWJ5YmVsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5NjIzMDQsImV4cCI6MjExMjUzODMwNH0.3UizDlg0GRuuy_PmwWNMdIu4QdYXR4fmc7BGnuvmlvw',   // Supabase → Project Settings → API → anon public
};
