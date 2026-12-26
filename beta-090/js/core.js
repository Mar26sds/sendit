'use strict';
const $ = (s) => document.querySelector(s),
  root = $('#root'),
  modal = $('#modal');
let user = null,
  profile = null,
  gyms = [],
  grades = [],
  favorites = [],
  blocks = [],
  attempts = [],
  projects = [],
  sessions = [],
  roles = [],
  gym = '',
  tab = 'Inicio',
  age = 'Actuales',
  filter = '',
  layout = 'grid',
  authMode = 'login',
  season = null,
  entry = null,
  ranking = [],
  photos = {},
  reports = [],
  busy = false,
  noticeTimer,
  authEpoch = 0;
const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  ); // Los identificadores que entran en atributos y acciones deben ser tokens opacos.
function tokenId(value) {
  const t = String(value ?? '');
  if (!/^[A-Za-z0-9_-]+$/.test(t)) throw Error('Identificador no válido. Actualiza la vista.');
  return t;
}
const colorHex = (c) => (/^#[a-f0-9]{6}$/i.test(c) ? c : '#999999');
const logo = '<div class="logo">sendit<b>.</b></div>';
const btn = (t, action, cls = '') => `<button class="${cls}" onclick="${esc(action)}">${esc(t)}</button>`;
const grade = (id) => grades.find((g) => g.id === id) || {};
const dot = (id) => `<span class="dot" style="background:${colorHex(grade(id).hex_color)}"></span>`;
const activeSession = () => sessions.find((s) => !s.ended_at);
let globalAdmin = false;
const manager = () => globalAdmin || roles.some((r) => r.gym_id === gym);
const admin = () => globalAdmin || roles.some((r) => r.gym_id === gym && r.role === 'admin');
// Cada entorno configura únicamente una clave pública. El local queda desconectado.
const URL_SITE = new URL('./', location.href).href;
const prefs = {
  getItem(k) {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem(k, v) {
    try {
      window.localStorage.setItem(k, v);
    } catch {}
  },
};
const api = (() => {
  if (
    !window.supabase ||
    typeof settings === 'undefined' ||
    !settings.url ||
    !settings.key?.startsWith('sb_publishable_')
  )
    return null;
  try {
    const url = new URL(settings.url);
    if (
      url.protocol !== 'https:' ||
      url.origin !== settings.url ||
      (beta && url.hostname === 'lvrmyceujhtiwlyhamds.supabase.co')
    )
      return null;
    return window.supabase.createClient(
      settings.url,
      settings.key,
      beta ? { auth: { storageKey: 'sendit-beta-' + url.hostname } } : {},
    );
  } catch {
    return null;
  }
})();
const date = (x) => new Date(x).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' });
const obsolete = Symbol('operación obsoleta');
let dialogVersion = 0,
  job = null,
  signingOut = false,
  needsSync = false,
  dataVersion = 0;
const current = (epoch, uid) => authEpoch === epoch && user?.id === uid;
function checkpoint() {
  const epoch = authEpoch,
    uid = user?.id;
  return () => {
    if (!current(epoch, uid)) throw obsolete;
  };
}
async function scoped(p) {
  const check = checkpoint();
  try {
    return await p;
  } finally {
    check();
  }
}
async function q(p) {
  const r = await scoped(p);
  if (r.error) {
    const err = new Error(r.error.message || 'No se pudo completar la operación');
    err.status = r.status;
    throw err;
  }
  return r.data;
}
function labelDialog() {
  const t = modal.querySelector('h2,h1,h3');
  if (t) {
    t.id = t.id || 'dialog-title';
    modal.setAttribute('aria-labelledby', t.id);
  } else modal.removeAttribute('aria-labelledby');
}
function toast(t) {
  if (t === obsolete) return;
  const box = modal.open ? modal.querySelector('.modal-closebar') : null;
  let feedback = box?.querySelector('.modal-feedback');
  if (box && !feedback) {
    feedback = document.createElement('span');
    feedback.className = 'modal-feedback';
    feedback.setAttribute('role', 'status');
    box.prepend(feedback);
  }
  const target = feedback || $('#notice');
  target.textContent = String(t);
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    target.textContent = '';
    $('#notice').textContent = '';
  }, 4500);
}
async function run(fn) {
  if (busy || signingOut) {
    toast('Hay una operación en curso. Espera a que termine.');
    return;
  }
  if (needsSync) {
    toast('Actualiza los datos antes de continuar.');
    return;
  }
  const task = (job = { epoch: authEpoch });
  busy = true;
  try {
    await fn();
  } catch (e) {
    if (task === job && task.epoch === authEpoch && e !== obsolete) toast(e.message || String(e));
  } finally {
    if (task === job) {
      job = null;
      busy = false;
    }
  }
}
function form(id, fn) {
  $(id).onsubmit = (e) => {
    e.preventDefault();
    run(() => fn(new FormData(e.target)));
  };
}
function closeModal() {
  dialogVersion++;
  delete modal.dataset.block;
  modal.close();
  modal.replaceChildren();
}
modal.addEventListener('cancel', () => {
  dialogVersion++;
  delete modal.dataset.block;
});
function clearState() {
  dataVersion++;
  job = null;
  busy = false;
  needsSync = false;
  globalAdmin = false;
  profile = null;
  gyms = [];
  grades = [];
  favorites = [];
  blocks = [];
  attempts = [];
  projects = [];
  sessions = [];
  roles = [];
  photos = {};
  gym = '';
  season = null;
  entry = null;
  ranking = [];
  reports = [];
  tab = 'Inicio';
  filter = '';
  age = 'Actuales';
  adminSection = 'Resumen';
  adminStatus = 'pending';
  adminGyms = [];
  gymDraft = [];
  auditRows = [];
  auditPeople = {};
  calendarOffset = 0;
  metricHome = 'completed';
  homeScope = 'gym';
  sendFilter = styleFilter = '';
  allBlockMeta = [];
  privateNotes = [];
  notesReady = false;
  earnedKeys = [];
  awardsReady = false;
  notificationReads = [];
  readsAt = 0;
  notificationItems = [];
  displayedNotices = [];
  noticePollUser = null;
  noticePollSeen = new Set();
  pollJob = null;
  readRevision++;
  lastPoll = 0;
  if (!beta) {
    supportRows = [];
    supportReplies = [];
    supportPeople = {};
    supportAdminMode = false;
    supportFilter = 'all';
  }
  summaryExport = null;
  if (previewURL) URL.revokeObjectURL(previewURL);
  previewURL = '';
  currentExportFile = null;
  clearTimeout(noticeTimer);
  $('#notice').textContent = '';
  closeModal();
  modal.replaceChildren();
  root.replaceChildren();
  resetIndexes();
}

