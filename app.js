import { createClient } from './vendor/supabase.js';
import { SUPABASE_URL, SUPABASE_KEY, VAPID_PUBLIC, USER_DOMAIN } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
const $app = document.getElementById('app');
const S = { session: null, me: null, people: [], peopleById: {}, chatSub: null, liveSub: null, lastMsgAt: null };

/* ---------- helpers ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TZ = 'Europe/Istanbul';
const ymd = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const today = () => ymd();
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fmtDay = (s, opts = { day: 'numeric', month: 'long', weekday: 'long' }) => new Intl.DateTimeFormat('tr-TR', { ...opts, timeZone: 'UTC' }).format(new Date(s + 'T12:00:00Z'));
const fmtShort = (s) => new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s + 'T12:00:00Z'));
const fmtTime = (iso) => new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso));
const tl = (n) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(n || 0);
const initials = (n) => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toLocaleUpperCase('tr')).join('');
const KIND = { sozlesme: 'sözleşme', teklif: 'teklif', ziyaret: 'ziyaret', rapor: 'rapor' };
const RES = { gorusuldu: 'Görüşüldü', potansiyel: 'Potansiyel', yetkili_yok: 'Yetkili yoktu', ilgilenmedi: 'İlgilenmedi', tekrar_gel: 'Tekrar gelinecek' };
const PKG = { alarm: 'Alarm', kamera: 'Kamera', alarm_kamera: 'Alarm + Kamera', diger: 'Diğer' };
const nameOf = (id) => S.peopleById[id]?.full_name ?? 'Eski üye';
const isAdmin = () => S.me?.role === 'admin';
const lines = (body) => String(body || '').split('\n').map((l) => l.replace(/^\s*[•\-*]\s?/, '').trim()).filter(Boolean);
const pct = (a, b) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);
const monthStart = (s) => s.slice(0, 8) + '01';
const weekStart = (s) => { const d = new Date(s + 'T12:00:00Z'); const w = (d.getUTCDay() + 6) % 7; return addDays(s, -w); };

function toast(msg, err = false) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.className = ''), 2800);
}
function fail(e, fallback = 'Bir sorun oluştu, tekrar deneyin.') { console.error(e); toast(e?.message && /[ğüşıöç]/i.test(e.message) ? e.message : fallback, true); }

const I = {
  doc: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7"/></svg>',
  search: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  tag: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/></svg>',
  chat: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  chart: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  user: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  plus: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  left: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  x: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  send: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  pin: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1F7A55" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none;margin-top:2px"><path d="M12 17v5M5 9l7-6 7 6-3 3v5H8v-5z"/></svg>',
  check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
};

function nav(active) {
  const unread = S.lastMsgAt && S.lastMsgAt > (localStorage.getItem('seenChat') || '');
  const t = (href, key, icon, label) => `<a href="${href}" class="${active === key ? 'on' : ''}" ${active === key ? 'aria-current="page"' : ''}>${icon}${label}${key === 'sohbet' && unread && active !== 'sohbet' ? '<i class="dot" aria-label="okunmamış"></i>' : ''}</a>`;
  return `<nav class="tabs"><div class="in-tabs">
    ${t('#/', 'home', I.doc, 'Raporlar')}
    ${t('#/ara', 'ara', I.search, 'Sorgula')}
    <a href="#/yaz" class="plus" aria-label="Rapor yaz"><span class="pill">${I.plus}Yaz</span></a>
    ${t('#/sohbet', 'sohbet', I.chat, 'Sohbet')}
    ${isAdmin() ? t('#/yonetim', 'yonetim', I.chart, 'Yönetim') : t('#/profil', 'profil', I.user, 'Profil')}
  </div></nav>`;
}
const meAvatar = () => `<a href="#/profil" class="av lg ${'me'}" aria-label="Profil">${esc(initials(S.me.full_name))}</a>`;

/* ---------- boot ---------- */
async function loadPeople() {
  const { data, error } = await sb.from('profiles').select('id,username,full_name,role,active,daily_target,monthly_contract_target,created_at').order('full_name');
  if (error) throw error;
  S.people = data; S.peopleById = Object.fromEntries(data.map((p) => [p.id, p]));
  S.me = S.peopleById[S.session.user.id] || null;
}

async function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const { data } = await sb.auth.getSession();
  S.session = data.session;
  sb.auth.onAuthStateChange((ev, session) => {
    const was = !!S.session; S.session = session;
    if (ev === 'SIGNED_OUT' || (was && !session)) { S.me = null; teardown(); route(); }
  });
  window.addEventListener('hashchange', route);
  route();
}
function teardown() {
  if (S.chatSub) { sb.removeChannel(S.chatSub); S.chatSub = null; }
  if (S.liveSub) { sb.removeChannel(S.liveSub); S.liveSub = null; }
}
function live() {
  if (S.liveSub) return;
  S.liveSub = sb.channel('live')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => {
      S.lastMsgAt = p.new.created_at;
      if (location.hash.startsWith('#/sohbet')) return;
      const dot = document.querySelector('nav.tabs a[href="#/sohbet"]');
      if (dot && !dot.querySelector('.dot') && p.new.user_id !== S.me?.id) dot.insertAdjacentHTML('beforeend', '<i class="dot"></i>');
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'reports' }, () => { if (curRoute().name === 'home') softRefresh(); })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'contracts' }, () => { if (curRoute().name === 'home') softRefresh(); })
    .subscribe();
}
let softT; function softRefresh() { clearTimeout(softT); softT = setTimeout(() => route(true), 600); }

function curRoute() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, arg] = h.split('/');
  return { name: name || 'home', arg };
}

let routing = 0;
async function route(soft = false) {
  const my = ++routing;
  try {
    if (!S.session) return await viewLogin();
    if (!S.me) {
      await loadPeople();
      if (!S.me || !S.me.active) { await sb.auth.signOut(); return viewLogin('Bu hesap aktif değil. Yöneticinize başvurun.'); }
      live();
      const { data: last } = await sb.from('messages').select('created_at').order('created_at', { ascending: false }).limit(1);
      S.lastMsgAt = last?.[0]?.created_at || null;
    }
    if (my !== routing) return;
    const r = curRoute();
    if (r.name !== 'sohbet' && S.chatSub) { sb.removeChannel(S.chatSub); S.chatSub = null; }
    const y = soft ? window.scrollY : 0;
    switch (r.name) {
      case 'home': await viewHome(r.arg && /^\d{4}-\d{2}-\d{2}$/.test(r.arg) ? r.arg : today()); break;
      case 'yaz': await viewWrite(r.arg && /^\d{4}-\d{2}-\d{2}$/.test(r.arg) ? r.arg : today()); break;
      case 'rapor': await viewReport(r.arg); break;
      case 'teklifler': await viewOffers(); break;
      case 'ara': await viewSearch(decodeURIComponent(r.arg || '')); break;
      case 'isletme': await viewBusiness(decodeURIComponent(r.arg || '')); break;
      case 'sohbet': await viewChat(); break;
      case 'yonetim': isAdmin() ? await viewAdmin() : (location.hash = '#/'); break;
      case 'profil': await viewProfile(); break;
      default: location.hash = '#/';
    }
    window.scrollTo(0, y);
  } catch (e) {
    fail(e, 'Bağlantı sorunu. İnternetinizi kontrol edip tekrar deneyin.');
  }
}

/* ---------- login & setup ---------- */
async function viewLogin(msg = '') {
  let needsSetup = false;
  try { const { data } = await sb.functions.invoke('admin', { body: { action: 'status' } }); needsSetup = !!data?.needs_setup; } catch {}
  if (needsSetup) return viewSetup();
  $app.innerHTML = `<main class="login">
    <img src="icons/icon-192.png" class="logo" alt="">
    <h1 class="h1" style="margin-bottom:6px">Kale Saha</h1>
    <p class="muted" style="margin:0 0 24px">Ekip hesabınızla giriş yapın.</p>
    ${msg ? `<div class="warn" style="margin-bottom:16px">${esc(msg)}</div>` : ''}
    <form id="f" class="stack">
      <div><label class="l" for="u">Kullanıcı adı</label><input class="in" id="u" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required></div>
      <div><label class="l" for="p">Şifre</label><input class="in" id="p" type="password" autocomplete="current-password" required></div>
      <button class="btn block" id="b">Giriş yap</button>
    </form>
    <p class="muted small" style="margin-top:20px;line-height:1.5">Hesabınız yoksa yöneticinizden isteyin. Bu uygulamaya kayıt olunamaz.</p>
  </main>`;
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const b = document.getElementById('b'); b.disabled = true;
    const u = document.getElementById('u').value.trim().toLocaleLowerCase('tr').replace(/^@/, '');
    const { error } = await sb.auth.signInWithPassword({ email: `${u}@${USER_DOMAIN}`, password: document.getElementById('p').value });
    b.disabled = false;
    if (error) return toast('Kullanıcı adı veya şifre hatalı.', true);
    const { data } = await sb.auth.getSession(); S.session = data.session; location.hash = '#/'; route();
  };
}

function viewSetup() {
  $app.innerHTML = `<main class="login">
    <img src="icons/icon-192.png" class="logo" alt="">
    <h1 class="h1" style="margin-bottom:6px">İlk kurulum</h1>
    <p class="muted" style="margin:0 0 24px;line-height:1.5">Yönetici hesabınızı oluşturun. Bu ekran yalnızca bir kez görünür; ekip hesaplarını daha sonra Yönetim ekranından açarsınız.</p>
    <form id="f" class="stack">
      <div><label class="l" for="n">Ad soyad</label><input class="in" id="n" required maxlength="60"></div>
      <div><label class="l" for="u">Kullanıcı adı</label><input class="in" id="u" autocapitalize="none" autocorrect="off" spellcheck="false" required pattern="[a-z0-9._\\-]{3,30}" placeholder="ör. enes"></div>
      <div><label class="l" for="p">Şifre</label><input class="in" id="p" type="password" autocomplete="new-password" minlength="8" required></div>
      <button class="btn block" id="b">Yönetici hesabını oluştur</button>
    </form></main>`;
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const b = document.getElementById('b'); b.disabled = true;
    const username = document.getElementById('u').value.trim().toLocaleLowerCase('tr');
    const password = document.getElementById('p').value;
    const { data, error } = await sb.functions.invoke('admin', { body: { action: 'bootstrap', username, password, full_name: document.getElementById('n').value } });
    if (error || data?.error) { b.disabled = false; return toast(data?.error || (await errMsg(error)), true); }
    const r = await sb.auth.signInWithPassword({ email: `${username}@${USER_DOMAIN}`, password });
    b.disabled = false;
    if (r.error) return toast('Hesap oluştu, giriş yapılamadı. Tekrar deneyin.', true);
    S.session = r.data.session; location.hash = '#/'; route();
  };
}
async function errMsg(error) {
  try { const j = await error.context.json(); return j.error || 'İşlem yapılamadı.'; } catch { return 'İşlem yapılamadı.'; }
}

