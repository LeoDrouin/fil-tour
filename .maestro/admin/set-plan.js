// Changes the regular account's plan on the stand-in server, the way the real
// one would after a purchase or when a plan ends (scripts/mock-supabase.mjs).
// PLAN: free, plus, gold or vip. USED (optional): AI requests already used.
var body = { email: 'membre@fil.test', plan: PLAN };
if (typeof USED !== 'undefined' && USED !== '') body.aiUsed = Number(USED);
http.post('http://localhost:8787/__mock/set', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