function ensureModalClose() {
  if (!modal.firstElementChild?.classList.contains('modal-closebar')) {
    labelDialog();
    const bar = document.createElement('div');
    bar.className = 'modal-closebar';
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'modal-close-x';
    x.setAttribute('aria-label', 'Cerrar ventana');
    x.title = 'Cerrar';
    x.textContent = '×';
    x.addEventListener('click', closeModal);
    bar.append(x);
    modal.prepend(bar);
  }
}
function show(html) {
  dialogVersion++;
  delete modal.dataset.block;
  modal.innerHTML = html;
  labelDialog();
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  ensureModalClose();
  const title = modal.querySelector('h2,h1,h3');
  if (title) {
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }
}
new MutationObserver(() => {
  if (modal.childElementCount && !modal.firstElementChild?.classList.contains('modal-closebar')) {
    modal.scrollTop = 0;
    ensureModalClose();
  }
}).observe(modal, { childList: true });
async function boot(u) {
  if (!u || signingOut) return;
  const epoch = ++authEpoch;
  user = u;
  clearState();
  root.innerHTML = '<div class="app">Cargando Sendit…</div>';
  try {
    const suspended = await q(api.rpc('is_account_suspended'));
    if (epoch !== authEpoch) return;
    if (suspended) {
      const pending=await q(api.rpc('sendit_my_erasure_pending'));
      if(epoch!==authEpoch)return;
      if(pending){pendingErasureUI();return;}
      root.innerHTML =
        '<main class="app"><h2>Cuenta suspendida</h2>' + btn('Cerrar sesión', 'logout()') + '</main>';
      return;
    }
    const [p, g, gr, f, r, adminFlag] = await Promise.all([
      q(api.from('profiles').select('*').eq('id', u.id).single()),
      pages(() => api.from('gyms').select('*', { count: 'exact' }).eq('active', true)),
      pages(() => api.from('gym_grades').select('*', { count: 'exact' })),
      pages(() => api.from('user_gyms').select('*', { count: 'exact' }).eq('user_id', u.id), 'gym_id'),
      pages(() => api.from('gym_roles').select('*', { count: 'exact' }).eq('user_id', u.id), 'gym_id'),
      q(api.rpc('is_global_admin')),
    ]);
    if (epoch !== authEpoch || user?.id !== u.id) return;
    globalAdmin = adminFlag === true;
    profile = p;
    gyms = g;
    grades = gr.sort((a, b) => a.difficulty_order - b.difficulty_order);
    favorites = f;
    roles = r;
    gym =
      g.find((x) => x.id === prefs.getItem('sendit-active-' + u.id))?.id ||
      g.find((x) => x.id === f.find((y) => y.is_primary)?.gym_id)?.id ||
      g.find((x) => f.some((y) => y.gym_id === x.id))?.id ||
      '';
    const legal=await q(api.rpc('sendit_legal_status'));
    if(epoch!==authEpoch||user?.id!==u.id)return;
    if(!legal?.accepted){legalGate(legal?.version||legalVersion);return;}
    if (!profile.username || !gym) {
      onboard();
      return;
    }
    await load();
    if (epoch === authEpoch) {
      render();
      if(privateLeagueInvite && /^[0-9a-f]{32}$/.test(privateLeagueInvite))privateJoinUI(privateLeagueInvite);
      return true;
    }
  } catch (e) {
    if (epoch === authEpoch && e !== obsolete) {
      profile = null;
      root.innerHTML = `<div class="app"><h2>No se pudo cargar Sendit</h2><p>${esc(e.message)}</p>${btn('Reintentar', 'boot(user)')}${btn('Cerrar sesión', 'logout()')}</div>`;
    }
  }
}
function endLocalSession() {
  ++authEpoch;
  user = null;
  clearState();
  authMode = 'login';
}
async function logout() {
  if (signingOut) return;
  signingOut = true;
  endLocalSession();
  root.textContent = 'Cerrando sesión…';
  try {
    const r = await api.auth.signOut();
    if (r.error) throw r.error;
    if (!user) welcome('login');
  } catch {
    if (!user)
      root.innerHTML =
        '<main class="app">No se confirmó el cierre de sesión. Reintenta antes de dejar el dispositivo. ' +
        btn('Reintentar', 'logout()') +
        '</main>';
  } finally {
    signingOut = false;
  }
}
function go(t) {
  if (!profile || needsSync) return;
  tab = t;
  render();
  window.scrollTo(0, 0);
}
function switchGym(g) {
  const select = $('.header select');
  if (select) select.value = gym;
  const target = gyms.find((x) => x.id === g);
  if (!target || g === gym || busy || needsSync) return;
  const currentSession = activeSession();
  if (!currentSession || currentSession.gym_id === g) return commitGymSwitch(g);
  const from = gyms.find((x) => x.id === currentSession.gym_id)?.name || 'otro rocódromo';
  const sid = currentSession.id;
  show(`<h2>Entrenamiento en curso</h2><p>Estás entrenando en ${esc(from)}. ¿Quieres finalizar antes de cambiar a ${esc(target.name)}?</p>
    <p>Si lo dejas abierto, los pegues del nuevo rocódromo quedarán fuera de ese entrenamiento.</p>
    <label class="social-toggle"><span>Solo yo · no compartir al terminar</span><input id="switch-private" type="checkbox" class="check"></label><label>Nota (opcional)<textarea id="switch-note" maxlength="1000"></textarea></label><div class="stack"><button id="finish-switch" class="primary">Finalizar y cambiar</button>
    <button id="keep-switch">Cambiar y mantener abierto</button>${btn('Cancelar', 'closeModal()')}</div>`);
  const version = dialogVersion;
  const choose = (finish) => {
    if (!modal.open || version !== dialogVersion || busy) return;
    if (sid !== activeSession()?.id) {
      closeModal();
      toast('El entrenamiento ha cambiado. Selecciona de nuevo el rocódromo.');
      return;
    }
    const privateSession = !!$('#switch-private')?.checked, note = $('#switch-note')?.value || '';
    closeModal();
    commitGymSwitch(g, finish ? sid : null, privateSession, note);
  };
  $('#finish-switch').onclick = () => choose(true);
  $('#keep-switch').onclick = () => choose(false);
}
function commitGymSwitch(g, sid = null, privateSession = false, note = '') {
  return run(async () => {
    let summary;
    if (sid) {
      try {
        summary = await q(api.rpc('sendit_social_finish', { target_session: sid, private_session: privateSession, session_note: note }));
        if (!summary) throw Error('Cierre sin confirmar');
      } catch (e) {
        if (e === obsolete) throw e;
        // La respuesta se puede haber perdido. Consultar sin volver a enviar.
        try {
          await load();
          render();
        } catch (readError) {
          if (readError === obsolete) throw readError;
          return switchNeedsSync('No se pudo confirmar el cierre. Revisa el historial antes de continuar.');
        }
        toast('No se confirmó el cierre. Revisa el historial. No se ha cambiado de rocódromo.');
        return;
      }
    }
    try {
      await load(g);
    } catch (e) {
      if (e === obsolete || !sid) throw e;
      // El cierre ya se confirmó. Evitar que la vista anterior ofrezca terminar otra vez.
      const prior = sessions.find((x) => x.id === sid);
      if (prior) prior.ended_at = summary.ended_at || new Date().toISOString();
      return switchNeedsSync(
        'Entrenamiento finalizado. No se pudo cargar el nuevo rocódromo. El resumen está en tu historial.',
      );
    }
    noticePollUser = null;
    lastPoll = 0;
    filter = styleFilter = sendFilter = '';
    age = 'Actuales';
    prefs.setItem('sendit-active-' + user.id, g);
    closeModal();
    render();
    if (summary) showSummary(summary);
  });
}
function switchNeedsSync(message) {
  needsSync = true;
  closeModal();
  root.innerHTML = `<main class="app"><h2>Cambio interrumpido</h2><p>${esc(message)}</p>${btn('Actualizar datos', 'retryRead()', 'primary')}${btn('Cerrar sesión', 'logout()')}</main>`;
}
// La operación de escritura ya ha terminado. Nunca repetirla para reintentar la lectura.
async function refresh() {
  try {
    await load();
    render();
  } catch (e) {
    if (e === obsolete) throw e;
    needsSync = true;
    closeModal();
    root.innerHTML =
      '<main class="app"><h2>Cambios guardados</h2><p>No se pudo actualizar la vista. No repitas el envío.</p>' +
      btn('Actualizar datos', 'retryRead()', 'primary') +
      btn('Cerrar sesión', 'logout()') +
      '</main>';
    throw obsolete;
  }
}
async function recordAttempt(args) {
  const input = { ...args, request_id: crypto.randomUUID() };
  try {
    const check = checkpoint();
    try {
      await q(api.rpc('record_attempt_once', input));
    } catch (e) {
      check();
      if (e.status !== 0) throw e;
      // Un solo reenvío ante transporte fallido. El recibo de 031 conserva la misma intención.
      await q(api.rpc('record_attempt_once', input));
    }
  } catch (e) {
    if (e === obsolete || (e.status >= 400 && e.status < 500)) throw e;
    // Ante un resultado incierto, consultar el historial antes de permitir otro intento.
    needsSync = true;
    closeModal();
    root.innerHTML =
      '<main class="app"><h2>Envío sin confirmar</h2><p>Comprueba el historial antes de repetir el pegue.</p>' +
      btn('Actualizar datos', 'retryRead()', 'primary') +
      btn('Cerrar sesión', 'logout()') +
      '</main>';
    throw obsolete;
  }
}
async function retryRead() {
  if (busy || !needsSync) return;
  const check = checkpoint();
  needsSync = false;
  await run(async () => {
    try {
      await load();
      check();
      render();
    } catch (e) {
      if (e === obsolete) return;
      needsSync = true;
      toast('Sigue sin ser posible actualizar los datos. No repitas el envío.');
    }
  });
}