/* ---------- home: day reports ---------- */
async function viewHome(d) {
  const isToday = d === today();
  const [{ data: reps, error: e1 }, { data: cons, error: e2 }] = await Promise.all([
    sb.from('reports').select('id,user_id,report_date,door_count,potential_count,body,created_at,updated_at').eq('report_date', d).order('created_at', { ascending: false }),
    sb.from('contracts').select('id,user_id,report_id,company,package,monthly_fee,signed_on').eq('signed_on', d),
  ]);
  if (e1 || e2) throw e1 || e2;
  const { data: vis } = await sb.from('visits').select('user_id,company').eq('visit_date', d);
  const ids = reps.map((r) => r.id);
  const [{ data: offs }, { data: coms }] = ids.length ? await Promise.all([
    sb.from('offers').select('id,report_id,company,status').in('report_id', ids),
    sb.from('comments').select('report_id').in('report_id', ids),
  ]) : [{ data: [] }, { data: [] }];

  const active = S.people.filter((p) => p.active);
  const reported = new Set(reps.map((r) => r.user_id));
  const missing = active.filter((p) => !reported.has(p.id));
  const doors = reps.reduce((a, r) => a + r.door_count, 0);
  const pots = reps.reduce((a, r) => a + r.potential_count, 0);

  let progress = '';
  if (isToday) {
    const mine = reps.find((r) => r.user_id === S.me.id);
    const { count: monthCons } = await sb.from('contracts').select('id', { count: 'exact', head: true }).eq('user_id', S.me.id).gte('signed_on', monthStart(d)).lte('signed_on', d);
    const dt = S.me.daily_target, mt = S.me.monthly_contract_target;
    progress = `<div class="card stack" style="gap:14px">
      <div><div class="row between sm"><span style="font-weight:600">Bugün çat kapı</span><span class="muted">${mine?.door_count ?? 0} / ${dt}</span></div><div class="bar" style="margin-top:8px"><i style="width:${pct(mine?.door_count ?? 0, dt)}%"></i></div></div>
      <div><div class="row between sm"><span style="font-weight:600">Bu ay sözleşme</span><span class="muted">${monthCons ?? 0} / ${mt}</span></div><div class="bar green" style="margin-top:8px"><i style="width:${pct(monthCons ?? 0, mt)}%"></i></div></div>
      ${!mine ? `<a href="#/yaz" class="btn block sm" style="height:46px">${I.plus}Bugünün raporunu yaz</a>` : ''}
    </div>`;
  }

  const notifBanner = pushBanner();
  const cards = reps.map((r) => {
    const items = lines(r.body);
    const rc = cons.filter((c) => c.report_id === r.id);
    const ro = (offs || []).filter((o) => o.report_id === r.id);
    const nc = (coms || []).filter((c) => c.report_id === r.id).length;
    const rv = (vis || []).filter((v) => v.user_id === r.user_id);
    const mine = r.user_id === S.me.id;
    return `<a href="#/rapor/${r.id}" class="card" style="display:block">
      <div class="row">
        <div class="av ${mine ? 'me' : ''}">${esc(initials(nameOf(r.user_id)))}</div>
        <div class="grow"><div style="font-weight:600">${esc(nameOf(r.user_id))}</div><div class="small muted">${fmtTime(r.created_at)}</div></div>
        <div style="text-align:right"><div class="big">${r.door_count}</div><div class="small muted" style="margin-top:3px">çat kapı</div></div>
        <div style="text-align:right;margin-left:8px"><div class="big" style="color:var(--amber)">${r.potential_count}</div><div class="small muted" style="margin-top:3px">potansiyel</div></div>
      </div>
      ${items.length || rc.length || ro.length ? '<div class="sep"></div>' : ''}
      ${items.length ? `<ul class="items">${items.slice(0, 6).map((l) => `<li>${fmtLine(l)}</li>`).join('')}</ul>${items.length > 6 ? `<div class="small muted" style="margin-top:6px">+${items.length - 6} madde daha</div>` : ''}` : ''}
      ${rc.length || ro.length ? `<div class="stack" style="gap:8px;margin-top:${items.length ? 12 : 0}px">
        ${rc.map((c) => `<div class="tag-line"><span class="chip green">${I.check}Sözleşme</span><span>${esc(c.company)} · ${PKG[c.package]}${c.monthly_fee > 0 ? ' · ' + tl(c.monthly_fee) + '/ay' : ''}</span></div>`).join('')}
        ${ro.map((o) => `<div class="tag-line"><span class="chip amber">Teklif</span><span>${esc(o.company)}</span></div>`).join('')}
      </div>` : ''}
      ${rv.length ? `<div class="small muted" style="margin-top:12px;line-height:1.5"><b style="font-weight:600;color:var(--ink2)">${rv.length} işletme kaydı:</b> ${rv.slice(0, 4).map((v) => esc(v.company)).join(', ')}${rv.length > 4 ? ` +${rv.length - 4}` : ''}</div>` : ''}
      ${nc ? `<div class="small muted" style="margin-top:12px">${nc} yorum</div>` : ''}
    </a>`;
  }).join('');

  $app.innerHTML = `<main class="page">
    <div class="top"><div><div class="eyebrow">${esc(fmtDay(d))}</div><h1 class="h1">${isToday ? 'Günün raporları' : 'Raporlar'}</h1></div>${meAvatar()}</div>
    <div class="stack">
      <div class="datebar">
        <a class="iconbtn" href="#/home/${addDays(d, -1)}" aria-label="Önceki gün">${I.left}</a>
        <div class="grow" style="text-align:center;font-weight:600;font-size:14px">${isToday ? 'Bugün' : esc(fmtDay(d, { day: 'numeric', month: 'long' }))}</div>
        ${isToday ? `<button class="iconbtn" disabled aria-label="Sonraki gün">${I.right}</button>` : `<a class="iconbtn" href="#/home/${addDays(d, 1)}" aria-label="Sonraki gün">${I.right}</a>`}
      </div>
      <div class="tiles">
        <div class="tile"><b>${doors}</b><span>Çat kapı</span></div>
        <div class="tile"><b style="color:var(--amber)">${pots}</b><span>Potansiyel</span></div>
        <div class="tile"><b class="green">${cons.length}</b><span>Sözleşme</span></div>
        <div class="tile"><b>${reps.length}<span style="font-size:16px;color:var(--muted)">/${active.length}</span></b><span>Rapor girildi</span></div>
      </div>
      ${notifBanner}
      ${progress}
      ${cards || `<div class="empty">${isToday ? 'Bugün henüz rapor girilmedi.' : 'Bu gün için rapor yok.'}</div>`}
      ${missing.length && reps.length ? `<div class="small muted" style="text-align:center;line-height:1.5">Henüz girmeyen: ${missing.map((p) => esc(p.full_name)).join(', ')}</div>` : ''}
    </div>
  </main>${nav('home')}`;
  bindPushBanner();
}
function fmtLine(l) {
  const i = l.indexOf(':');
  if (i > 1 && i < 70) return `<b style="font-weight:600">${esc(l.slice(0, i + 1))}</b>${esc(l.slice(i + 1))}`;
  return esc(l);
}

