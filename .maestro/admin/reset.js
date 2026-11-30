// Puts the stand-in accounts back as they were (scripts/mock-supabase.mjs).
http.post('http://localhost:8787/__mock/reset', { body: '' });
