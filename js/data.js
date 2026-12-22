'use strict';
let metadataMissing = 0;
let notesReady = false,
  awardsReady = false,
  photoUntil = 0,
  photoJob = null;
const madridFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const madridDay = (x) => madridFormat.format(new Date(x));
const available = (b) => !!b && !b.deleted_at && !b.merged_into;
const liveBlock = (b) => available(b) && ['active', 'pending'].includes(b.status);
const byTime = (a, b) =>
  Date.parse(a.attempted_at) - Date.parse(b.attempted_at) ||
  (a.attempted_at.match(/[.](\d+)/)?.[1] || '')
    .padEnd(6, '0')
    .localeCompare((b.attempted_at.match(/[.](\d+)/)?.[1] || '').padEnd(6, '0')) ||
  String(a.id).localeCompare(String(b.id));
let attemptSource = null,
  attemptIndex = new Map();
function resetIndexes() {
  metadataMissing = 0;
  attemptSource = null;
  attemptIndex.clear();
  photoUntil = 0;
  photoJob = null;
}
function own(b) {
  if (attemptSource !== attempts) {
    attemptSource = attempts;
    attemptIndex = new Map();
    for (const a of attempts) {
      if (!attemptIndex.has(a.block_id)) attemptIndex.set(a.block_id, []);
      attemptIndex.get(a.block_id).push(a);
    }
    for (const a of attemptIndex.values()) a.sort(byTime);
  }
  return attemptIndex.get(b.id) || [];
}
const sent = (b) => own(b).some((a) => a.successful);
// Cursor sobre una clave única dentro del filtro. No inferir el final de una página corta.
async function pages(factory, key = 'id') {
  const all = [],
    seen = new Set();
  let cursor;
  const check = checkpoint();
  for (;;) {
    check();
    let request = factory().order(key, { ascending: true }).limit(500);
    if (cursor !== undefined) request = request.gt(key, cursor);
    const response = await scoped(request);
    const rows = await q(response);
    if (!rows.length) return all;
    for (const row of rows) {
      const id = row[key];
      if (id == null || seen.has(id))
        throw Error('No se pudo completar la lista de ' + key + '. Actualiza los datos.');
      seen.add(id);
      all.push(row);
    }
    if (Number.isInteger(response.count) && rows.length >= response.count) return all;
    cursor = rows.at(-1)[key];
  }
}
async function pagedAttempts(uid) {
  const rows = await pages(() => api.from('attempts').select('*', { count: 'exact' }).eq('user_id', uid));
  return rows.sort((a, b) => byTime(b, a));
}
async function pool(items, n, work) {
  let next = 0;
  const out = [],
    check = checkpoint();
  await Promise.all(
    Array.from({ length: Math.min(items.length, n) }, async () => {
      while (next < items.length) {
        check();
        const i = next++;
        out[i] = await work(items[i]);
      }
    }),
  );
  return out;
}
function batches(values, size = 80) {
  const out = [];
  for (let i = 0; i < values.length; i += size) out.push(values.slice(i, i + size));
  return out;
}
async function loadMeta(at, bs) {
  const here = new Set(bs.map((b) => b.id));
  const missing = [...new Set(at.map((a) => a.block_id).filter((id) => !here.has(id)))];
  if (!missing.length) return [];
  return (
    await pool(batches(missing), 3, (ids) =>
      pages(() =>
        api
          .from('blocks')
          .select('id,gym_id,grade_id,status,deleted_at,merged_into,approved_at,styles', { count: 'exact' })
          .in('id', ids),
      ),
    )
  ).flat();
}
async function signedPhotos(bs) {
  const paths = [...new Set(bs.map((b) => b.photo_path).filter(Boolean))];
  const result = Object.create(null);
  await pool(batches(paths), 3, async (group) => {
    const urls = await q(api.storage.from('block-photos').createSignedUrls(group, 3600));
    for (const item of urls || []) if (item.signedUrl) result[item.path] = item.signedUrl;
  });
  return result;
}
async function photosForLoad(bs, target) {
  const reusable = target === gym && Date.now() < photoUntil - 60000;
  const existing = Object.create(null),
    missing = [];
  for (const b of bs) {
    const p = b.photo_path;
    if (!p) continue;
    if (reusable && Object.hasOwn(photos, p)) existing[p] = photos[p];
    else missing.push(b);
  }
  const fresh = await signedPhotos(missing);
  const expiry = Object.keys(existing).length ? photoUntil : Date.now() + 3300000;
  return { urls: Object.assign(existing, fresh), expiry };
}
async function renewPhotos() {
  if (!profile || document.hidden || photoJob || Date.now() < photoUntil) return;
  const token = (photoJob = {}),
    version = dataVersion;
  try {
    const result = await signedPhotos(blocks);
    if (version !== dataVersion) return;
    const old = photos;
    photos = result;
    photoUntil = Date.now() + 3300000;
    const lookup = new Map(Object.keys(old).map((k) => [old[k], result[k]]));
    for (const img of document.images) {
      const next = lookup.get(img.getAttribute('src'));
      if (next) img.src = next;
    }
  } catch (e) {
    if (version === dataVersion && e !== obsolete) {
      photoUntil = Date.now() + 60000;
      toast('No se pudieron renovar las fotos.');
    }
  } finally {
    if (token === photoJob) photoJob = null;
  }
}
async function load(target = gym) {
  const uid = user.id,
    check = checkpoint(),
    v = ++dataVersion,
    revision = readRevision;
  const [bs, at, pr, ss, seasons] = await Promise.all([
    pages(() => api.from('blocks').select('*', { count: 'exact' }).eq('gym_id', target)),
    pagedAttempts(uid),
    pages(() => api.from('projects').select('*', { count: 'exact' }).eq('user_id', uid), 'block_id'),
    pages(() => api.from('sessions').select('*', { count: 'exact' }).eq('user_id', uid)),
    q(
      api
        .from('seasons')
        .select('*')
        .eq('gym_id', target)
        .lte('starts_on', madridDay(Date.now()))
        .gte('ends_on', madridDay(Date.now()))
        .limit(2),
    ),
  ]);
  check();
  if (v !== dataVersion) throw obsolete;
  if (seasons.length > 1) throw Error('Hay temporadas solapadas en este centro.');
  bs.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  ss.sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  let active = seasons[0] || null;
  if (
    active &&
    (await q(api.from('season_closures').select('season_id').eq('season_id', active.id).limit(1))).length
  )
    active = null;
  check();
  const warnings = [];
  const optional = async (p, label, fallback) => {
    try {
      return await p;
    } catch (e) {
      if (e === obsolete) throw e;
      warnings.push(label);
      return fallback;
    }
  };
  const [entries, rep, meta, notes, pics, ach, reads] = await Promise.all([
    active ? q(api.from('league_entries').select('*').eq('season_id', active.id).eq('user_id', uid)) : [],
    globalAdmin || roles.some((r) => r.gym_id === target)
      ? pages(() => api.from('block_reports').select('*', { count: 'exact' }).eq('status', 'pending'))
      : [],
    loadMeta(at, bs),
    optional(
      pages(() => api.from('project_notes').select('*', { count: 'exact' }).eq('user_id', uid), 'block_id'),
      'notas',
      null,
    ),
    optional(photosForLoad(bs, target), 'fotos', null),
    optional(q(api.rpc('refresh_my_achievements')), 'logros', null),
    optional(readKeys(uid), 'avisos', null),
  ]);
  check();
  if (v !== dataVersion) throw obsolete;
  // Confirmación única, sin esperas entre la selección y sus datos.
  gym = target;
  blocks = bs;
  attempts = at;
  projects = pr;
  sessions = ss;
  season = active;
  entry = entries[0] || null;
  reports = rep;
  ranking = [];
  allBlockMeta = meta;
  const known = new Set([...meta, ...bs].map((b) => b.id));
  metadataMissing = at.filter((a) => !known.has(a.block_id)).length;
  notesReady = notes !== null;
  if (notesReady) privateNotes = notes;
  photos = pics?.urls || {};
  photoUntil = pics?.expiry || Date.now() + 60000;
  awardsReady = Array.isArray(ach?.earned);
  if (awardsReady) earnedKeys = ach.earned;
  if (reads && revision === readRevision) {
    notificationReads = reads;
    readsAt = Date.now();
  }
  if (warnings.length) toast('Sin actualizar: ' + warnings.join(', '));
  else if (ach?.new?.length) toast('Nuevos logros: ' + ach.new.length);
}