/* ---------- write report ---------- */
async function viewWrite(d) {
  if (d > today()) d = today();
  const { data: rep } = await sb.from('reports').select('*').eq('user_id', S.me.id).eq('report_date', d).maybeSingle();
  const [{ data: offs }, { data: cons }] = rep ? await Promise.all([
    sb.from('offers').select('*').eq('report_id', rep.id).order('created_at'),
    sb.from('contracts').select('*').eq('report_id', rep.id).order('created_at'),
  ]) : [{ data: [] }, { data: [] }];
  const { data: myVis } = await sb.from('visits').select('*').eq('user_id', S.me.id).eq('visit_date', d).order('created_at');
  const draftKey = `draft:${S.me.id}:${d}`;
  const draft = JSON.parse(localStorage.getItem(draftKey) || 'null');
  const initialBody = draft?.body ?? (rep ? lines(rep.body).map((l) => '• ' + l).join('\n') : '');
  const initialDoors = draft?.doors ?? rep?.door_count ?? 0;
  const initialPots = draft?.pots ?? rep?.potential_count ?? 0;
  const newOffers = draft?.offers || [], newCons = draft?.cons || [], newVis = draft?.visits || [];

  $app.innerHTML = `<main class="page">
    <div class="top"><div><div class="eyebrow">${esc(fmtDay(d))}</div><h1 class="h1">${rep ? 'Raporu düzenle' : 'Rapor yaz'}</h1></div>
      <a href="#/" class="iconbtn" aria-label="Kapat">${I.x}</a></div>
    <form id="f" class="stack" novalidate>
      <div class="card row between">
        <label for="doors" style="font-weight:600">Çat kapı</label>
        <div class="stepper">
          <button type="button" id="dm" aria-label="Azalt">−</button>
          <input id="doors" inputmode="numeric" pattern="[0-9]*" value="${initialDoors}" aria-label="Çat kapı sayısı">
          <button type="button" id="dp" class="plus" aria-label="Artır">+</button>
        </div>
      </div>
      <div class="card row between">
        <div><label for="pots" style="font-weight:600">Potansiyel</label><div class="small muted" style="margin-top:2px">Takibe alınan işletme</div></div>
        <div class="stepper">
          <button type="button" id="pm" aria-label="Potansiyeli azalt">−</button>
          <input id="pots" inputmode="numeric" pattern="[0-9]*" value="${initialPots}" aria-label="Potansiyel sayısı">
          <button type="button" id="pp" class="plus" aria-label="Potansiyeli artır" style="background:var(--amber)">+</button>
        </div>
      </div>

      <div class="card">
        <label for="body" style="font-weight:600;display:block">Günün raporu</label>
        <div class="small muted" style="margin:4px 0 12px">Önemli görüşmeleri kısaca yaz. Alt satıra geçince yeni madde başlar.</div>
        <textarea id="body" class="bare" placeholder="• Firma, yetkili: ne konuşuldu" maxlength="8000">${esc(initialBody)}</textarea>
        <div id="dup"></div>
      </div>

      <div class="card stack" style="gap:12px">
        <div><div style="font-weight:600">Girilen işletmeler</div><div class="small muted" style="margin-top:4px">Ekip aynı yere tekrar girmesin diye girdiğin işletmeleri ekle.</div></div>
        <div id="visList" class="stack" style="gap:8px"></div>
        <div class="stack" style="gap:8px">
          <div class="grid2"><input class="in" id="vc" placeholder="İşletme adı" maxlength="200" aria-label="Girilen işletme adı" enterkeyhint="done"><input class="in" id="vd" placeholder="Semt / cadde" maxlength="100" aria-label="Semt" enterkeyhint="done"></div>
          <div class="row" style="gap:8px"><select class="in grow" id="vr" aria-label="Sonuç">${Object.entries(RES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><button type="button" class="btn sm" id="addVis" style="height:46px">Ekle</button></div>
        </div>
      </div>

      <div class="card stack" style="gap:12px">
        <div class="row"><span class="chip amber">Teklif</span><div class="grow" style="font-weight:600">Teklif verildi</div></div>
        <div id="offList" class="stack" style="gap:8px"></div>
        <button type="button" class="link dark" id="addOff" style="align-self:flex-start">+ Teklif ekle</button>
      </div>

      <div class="card stack" style="gap:12px">
        <div class="row"><span class="chip green">${I.check}</span><div class="grow" style="font-weight:600">Sözleşme imzalandı</div></div>
        <div id="conList" class="stack" style="gap:8px"></div>
        <button type="button" class="link" id="addCon" style="align-self:flex-start">+ Sözleşme ekle</button>
      </div>

      <button class="btn block" id="save">${rep ? 'Değişiklikleri kaydet' : 'Raporu gönder'}</button>
    </form>
  </main>${nav('')}`;

  const $body = document.getElementById('body'), $doors = document.getElementById('doors');
  const autosize = () => { $body.style.height = 'auto'; $body.style.height = Math.max(170, $body.scrollHeight) + 'px'; };
  autosize();
  const clampDoors = (v) => Math.max(0, Math.min(1000, parseInt(String(v).replace(/\D/g, '')) || 0));
  document.getElementById('dm').onclick = () => { $doors.value = clampDoors($doors.value) - 1 < 0 ? 0 : clampDoors($doors.value) - 1; saveDraft(); };
  document.getElementById('dp').onclick = () => { $doors.value = clampDoors($doors.value) + 1; saveDraft(); };
  $doors.oninput = () => { $doors.value = String($doors.value).replace(/\D/g, '').slice(0, 4); saveDraft(); };
  const $pots = document.getElementById('pots');
  document.getElementById('pm').onclick = () => { $pots.value = Math.max(0, clampDoors($pots.value) - 1); saveDraft(); };
  document.getElementById('pp').onclick = () => { $pots.value = clampDoors($pots.value) + 1; saveDraft(); };
  $pots.oninput = () => { $pots.value = String($pots.value).replace(/\D/g, '').slice(0, 4); saveDraft(); };

  // bullets: Enter starts a new "• " line; the send button is the only way to submit
  $body.addEventListener('focus', () => { if (!$body.value.trim()) { $body.value = '• '; } });
  $body.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      const s = $body.selectionStart, en = $body.selectionEnd, v = $body.value;
      const before = v.slice(0, s); const curLine = before.slice(before.lastIndexOf('\n') + 1);
      if (/^\s*•\s*$/.test(curLine)) return; // empty bullet: no new line
      const ins = '\n• ';
      $body.value = before + ins + v.slice(en);
      $body.selectionStart = $body.selectionEnd = s + ins.length;
      autosize(); saveDraft();
    }
  });
  // some mobile keyboards don't send keydown Enter: fix lines afterwards
  $body.addEventListener('input', () => {
    const v = $body.value; const pos = $body.selectionStart;
    const fixed = v.split('\n').map((l, i) => (i === 0 || l.startsWith('• ') || l === '•' ? l : '• ' + l.replace(/^\s*[•\-*]\s?/, ''))).join('\n');
    if (fixed !== v) { const diff = fixed.length - v.length; $body.value = fixed; $body.selectionStart = $body.selectionEnd = pos + diff; }
    autosize(); saveDraft(); dupCheck();
  });

  // existing + new offers/contracts
  const offList = document.getElementById('offList'), conList = document.getElementById('conList');
  const existingOff = (o) => `<div class="subitem" data-id="${o.id}"><div class="grow"><div style="font-weight:600;font-size:14px">${esc(o.company)}</div><div class="small muted">${o.note ? esc(o.note) + ' · ' : ''}${o.follow_up ? 'Dönüş ' + esc(fmtShort(o.follow_up)) : 'Tarihsiz'}</div></div><button type="button" class="link red" data-del-off="${o.id}">Sil</button></div>`;
  const existingCon = (c) => `<div class="subitem" data-id="${c.id}"><div class="grow"><div style="font-weight:600;font-size:14px">${esc(c.company)}</div><div class="small muted">${PKG[c.package]}${c.monthly_fee > 0 ? ' · ' + tl(c.monthly_fee) + '/ay' : ''}</div></div><button type="button" class="link red" data-del-con="${c.id}">Sil</button></div>`;
  const newOff = (o = {}) => `<div class="subitem new-off" style="flex-direction:column;align-items:stretch;gap:8px">
      <div class="row"><input class="in grow" data-f="company" placeholder="Firma adı" maxlength="200" value="${esc(o.company || '')}" aria-label="Teklif verilen firma"><button type="button" class="iconbtn" data-rm aria-label="Kaldır" style="background:transparent">${I.x}</button></div>
      <input class="in" data-f="note" placeholder="Kısa not (isteğe bağlı)" maxlength="1000" value="${esc(o.note || '')}" aria-label="Teklif notu">
      <div><label class="small muted" style="display:block;margin-bottom:4px">Dönüş tarihi (isteğe bağlı)</label><input class="in" type="date" data-f="follow_up" value="${esc(o.follow_up || '')}" aria-label="Dönüş tarihi"></div></div>`;
  const newCon = (c = {}) => `<div class="subitem new-con" style="flex-direction:column;align-items:stretch;gap:8px">
      <div class="row"><input class="in grow" data-f="company" placeholder="Firma adı" maxlength="200" value="${esc(c.company || '')}" aria-label="Sözleşme imzalanan firma"><button type="button" class="iconbtn" data-rm aria-label="Kaldır" style="background:transparent">${I.x}</button></div>
      <div class="grid2"><select class="in" data-f="package" aria-label="Paket">${Object.entries(PKG).map(([k, v]) => `<option value="${k}" ${c.package === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <input class="in" data-f="monthly_fee" inputmode="decimal" placeholder="Aylık ₺" value="${esc(c.monthly_fee || '')}" aria-label="Aylık abonelik bedeli"></div></div>`;
  const visList = document.getElementById('visList');
  const visItem = (v, isNew) => `<div class="subitem ${isNew ? 'new-vis' : ''}" data-res="${esc(v.result)}" ${isNew ? `data-v='${esc(JSON.stringify(v))}'` : ''}><div class="grow"><div style="font-weight:600;font-size:14px">${esc(v.company)}</div><div class="small muted">${[v.district, RES[v.result]].filter(Boolean).map(esc).join(' · ')}</div></div><button type="button" class="link red" ${isNew ? 'data-rm' : `data-del-vis="${v.id}"`}>Sil</button></div>`;
  visList.innerHTML = (myVis || []).map((v) => visItem(v, false)).join('') + newVis.map((v) => visItem(v, true)).join('');
  const addVisit = () => {
    const c = document.getElementById('vc'), dd = document.getElementById('vd');
    const company = c.value.trim(); if (!company) { c.focus(); return; }
    visList.insertAdjacentHTML('beforeend', visItem({ company, district: dd.value.trim(), result: document.getElementById('vr').value }, true));
    c.value = ''; dd.value = ''; c.focus();
    const n = visList.children.length; if (clampDoors($doors.value) < n) $doors.value = n;
    const np = visList.querySelectorAll('[data-res="potansiyel"]').length; if (clampDoors($pots.value) < np) $pots.value = np;
    saveDraft(); dupCheck();
  };
  document.getElementById('addVis').onclick = addVisit;
  ['vc', 'vd'].forEach((id) => document.getElementById(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addVisit(); } }));
  offList.innerHTML = (offs || []).map(existingOff).join('') + newOffers.map(newOff).join('');
  conList.innerHTML = (cons || []).map(existingCon).join('') + newCons.map(newCon).join('');
  document.getElementById('addOff').onclick = () => { offList.insertAdjacentHTML('beforeend', newOff()); offList.lastElementChild.querySelector('input').focus(); };
  document.getElementById('addCon').onclick = () => { conList.insertAdjacentHTML('beforeend', newCon()); conList.lastElementChild.querySelector('input').focus(); };
  const $f = document.getElementById('f');
  $f.addEventListener('click', async (e) => {
    const rm = e.target.closest('[data-rm]'); if (rm) { rm.closest('.subitem').remove(); saveDraft(); return; }
    const dVis = e.target.closest('[data-del-vis]');
    if (dVis) {
      if (!confirm('Bu işletme kaydı silinsin mi?')) return;
      const { error } = await sb.from('visits').delete().eq('id', dVis.dataset.delVis);
      if (error) return fail(error);
      dVis.closest('.subitem').remove(); toast('Silindi'); return;
    }
    const dOff = e.target.closest('[data-del-off]'), dCon = e.target.closest('[data-del-con]');
    if (dOff || dCon) {
      if (!confirm('Bu kaydı silmek istiyor musunuz?')) return;
      const { error } = dOff ? await sb.from('offers').delete().eq('id', dOff.dataset.delOff) : await sb.from('contracts').delete().eq('id', dCon.dataset.delCon);
      if (error) return fail(error);
      (dOff || dCon).closest('.subitem').remove(); toast('Silindi');
    }
  });
  $f.addEventListener('input', (e) => { if (e.target.closest('.new-off,.new-con')) { saveDraft(); if (e.target.dataset.f === 'company') dupCheck(); } });

  const collectVis = () => [...document.querySelectorAll('.new-vis')].map((el) => JSON.parse(el.dataset.v));
  const collect = (sel) => [...document.querySelectorAll(sel)].map((el) => Object.fromEntries([...el.querySelectorAll('[data-f]')].map((i) => [i.dataset.f, i.value.trim()])));
  function saveDraft() {
    clearTimeout(saveDraft._t);
    saveDraft._t = setTimeout(() => localStorage.setItem(draftKey, JSON.stringify({ body: $body.value, doors: clampDoors($doors.value), pots: clampDoors($pots.value), offers: collect('.new-off'), cons: collect('.new-con'), visits: collectVis() })), 300);
  }

  // duplicate-visit warning (#5)
  let dupT;
  function dupCheck() {
    clearTimeout(dupT);
    dupT = setTimeout(async () => {
      const keys = new Set();
      lines($body.value).forEach((l) => {
        let k = l.includes(':') ? l.split(':')[0] : l.split(/\s+/).slice(0, 3).join(' ');
        k = k.split(',')[0].replace(/[–—-]\s*$/, '').trim();
        if (k.length >= 4) keys.add(k.slice(0, 60));
      });
      [...collect('.new-off,.new-con'), ...collectVis()].forEach((o) => { if ((o.company || '').length >= 4) keys.add(o.company.slice(0, 60)); });
      const list = [...keys].slice(0, 8);
      const res = await Promise.all(list.map((q) => sb.rpc('visit_lookup', { q }).then((r) => ({ q, rows: (r.data || []).filter((x) => !(x.user_name === S.me.full_name && x.on_date === d)) }))));
      const hits = res.filter((r) => r.rows.length);
      document.getElementById('dup').innerHTML = hits.length ? `<div class="warn" style="margin-top:14px"><b>Daha önce görüşülmüş olabilir:</b><br>${hits.map((h) => `${esc(h.q)}: ${h.rows.slice(0, 2).map((x) => `${esc(x.user_name)}, ${esc(fmtShort(x.on_date))} (${KIND[x.kind]})`).join('; ')}`).join('<br>')}</div>` : '';
    }, 900);
  }
  dupCheck();

  $f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('save'); btn.disabled = true;
    try {
      const body = lines($body.value).join('\n');
      const door_count = clampDoors($doors.value), potential_count = clampDoors($pots.value);
      const offersNew = collect('.new-off').filter((o) => o.company);
      const consNew = collect('.new-con').filter((c) => c.company).map((c) => ({ ...c, monthly_fee: Math.max(0, parseFloat(String(c.monthly_fee).replace(/\./g, '').replace(',', '.')) || 0) }));
      let reportId = rep?.id;
      if (rep) {
        const { error } = await sb.from('reports').update({ body, door_count, potential_count }).eq('id', rep.id);
        if (error) throw error;
      } else {
        const { data, error } = await sb.from('reports').insert({ body, door_count, potential_count, report_date: d }).select('id').single();
        if (error) throw error;
        reportId = data.id;
      }
      if (offersNew.length) {
        const { error } = await sb.from('offers').insert(offersNew.map((o) => ({ report_id: reportId, company: o.company, note: o.note || '', follow_up: o.follow_up || null })));
        if (error) throw error;
      }
      const visNew = collectVis();
      if (visNew.length) {
        const { error } = await sb.from('visits').insert(visNew.map((v) => ({ company: v.company, district: v.district || '', result: v.result, visit_date: d })));
        if (error) throw error;
      }
      if (consNew.length) {
        const { error } = await sb.from('contracts').insert(consNew.map((c) => ({ report_id: reportId, company: c.company, package: c.package, monthly_fee: c.monthly_fee, signed_on: d })));
        if (error) throw error;
      }
      localStorage.removeItem(draftKey);
      toast(rep ? 'Rapor güncellendi' : 'Rapor gönderildi');
      location.hash = d === today() ? '#/' : `#/home/${d}`;
    } catch (err) { btn.disabled = false; fail(err, 'Rapor kaydedilemedi. İnternetinizi kontrol edin; yazdıklarınız bu telefonda saklı.'); }
  };
}

