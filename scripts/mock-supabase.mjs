/**
 * A stand-in for Supabase, for the "accounts" phone tour (.maestro/admin):
 * sign-in, the account's profile, and the admin space's functions, answered
 * from made-up accounts kept in memory. Nothing touches the real database.
 * Served by scripts/mock-ai.mjs on the same port (the app is then built with
 * EXPO_PUBLIC_SUPABASE_URL=http://localhost:8787).
 *
 * Accounts (any other email or password is refused):
 *   admin@fil.test  / fil-admin-2026   the admin ("Leo")
 *   membre@fil.test / fil-membre-2026  a regular Plus account ("Camille")
 * plus 58 made-up users, so the list has pages and the charts have figures.
 *
 * The rules follow supabase/migrations/0005_admin.sql (tests/live/admin.live.test.ts
 * checks the real ones): only the admin may call admin_*, a given plan ends at
 * its date, the admin can't be suspended or deleted.
 */

import nacl from 'tweetnacl';

const DAY = 86_400_000;
const TASKS = ['replies', 'analyze', 'openers', 'ask', 'dateIdeas', 'transform', 'debrief', 'profileReview'];
const NAMES = ['Maya', 'Inès', 'Tom', 'Sarah', 'Karim', 'Léa', 'Nico', 'Julie', 'Hugo', 'Chloé', 'Yanis', 'Emma', 'Louis', 'Jade', 'Noah', 'Lina', 'Adam', 'Zoé', 'Sacha', 'Manon'];
const APPS = ['hinge', 'tinder', 'bumble', 'happn', 'instagram'];
const OBJECTIVES = ['relationship', 'open', 'casual', 'confidence'];

/** Same figures on every run: the tour can count on them. */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const today = () => utcDay(Date.now());

const accounts = new Map();
let note = '';
function addAccount(a) {
  accounts.set(a.id, {
    plan: 'free',
    planUntil: null,
    aiBonus: 0,
    credits: 0,
    referralCode: null,
    referredBy: null,
    isAdmin: false,
    banned: false,
    note: null,
    log: [],
    backup: null,
    aiUsage: {},
    activity: {},
    tasks: {},
    lastSignInAt: null,
    ...a,
  });
}

function seedAccounts() {
  accounts.clear();
  const now = Date.now();
  addAccount({ id: 'u-admin', email: 'admin@fil.test', password: 'fil-admin-2026', username: 'Leo', isAdmin: true, createdAt: new Date(now - 60 * DAY).toISOString(), lastSeenAt: null, platform: null, language: 'fr', stats: {} });
  addAccount({ id: 'u-member', email: 'membre@fil.test', password: 'fil-membre-2026', username: 'Camille', plan: 'plus', createdAt: new Date(now - 40 * DAY).toISOString(), lastSeenAt: null, platform: null, language: 'fr', stats: {} });
  const rand = seeded(42);
  for (let i = 0; i < 58; i++) {
    const name = `${NAMES[i % NAMES.length]}${i >= NAMES.length ? ` ${Math.floor(i / NAMES.length) + 1}` : ''}`;
    const r = rand();
    const plan = r < 0.62 ? 'free' : r < 0.8 ? 'plus' : r < 0.93 ? 'gold' : 'vip';
    const age = 1 + Math.floor(rand() * 88);
    const seenMin = i < 3 ? 1 : Math.floor(rand() * 60 * 24 * 6);
    const id = `u-${String(i + 1).padStart(3, '0')}`;
    const a = {
      id,
      email: `${name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')}.${i + 1}@exemple.fr`,
      password: null,
      username: i === 5 ? null : name,
      plan,
      planUntil: i === 3 ? new Date(now + 25 * DAY).toISOString() : null,
      aiBonus: i === 4 ? 20 : 0,
      banned: i === 6,
      createdAt: new Date(now - age * DAY).toISOString(),
      lastSeenAt: new Date(now - seenMin * 60_000).toISOString(),
      lastSignInAt: new Date(now - (seenMin + 90) * 60_000).toISOString(),
      platform: ['ios', 'android', 'android', 'web'][i % 4],
      appVersion: '2.0.0',
      language: i % 7 === 0 ? 'en' : 'fr',
      stats: {
        people: 1 + Math.floor(rand() * 6),
        archived: Math.floor(rand() * 3),
        messages: 10 + Math.floor(rand() * 400),
        memories: Math.floor(rand() * 20),
        dates: Math.floor(rand() * 5),
        upcoming: Math.floor(rand() * 2),
        debriefs: Math.floor(rand() * 3),
        badges: 1 + Math.floor(rand() * 12),
        saved: Math.floor(rand() * 8),
        askTurns: plan === 'gold' || plan === 'vip' ? Math.floor(rand() * 30) : 0,
        objective: OBJECTIVES[i % OBJECTIVES.length],
        apps: [APPS[i % APPS.length], APPS[(i + 2) % APPS.length]],
        notifications: rand() < 0.6,
      },
      statsAt: new Date(now - seenMin * 60_000).toISOString(),
      backup: rand() < 0.3 ? { size: 40_000 + Math.floor(rand() * 400_000), updatedAt: new Date(now - seenMin * 60_000).toISOString() } : null,
    };
    addAccount(a);
    const acc = accounts.get(id);
    for (let d = 0; d < Math.min(age, 90); d++) {
      const day = utcDay(now - d * DAY);
      if (rand() < 0.45) acc.activity[day] = { opens: 1 + Math.floor(rand() * 4), minutes: Math.floor(rand() * 30) };
      for (const task of TASKS.slice(0, plan === 'free' ? 4 : plan === 'plus' ? 5 : 8)) {
        if (rand() < 0.25) {
          const calls = 1 + Math.floor(rand() * (plan === 'vip' ? 8 : 3));
          acc.tasks[`${day}|${task}`] = { calls, failures: rand() < 0.07 ? 1 : 0, input: calls * 4200, output: calls * 1500, cacheRead: calls * 3800, cacheWrite: calls * 60 };
        }
      }
    }
    // The first ones used the AI today (the tour resets one count) and stay online.
    acc.aiUsage[today()] = i < 10 ? 3 + i : Math.floor(rand() * 15);
    if (i < 3) acc.alwaysOnline = true;
  }
}
seedAccounts();