/* ---------- single report + comments (#7) ---------- */
async function viewReport(id) {
  const { data: r, error } = await sb.from('reports').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!r) { location.hash = '#/'; return; }
  const [{ data: cons }, { data: offs }, { data: coms }] = await Promise.all([
    sb.from('contracts').select('*').eq('report_id', id),
    sb.from('offers').select('*').eq('report_id', id),
    sb.from('comments').select('*').eq('report_id', id).order('created_at'),
  ]);
  const { data: rvis } = await sb.from('visits').select('*').eq('user_id', r.user_id).eq('visit_date', r.report_date).order('created_at');
  const mine = r.user_id === S.me.id;
  const items = lines(r.body);
  $app.innerHTML = `<main class="page">
    <div class="top"><div><div class="eyebrow">${esc(fmtDay(r.report_date))}</div><h1 class="h1">${esc(nameOf(r.user_id))}</h1></div>
      <a href="#/home/${r.report_date}" class="iconbtn" aria-label="Geri">${I.left}</a></div>
    <div class="stack">
      <div class="card">
        <div class="row between"><div class="small muted">Gönderildi ${fmtTime(r.created_at)}${r.updated_at && new Date(r.updated_at) - new Date(r.created_at) > 60000 ? ' · düzenlendi ' + fmtTime(r.updated_at) : ''}</div>
          <div class="row" style="gap:16px"><div style="text-align:right"><div class="big">${r.door_count}</div><div class="small muted" style="margin-top:3px">çat kapı</div></div><div style="text-align:right"><div class="big" style="color:var(--amber)">${r.potential_count}</div><div class="small muted" style="margin-top:3px">potansiyel</div></div></div></div>
        ${items.length ? `<div class="sep"></div><ul class="items">${items.map((l) => `<li>${fmtLine(l)}</li>`).join('')}</ul>` : ''}
        ${(cons || []).length || (offs || []).length ? `<div class="sep"></div><div class="stack" style="gap:8px">
          ${(cons || []).map((c) => `<div class="tag-line"><span class="chip green">${I.check}Sözleşme</span><span>${esc(c.company)} · ${PKG[c.package]}${c.monthly_fee > 0 ? ' · ' + tl(c.monthly_fee) + '/ay' : ''}</span></div>`).join('')}
          ${(offs || []).map((o) => `<div class="tag-line"><span class="chip ${o.status === 'sozlesme' ? 'green' : o.status === 'olumsuz' ? 'gray' : 'amber'}">${o.status === 'sozlesme' ? 'Sözleşmeye döndü' : o.status === 'olumsuz' ? 'Olumsuz' : 'Teklif'}</span><span>${esc(o.company)}${o.note ? ' · ' + esc(o.note) : ''}${o.follow_up ? ' · dönüş ' + esc(fmtShort(o.follow_up)) : ''}</span></div>`).join('')}
        </div>` : ''}
        ${(rvis || []).length ? `<div class="sep"></div><div class="sm" style="font-weight:600;margin-bottom:8px">Girilen işletmeler (${rvis.length})</div><div class="stack" style="gap:6px">${rvis.map((v) => `<div class="sm" style="line-height:1.45"><a href="${bizHref(v.company)}" style="text-decoration:underline;text-underline-offset:2px">${esc(v.company)}</a><span class="muted">${[v.district, RES[v.result]].filter(Boolean).map((x) => ' · ' + esc(x)).join('')}</span></div>`).join('')}</div>` : ''}
        ${mine ? `<div class="sep"></div><a href="#/yaz/${r.report_date}" class="btn ghost sm">Raporu düzenle</a>` : ''}
      </div>

      <h2 class="h2" style="margin-top:6px">Yorumlar</h2>
      <div class="stack" style="gap:10px" id="coms">
        ${(coms || []).map((c) => `<div class="card tight"><div class="row between"><div class="sm" style="font-weight:600">${esc(nameOf(c.user_id))}</div><div class="row" style="gap:6px"><span class="small muted">${esc(fmtShort(ymd(new Date(c.created_at))))} ${fmtTime(c.created_at)}</span>${c.user_id === S.me.id || isAdmin() ? `<button class="link red" style="min-height:32px;padding:0 4px" data-delc="${c.id}">Sil</button>` : ''}</div></div><div style="font-size:14px;line-height:1.5;margin-top:4px;white-space:pre-wrap">${esc(c.body)}</div></div>`).join('') || '<div class="small muted">Henüz yorum yok.</div>'}
      </div>
      <form id="cf" class="card stack" style="gap:10px">
        <label for="ct" class="sm" style="font-weight:600">Yorum yaz</label>
        <textarea id="ct" class="in" style="min-height:80px" maxlength="2000" placeholder="${mine ? 'Not ekle' : 'Ör. Celil Bey\'i ben de arayayım'}"></textarea>
        <button class="btn sm" style="align-self:flex-end" id="cb">Gönder</button>
      </form>
    </div>
  </main>${nav('home')}`;
  document.getElementById('cf').onsubmit = async (e) => {
    e.preventDefault();
    const body = document.getElementById('ct').value.trim(); if (!body) return;
    const b = document.getElementById('cb'); b.disabled = true;
    const { error } = await sb.from('comments').insert({ report_id: id, body });
    if (error) { b.disabled = false; return fail(error); }
    toast('Yorum eklendi'); route(true);
  };
  document.getElementById('coms').onclick = async (e) => {
    const b = e.target.closest('[data-delc]'); if (!b || !confirm('Yorum silinsin mi?')) return;
    const { error } = await sb.from('comments').delete().eq('id', b.dataset.delc);
    if (error) return fail(error); route(true);
  };
}

/* ---------- business lookup (before entering) ---------- */
const bizHref = (name) => '#/isletme/' + encodeURIComponent(String(name || '').trim().slice(0, 200));
function kindChip(x) {
  if (x.kind === 'kart') return '<span class="chip gray">Kart</span>';
  if (x.kind === 'sozlesme') return '<span class="chip green">Sözleşme</span>';
  if (x.kind === 'teklif') return `<span class="chip ${x.status === 'bekliyor' ? 'amber' : 'gray'}">${x.status === 'bekliyor' ? 'Teklif' : x.status === 'olumsuz' ? 'Teklif · olumsuz' : 'Teklif · sözleşme'}</span>`;
  return x.kind === 'ziyaret' ? '<span class="chip gray">Ziyaret</span>' : '<span class="chip gray">Raporda</span>';
}
function histRow(x, link) {
  const title = x.kind === 'rapor' ? x.detail : x.company;
  const meta = x.kind === 'kart' ? esc(x.detail || 'İşletme kartı')
    : `${esc(x.user_name)} · ${esc(fmtShort(x.on_date))}${x.kind === 'ziyaret' ? [x.detail, RES[x.status]].filter(Boolean).map((v) => ' · ' + esc(v)).join('') : x.kind !== 'rapor' && x.detail ? ' · ' + esc(x.detail) : ''}`;
  const inner = `${kindChip(x)}<div class="grow"><div class="sm" style="font-weight:600">${esc(title)}</div><div class="small muted" style="margin-top:2px">${meta}</div></div>`;
  return link ? `<a href="${bizHref(x.company)}" class="row" style="align-items:flex-start;padding:8px 0;min-height:44px">${inner}${I.right}</a>` : `<div class="row" style="align-items:flex-start;padding:8px 0">${inner}</div>`;
}
function verdictHtml(rows) {
  const con = rows.find((x) => x.kind === 'sozlesme');
  const off = rows.find((x) => x.kind === 'teklif' && x.status === 'bekliyor');
  const offAny = rows.find((x) => x.kind === 'teklif');
  const vis = rows.find((x) => x.kind === 'ziyaret' || x.kind === 'rapor');
  const pot = rows.find((x) => x.kind === 'ziyaret' && x.status === 'potansiyel');
  if (con) return `<div class="card" style="background:var(--green-bg)"><div style="font-weight:700;color:var(--green);font-size:17px">Zaten müşterimiz</div><div class="sm" style="margin-top:4px;line-height:1.5">${esc(con.company)} ile ${esc(fmtShort(con.on_date))} tarihinde sözleşme yapıldı (${esc(con.user_name)}).</div></div>`;
  if (off) return `<div class="card" style="background:var(--amber-bg)"><div style="font-weight:700;color:var(--amber);font-size:17px">Teklif verilmiş, girmeyin</div><div class="sm" style="margin-top:4px;line-height:1.5">${esc(off.user_name)} ${esc(fmtShort(off.on_date))} tarihinde teklif verdi, dönüş bekleniyor. Girmeden önce ${esc(off.user_name)} ile konuşun.</div></div>`;
  if (pot && !offAny) return `<div class="card" style="background:var(--amber-bg)"><div style="font-weight:700;color:var(--amber);font-size:17px">Potansiyel müşteri, takipte</div><div class="sm" style="margin-top:4px;line-height:1.5">${esc(pot.user_name)} ${esc(fmtShort(pot.on_date))} tarihinde potansiyel olarak kaydetti. Girmeden önce ${esc(pot.user_name)} ile konuşun.</div></div>`;
  if (offAny || vis) { const x = offAny || vis; return `<div class="card" style="background:var(--amber-bg)"><div style="font-weight:700;color:var(--amber);font-size:17px">Daha önce girilmiş</div><div class="sm" style="margin-top:4px;line-height:1.5">${esc(x.user_name)}, ${esc(fmtShort(x.on_date))}${x.kind === 'ziyaret' && RES[x.status] ? ' · ' + esc(RES[x.status]) : ''}${x.kind === 'teklif' && x.status === 'olumsuz' ? ' · teklif olumsuz sonuçlandı' : ''}. Aşağıdaki kayıtlara bakın.</div></div>`; }
  return `<div class="card"><div style="font-weight:700;font-size:17px">Kayıt yok</div><div class="sm muted" style="margin-top:4px;line-height:1.5">Ekipten kimse bu işletme için kayıt girmemiş. Girebilirsiniz.</div></div>`;
}
function waLink(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '9' + d; else if (d.length === 10 && d.startsWith('5')) d = '90' + d;
  return d.length >= 11 ? 'https://wa.me/' + d : '';
}