/* --------------------------------- Auth --------------------------------- */

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tokens = new Map(); // access or refresh token -> account id

function userJson(a) {
  return {
    id: a.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: a.email,
    email_confirmed_at: a.createdAt,
    created_at: a.createdAt,
    updated_at: a.createdAt,
    last_sign_in_at: a.lastSignInAt,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { username: a.username },
    identities: [{ id: a.id, user_id: a.id, provider: 'email', identity_data: { email: a.email, sub: a.id } }],
  };
}

function newSession(a) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const access = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: a.id, email: a.email, role: 'authenticated', aud: 'authenticated', exp, iat: exp - 3600, session_id: `s-${Date.now()}` })}.mock`;
  const refresh = `r-${a.id}-${Math.random().toString(36).slice(2)}`;
  tokens.set(access, a.id);
  tokens.set(refresh, a.id);
  a.lastSignInAt = new Date().toISOString();
  return { access_token: access, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: refresh, user: userJson(a) };
}

function caller(req) {
  const auth = req.headers.authorization ?? '';
  const id = tokens.get(auth.replace(/^Bearer\s+/i, ''));
  const a = id ? accounts.get(id) : undefined;
  return a && !a.banned ? a : null;
}

/* ----------------------------- Keyboard keys ----------------------------- */
// Like app/api/keyboard+api.ts: the signed-in app gets a key for the Fil keyboard.
const keyboardKeys = new Map(); // key -> account id

/** A new key for the caller's keyboard (null signed out); the one before stops working. */
export function keyboardKey(req) {
  const a = caller(req);
  if (!a) return null;
  for (const [k, id] of keyboardKeys) if (id === a.id) keyboardKeys.delete(k);
  const key = `fk_mock_${a.id}_${Math.random().toString(36).slice(2, 10)}`;
  keyboardKeys.set(key, a.id);
  return key;
}

/** Turns the caller's keyboard key off (keyboard disconnected, signing out). */
export function revokeKeyboardKey(req) {
  const a = caller(req);
  if (a) for (const [k, id] of keyboardKeys) if (id === a.id) keyboardKeys.delete(k);
}

/** The account behind a request: its sign-in, or the keyboard's key. */
function aiCaller(req) {
  const key = req.headers['x-fil-keyboard'];
  if (key !== undefined) {
    const a = keyboardKeys.has(key) ? accounts.get(keyboardKeys.get(key)) : undefined;
    return a && !a.banned ? a : null;
  }
  return caller(req);
}

/* ------------------------------- Figures -------------------------------- */

function effectivePlan(a) {
  if (a.isAdmin) return 'vip';
  if (a.planUntil && Date.parse(a.planUntil) <= Date.now()) return 'free';
  return a.plan;
}

const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

/* ------------------------ The AI server's plan rules ------------------------ */
// Mirrors app/api/ai+api.ts with src/domain/plans.ts and consume_ai_quota
// (supabase/migrations/0007_trial.sql), so the phone tour sees the same refusals.
const MIN_PLAN = { transform: 'gold', profileReview: 'gold', debrief: 'gold', ask: 'gold', practice: 'gold', compatibility: 'gold', photoRank: 'vip' };
const RANK = { free: 0, plus: 1, gold: 2, vip: 3 };
const PLAN_AI = { free: 2, plus: 50, gold: 100, vip: 400 }; // free: in all (a trial); paid: per day

/**
 * For an AI request: null when it may go on (and it then counts), or the
 * refusal to send. Without a signed-in caller (the tour build has no accounts)
 * every feature stays open and nothing is counted.
 */
export function aiGate(req, task) {
  const a = aiCaller(req);
  // A keyboard key that isn't (or no longer) valid, while accounts are in use.
  if (!a && req.headers['x-fil-keyboard'] && keyboardKeys.size > 0) {
    return { status: 401, error: { code: 'auth_required', message: 'Open Fil and turn the keyboard on again.', retryable: false } };
  }
  if (!a) return null;
  const plan = effectivePlan(a);
  const need = MIN_PLAN[task];
  if (need && RANK[plan] < RANK[need]) {
    return { status: 403, error: { code: 'plan_required', message: need === 'vip' ? 'This feature is part of the VIP plan.' : 'This feature is part of the Gold and VIP plans.', retryable: false } };
  }
  if (!a.isAdmin) {
    const quota = PLAN_AI[plan] + (a.aiBonus ?? 0);
    const used = plan === 'free' ? Object.values(a.aiUsage).reduce((s, n) => s + n, 0) : (a.aiUsage[today()] ?? 0);
    // Out of the plan's requests: a credit pays for this one (0008_growth.sql).
    if (used >= quota && a.credits > 0) {
      a.credits--;
      a.aiUsage[today()] = (a.aiUsage[today()] ?? 0) + 1;
      return null;
    }
    if (used >= quota) {
      return plan === 'free'
        ? { status: 429, error: { code: 'trial_over', message: `You’ve used the free plan’s ${quota} AI requests. A plan brings them back.`, retryable: false } }
        : { status: 429, error: { code: 'quota_exceeded', message: `You’ve used today’s ${quota} AI requests. They come back tomorrow.`, retryable: false } };
    }
  }
  a.aiUsage[today()] = (a.aiUsage[today()] ?? 0) + 1;
  return null;
}

function taskRows(entries) {
  const by = {};
  for (const [key, t] of entries) {
    const task = key.split('|')[1];
    const row = (by[task] ??= { task, calls: 0, failures: 0, users: new Set(), input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
    row.calls += t.calls;
    row.failures += t.failures;
    row.users.add(t.user);
    row.input += t.input;
    row.output += t.output;
    row.cacheRead += t.cacheRead;
    row.cacheWrite += t.cacheWrite;
  }
  return Object.values(by)
    .map((r) => ({ ...r, users: r.users.size }))
    .sort((x, y) => y.calls - x.calls);
}

function aiCalls(a, from, to) {
  return sum(Object.entries(a.tasks).filter(([k]) => k.split('|')[0] >= from && k.split('|')[0] <= to), ([, t]) => t.calls);
}

function overview(daysArg) {
  const days = Math.min(Math.max(Number(daysArg) || 30, 1), 365);
  const now = Date.now();
  const from = utcDay(now - (days - 1) * DAY);
  const prev = utcDay(now - (2 * days - 1) * DAY);
  const users = [...accounts.values()].filter((a) => !a.isAdmin);
  for (const a of users) if (a.alwaysOnline) a.lastSeenAt = new Date(now - 30_000).toISOString();
  const createdDay = (a) => utcDay(Date.parse(a.createdAt));
  const allTasks = users.flatMap((a) => Object.entries(a.tasks).map(([k, t]) => [k, { ...t, user: a.id }]));
  const inRange = (k, lo, hi) => k >= lo && k <= hi;
  const dayBefore = utcDay(Date.parse(from) - DAY);
  const actIn = (lo, hi) => users.flatMap((a) => Object.entries(a.activity).filter(([d]) => inRange(d, lo, hi)).map(([d, v]) => ({ a, d, ...v })));
  const tokensOf = (lo, hi) => {
    const list = allTasks.filter(([k]) => inRange(k.split('|')[0], lo, hi)).map(([, t]) => t);
    return { input: sum(list, (t) => t.input), output: sum(list, (t) => t.output), cacheRead: sum(list, (t) => t.cacheRead), cacheWrite: sum(list, (t) => t.cacheWrite) };
  };
  const count = (list, key) => list.reduce((o, a) => ({ ...o, [key(a) ?? 'unknown']: (o[key(a) ?? 'unknown'] ?? 0) + 1 }), {});
  const reporting = users.filter((a) => typeof a.stats.people === 'number');
  const avg = (k) => (reporting.length ? sum(reporting, (a) => a.stats[k] ?? 0) / reporting.length : 0);
  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = utcDay(now - i * DAY);
    const act = actIn(day, day);
    series.push({ day, signups: users.filter((a) => createdDay(a) === day).length, active: new Set(act.map((x) => x.a.id)).size, minutes: sum(act, (x) => x.minutes), ai: sum(users, (a) => aiCalls(a, day, day)) });
  }
  const act = actIn(from, today());
  const actPrev = actIn(prev, dayBefore);
  const apps = {};
  for (const a of reporting) for (const app of a.stats.apps ?? []) apps[app] = (apps[app] ?? 0) + 1;
  const top = users
    .map((a) => ({ id: a.id, email: a.email, username: a.username, plan: effectivePlan(a), lastSeenAt: a.lastSeenAt, calls: aiCalls(a, from, today()), minutes: sum(Object.entries(a.activity).filter(([d]) => d >= from), ([, v]) => v.minutes) }))
    .filter((u) => u.calls > 0 || u.minutes > 0)
    .sort((x, y) => y.calls - x.calls || y.minutes - x.minutes)
    .slice(0, 5);
  return {
    generatedAt: new Date().toISOString(),
    days,
    from,
    totals: {
      users: users.length,
      banned: users.filter((a) => a.banned).length,
      online: users.filter((a) => a.lastSeenAt && now - Date.parse(a.lastSeenAt) < 3 * 60_000).length,
      newToday: users.filter((a) => createdDay(a) === today()).length,
      newPeriod: users.filter((a) => createdDay(a) >= from).length,
      newPrev: users.filter((a) => createdDay(a) >= prev && createdDay(a) < from).length,
      activeToday: new Set(actIn(today(), today()).map((x) => x.a.id)).size,
      activePeriod: new Set(act.map((x) => x.a.id)).size,
      activePrev: new Set(actPrev.map((x) => x.a.id)).size,
      minutesPeriod: sum(act, (x) => x.minutes),
      minutesPrev: sum(actPrev, (x) => x.minutes),
      aiPeriod: sum(users, (a) => aiCalls(a, from, today())),
      aiPrev: sum(users, (a) => aiCalls(a, prev, dayBefore)),
      aiUsersPeriod: users.filter((a) => aiCalls(a, from, today()) > 0).length,
    },
    plans: count(users.filter((a) => !a.banned), effectivePlan),
    platforms: count(users, (a) => a.platform),
    languages: count(users, (a) => a.language),
    series,
    tasks: taskRows(allTasks.filter(([k]) => k.split('|')[0] >= from)),
    tokensPrev: tokensOf(prev, dayBefore),
    usage: {
      reporting: reporting.length,
      people: avg('people'),
      messages: avg('messages'),
      memories: avg('memories'),
      dates: avg('dates'),
      debriefs: avg('debriefs'),
      badges: avg('badges'),
      notifications: reporting.filter((a) => a.stats.notifications === true).length,
      backup: users.filter((a) => a.backup).length,
    },
    objectives: count(reporting, (a) => a.stats.objective),
    apps,
    top,
  };
}

function rowOf(a) {
  if (a.alwaysOnline) a.lastSeenAt = new Date(Date.now() - 30_000).toISOString();
  const since = utcDay(Date.now() - 29 * DAY);
  return {
    id: a.id,
    email: a.email,
    username: a.username,
    isAdmin: a.isAdmin,
    plan: effectivePlan(a),
    basePlan: a.plan,
    planUntil: a.planUntil,
    aiBonus: a.aiBonus,
    createdAt: a.createdAt,
    lastSeenAt: a.lastSeenAt,
    lastSignInAt: a.lastSignInAt,
    banned: a.banned,
    platform: a.platform,
    aiToday: a.aiUsage[today()] ?? 0,
    ai30: aiCalls(a, since, today()),
    minutes30: sum(Object.entries(a.activity).filter(([d]) => d >= since), ([, v]) => v.minutes),
    people: typeof a.stats.people === 'number' ? a.stats.people : null,
  };
}

function users({ p_search, p_filter, p_sort, p_limit, p_offset }) {
  const q = String(p_search ?? '').trim().toLowerCase();
  const now = Date.now();
  let list = [...accounts.values()].filter((a) => !q || a.email.toLowerCase().includes(q) || (a.username ?? '').toLowerCase().includes(q) || a.id === q).map(rowOf);
  const f = p_filter ?? 'all';
  list = list.filter((u) => {
    switch (f) {
      case 'online':
        return u.lastSeenAt && now - Date.parse(u.lastSeenAt) < 3 * 60_000;
      case 'banned':
        return u.banned;
      case 'active7':
        return u.lastSeenAt && now - Date.parse(u.lastSeenAt) < 7 * DAY;
      case 'granted':
        return u.planUntil !== null || u.aiBonus > 0;
      case 'free':
      case 'plus':
      case 'gold':
      case 'vip':
        return u.plan === f && !u.isAdmin;
      default:
        return true;
    }
  });
  const name = (u) => (u.username || u.email).toLowerCase();
  list.sort((x, y) => {
    if (p_sort === 'seen') return (Date.parse(y.lastSeenAt ?? 0) || 0) - (Date.parse(x.lastSeenAt ?? 0) || 0);
    if (p_sort === 'ai') return y.ai30 - x.ai30 || Date.parse(y.createdAt) - Date.parse(x.createdAt);
    if (p_sort === 'name') return name(x).localeCompare(name(y));
    return Date.parse(y.createdAt) - Date.parse(x.createdAt);
  });
  const limit = Math.min(Math.max(Number(p_limit) || 50, 1), 200);
  const offset = Math.max(Number(p_offset) || 0, 0);
  return { total: list.length, users: list.slice(offset, offset + limit) };
}

function detail(a) {
  const now = Date.now();
  const since = utcDay(now - 29 * DAY);
  const series = [];
  for (let i = 29; i >= 0; i--) {
    const day = utcDay(now - i * DAY);
    series.push({ day, opens: a.activity[day]?.opens ?? 0, minutes: a.activity[day]?.minutes ?? 0, ai: aiCalls(a, day, day) });
  }
  const { ai30, minutes30, people, ...row } = rowOf(a);
  return {
    ...row,
    appVersion: a.appVersion ?? null,
    language: a.language,
    stats: a.stats,
    statsAt: a.statsAt ?? null,
    aiTotal: sum(Object.values(a.tasks), (t) => t.calls),
    activeDays: Object.keys(a.activity).length,
    opensTotal: sum(Object.values(a.activity), (v) => v.opens),
    minutesTotal: sum(Object.values(a.activity), (v) => v.minutes),
    backup: a.backup ? { size: a.backup.size, updatedAt: a.backup.updatedAt } : null,
    note: a.note,
    series,
    tasks: taskRows(Object.entries(a.tasks).filter(([k]) => k.split('|')[0] >= since).map(([k, t]) => [k, { ...t, user: a.id }])),
    log: [...a.log].reverse().slice(0, 30),
  };
}

class RpcError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function update(admin, a, changes) {
  const log = (action, detailObj = {}) => a.log.push({ at: new Date().toISOString(), action, detail: detailObj });
  if ('plan' in changes) {
    if (!['free', 'plus', 'gold', 'vip'].includes(changes.plan)) throw new RpcError('22023', 'bad_plan');
    const until = changes.plan === 'free' ? null : changes.planUntil || null;
    if (until && Date.parse(until) <= Date.now()) throw new RpcError('22023', 'bad_until');
    a.plan = changes.plan;
    a.planUntil = until;
    log('plan', { plan: a.plan, until });
  }
  if ('aiBonus' in changes) {
    const bonus = Number(changes.aiBonus);
    if (!Number.isInteger(bonus) || bonus < 0 || bonus > 10_000) throw new RpcError('22023', 'bad_bonus');
    a.aiBonus = bonus;
    log('aiBonus', { bonus });
  }
  if ('username' in changes) {
    const name = String(changes.username ?? '').trim() || null;
    if (name && (name.length < 2 || name.length > 30)) throw new RpcError('22023', 'bad_username');
    a.username = name;
    log('username', { username: name });
  }
  if ('note' in changes) {
    const note = String(changes.note ?? '').trim();
    if (note.length > 2000) throw new RpcError('22023', 'bad_note');
    a.note = note || null;
  }
  if ('banned' in changes) {
    if (a.isAdmin || a.id === admin.id) throw new RpcError('42501', 'not_on_admin');
    a.banned = changes.banned === true;
    if (a.banned) for (const [t, id] of tokens) if (id === a.id) tokens.delete(t);
    log(a.banned ? 'ban' : 'unban');
  }
  if (changes.resetToday === true) {
    delete a.aiUsage[today()];
    log('resetToday');
  }
  return detail(a);
}

/** Same rules as supabase/migrations/0006_sync.sql: only from the revision the device started from. */
function syncPush(me, args) {
  if (!me) throw new RpcError('28000', 'not signed in');
  const base = Number(args.p_base_rev);
  const row = me.backup;
  if (base > 0 ? !row || row.rev !== base : base === 0 && row && row.rev !== 0) return -1;
  const rev = (row?.rev ?? 0) + 1;
  me.backup = { ciphertext: args.p_ciphertext, nonce: args.p_nonce, format: args.p_format, size: args.p_size, updatedAt: new Date().toISOString(), rev };
  return rev;
}

/* ------------------------- Referrals and polls ------------------------- */
// Same rules as supabase/migrations/0008_growth.sql.
const REFERRAL_CREDITS = 3;

function myReferral(me) {
  if (!me) throw new RpcError('28000', 'not_signed_in');
  if (!me.referralCode) {
    const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    // The tour's member always gets the same code, so a flow can type it.
    me.referralCode = me.email === 'membre@fil.test' ? 'CAMI23' : Array.from({ length: 6 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  }
  const invited = [...accounts.values()].filter((x) => x.referredBy === me.id).length;
  const canClaim = !me.referredBy && Date.now() - Date.parse(me.createdAt) < 7 * DAY;
  return [{ code: me.referralCode, invited, credits: me.credits, can_claim: canClaim }];
}

function claimReferral(me, code) {
  if (!me) throw new RpcError('28000', 'not_signed_in');
  if (me.referredBy) return 'already';
  if (Date.now() - Date.parse(me.createdAt) >= 7 * DAY) return 'too_late';
  const clean = String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const owner = [...accounts.values()].find((x) => x.referralCode && x.referralCode === clean);
  if (!owner) return 'not_found';
  if (owner.id === me.id || owner.referredBy === me.id) return 'own';
  me.referredBy = owner.id;
  me.credits += REFERRAL_CREDITS;
  if ([...accounts.values()].filter((x) => x.referredBy === owner.id).length <= 20) owner.credits += REFERRAL_CREDITS;
  return 'ok';
}

const polls = new Map();

// Two friends' polls already there, so the tour can open the vote page by link
// (fil://vote/<id>?k=<key>): its key is fixed, like one a friend would have sent.
export const TOUR_POLL_KEY = Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 7 + 3) % 256)).toString('base64url');
function seedPolls() {
  polls.clear();
  const key = Buffer.from(TOUR_POLL_KEY, 'base64url');
  const sealed = (content) => {
    const nonce = nacl.randomBytes(24);
    const box = nacl.secretbox(new TextEncoder().encode(JSON.stringify(content)), nonce, new Uint8Array(key));
    return { ciphertext: Buffer.from(box).toString('base64'), nonce: Buffer.from(nonce).toString('base64') };
  };
  const options = ['Rien de prévu, et toi ? 😏', 'Je bosse, désolé', 'Un concert ! Tu viens ?'];
  const open = sealed({ v: 1, context: 'Tu fais quoi samedi soir ?', options, lang: 'fr' });
  polls.set('tour-poll-open', { owner: 'u-admin', ...open, options: 3, expiresAt: Date.now() + 48 * 3600_000, votes: new Map([['ami-1', 0], ['ami-2', 2]]) });
  const closed = sealed({ v: 1, context: 'On se voit quand ?', options: ['Ce soir', 'Demain'], lang: 'fr' });
  polls.set('tour-poll-closed', { owner: 'u-admin', ...closed, options: 2, expiresAt: Date.now() - 3600_000, votes: new Map([['ami-1', 1]]) });
}
seedPolls();
function createPoll(me, args) {
  if (!me) throw new RpcError('28000', 'not_signed_in');
  const options = Number(args.p_options);
  if (!(options >= 2 && options <= 4)) throw new RpcError('22023', 'bad_options');
  const id = `${Math.random().toString(16).slice(2, 10)}-0000-4000-8000-${Date.now().toString(16).padStart(12, '0').slice(-12)}`;
  polls.set(id, { owner: me.id, ciphertext: args.p_ciphertext, nonce: args.p_nonce, options, expiresAt: Date.now() + 48 * 3600_000, votes: new Map() });
  return id;
}
function pollJson(id) {
  const p = polls.get(id);
  if (!p) return null;
  const counts = Array.from({ length: p.options }, (_, i) => [...p.votes.values()].filter((c) => c === i).length);
  return { ciphertext: p.ciphertext, nonce: p.nonce, options: p.options, expiresAt: new Date(p.expiresAt).toISOString(), open: p.expiresAt > Date.now(), counts };
}
function votePoll(args) {
  const p = polls.get(args.p_id);
  if (!p) throw new RpcError('P0002', 'not_found');
  if (p.expiresAt <= Date.now()) throw new RpcError('55000', 'closed');
  const choice = Number(args.p_choice);
  if (!(choice >= 0 && choice < p.options)) throw new RpcError('22023', 'bad_choice');
  p.votes.set(String(args.p_voter), choice);
  return pollJson(args.p_id);
}
function deletePoll(me, id) {
  const p = polls.get(id);
  if (!p || !me || p.owner !== me.id) return false;
  polls.delete(id);
  return true;
}

function rpc(fn, args, me) {
  if (fn === 'touch_activity') {
    if (me) {
      const day = today();
      const v = (me.activity[day] ??= { opens: 0, minutes: 0 });
      if (args.p_open) v.opens++;
      else if (!me.lastSeenAt || Date.now() - Date.parse(me.lastSeenAt) >= 40_000) v.minutes++;
      me.lastSeenAt = new Date().toISOString();
      if (['ios', 'android', 'web'].includes(args.p_platform)) me.platform = args.p_platform;
      if (args.p_version) me.appVersion = String(args.p_version).slice(0, 20);
      if (['en', 'fr'].includes(args.p_language)) me.language = args.p_language;
      if (args.p_stats && typeof args.p_stats === 'object') {
        me.stats = args.p_stats;
        me.statsAt = new Date().toISOString();
      }
    }
    return null;
  }
  if (fn === 'caller_is_admin') return !!me?.isAdmin;
  if (fn === 'my_referral') return myReferral(me);
  if (fn === 'claim_referral') return claimReferral(me, args.p_code);
  if (fn === 'create_poll') return createPoll(me, args);
  if (fn === 'get_poll') return pollJson(args.p_id);
  if (fn === 'vote_poll') return votePoll(args);
  if (fn === 'delete_poll') return deletePoll(me, args.p_id);
  if (fn === 'sync_push') return syncPush(me, args);
  if (!fn.startsWith('admin_')) throw new RpcError('PGRST202', `Could not find the function public.${fn}`);
  if (!me?.isAdmin) throw new RpcError('42501', 'not_admin');
  switch (fn) {
    case 'admin_overview':
      return overview(args.p_days);
    case 'admin_users':
      return users(args);
    case 'admin_user': {
      const a = accounts.get(args.p_id);
      return a ? detail(a) : null;
    }
    case 'admin_update_user': {
      const a = accounts.get(args.p_id);
      if (!a) throw new RpcError('P0002', 'not_found');
      return update(me, a, args.p_changes ?? {});
    }
    case 'admin_delete_user': {
      const a = accounts.get(args.p_id);
      if (!a) return false;
      if (a.isAdmin || a.id === me.id) throw new RpcError('42501', 'not_on_admin');
      accounts.delete(a.id);
      return true;
    }
    default:
      throw new RpcError('PGRST202', `Could not find the function public.${fn}`);
  }
}

/* --------------------------------- REST --------------------------------- */

function profileRow(a, select) {
  const full = { id: a.id, plan: a.plan, username: a.username, email: a.email, is_admin: a.isAdmin, plan_until: a.planUntil, ai_bonus: a.aiBonus, ai_credits: a.credits, created_at: a.createdAt };
  if (!select || select === '*') return full;
  return Object.fromEntries(select.split(',').map((c) => c.trim()).filter(Boolean).map((c) => [c, full[c] ?? null]));
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS' });
  res.end(status === 204 ? undefined : JSON.stringify(body));
}

/** Answers a Supabase request (auth or rest). Returns false when the path isn't Supabase's. */
export function handleSupabase(req, res, raw) {
  const url = new URL(req.url, 'http://localhost');
  if (!url.pathname.startsWith('/auth/v1') && !url.pathname.startsWith('/rest/v1') && !url.pathname.startsWith('/__mock/')) return false;
  if (req.method === 'OPTIONS') return send(res, 204), true;
  let body = {};
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return send(res, 400, { message: 'bad json' }), true;
  }
  const me = caller(req);
  const p = url.pathname;
  console.log(new Date().toISOString(), req.method, p, me?.email ?? '-');

  // The tour can start from the same accounts every time.
  // Cross-device tour: the phone leaves a note (its recovery code) for the computer to pick up.
  if (p === '/__mock/note') {
    if (req.method === 'POST') note = String(body.text ?? '');
    return send(res, 200, { text: note }), true;
  }
  // The computer tour sets an account's plan the way the server would (a paid plan, given by the admin).
  if (p === '/__mock/set') {
    const a = [...accounts.values()].find((x) => x.email === String(body.email ?? '').toLowerCase());
    if (!a) return send(res, 404, { ok: false }), true;
    if (body.plan) a.plan = body.plan;
    // AI requests already used: all on today (so the free trial and today's count both see them).
    if (typeof body.aiUsed === 'number') a.aiUsage = body.aiUsed > 0 ? { [today()]: body.aiUsed } : {};
    if ('backup' in body && body.backup === null) a.backup = null;
    if (typeof body.credits === 'number') a.credits = body.credits;
    // A poll's votes, as friends would add them (the tour can't open a second phone).
    if (body.pollVotes && typeof body.pollVotes === 'object') {
      const p = [...polls.values()].at(-1);
      if (p) Object.entries(body.pollVotes).forEach(([voter, choice]) => p.votes.set(voter, Number(choice)));
    }
    return send(res, 200, { ok: true }), true;
  }
  if (p === '/__mock/reset') {
    seedAccounts();
    tokens.clear();
    keyboardKeys.clear();
    seedPolls();
    return send(res, 200, { ok: true }), true;
  }

  if (p === '/auth/v1/token') {
    const grant = url.searchParams.get('grant_type');
    if (grant === 'password') {
      const a = [...accounts.values()].find((x) => x.email === String(body.email ?? '').trim().toLowerCase());
      if (!a || !a.password || a.password !== body.password) return send(res, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }), true;
      if (a.banned) return send(res, 400, { code: 400, error_code: 'user_banned', msg: 'User is banned' }), true;
      return send(res, 200, newSession(a)), true;
    }
    if (grant === 'refresh_token') {
      const id = tokens.get(body.refresh_token);
      const a = id ? accounts.get(id) : undefined;
      if (!a || a.banned) return send(res, 400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }), true;
      tokens.delete(body.refresh_token);
      return send(res, 200, newSession(a)), true;
    }
    return send(res, 400, { error_code: 'unsupported_grant_type' }), true;
  }
  if (p === '/auth/v1/signup') {
    const email = String(body.email ?? '').trim().toLowerCase();
    if ([...accounts.values()].some((x) => x.email === email)) return send(res, 422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' }), true;
    const id = `u-new-${Date.now()}`;
    addAccount({ id, email, password: body.password, username: body.data?.username ?? null, createdAt: new Date().toISOString(), lastSeenAt: null, platform: null, language: 'fr', stats: {} });
    return send(res, 200, newSession(accounts.get(id))), true;
  }
  if (p === '/auth/v1/user') {
    if (!me) return send(res, 401, { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' }), true;
    return send(res, 200, userJson(me)), true;
  }
  if (p === '/auth/v1/logout') return send(res, 204), true;
  if (p.startsWith('/auth/v1/')) return send(res, 200, {}), true;

  if (p.startsWith('/rest/v1/rpc/')) {
    try {
      const out = rpc(p.slice('/rest/v1/rpc/'.length), body, me);
      return out === null && p.endsWith('touch_activity') ? send(res, 204) : send(res, 200, out), true;
    } catch (e) {
      const status = e.code === '42501' ? 403 : e.code === 'PGRST202' ? 404 : e.code === 'P0002' ? 404 : 400;
      return send(res, status, { code: e.code ?? 'XX000', message: e.message, details: null, hint: null }), true;
    }
  }

  const table = p.slice('/rest/v1/'.length);
  if (!me) return send(res, 200, []), true; // Row-level security: signed out sees nothing.
  if (table === 'profiles') {
    if (req.method === 'PATCH') {
      if (Object.keys(body).some((k) => k !== 'username')) return send(res, 403, { code: '42501', message: 'permission denied for table profiles' }), true;
      me.username = String(body.username ?? '').trim() || null;
      return send(res, 204), true;
    }
    return send(res, 200, [profileRow(me, url.searchParams.get('select'))]), true;
  }
  // Every day's row (the app adds them up for the free trial, and picks today's for a paid plan).
  if (table === 'ai_usage') return send(res, 200, Object.entries(me.aiUsage).map(([day, count]) => ({ day, count }))), true;
  if (table === 'backups') {
    const b = me.backup;
    if (req.method === 'GET') return send(res, 200, b ? [{ updated_at: b.updatedAt, size_bytes: b.size, rev: b.rev ?? 0, ciphertext: b.ciphertext, nonce: b.nonce, format: b.format ?? 1 }] : []), true;
    if (req.method === 'DELETE') me.backup = null;
    return send(res, 204), true;
  }
  return send(res, 200, []), true;
}