/* ---------- business card (mini CRM) ---------- */
async function viewBusiness(name) {
  if (!name) { location.hash = '#/ara'; return; }
  const [{ data: cards, error }, { data: hist }] = await Promise.all([sb.rpc('business_get', { n: name }), sb.rpc('visit_lookup', { q: name })]);
  if (error) throw error;
  const b = cards?.[0] || null;
  const rows = (hist || []).filter((x) => x.kind !== 'kart');
  const title = b?.name || name;
  const wa = b ? waLink(b.phone) : '';
  $app.innerHTML = `<main class="page">
    <div class="top"><div><div class="eyebrow">İşletme kartı</div><h1 class="h1">${esc(title)}</h1></div>
      <a href="#/ara/${encodeURIComponent(name)}" class="iconbtn" aria-label="Geri">${I.left}</a></div>
    <div class="stack">
      ${verdictHtml(rows)}
      <div class="card stack" style="gap:12px">
        ${b ? `
          ${[['Semt / cadde', b.district], ['Yetkili', b.contact_name], ['Telefon', b.phone]].map(([k, v]) => `<div class="row between"><span class="sm muted">${k}</span><span class="sm" style="font-weight:600;text-align:right">${v ? esc(v) : '–'}</span></div>`).join('')}
          ${b.notes ? `<div class="sm" style="line-height:1.5;white-space:pre-wrap;background:var(--field);border-radius:12px;padding:10px 12px">${esc(b.notes)}</div>` : ''}
          ${b.phone ? `<div class="grid2"><a class="btn sm" href="tel:${esc(b.phone.replace(/[^\d+]/g, ''))}">Ara</a>${wa ? `<a class="btn sm greenb" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : '<span></span>'}</div>` : ''}
          <div class="row between"><span class="small muted">Son güncelleme: ${esc(nameOf(b.updated_by || b.created_by))}, ${esc(fmtShort(b.updated_at.slice(0, 10)))}</span><button class="link dark" id="edit">Düzenle</button></div>`
        : `<div class="sm muted" style="line-height:1.5">Bu işletmenin kartı yok. Yetkili adı ve telefonu ekleyerek kart açın; ekipteki herkes görür.</div><button class="btn sm" id="edit" style="align-self:flex-start">${I.plus}Kart aç</button>`}
      </div>
      <button class="btn block ghost" id="logv">${I.plus}Bu işletmeye girdim, kaydet</button>
      <h2 class="h2" style="margin-top:6px">Geçmiş</h2>
      ${rows.length ? `<div class="card tight stack" style="gap:4px">${rows.map((x) => histRow(x, false)).join('')}</div>` : '<div class="small muted">Henüz kayıt yok.</div>'}
    </div>
  </main>${nav('ara')}<dialog id="dlg"></dialog>`;
  document.getElementById('logv').onclick = () => logVisit(title);
  document.getElementById('edit').onclick = () => {
    const dlg = document.getElementById('dlg');
    dlg.innerHTML = `<form method="dialog" class="stack" id="bf"><h2 class="h2">${b ? 'Kartı düzenle' : 'Kart aç'}</h2>
      <div><label class="l" for="bn">İşletme adı</label><input class="in" id="bn" value="${esc(title)}" maxlength="200" required></div>
      <div><label class="l" for="bd">Semt / cadde</label><input class="in" id="bd" value="${esc(b?.district || '')}" maxlength="100"></div>
      <div class="grid2"><div><label class="l" for="bc">Yetkili</label><input class="in" id="bc" value="${esc(b?.contact_name || '')}" maxlength="100"></div>
      <div><label class="l" for="bp">Telefon</label><input class="in" id="bp" type="tel" inputmode="tel" value="${esc(b?.phone || '')}" maxlength="30" placeholder="05xx xxx xx xx"></div></div>
      <div><label class="l" for="bo">Notlar</label><textarea class="in" id="bo" maxlength="2000" style="min-height:90px">${esc(b?.notes || '')}</textarea></div>
      <div class="row" style="justify-content:flex-end"><button class="btn sm ghost" value="cancel" formnovalidate>Vazgeç</button><button class="btn sm" value="ok" id="bs">Kaydet</button></div></form>`;
    dlg.showModal();
    document.getElementById('bf').onsubmit = async (e) => {
      if (e.submitter?.value !== 'ok') return;
      e.preventDefault();
      const s2 = document.getElementById('bs'); s2.disabled = true;
      const row = { name: document.getElementById('bn').value.trim(), district: document.getElementById('bd').value.trim(), contact_name: document.getElementById('bc').value.trim(), phone: document.getElementById('bp').value.trim(), notes: document.getElementById('bo').value.trim() };
      const { error: err } = b ? await sb.from('businesses').update(row).eq('id', b.id) : await sb.from('businesses').insert(row);
      if (err) { s2.disabled = false; return fail(err, err.code === '23505' ? 'Bu adla bir kart zaten var.' : 'Kart kaydedilemedi.'); }
      dlg.close(); toast('Kart kaydedildi');
      if (location.hash === bizHref(row.name)) route(true); else location.hash = bizHref(row.name);
    };
  };
}

async function exportExcel(from, to, label, summary) {
  const [{ utils, writeFile }, r1, r2, r3, r4] = await Promise.all([
    import('./vendor/xlsx.js'),
    sb.from('reports').select('user_id,report_date,door_count,potential_count,body').gte('report_date', from).lte('report_date', to).order('report_date').limit(10000),
    sb.from('visits').select('user_id,visit_date,company,district,result,note').gte('visit_date', from).lte('visit_date', to).order('visit_date').limit(10000),
    sb.from('offers').select('user_id,company,note,status,follow_up,created_at').gte('created_at', from + 'T00:00:00+03:00').lte('created_at', to + 'T23:59:59+03:00').order('created_at').limit(10000),
    sb.from('contracts').select('user_id,company,package,monthly_fee,signed_on').gte('signed_on', from).lte('signed_on', to).order('signed_on').limit(10000),
  ]);
  for (const r of [r1, r2, r3, r4]) if (r.error) throw r.error;
  const d = (s) => (s ? s.split('-').reverse().join('.') : '');
  const ST = { bekliyor: 'Bekliyor', sozlesme: 'Sözleşmeye döndü', olumsuz: 'Olumsuz' };
  const sheet = (rows, widths, empty) => { const ws = utils.json_to_sheet(rows.length ? rows : [empty]); ws['!cols'] = widths.map((w) => ({ wch: w })); return ws; };
  const wb = utils.book_new();
  utils.book_append_sheet(wb, sheet(summary.map((r) => ({ 'Kişi': r.p.full_name, 'Rapor günü': r.days, 'Çat kapı': r.doors, 'Günlük ort.': r.avg, 'Günlük hedef': r.p.daily_target, 'Potansiyel': r.pots, 'Teklif': r.offers, 'Sözleşme': r.cons, 'Aylık abonelik (₺)': r.fee })), [22, 11, 10, 11, 12, 11, 8, 10, 18], { 'Kişi': 'Kayıt yok' }), 'Özet');
  utils.book_append_sheet(wb, sheet(r1.data.map((r) => ({ 'Tarih': d(r.report_date), 'Kişi': nameOf(r.user_id), 'Çat kapı': r.door_count, 'Potansiyel': r.potential_count, 'Rapor': lines(r.body).map((l) => '• ' + l).join('\n') })), [11, 20, 9, 11, 90], { 'Tarih': 'Kayıt yok' }), 'Raporlar');
  utils.book_append_sheet(wb, sheet(r2.data.map((v) => ({ 'Tarih': d(v.visit_date), 'Kişi': nameOf(v.user_id), 'İşletme': v.company, 'Semt': v.district, 'Sonuç': RES[v.result] || v.result, 'Not': v.note })), [11, 20, 32, 18, 16, 40], { 'Tarih': 'Kayıt yok' }), 'İşletmeler');
  utils.book_append_sheet(wb, sheet(r3.data.map((o) => ({ 'Tarih': d(ymd(new Date(o.created_at))), 'Kişi': nameOf(o.user_id), 'Firma': o.company, 'Not': o.note, 'Durum': ST[o.status], 'Dönüş tarihi': d(o.follow_up) })), [11, 20, 32, 40, 18, 13], { 'Tarih': 'Kayıt yok' }), 'Teklifler');
  utils.book_append_sheet(wb, sheet(r4.data.map((c) => ({ 'Tarih': d(c.signed_on), 'Kişi': nameOf(c.user_id), 'Firma': c.company, 'Paket': PKG[c.package], 'Aylık abonelik (₺)': Number(c.monthly_fee) })), [11, 20, 32, 16, 18], { 'Tarih': 'Kayıt yok' }), 'Sözleşmeler');
  writeFile(wb, `Kale-Saha ${label} ${d(from)}-${d(to)}.xlsx`);
}

async function viewSearch(q0) {
  const { count: openOffers } = await sb.from('offers').select('id', { count: 'exact', head: true }).eq('status', 'bekliyor');
  $app.innerHTML = `<main class="page">
    <div class="top"><div><div class="eyebrow">İçeri girmeden önce</div><h1 class="h1">İşletme sorgula</h1></div>${meAvatar()}</div>
    <div class="stack">
      <form id="sf" role="search" class="row" style="gap:8px">
        <label for="sq" style="position:absolute;left:-9999px">İşletme adı</label>
        <input class="in grow" id="sq" type="search" placeholder="İşletme adı veya semt" value="${esc(q0)}" autocomplete="off" enterkeyhint="search" style="height:52px;font-size:16px;background:#fff">
      </form>
      <div id="res"><div class="small muted" style="line-height:1.5;padding:0 4px">Adını yazın; ekipten biri daha önce girdiyse, teklif verdiyse ya da sözleşme yaptıysa burada görünür.</div></div>
      <a href="#/teklifler" class="card row between"><div><div style="font-weight:600">Teklif takibi</div><div class="small muted">${openOffers ?? 0} bekleyen teklif</div></div>${I.right}</a>
    </div>
  </main>${nav('ara')}<dialog id="dlg"></dialog>`;
  const sq = document.getElementById('sq'), res = document.getElementById('res');
  let t, last = '';
  const run = async () => {
    const q = sq.value.trim();
    if (q === last) return; last = q;
    history.replaceState(null, '', '#/ara/' + encodeURIComponent(q));
    if (q.length < 3) { res.innerHTML = '<div class="small muted" style="padding:0 4px">En az 3 harf yazın.</div>'; return; }
    const { data, error } = await sb.rpc('visit_lookup', { q });
    if (error) return fail(error);
    if (sq.value.trim() !== q) return;
    const rows = data || [];
    const verdict = verdictHtml(rows);
    res.innerHTML = `<div class="stack" style="gap:10px">${verdict}
      ${rows.length ? `<div class="card tight stack" style="gap:4px">${rows.map((x) => histRow(x, true)).join('')}</div>` : ''}
      <button class="btn block ghost" id="logv">${I.plus}Bu işletmeye girdim, kaydet</button></div>`;
    document.getElementById('logv').onclick = () => logVisit(q);
  };
  sq.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 350); });
  document.getElementById('sf').onsubmit = (e) => { e.preventDefault(); clearTimeout(t); last = ''; run(); };
  if (q0) run(); else sq.focus();
}
function logVisit(company) {
  const dlg = document.getElementById('dlg');
  dlg.innerHTML = `<form method="dialog" class="stack" id="vf"><h2 class="h2">İşletmeyi kaydet</h2>
    <div><label class="l" for="lc">İşletme adı</label><input class="in" id="lc" value="${esc(company)}" maxlength="200" required></div>
    <div><label class="l" for="ld">Semt / cadde</label><input class="in" id="ld" maxlength="100"></div>
    <div><label class="l" for="lr">Sonuç</label><select class="in" id="lr">${Object.entries(RES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div><label class="l" for="ln">Not (isteğe bağlı)</label><input class="in" id="ln" maxlength="1000"></div>
    <div class="small muted" style="line-height:1.5">Bugünün raporuna eklenir. Teklif verdiyseniz raporda "Teklif ekle" kısmına da yazın.</div>
    <div class="row" style="justify-content:flex-end"><button class="btn sm ghost" value="cancel" formnovalidate>Vazgeç</button><button class="btn sm" value="ok" id="ls">Kaydet</button></div></form>`;
  dlg.showModal();
  document.getElementById('vf').onsubmit = async (e) => {
    if (e.submitter?.value !== 'ok') return;
    e.preventDefault();
    const b = document.getElementById('ls'); b.disabled = true;
    const { error } = await sb.from('visits').insert({ company: document.getElementById('lc').value.trim(), district: document.getElementById('ld').value.trim(), result: document.getElementById('lr').value, note: document.getElementById('ln').value.trim() });
    if (error) { b.disabled = false; return fail(error); }
    dlg.close(); toast('İşletme kaydedildi');
  };
}

/* ---------- offers tracking (#6) ---------- */
async function viewOffers() {
  const st = sessionStorage.getItem('offSt') || 'bekliyor', who = sessionStorage.getItem('offWho') || 'herkes';
  let q = sb.from('offers').select('*').eq('status', st).order(st === 'bekliyor' ? 'follow_up' : 'updated_at', { ascending: st === 'bekliyor', nullsFirst: false }).limit(200);
  if (who === 'ben') q = q.eq('user_id', S.me.id);
  const [{ data: offs, error }, { data: all }] = await Promise.all([q, sb.from('offers').select('status,updated_at')]);
  if (error) throw error;
  const t = today(), ms = monthStart(t);
  const open = (all || []).filter((o) => o.status === 'bekliyor').length;
  const wonMonth = (all || []).filter((o) => o.status === 'sozlesme' && o.updated_at.slice(0, 10) >= ms).length;
  const closed = (all || []).filter((o) => o.status !== 'bekliyor');
  const rate = closed.length ? Math.round((closed.filter((o) => o.status === 'sozlesme').length / closed.length) * 100) : null;
  const canEdit = (o) => o.user_id === S.me.id || isAdmin();

  $app.innerHTML = `<main class="page">
    <div class="top"><div><div class="eyebrow">Takip</div><h1 class="h1">Teklifler</h1></div><a href="#/ara" class="iconbtn" aria-label="Geri">${I.left}</a></div>
    <div class="stack">
      <div class="tiles">
        <div class="tile"><b>${open}</b><span>Bekleyen</span></div>
        <div class="tile"><b class="green">${wonMonth}</b><span>Bu ay dönen</span></div>
        <div class="tile"><b>${rate === null ? '–' : '%' + rate}</b><span>Dönüşüm</span></div>
      </div>
      <div class="seg" role="tablist" aria-label="Durum">
        ${[['bekliyor', 'Bekleyen'], ['sozlesme', 'Sözleşme'], ['olumsuz', 'Olumsuz']].map(([k, v]) => `<button role="tab" aria-selected="${st === k}" class="${st === k ? 'on' : ''}" data-st="${k}">${v}</button>`).join('')}
      </div>
      <div class="seg" style="max-width:240px">
        ${[['herkes', 'Herkesin'], ['ben', 'Benim']].map(([k, v]) => `<button class="${who === k ? 'on' : ''}" data-who="${k}" aria-pressed="${who === k}">${v}</button>`).join('')}
      </div>
      <div class="stack" style="gap:10px" id="list">
      ${(offs || []).map((o) => {
        const late = o.status === 'bekliyor' && o.follow_up && o.follow_up < t;
        return `<div class="card tight">
          <div class="row" style="align-items:flex-start">
            <div class="grow"><div style="font-weight:600">${esc(o.company)}</div>
              <div class="small muted" style="margin-top:2px">${esc(nameOf(o.user_id))} · ${esc(fmtShort(o.created_at.slice(0, 10)))}${o.note ? ' · ' + esc(o.note) : ''}</div></div>
            ${o.status === 'bekliyor' ? (o.follow_up ? `<span class="chip ${late ? 'red' : 'gray'}">${late ? 'Gecikti · ' : ''}${esc(fmtShort(o.follow_up))}</span>` : '<span class="chip gray">Tarihsiz</span>') : ''}
          </div>
          ${o.status === 'bekliyor' && canEdit(o) ? `<div class="actions">
            <button class="btn sm greenb" data-won="${o.id}">${I.check}Sözleşme oldu</button>
            <button class="btn sm soft" data-lost="${o.id}">Olumsuz</button>
            <button class="btn sm ghost" data-date="${o.id}" aria-label="Dönüş tarihini değiştir">Tarih</button>
          </div>` : ''}
          ${o.status !== 'bekliyor' && canEdit(o) ? `<button class="link dark" data-reopen="${o.id}" style="margin-top:6px">Bekleyene geri al</button>` : ''}
        </div>`;
      }).join('') || '<div class="empty">Bu listede teklif yok.<br>Teklifler, rapor yazarken "Teklif ekle" ile girilir.</div>'}
      </div>
    </div>
  </main>${nav('ara')}
  <dialog id="dlg"></dialog>`;
  document.querySelectorAll('[data-st]').forEach((b) => (b.onclick = () => { sessionStorage.setItem('offSt', b.dataset.st); route(); }));
  document.querySelectorAll('[data-who]').forEach((b) => (b.onclick = () => { sessionStorage.setItem('offWho', b.dataset.who); route(); }));
  const dlg = document.getElementById('dlg');
  const byId = Object.fromEntries((offs || []).map((o) => [o.id, o]));
  document.getElementById('list').onclick = async (e) => {
    const won = e.target.closest('[data-won]'), lost = e.target.closest('[data-lost]'), dt = e.target.closest('[data-date]'), re = e.target.closest('[data-reopen]');
    if (lost || re) {
      const { error } = await sb.from('offers').update({ status: lost ? 'olumsuz' : 'bekliyor' }).eq('id', (lost || re).dataset[lost ? 'lost' : 'reopen']);
      if (error) return fail(error); toast(lost ? 'Olumsuz olarak işaretlendi' : 'Bekleyene alındı'); route(true);
    }
    if (dt) {
      const o = byId[dt.dataset.date];
      dlg.innerHTML = `<form method="dialog" class="stack" id="df"><h2 class="h2">${esc(o.company)}</h2><div><label class="l" for="fd">Dönüş tarihi</label><input class="in" type="date" id="fd" value="${esc(o.follow_up || '')}"></div><div class="row" style="justify-content:flex-end"><button class="btn sm ghost" value="cancel">Vazgeç</button><button class="btn sm" value="ok">Kaydet</button></div></form>`;
      dlg.showModal();
      dlg.onclose = async () => { if (dlg.returnValue !== 'ok') return; const { error } = await sb.from('offers').update({ follow_up: document.getElementById('fd').value || null }).eq('id', o.id); if (error) return fail(error); route(true); };
    }
    if (won) {
      const o = byId[won.dataset.won];
      dlg.innerHTML = `<form method="dialog" class="stack" id="df"><h2 class="h2">Sözleşme: ${esc(o.company)}</h2>
        <div><label class="l" for="wp">Paket</label><select class="in" id="wp">${Object.entries(PKG).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div><label class="l" for="wf">Aylık abonelik (₺)</label><input class="in" id="wf" inputmode="decimal" placeholder="0"></div>
        <div class="row" style="justify-content:flex-end"><button class="btn sm ghost" value="cancel">Vazgeç</button><button class="btn sm greenb" value="ok">Kaydet</button></div></form>`;
      dlg.showModal();
      dlg.onclose = async () => {
        if (dlg.returnValue !== 'ok') return;
        const fee = Math.max(0, parseFloat(document.getElementById('wf').value.replace(/\./g, '').replace(',', '.')) || 0);
        const { error: e1 } = await sb.from('contracts').insert({ company: o.company, package: document.getElementById('wp').value, monthly_fee: fee, offer_id: o.id });
        if (e1) return fail(e1);
        const { error: e2 } = await sb.from('offers').update({ status: 'sozlesme' }).eq('id', o.id);
        if (e2) return fail(e2);
        toast('Sözleşme kaydedildi'); route(true);
      };
    }
  };
}

/* ---------- chat ---------- */
async function viewChat() {
  const { data: msgs, error } = await sb.from('messages').select('*').order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  const list = msgs.reverse();
  $app.innerHTML = `<div class="chat">
    <div class="chat-head row between"><div><div class="eyebrow">${S.people.filter((p) => p.active).length} kişi</div><h1 class="h1">Sohbet</h1></div>${meAvatar()}</div>
    <div id="pin"></div>
    <div class="chat-list" id="cl" aria-live="polite"></div>
    <form class="composer" id="cf">
      <label for="mt" class="sr" style="position:absolute;left:-9999px">Mesaj</label>
      <textarea id="mt" rows="1" placeholder="Mesaj yaz" maxlength="4000" enterkeyhint="enter"></textarea>
      <button class="send" aria-label="Gönder">${I.send}</button>
    </form>
  </div>${nav('sohbet')}`;
  const cl = document.getElementById('cl');
  const state = { msgs: list };
  const render = () => {
    let lastDay = '';
    cl.innerHTML = state.msgs.map((m) => {
      const day = ymd(new Date(m.created_at)); const mine = m.user_id === S.me.id;
      const sep = day !== lastDay ? `<div class="daysep">${day === today() ? 'Bugün' : esc(fmtDay(day, { day: 'numeric', month: 'long' }))}</div>` : '';
      lastDay = day;
      const tools = (isAdmin() || mine) ? `<div class="msg-tools" hidden data-tools="${m.id}">${isAdmin() ? `<button class="link dark" data-pin="${m.id}">${m.pinned ? 'Sabitlemeyi kaldır' : 'Sabitle'}</button>` : ''}<button class="link red" data-del="${m.id}">Sil</button></div>` : '';
      return `${sep}<div class="msg ${mine ? 'mine' : ''}" data-m="${m.id}" ${tools ? 'role="button" tabindex="0"' : ''}>${!mine ? `<div class="who">${esc(nameOf(m.user_id))}</div>` : ''}${esc(m.body)}<div class="t">${fmtTime(m.created_at)}${m.pinned ? ' · sabit' : ''}</div></div>${tools}`;
    }).join('') || '<div class="empty">İlk mesajı siz yazın.</div>';
    const pinned = [...state.msgs].reverse().find((m) => m.pinned);
    document.getElementById('pin').innerHTML = pinned ? `<div class="pinned">${I.pin}<div><div class="small" style="font-weight:600;color:var(--green);letter-spacing:.04em;text-transform:uppercase">Sabitlendi</div>${esc(pinned.body)}</div></div>` : '';
    cl.scrollTop = cl.scrollHeight;
    if (state.msgs.length) { localStorage.setItem('seenChat', state.msgs[state.msgs.length - 1].created_at); S.lastMsgAt = state.msgs[state.msgs.length - 1].created_at; }
  };
  render();
  if (S.chatSub) sb.removeChannel(S.chatSub);
  S.chatSub = sb.channel('chat')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => { if (!state.msgs.some((m) => m.id === p.new.id)) { state.msgs.push(p.new); render(); } })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, (p) => { state.msgs = state.msgs.map((m) => (m.id === p.new.id ? p.new : m)); render(); })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (p) => { state.msgs = state.msgs.filter((m) => m.id !== p.old.id); render(); })
    .subscribe();

  const mt = document.getElementById('mt');
  mt.addEventListener('input', () => { mt.style.height = 'auto'; mt.style.height = Math.min(140, mt.scrollHeight) + 'px'; });
  document.getElementById('cf').onsubmit = async (e) => {
    e.preventDefault();
    const body = mt.value.trim(); if (!body) return;
    mt.value = ''; mt.style.height = 'auto';
    const { data, error } = await sb.from('messages').insert({ body }).select().single();
    if (error) { mt.value = body; return fail(error, 'Mesaj gönderilemedi.'); }
    if (!state.msgs.some((m) => m.id === data.id)) { state.msgs.push(data); render(); }
  };
  cl.onclick = async (e) => {
    const pin = e.target.closest('[data-pin]'), del = e.target.closest('[data-del]');
    if (pin) {
      const m = state.msgs.find((x) => x.id === pin.dataset.pin);
      if (!m.pinned) await sb.from('messages').update({ pinned: false }).eq('pinned', true);
      const { error } = await sb.from('messages').update({ pinned: !m.pinned }).eq('id', m.id);
      if (error) return fail(error);
      const { data } = await sb.from('messages').select('*').order('created_at', { ascending: false }).limit(200);
      state.msgs = (data || []).reverse(); render(); return;
    }
    if (del) {
      if (!confirm('Mesaj silinsin mi?')) return;
      const { error } = await sb.from('messages').delete().eq('id', del.dataset.del);
      if (error) return fail(error);
      state.msgs = state.msgs.filter((m) => m.id !== del.dataset.del); render(); return;
    }
    const m = e.target.closest('[data-m]');
    if (m) { const t = cl.querySelector(`[data-tools="${m.dataset.m}"]`); if (t) t.hidden = !t.hidden; }
  };
}

/* ---------- admin (#1 #2 #3 #4) ---------- */
async function viewAdmin() {
  const t = today();
  const per = sessionStorage.getItem('per') || 'hafta';
  let from, to = t, label;
  if (per === 'hafta') { from = weekStart(t); label = 'Bu hafta'; }
  else if (per === 'ay') { from = monthStart(t); label = 'Bu ay'; }
  else { const lm = addDays(monthStart(t), -1); from = monthStart(lm); to = lm; label = 'Geçen ay'; }
  const [{ data: reps, error }, { data: cons }, { data: offs }, { data: todayReps }] = await Promise.all([
    sb.from('reports').select('user_id,report_date,door_count,potential_count').gte('report_date', from).lte('report_date', to).limit(5000),
    sb.from('contracts').select('user_id,package,monthly_fee,signed_on').gte('signed_on', from).lte('signed_on', to).limit(5000),
    sb.from('offers').select('user_id,status,created_at').gte('created_at', from + 'T00:00:00+03:00').lte('created_at', to + 'T23:59:59+03:00').limit(5000),
    sb.from('reports').select('user_id').eq('report_date', t),
  ]);
  if (error) throw error;
  const active = S.people.filter((p) => p.active);
  const doneToday = new Set((todayReps || []).map((r) => r.user_id));
  const missing = active.filter((p) => !doneToday.has(p.id));
  const days = Math.max(1, Math.round((new Date(to) - new Date(from)) / 86400000) + 1);
  const mrr = cons.reduce((a, c) => a + Number(c.monthly_fee || 0), 0);
  const doors = reps.reduce((a, r) => a + r.door_count, 0);
  const pots = reps.reduce((a, r) => a + r.potential_count, 0);
  const pk = Object.fromEntries(Object.keys(PKG).map((k) => [k, cons.filter((c) => c.package === k).length]));

  const rows = active.map((p) => {
    const pr = reps.filter((r) => r.user_id === p.id);
    const pc = cons.filter((c) => c.user_id === p.id);
    const d = pr.reduce((a, r) => a + r.door_count, 0);
    const avg = pr.length ? Math.round(d / pr.length) : 0;
    return { p, days: pr.length, doors: d, pots: pr.reduce((a, r) => a + r.potential_count, 0), avg, offers: offs.filter((o) => o.user_id === p.id).length, cons: pc.length, fee: pc.reduce((a, c) => a + Number(c.monthly_fee || 0), 0) };
  }).sort((a, b) => b.cons - a.cons || b.doors - a.doors);

  $app.innerHTML = `<main class="page wide">
    <div class="top"><div><div class="eyebrow">Yönetici</div><h1 class="h1">Yönetim</h1></div>${meAvatar()}</div>
    <div class="stack">
      <div class="row" style="gap:10px;flex-wrap:wrap"><div class="seg grow" style="max-width:420px">${[['hafta', 'Bu hafta'], ['ay', 'Bu ay'], ['gecen', 'Geçen ay']].map(([k, v]) => `<button class="${per === k ? 'on' : ''}" data-per="${k}" aria-pressed="${per === k}">${v}</button>`).join('')}</div>
        <button class="btn sm ghost" id="xls" style="height:46px">Excel'e aktar</button></div>
      <div class="tiles">
        <div class="tile"><b>${doors}</b><span>Çat kapı</span></div>
        <div class="tile"><b style="color:var(--amber)">${pots}</b><span>Potansiyel</span></div>
        <div class="tile"><b>${offs.length}</b><span>Teklif</span></div>
        <div class="tile"><b class="green">${cons.length}</b><span>Sözleşme</span></div>
      </div>
      <div class="card">
        <div class="small muted">${esc(label)} eklenen aylık abonelik geliri</div>
        <div style="font-size:34px;font-weight:700;letter-spacing:-.03em;margin-top:4px" class="green">${tl(mrr)}<span style="font-size:16px;color:var(--muted);font-weight:600"> /ay</span></div>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px">${Object.entries(PKG).filter(([k]) => pk[k]).map(([k, v]) => `<span class="chip gray">${v}: ${pk[k]}</span>`).join('') || '<span class="small muted">Bu dönemde sözleşme yok.</span>'}</div>
      </div>
      <div class="cols">
        <div class="card">
          <div class="row between"><h2 class="h2">Bugün rapor girmeyenler</h2>${missing.length > 1 ? '<button class="btn sm soft" id="remindAll">Hepsine hatırlat</button>' : ''}</div>
          <div class="stack" style="gap:4px;margin-top:10px">
            ${missing.map((p) => `<div class="row" style="min-height:48px"><div class="av">${esc(initials(p.full_name))}</div><div class="grow" style="font-weight:500">${esc(p.full_name)}</div><button class="btn sm ghost" data-remind="${p.id}">Hatırlat</button></div>`).join('') || '<div class="small muted" style="padding:8px 0">Herkes bugünün raporunu girdi.</div>'}
          </div>
        </div>
        <div class="card">
          <h2 class="h2">Hedefler · ${esc(label)}</h2>
          <div class="stack" style="gap:14px;margin-top:14px">
            ${rows.map((r) => { const dt = r.p.daily_target * Math.max(1, r.days); const mt = r.p.monthly_contract_target; return `<div><div class="row between sm"><span style="font-weight:600">${esc(r.p.full_name)}</span><span class="muted">Ort. ${r.avg}/${r.p.daily_target} çat kapı · ${r.pots} potansiyel · ${r.cons}${per !== 'hafta' ? '/' + mt : ''} sözleşme</span></div>
              <div class="row" style="gap:8px;margin-top:8px"><div class="bar grow"><i style="width:${pct(r.doors, dt)}%"></i></div>${per !== 'hafta' ? `<div class="bar green grow"><i style="width:${pct(r.cons, mt)}%"></i></div>` : ''}</div></div>`; }).join('')}
          </div>
        </div>
      </div>
      <div class="card">
        <h2 class="h2">Kişi bazında · ${esc(label)}</h2>
        <div class="tbl-wrap" style="margin-top:8px"><table class="tbl">
          <thead><tr><th scope="col">Kişi</th><th scope="col">Rapor günü</th><th scope="col">Çat kapı</th><th scope="col">Günlük ort.</th><th scope="col">Potansiyel</th><th scope="col">Teklif</th><th scope="col">Sözleşme</th><th scope="col">Abonelik</th></tr></thead>
          <tbody>${rows.map((r) => `<tr><td style="font-weight:600">${esc(r.p.full_name)}</td><td>${r.days}/${days}</td><td>${r.doors}</td><td>${r.avg}</td><td style="color:var(--amber);font-weight:600">${r.pots}</td><td>${r.offers}</td><td class="green" style="font-weight:600">${r.cons}</td><td>${tl(r.fee)}</td></tr>`).join('')}</tbody>
        </table></div>
      </div>
      <div class="card">
        <div class="row between"><h2 class="h2">Ekip hesapları</h2><button class="btn sm" id="newUser">${I.plus}Yeni hesap</button></div>
        <div class="stack" style="gap:2px;margin-top:10px" id="users">
          ${S.people.map((p) => `<div class="row" style="min-height:56px;${p.active ? '' : 'opacity:.55'}"><div class="av">${esc(initials(p.full_name))}</div><div class="grow"><div style="font-weight:600">${esc(p.full_name)}</div><div class="small muted">@${esc(p.username)}${p.role === 'admin' ? ' · Yönetici' : ''}${p.active ? '' : ' · Pasif'}</div></div><button class="btn sm ghost" data-edit="${p.id}">Düzenle</button></div>`).join('')}
        </div>
      </div>
    </div>
  </main>${nav('yonetim')}<dialog id="dlg"></dialog>`;

  document.querySelectorAll('[data-per]').forEach((b) => (b.onclick = () => { sessionStorage.setItem('per', b.dataset.per); route(); }));
  document.getElementById('xls').onclick = async (ev) => {
    const btn = ev.currentTarget; btn.disabled = true; btn.textContent = 'Hazırlanıyor…';
    try { await exportExcel(from, to, label, rows); toast('Excel dosyası indirildi'); }
    catch (e) { fail(e, 'Excel dosyası hazırlanamadı.'); }
    btn.disabled = false; btn.textContent = "Excel'e aktar";
  };
  const remind = async (ids) => {
    const { data, error } = await sb.functions.invoke('notify', { body: { action: 'remind', user_ids: ids } });
    if (error || data?.error) return toast(data?.error || (await errMsg(error)), true);
    toast(data.sent ? 'Hatırlatma gönderildi' : 'Bu kişilerin bildirimleri kapalı. Sohbetten yazabilirsiniz.', !data.sent);
  };
  document.querySelectorAll('[data-remind]').forEach((b) => (b.onclick = () => remind([b.dataset.remind])));
  const ra = document.getElementById('remindAll'); if (ra) ra.onclick = () => remind(missing.map((p) => p.id));

  const dlg = document.getElementById('dlg');
  document.getElementById('newUser').onclick = () => {
    dlg.innerHTML = `<form method="dialog" class="stack" id="uf"><h2 class="h2">Yeni hesap</h2>
      <div><label class="l" for="un">Ad soyad</label><input class="in" id="un" required maxlength="60"></div>
      <div><label class="l" for="uu">Kullanıcı adı</label><input class="in" id="uu" required autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="ör. figen"></div>
      <div><label class="l" for="up">Geçici şifre</label><input class="in" id="up" type="text" autocomplete="off" required minlength="8" placeholder="En az 8 karakter"></div>
      <div class="grid2"><div><label class="l" for="ud">Günlük çat kapı hedefi</label><input class="in" id="ud" inputmode="numeric" value="30"></div><div><label class="l" for="um">Aylık sözleşme hedefi</label><input class="in" id="um" inputmode="numeric" value="5"></div></div>
      <label class="row sm" style="min-height:44px"><input type="checkbox" id="ua" style="width:20px;height:20px"> Yönetici yetkisi ver</label>
      <div class="small muted" style="line-height:1.5">Kullanıcı adı ve şifreyi kişiye siz iletin. Kişi girişten sonra Profil'den şifresini değiştirebilir.</div>
      <div class="row" style="justify-content:flex-end"><button class="btn sm ghost" value="cancel" formnovalidate>Vazgeç</button><button class="btn sm" value="ok" id="us">Hesabı aç</button></div></form>`;
    dlg.showModal();
    document.getElementById('uf').onsubmit = async (e) => {
      if (e.submitter?.value !== 'ok') return;
      e.preventDefault();
      const s = document.getElementById('us'); s.disabled = true;
      const username = document.getElementById('uu').value.trim().toLocaleLowerCase('tr').replace(/^@/, '');
      const { data, error } = await sb.functions.invoke('admin', { body: { action: 'create', full_name: document.getElementById('un').value, username, password: document.getElementById('up').value, role: document.getElementById('ua').checked ? 'admin' : 'member' } });
      if (error || data?.error) { s.disabled = false; return toast(data?.error || (await errMsg(error)), true); }
      await sb.functions.invoke('admin', { body: { action: 'update', id: data.id, daily_target: document.getElementById('ud').value, monthly_contract_target: document.getElementById('um').value } });
      dlg.close(); toast(`@${username} hesabı açıldı`); S.me = null; route(true);
    };
  };
  document.getElementById('users').onclick = (e) => {
    const b = e.target.closest('[data-edit]'); if (!b) return;
    const p = S.peopleById[b.dataset.edit]; const self = p.id === S.me.id;
    dlg.innerHTML = `<form method="dialog" class="stack" id="uf"><h2 class="h2">${esc(p.full_name)} <span class="muted sm">@${esc(p.username)}</span></h2>
      <div><label class="l" for="un">Ad soyad</label><input class="in" id="un" value="${esc(p.full_name)}" required maxlength="60"></div>
      <div class="grid2"><div><label class="l" for="ud">Günlük çat kapı hedefi</label><input class="in" id="ud" inputmode="numeric" value="${p.daily_target}"></div><div><label class="l" for="um">Aylık sözleşme hedefi</label><input class="in" id="um" inputmode="numeric" value="${p.monthly_contract_target}"></div></div>
      <div><label class="l" for="up">Yeni şifre (değiştirmek için)</label><input class="in" id="up" type="text" autocomplete="off" minlength="8" placeholder="Boş bırakırsanız değişmez"></div>
      ${self ? '' : `<label class="row sm" style="min-height:44px"><input type="checkbox" id="ua" ${p.role === 'admin' ? 'checked' : ''} style="width:20px;height:20px"> Yönetici</label>
      <label class="row sm" style="min-height:44px"><input type="checkbox" id="uact" ${p.active ? 'checked' : ''} style="width:20px;height:20px"> Hesap aktif (kapatılırsa giriş yapamaz, raporları kalır)</label>`}
      <div class="row" style="justify-content:flex-end"><button class="btn sm ghost" value="cancel" formnovalidate>Vazgeç</button><button class="btn sm" value="ok" id="us">Kaydet</button></div></form>`;
    dlg.showModal();
    document.getElementById('uf').onsubmit = async (ev) => {
      if (ev.submitter?.value !== 'ok') return;
      ev.preventDefault();
      const s = document.getElementById('us'); s.disabled = true;
      const body = { action: 'update', id: p.id, full_name: document.getElementById('un').value, daily_target: document.getElementById('ud').value, monthly_contract_target: document.getElementById('um').value };
      const pw = document.getElementById('up').value; if (pw) body.password = pw;
      if (!self) { body.role = document.getElementById('ua').checked ? 'admin' : 'member'; body.active = document.getElementById('uact').checked; }
      const { data, error } = await sb.functions.invoke('admin', { body });
      if (error || data?.error) { s.disabled = false; return toast(data?.error || (await errMsg(error)), true); }
      dlg.close(); toast('Kaydedildi'); S.me = null; route(true);
    };
  };
}

/* ---------- profile & push ---------- */
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function pushBanner() {
  if (localStorage.getItem('pushDone') || sessionStorage.getItem('pushHide')) return '';
  if (isIOS() && !standalone()) return `<div class="card tight row" style="align-items:flex-start"><div class="grow sm" style="line-height:1.5"><b style="font-weight:600">Bildirim almak için uygulamayı kurun.</b><br>Safari'de Paylaş düğmesine, sonra "Ana Ekrana Ekle"ye dokunun.</div><button class="iconbtn" style="background:transparent" data-hide-push aria-label="Kapat">${I.x}</button></div>`;
  if (!pushSupported() || Notification.permission === 'denied') return '';
  return `<div class="card tight row"><div class="grow sm" style="line-height:1.45"><b style="font-weight:600">Bildirimleri açın</b><br><span class="muted">Yeni rapor, mesaj ve sözleşmelerden haberiniz olsun.</span></div><button class="btn sm" data-push>Aç</button></div>`;
}
function bindPushBanner() {
  document.querySelector('[data-hide-push]')?.addEventListener('click', () => { sessionStorage.setItem('pushHide', 1); route(true); });
  document.querySelector('[data-push]')?.addEventListener('click', enablePush);
}
function b64ToBytes(b64) { const p = '='.repeat((4 - (b64.length % 4)) % 4); const s = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...s].map((c) => c.charCodeAt(0))); }
async function enablePush() {
  try {
    if (!pushSupported()) return toast(isIOS() ? 'Önce uygulamayı Ana Ekrana ekleyin.' : 'Bu tarayıcı bildirim desteklemiyor.', true);
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return toast('Bildirim izni verilmedi. Telefon ayarlarından açabilirsiniz.', true);
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC) });
    const j = sub.toJSON();
    await sb.from('push_subscriptions').delete().eq('endpoint', j.endpoint);
    const { error } = await sb.from('push_subscriptions').insert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
    if (error) throw error;
    localStorage.setItem('pushDone', '1');
    toast('Bildirimler açıldı'); route(true);
  } catch (e) { fail(e, 'Bildirimler açılamadı.'); }
}
async function viewProfile() {
  let pushOn = false;
  if (pushSupported() && Notification.permission === 'granted') { const reg = await navigator.serviceWorker.getRegistration(); pushOn = !!(reg && (await reg.pushManager.getSubscription())); }
  $app.innerHTML = `<main class="page">
    <div class="top"><div><div class="eyebrow">@${esc(S.me.username)}${isAdmin() ? ' · Yönetici' : ''}</div><h1 class="h1">${esc(S.me.full_name)}</h1></div>
      <a href="#/" class="iconbtn" aria-label="Kapat">${I.x}</a></div>
    <div class="stack">
      ${isAdmin() ? `<a href="#/yonetim" class="card row between"><span style="font-weight:600">Yönetim paneli</span>${I.right}</a>` : ''}
      <div class="card stack" style="gap:10px">
        <h2 class="h2">Bildirimler</h2>
        ${pushOn ? '<div class="sm green" style="font-weight:600">Bu cihazda açık.</div>'
          : isIOS() && !standalone() ? '<div class="sm" style="line-height:1.5">iPhone\'da bildirim için önce Safari\'de Paylaş → "Ana Ekrana Ekle" ile uygulamayı kurun, sonra uygulamadan açın.</div>'
          : pushSupported() ? '<div class="sm muted">Yeni rapor, mesaj, sözleşme ve yorumlar için bildirim alın.</div><button class="btn sm" id="pb" style="align-self:flex-start">Bildirimleri aç</button>'
          : '<div class="sm muted">Bu tarayıcı bildirim desteklemiyor.</div>'}
      </div>
      <form class="card stack" id="pw" style="gap:10px">
        <h2 class="h2">Şifre değiştir</h2>
        <div><label class="l" for="np">Yeni şifre</label><input class="in" id="np" type="password" autocomplete="new-password" minlength="8" required></div>
        <button class="btn sm" style="align-self:flex-start">Şifreyi değiştir</button>
      </form>
      <div class="card stack" style="gap:8px"><h2 class="h2">Uygulamayı kur</h2>
        <div class="sm" style="line-height:1.55"><b style="font-weight:600">iPhone:</b> Safari'de açın → Paylaş → Ana Ekrana Ekle.<br><b style="font-weight:600">Android:</b> Chrome'da ⋮ menü → Uygulamayı yükle / Ana ekrana ekle.</div></div>
      <button class="btn block ghost" id="lo">Çıkış yap</button>
    </div>
  </main>${nav('profil')}`;
  document.getElementById('pb')?.addEventListener('click', enablePush);
  document.getElementById('pw').onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: document.getElementById('np').value });
    if (error) return toast('Şifre değiştirilemedi. En az 8 karakter olmalı.', true);
    document.getElementById('np').value = ''; toast('Şifre değiştirildi');
  };
  document.getElementById('lo').onclick = async () => {
    try { const reg = await navigator.serviceWorker.getRegistration(); const sub = reg && (await reg.pushManager.getSubscription()); if (sub) { await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); } } catch {}
    localStorage.removeItem('pushDone');
    await sb.auth.signOut(); S.me = null; teardown(); location.hash = '#/'; route();
  };
}

start();
