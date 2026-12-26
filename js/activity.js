'use strict';
let calendarOffset = 0,
  metricHome = 'completed',
  homeScope = 'gym',
  allBlockMeta = [],
  privateNotes = [],
  summaryExport = null,
  sendFilter = '',
  styleFilter = '';
const dayShift = (d, n) => {
  let x = new Date(d + 'T12:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const monthLabel = (d) =>
  new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(d + 'T12:00:00Z'),
  );
const clockText = (s) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((x) => String(x).padStart(2, '0')).join(':');
const shortTime = (s) => `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min`;
function usableAttempts(g = homeScope === 'gym' ? gym : null) {
  const meta = new Map([...allBlockMeta, ...blocks].map((b) => [b.id, b]));
  return attempts.filter((a) => {
    const b = meta.get(a.block_id);
    return (!g || a.gym_id === g) && available(b) && b.status !== 'rejected';
  });
}
function statsIndex(g = homeScope === 'gym' ? gym : null) {
  const at = usableAttempts(g).map((a) => ({
    a,
    day: madridDay(a.attempted_at),
    flash: a.successful && own({ id: a.block_id })[0]?.id === a.id,
  }));
  const ss = sessions
    .filter((s) => s.ended_at && (!g || s.gym_id === g))
    .map((s) => ({ s, day: madridDay(s.started_at) }));
  const counts = new Map();
  for (const { day } of ss) counts.set(day, (counts.get(day) || 0) + 1);
  return { at, ss, counts };
}
function statsBetween(start, end, g = homeScope === 'gym' ? gym : null, index = statsIndex(g)) {
  const days = new Set(),
    done = [],
    records = [],
    ids = new Set();
  let flashes = 0,
    seconds = 0;
  for (const { day, a, flash } of index.at) {
    if (day < start || day >= end) continue;
    days.add(day);
    records.push(a);
    if (a.successful) {
      done.push(a);
      ids.add(a.block_id);
      if (flash) flashes++;
    }
  }
  for (const { day, s } of index.ss)
    if (day >= start && day < end) {
      days.add(day);
      seconds += Math.max(0, Math.floor((Date.parse(s.ended_at) - Date.parse(s.started_at)) / 1000));
    }
  return { attempts: records.length, completed: ids.size, flashes, seconds, days: days.size, done, records };
}
function sessionForAttempt() {
  const s = activeSession();
  if (!s || s.gym_id === gym) return s?.id || null;
  if (
    !confirm(
      'El entrenamiento está abierto en otro rocódromo. ¿Registrar este pegue fuera del entrenamiento?',
    )
  )
    throw obsolete;
  return null;
}
function requireLive(id) {
  if (!liveBlock(blocks.find((b) => b.id === id && b.gym_id === gym)))
    throw Error('El bloque ya no está disponible.');
}
function saveNote(id) {
  if (!notesReady || modal.dataset.block !== String(id)) return;
  const note = $('#project-note').value;
  const prior = privateNotes.find((x) => x.block_id === id);
  run(async () => {
    const changes = { note };
    const key = { user_id: user.id, block_id: id };
    let op;
    if (prior) {
      op = api.from('project_notes').update(changes).eq('user_id', user.id).eq('block_id', id);
      op = prior.updated_at ? op.eq('updated_at', prior.updated_at) : op.is('updated_at', null);
    } else op = api.from('project_notes').insert({ ...key, ...changes });
    const saved = await q(op.select('*').maybeSingle());
    if (!saved) throw Error('La nota ha cambiado. Conserva tu texto y actualiza antes de guardar.');
    privateNotes = privateNotes.filter((n) => n.block_id !== id).concat({ ...key, ...saved });
    toast('Nota guardada');
  });
}

function statCards(s) {
  return `<div class="weekly-grid">${[
    [s.completed, 'Encadenados', '✓'],
    [s.attempts, 'Pegues', '△'],
    [s.flashes, 'Flashes', 'ϟ'],
    [shortTime(s.seconds), 'Tiempo escalando', '◷'],
  ]
    .map(
      ([n, l, i]) =>
        `<div class="metric-card"><span class="metric-icon">${i}</span><div><strong>${n}</strong><small>${l}</small></div></div>`,
    )
    .join('')}</div>`;
}
function calendarHTML(index = statsIndex()) {
  let now = madridDay(Date.now()),
    d = new Date(now.slice(0, 7) + '-01T12:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + calendarOffset);
  let start = d.toISOString().slice(0, 10),
    offset = (d.getUTCDay() + 6) % 7;
  let next = new Date(d);
  next.setUTCMonth(next.getUTCMonth() + 1);
  let count = Math.round((next - d) / 86400000);
  return `<section class="panel calendar"><div class="row"><h3 class="grow">Calendario de entrenamientos</h3>${'<button aria-label="Mes anterior" onclick="moveCalendar(-1)">‹</button>'}${'<button aria-label="Mes siguiente" onclick="moveCalendar(1)">›</button>'}</div><p class="muted">${esc(monthLabel(start))}</p><div class="cal-grid">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((x) => `<small>${x}</small>`).join('')}${Array.from({ length: offset }, () => '<span></span>').join('')}${Array.from(
    { length: count },
    (_, i) => {
      let day = dayShift(start, i),
        n = index.counts.get(day) || 0;
      return `<button class="${n ? 'trained' : ''} ${day === now ? 'today' : ''}" onclick="dayHistory('${day}')" aria-label="${day}: ${n} entrenamientos">${i + 1}${n ? '<i></i>' : ''}</button>`;
    },
  ).join('')}</div><small>● Días con entrenamiento terminado</small></section>`;
}
function moveCalendar(n) {
  calendarOffset += n;
  render();
}
function dayHistory(d) {
  let ss = sessions.filter(
    (s) => s.ended_at && madridDay(s.started_at) === d && (homeScope !== 'gym' || s.gym_id === gym),
  );
  show(
    `<h2>${esc(d)}</h2>${ss.map((s) => `<div class="panel row"><span class="grow">${esc(gyms.find((g) => g.id === s.gym_id)?.name || 'Rocódromo')}<br><small>${shortTime((Date.parse(s.ended_at) - Date.parse(s.started_at)) / 1000)}</small></span>${btn('Resumen', `historySummary('${tokenId(s.id)}')`)}</div>`).join('') || '<p>No hay entrenamientos terminados este día.</p>'}${btn('Cerrar', 'closeModal()')}`,
  );
}
function monthlyHTML(index = statsIndex()) {
  let d = new Date(madridDay(Date.now()).slice(0, 7) + '-01T12:00:00Z'),
    rows = [];
  for (let i = 5; i >= 0; i--) {
    let a = new Date(d);
    a.setUTCMonth(a.getUTCMonth() - i);
    let b = new Date(a);
    b.setUTCMonth(b.getUTCMonth() + 1);
    let s = statsBetween(a.toISOString().slice(0, 10), b.toISOString().slice(0, 10), undefined, index);
    rows.push({
      label: a.toLocaleDateString('es-ES', { month: 'short', timeZone: 'UTC' }),
      v: metricHome === 'seconds' ? Math.round(s.seconds / 360) / 10 : s[metricHome],
    });
  }
  let max = Math.max(1, ...rows.map((r) => r.v));
  return `<section class="panel"><h3>Progreso mensual</h3><select aria-label="Métrica" onchange="metricHome=this.value;render()">${[
    ['completed', 'Encadenados'],
    ['attempts', 'Pegues'],
    ['flashes', 'Flashes'],
    ['seconds', 'Horas'],
    ['days', 'Días de escalada'],
  ]
    .map(([v, l]) => `<option value="${v}" ${v === metricHome ? 'selected' : ''}>${l}</option>`)
    .join(
      '',
    )}</select><div class="month-bars">${rows.map((r, i) => `<div><strong>${r.v}</strong><div class="bar-track"><i style="height:${(r.v / max) * 100}%;background:${i === 5 ? 'var(--yellow)' : '#467d80'}"></i></div><small>${esc(r.label)}</small></div>`).join('')}</div><small>Últimos seis meses · mes actual en curso</small></section>`;
}
function home() {
  let today = madridDay(Date.now()),
    weekday = (new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7,
    start = dayShift(today, -weekday),
    end = dayShift(start, 7),
    index = statsIndex(),
    s = statsBetween(start, end, undefined, index),
    active = activeSession();
  let last = blocks.filter(liveBlock).slice(0, 6),
    ps = blocks.filter(
      (b) =>
        available(b) &&
        projects.some((p) => p.block_id === b.id) &&
        !sent(b) &&
        ['active', 'pending'].includes(b.status),
    );
  let meta = new Map([...allBlockMeta, ...blocks].map((b) => [b.id, b]));
  let byColor = grades
    .filter((g) => g.gym_id === gym)
    .map((g) => ({
      g,
      n: new Set(s.done.filter((a) => meta.get(a.block_id)?.grade_id === g.id).map((a) => a.block_id)).size,
    }));
  return `<section class="training-hero"><div class="training-content"><small>TU ENTRENAMIENTO</small><h2>${active ? 'Escalada en curso' : '¿A por el siguiente bloque?'}</h2><div class="hero-clock" id="home-clock">${active ? clockText(Math.max(0, Math.floor((Date.now() - Date.parse(active.started_at)) / 1000))) : '00:00:00'}</div>${active ? btn('Terminar escalada', 'endSession()', 'primary big-action') : btn('▶ Empezar a escalar', 'startSession()', 'primary big-action')}<small>${active ? esc(gyms.find((g) => g.id === active.gym_id)?.name || 'Rocódromo') : 'Registra tus pegues, encadenados, flashes y tiempo escalando.'}</small>${active ? btn('Ver bloques', "go('Bloques')") : ''}</div></section><div class="row section-head"><div class="grow"><h2>Tu semana</h2><small>${date(start + 'T12:00:00Z')} – ${date(dayShift(end, -1) + 'T12:00:00Z')}</small></div><select aria-label="Ámbito de estadísticas" onchange="homeScope=this.value;render()"><option value="gym" ${homeScope === 'gym' ? 'selected' : ''}>Este rocódromo</option><option value="all" ${homeScope === 'all' ? 'selected' : ''}>Todos los rocódromos</option></select></div>${statCards(s)}<div class="row section-head"><h2 class="grow">Últimos bloques añadidos</h2>${btn('Ver todos', "age='Actuales';go('Bloques')")}</div><div class="grid recent-grid">${last.map(tile).join('') || '<p class="muted">Todavía no hay bloques.</p>'}</div><div class="row section-head"><h2 class="grow">Mis proyectos</h2>${btn('Ver todos', "age='Mis proyectos';go('Bloques')")}</div><div class="project-strip">${
    ps
      .slice(0, 4)
      .map(
        (b) =>
          `<div class="panel row"><span class="grow">${dot(b.grade_id)}#${esc(b.block_number)} · ${own(b).length} pegues</span>${btn('Abrir', `detail('${tokenId(b.id)}')`)}${btn('+1', `quickAttempt('${tokenId(b.id)}')`)}</div>`,
      )
      .join('') || '<p class="muted">Marca un bloque como proyecto para seguirlo aquí.</p>'
  }</div><div class="dashboard-grid">${calendarHTML(index)}${monthlyHTML(index)}</div><section class="panel"><h3>Tu evolución esta semana</h3><p>${s.days} días de escalada · ${s.completed ? Math.round((s.flashes / s.completed) * 100) : 0}% de flashes sobre bloques completados</p>${homeScope === 'gym' ? byColor.map(({ g, n }) => `<div class="row color-progress"><span>${dot(g.id)}${esc(g.name)}</span><div class="grow"><i style="width:${(100 * n) / Math.max(1, ...byColor.map((x) => x.n))}%;background:${colorHex(g.hex_color)}"></i></div><strong>${n}</strong></div>`).join('') : '<small>Selecciona un rocódromo para comparar colores.</small>'}</section>`;
}
function render() {
  if (!profile || needsSync) return;
  root.innerHTML = `<main class="app"><header class="header">${logo}<select aria-label="Rocódromo activo" onchange="switchGym(this.value)">${[
    ...gyms,
  ]
    .sort(
      (a, b) =>
        Number(favorites.some((f) => f.gym_id === b.id)) - Number(favorites.some((f) => f.gym_id === a.id)),
    )
    .map((g) => `<option value="${tokenId(g.id)}" ${g.id === gym ? 'selected' : ''}>${esc(g.name)}</option>`)
    .join(
      '',
    )}</select></header>${activeSession() && (beta || tab !== 'Inicio') ? `<div class="panel session-bar ${beta ? 'row' : ''}"><div class="session-info"><small>ENTRENAMIENTO EN CURSO · ${esc(gyms.find((x) => x.id === activeSession().gym_id)?.name)}</small><span id="clock"></span></div>${btn('Terminar', 'endSession()')}<small class="session-counts"></small></div>` : ''}<div id="view">${({ Inicio: home, Bloques: catalog, Liga: () => leagueNav()+league(), Comunidad: communitySocial, Perfil: profileView, Admin: adminView }[tab] || home)()}</div></main><nav>${[
    ['Inicio', '⌂'],
    ['Bloques', '▦'],
    ['Liga', '♜'],
    ['Comunidad', '♧'],
    ['Perfil', '◉'],
  ]
    .map(
      ([t, i]) =>
        `<button class="${tab === t ? 'active' : ''}" onclick="go('${t}')"><span>${i}</span>${t === 'Comunidad' ? 'Social' : t}</button>`,
    )
    .join('')}</nav>`;
  if (metadataMissing && ['Inicio', 'Perfil'].includes(tab))
    $('#view').insertAdjacentHTML(
      'afterbegin',
      '<p class="panel" role="status">Historial parcial. Hay ' +
        metadataMissing +
        ' pegues sin ficha de bloque disponible.</p>',
    );
  if (tab === 'Liga') loadRanking();
  if (tab === 'Perfil') { loadProfileExtras(); socialLoadFeatured(); privateMedals(); }
  if (tab === 'Comunidad') socialTab('feed');
  tick();
  let s = activeSession();
  if (s) {
    let a = attempts.filter((x) => x.session_id === s.id),
      n = new Set(a.filter((x) => x.successful).map((x) => x.block_id)).size;
    let bar = $('#clock')?.closest('.panel');
    if (bar) {
      bar.classList.add('session-bar');
      bar.querySelector('.session-counts').textContent = `${a.length} pegues · ${n} encadenados`;
    }
  }
  let h = $('.header');
  if (h)
    h.insertAdjacentHTML(
      'beforeend',
      `<button class="bell-button" aria-label="Notificaciones" onclick="notificationsUI()"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg></button>`,
    );
  if (!beta && tab === 'Inicio') $('#view')?.insertAdjacentHTML('afterbegin', installBanner());
  if (beta) return;
  drawNotificationBadge();
  if (noticePollUser !== user?.id) pollNotices();
}
function tile(b) {
  return `<button class="tile" onclick="detail('${tokenId(b.id)}')">${photos[b.photo_path] ? `<img loading="lazy" src="${esc(photos[b.photo_path])}" alt="Bloque ${esc(b.block_number)}">` : '<div class="photo"></div>'}<div>${dot(b.grade_id)}#${esc(b.block_number)} ${sent(b) ? '✓' : ''}<br><small>${b.status === 'pending' ? 'Pendiente · ' : ''}${own(b).length} pegues</small></div></button>`;
}
function catalog() {
  const styles = [...new Set(blocks.filter(available).flatMap((b) => b.styles || []))];
  if (!styles.includes(styleFilter)) styleFilter = '';
  let bs = blocks.filter(
    (b) =>
      available(b) &&
      (!styleFilter || b.styles?.includes(styleFilter)) &&
      (!sendFilter || sent(b) === (sendFilter === 'sent')) &&
      (age === 'Antiguos' ? b.status === 'archived' : ['active', 'pending'].includes(b.status)) &&
      (age !== 'Mis proyectos' || (projects.some((p) => p.block_id === b.id) && !sent(b))) &&
      (!filter || b.grade_id === filter),
  );
  return `<div class="row"><h2 class="grow">Bloques</h2>${age === 'Actuales' ? btn('+ Añadir bloque', 'addBlock()', 'primary') : ''}</div><div class="tabs">${['Actuales', 'Antiguos', 'Mis proyectos'].map((x) => btn(x, `age='${x}';render()`, age === x ? 'active' : '')).join('')}</div><div class="row"><select aria-label="Color" class="grow" onchange="filter=this.value;render()"><option value="">Todos los colores</option>${grades
    .filter((g) => g.gym_id === gym)
    .map(
      (g) => `<option value="${tokenId(g.id)}" ${filter === g.id ? 'selected' : ''}>${esc(g.name)}</option>`,
    )
    .join(
      '',
    )}</select>${btn(layout === 'grid' ? 'Lista' : 'Cuadrícula', "layout=layout==='grid'?'list':'grid';render()")}</div><div class="row"><select aria-label="Estado" onchange="sendFilter=this.value;render()"><option value="">Todos los estados</option><option value="sent" ${sendFilter === 'sent' ? 'selected' : ''}>Encadenados</option><option value="unsent" ${sendFilter === 'unsent' ? 'selected' : ''}>Sin encadenar</option></select><select aria-label="Estilo" onchange="styleFilter=this.value;render()"><option value="">Todos los estilos</option>${[...new Set(blocks.flatMap((b) => b.styles || []))].map((s) => `<option ${s === styleFilter ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div><div class="${layout}">${bs.map(tile).join('') || '<p class="muted">No hay bloques en esta selección.</p>'}</div>`;
}
function detail(id) {
  let b = blocks.find((b) => b.id === id);
  if (!b) return;
  let a = own(b),
    first = a.find((x) => x.successful),
    project = projects.some((p) => p.block_id === id),
    live = liveBlock(b);
  show(
    `<div class="row"><h2 class="grow">${dot(b.grade_id)}Bloque #${esc(b.block_number)}</h2>${btn('Cerrar', 'closeModal()')}</div>${photos[b.photo_path] ? `<img class="photo" alt="Bloque ${esc(b.block_number)}" src="${esc(photos[b.photo_path])}">` : ''}<p>${esc(grade(b.grade_id).name)} · ${esc(!available(b) ? 'Retirado' : b.status === 'rejected' ? 'Rechazado' : b.status === 'pending' ? 'Pendiente' : b.status === 'archived' ? 'Antiguo' : 'Activo')}</p><p>${esc((b.styles || []).join(' · '))}</p><div class="panel">${a.length} pegues · ${a.filter((x) => x.successful).length} encadenamientos ${first && a[0]?.id === first.id ? ' · Flash ⚡' : ''}</div>${live ? `<div class="row">${btn('+1 pegue', `logAttempt('${tokenId(id)}',false)`)}${btn(first ? 'Repetir' : 'Encadenado', `logAttempt('${tokenId(id)}',true)`, 'primary')}</div>${!first ? btn(project ? 'Quitar de proyectos' : 'Marcar proyecto', `toggleProject('${tokenId(id)}')`) : ''}${btn('Reportar bloque', `reportBlock('${tokenId(id)}')`)}` : ''}${a.length && Date.now() - Date.parse(a.at(-1).created_at) < 300000 && !sessions.some((s) => s.id === a.at(-1).session_id && s.ended_at) ? btn('Deshacer último pegue', `undo('${tokenId(id)}')`) : ''}`,
  );
  modal.dataset.block = id;
  if (b.status === 'pending')
    modal.insertAdjacentHTML(
      'beforeend',
      '<p class="muted">Pendiente de aprobación. Tus pegues se guardan; los puntos de liga se calculan cuando se apruebe.</p>',
    );
  modal.insertAdjacentHTML(
    'beforeend',
    `<div id="validation-area"></div>${manager() && available(b) && b.status !== 'rejected' ? btn('Gestionar bloque', `editBlockUI('${tokenId(id)}')`) : ''}`,
  );
  loadValidation(id);
  if (!notesReady) {
    modal.insertAdjacentHTML(
      'beforeend',
      '<p>Nota privada sin cargar. Actualiza los datos antes de editar.</p>' +
        btn('Reintentar lectura', `reloadDetail('${tokenId(id)}')`),
    );
    return;
  }
  let n = privateNotes.find((x) => x.block_id === id);
  modal.insertAdjacentHTML(
    'beforeend',
    `<section class="panel"><h3>Nota privada</h3><textarea aria-label="Nota privada" id="project-note" maxlength="2000" placeholder="Recuerda el movimiento, los pies…">${esc(n?.note || '')}</textarea>${btn('Guardar nota', `saveNote('${tokenId(id)}')`)}</section>`,
  );
}
function logAttempt(id, success) {
  run(async () => {
    requireLive(id);
    await recordAttempt({ target_block: id, is_successful: success, target_session: sessionForAttempt() });
    await refresh();
    closeModal();
    detail(id);
    toast(success ? '¡Encadenado!' : 'Pegue registrado');
    navigator.vibrate?.(30);
  });
}
function undo(id) {
  run(async () => {
    let a = own({ id }).at(-1);
    if (!a) return;
    await q(api.rpc('undo_attempt', { target_attempt: a.id }));
    await refresh();
    closeModal();
    detail(id);
  });
}
function toggleProject(id) {
  run(async () => {
    if (projects.some((p) => p.block_id === id))
      await q(api.from('projects').delete().eq('user_id', user.id).eq('block_id', id));
    else await q(api.from('projects').insert({ user_id: user.id, block_id: id }));
    await refresh();
    closeModal();
    detail(id);
  });
}
function startSession() {
  run(async () => {
    await q(api.rpc('start_training', { target_gym: gym }));
    await refresh();
  });
}
function endSession() {
  if (!activeSession()) return;
  socialFinishDialog();
}
function quickAttempt(id) {
  run(async () => {
    requireLive(id);
    await recordAttempt({ target_block: id, is_successful: false, target_session: sessionForAttempt() });
    await refresh();
    toast('Pegue registrado');
    navigator.vibrate?.(20);
  });
}
function tick() {
  let el = $('#clock'),
    s = activeSession();
  if (el && s) {
    let sec = Math.max(0, Math.floor((Date.now() - Date.parse(s.started_at)) / 1000));
    el.textContent = `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  }
  const clock = $('#home-clock');
  if (s && clock)
    clock.textContent = clockText(Math.max(0, Math.floor((Date.now() - Date.parse(s.started_at)) / 1000)));
}
function addBlock() {
  show(
    `<h2>¿De qué color es?</h2><div class="stack">${grades
      .filter((g) => g.gym_id === gym)
      .map((g) => `<button onclick="reviewColor('${tokenId(g.id)}')">${dot(g.id)}${esc(g.name)}</button>`)
      .join('')}${btn('Cancelar', 'closeModal()')}</div>`,
  );
}
function reviewColor(id) {
  modal.innerHTML = `<h2>¿Ya existe este bloque?</h2><p class="muted">Revisa las propuestas y bloques activos del mismo color.</p><div class="grid">${
    blocks
      .filter((b) => b.grade_id === id && liveBlock(b))
      .map((b) => tile(b).replace('detail(', 'openExisting('))
      .join('') || '<p>No hay bloques de este color.</p>'
  }</div><div class="stack">${btn('Mi bloque no aparece aquí', `newBlock('${tokenId(id)}')`, 'primary')}${btn('Cancelar', 'closeModal()')}</div>`;
}
function openExisting(id) {
  closeModal();
  detail(id);
}
function newBlock(id) {
  modal.innerHTML = `<h2>Proponer bloque</h2><p>${dot(id)}${esc(grade(id).name)}</p><form id="newblock"><label>Fotografía obligatoria<input type="file" name="photo" accept="image/*" required></label><small>Fotografía solo el bloque. Evita personas reconocibles, datos personales o imágenes sin autorización.</small><p>Estilos (opcional)</p>${['Placa', 'Desplome', 'Techo', 'Coordinación', 'Regletas', 'Romos', 'Dinámico', 'Técnico'].map((s) => `<label style="display:block"><input class="check" type="checkbox" name="style" value="${s}"> ${s}</label>`).join('')}<button class="primary">Enviar propuesta</button></form>${btn('Cancelar', 'closeModal()')}`;
  form('#newblock', async (f) => {
    let blob = await compress(f.get('photo')),
      path = `${user.id}/${crypto.randomUUID()}.jpg`;
    await q(api.storage.from('block-photos').upload(path, blob, { contentType: 'image/jpeg' }));
    const newId = await q(
      api.rpc('propose_block', {
        target_gym: gym,
        target_grade: id,
        image_path: path,
        block_styles: f.getAll('style'),
      }),
    );
    closeModal();
    await refresh();
    toast('Propuesta enviada');
    if (newId && blocks.some(b => b.id === newId)) detail(newId);
  });
}
function reportBlock(id) {
  modal.innerHTML = `<h2>Reportar bloque</h2><form id="report"><select aria-label="Motivo" name="reason"><option value="removed">Retirado</option><option value="duplicate">Duplicado</option><option value="other">Foto con personas, datos personales o contenido inapropiado / Otro</option></select><textarea aria-label="Detalles" name="description" placeholder="Detalles"></textarea><button class="primary">Enviar aviso</button></form>${btn('Cancelar', 'closeModal()')}`;
  form('#report', async (f) => {
    await q(
      api.rpc('report_block', {
        target_block: id,
        report_reason: f.get('reason'),
        details: f.get('description'),
      }),
    );
    closeModal();
    toast('Aviso enviado');
  });
}
async function compress(file) {
  return scoped(decodePhoto(file));
}
async function decodePhoto(file) {
  if (!file?.size) throw Error('Selecciona una imagen válida');
  let im = null,
    url = URL.createObjectURL(file);
  try {
    try {
      im = await createImageBitmap(file);
    } catch {
      im = await new Promise((resolve, reject) => {
        let x = new Image();
        x.onload = () => resolve(x);
        x.onerror = () =>
          reject(
            Error('No se puede leer esta imagen. Exporta la foto como JPEG o PNG y vuelve a intentarlo.'),
          );
        x.src = url;
      });
    }
    let c = document.createElement('canvas'),
      s = Math.min(1, 1100 / Math.max(im.width, im.height));
    c.width = Math.max(1, Math.round(im.width * s));
    c.height = Math.max(1, Math.round(im.height * s));
    let ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(im, 0, 0, c.width, c.height);
    for (let quality of [0.84, 0.72, 0.58, 0.42]) {
      let b = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
      if (b && b.size < 950000) return b;
    }
    throw Error('Imagen demasiado grande');
  } finally {
    im?.close?.();
    URL.revokeObjectURL(url);
  }
}
async function loadValidation(id) {
  let b = blocks.find((b) => b.id === id);
  if (!liveBlock(b)) return;
  const version = dialogVersion;
  try {
    let [trusted, status] = await Promise.all([
      q(api.rpc('is_trusted_user', { target_gym: b.gym_id })),
      q(api.rpc('block_validation_status', { target_block: id })),
    ]);
    let el = $('#validation-area');
    if (!el || !modal.open || version !== dialogVersion || modal.dataset.block !== String(id)) return;
    let type = b.status === 'pending' ? 'approval' : 'removal',
      v = status.find((x) => x.validation_type === type);
    el.innerHTML = `<div class="panel"><small>${type === 'approval' ? 'Validación comunitaria' : 'Avisos de retirada'} · ${esc(v?.confirmations || 0)}/3 ${v?.disputes ? '· Revisión necesaria' : ''}</small>${trusted && !v?.my_vote && (type !== 'approval' || b.created_by !== user.id) ? `<div class="row">${btn(type === 'approval' ? 'Confirmar bloque' : 'Confirmar retirada', `voteBlock('${tokenId(id)}','${type}','confirm')`)}${btn('Hay un error', `voteBlock('${tokenId(id)}','${type}','dispute')`)}</div>` : ''}</div>`;
  } catch (e) {
    if (version === dialogVersion && modal.dataset.block === String(id) && e !== obsolete)
      toast('Validación no disponible');
  }
}
function voteBlock(id, type, decision) {
  if (!modal.open || modal.dataset.block !== String(id)) return;
  run(async () => {
    requireLive(id);
    let result = await q(
      api.rpc('validate_block', { target_block: id, vote_type: type, vote_decision: decision }),
    );
    closeModal();
    await refresh();
    detail(id);
    toast(
      result === 'needs_review'
        ? 'En revisión'
        : result === 'approved'
          ? 'Bloque aprobado'
          : result === 'archived'
            ? 'Bloque archivado'
            : 'Validación registrada',
    );
  });
}
function showSummary(s) {
  let t = s.duration_seconds || 0;
  let duration = [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60]
    .map((x) => String(x).padStart(2, '0'))
    .join(':');
  show(
    `<div class="row"><img src="logo.png" alt="Sendit" style="width:44px">${logo}</div><h2 style="text-align:center">¡Buen entreno!</h2><div class="hero" style="text-align:center"><small>TIEMPO TOTAL</small><div class="stat">${duration}</div></div><div class="grid" style="grid-template-columns:repeat(3,1fr)">${[
      [s.attempts, 'Pegues'],
      [s.completed, 'Encadenados'],
      [s.flashes, 'Flashes'],
    ]
      .map(
        ([n, l]) =>
          `<div class="panel" style="text-align:center;padding:8px"><div class="stat">${esc(n)}</div><small>${l}</small></div>`,
      )
      .join('')}</div><h3>Bloques encadenados</h3>${
      (s.colors || [])
        .filter((c) => c.completed > 0)
        .map(
          (c) =>
            `<div class="row" style="margin:12px 0"><span style="width:90px">${esc(c.grade_name)}</span><div class="grow" style="background:var(--panel);border-radius:8px;height:9px"><div style="height:9px;border-radius:8px;background:${colorHex(c.hex_color)};width:${(100 * c.completed) / Math.max(1, ...s.colors.map((x) => x.completed))}%"></div></div><strong>${esc(c.completed)}</strong><small>⚡ ${esc(c.flashes)}</small></div>`,
        )
        .join('') || '<p class="muted">Sin encadenamientos</p>'
    }<div class="stack">${btn('Guardar y cerrar', 'closeModal()', 'primary')}</div>`,
  );
  summaryExport = s;
  modal.insertAdjacentHTML(
    'beforeend',
    `<div class="panel"><h3>Compartir entrenamiento</h3><select aria-label="Aspecto del PNG" id="export-mode"><option value="transparent">Sticker transparente · texto blanco</option><option value="black">Fondo negro</option><option value="darktext">Sticker transparente · texto oscuro</option></select>${btn('Vista previa PNG', 'previewPNG()', 'primary')}</div>`,
  );
}
function historyUI() {
  show(
    `<h2>Mis entrenamientos</h2>${
      sessions
        .filter((s) => s.ended_at)
        .map(
          (s) =>
            `<div class="panel row"><span class="grow">${date(s.started_at)} · ${esc(gyms.find((g) => g.id === s.gym_id)?.name || 'Rocódromo')}</span>${btn('Resumen', `historySummary('${tokenId(s.id)}')`)}</div>`,
        )
        .join('') || '<p>Aún no hay entrenamientos terminados.</p>'
    }${btn('Cerrar', 'closeModal()')}`,
  );
}
function historySummary(id) {
  run(async () => {
    let s = await q(api.rpc('get_training_summary', { target_session: id }));
    closeModal();
    showSummary(s);
  });
}
async function makePNG(s, mode) {
  let c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1920;
  let x = c.getContext('2d'),
    fg = mode === 'darktext' ? '#17292b' : '#fff';
  if (mode === 'black') {
    x.fillStyle = '#000';
    x.fillRect(0, 0, 1080, 1920);
  }
  let im = new Image();
  im.src = 'logo.png';
  await new Promise((r, j) => {
    if (im.complete && im.naturalWidth) r();
    else {
      im.onload = r;
      im.onerror = j;
    }
  });
  x.drawImage(im, 130, 570, 205, 200);
  function text(t, a, b, size, italic = false, align = 'center', color = fg) {
    x.fillStyle = color;
    x.textAlign = align;
    x.font = `${italic ? 'italic ' : ''}900 ${size}px Arial, sans-serif`;
    x.fillText(String(t), a, b);
  }
  function line(a, b, c, d) {
    x.strokeStyle = fg;
    x.lineWidth = 4;
    x.beginPath();
    x.moveTo(a, b);
    x.lineTo(c, d);
    x.stroke();
  }
  line(360, 610, 360, 760);
  let t = Number(s.duration_seconds) || 0;
  let duration = `${Math.floor(t / 3600)}h ${Math.floor(t / 60) % 60}min`;
  let size = 104;
  while (size > 40) {
    x.font = `italic 900 ${size}px Arial`;
    if (x.measureText(duration).width <= 560) break;
    size -= 2;
  }
  text(duration, 395, 710, size, true, 'left');
  text('E N T R E N A M I E N T O', 395, 755, 31, false, 'left');
  let columns = [
    [220, s.attempts, 'Pegues', '△'],
    [540, s.completed, 'Bloques', '✓'],
    [850, s.flashes, 'Flashes', 'ϟ'],
  ];
  columns.forEach(([a, n, l, i]) => {
    text(`${i} ${n}`, a, 880, 82, true);
    text(l, a, 936, 38);
    if (l === 'Bloques') text('completados', a, 978, 34);
  });
  line(370, 815, 370, 970);
  line(700, 815, 700, 970);
  let colors = (s.colors || []).filter((g) => Number(g.completed) > 0);
  let rows = Math.max(1, Math.ceil(colors.length / 4));
  let gapY = Math.min(95, Math.floor(690 / Math.max(1, rows - 1)));
  colors.forEach((g, i) => {
    let row = Math.floor(i / 4),
      count = Math.min(4, colors.length - row * 4),
      w = 820 / count,
      a = 130 + (i % 4) * w,
      b = 1060 + row * gapY;
    x.fillStyle = g.hex_color || '#999';
    x.beginPath();
    x.arc(a + 32, b, 30, 0, Math.PI * 2);
    x.fill();
    let number = String(g.completed),
      flashes = Number(g.flashes) || 0,
      label = flashes <= 3 ? '⚡'.repeat(flashes) : `⚡${flashes}`,
      ns = 61,
      fs = 25,
      gap = 5;
    function metrics() {
      x.font = `italic 900 ${ns}px Arial, sans-serif`;
      let m = x.measureText(number),
        nw = Math.max(m.width, m.actualBoundingBoxRight || 0);
      x.font = `italic 900 ${fs}px Arial, sans-serif`;
      let fw = flashes ? x.measureText(label).width : 0;
      return [nw, fw];
    }
    let [nw, fw] = metrics();
    while (72 + nw + (flashes ? gap + fw : 0) > w - 10 && ns > 24) {
      ns -= 2;
      fs = Math.max(14, Math.round((ns * 25) / 61));
      [nw, fw] = metrics();
    }
    text(number, a + 72, b + 20, ns, true, 'left');
    if (flashes) {
      text(label, a + 72 + nw + gap, b + 20 - ns * 0.65, fs, true, 'left', '#F2C230');
    }
  });
  let y = 1108 + (rows - 1) * gapY;
  line(130, y, 950, y);
  text('sendit', 530, y + 70, 61, true);
  text('.', 635, y + 70, 61, true, 'center', '#F2C230');
  return new Promise((r, j) =>
    c.toBlob((b) => (b ? r(b) : j(Error('No se pudo crear el PNG'))), 'image/png'),
  );
}
let previewURL = '',
  currentExportFile = null;
function canSharePNG() {
  try {
    return !!(currentExportFile && navigator.share && navigator.canShare?.({ files: [currentExportFile] }));
  } catch {
    return false;
  }
}
function previewPNG() {
  run(async () => {
    let mode = $('#export-mode').value,
      version = dialogVersion,
      b = await scoped(makePNG(summaryExport, mode));
    if (!modal.open || version !== dialogVersion) return;
    if (previewURL) URL.revokeObjectURL(previewURL);
    previewURL = URL.createObjectURL(b);
    currentExportFile = new File([b], 'sendit-entrenamiento.png', { type: 'image/png' });
    let available = canSharePNG();
    show(
      `<h2>Tu resumen PNG</h2><img class="png-preview" src="${previewURL}" alt="Resumen de entrenamiento"><div class="stack">${btn('Compartir o guardar imagen', 'sharePNG()', 'primary')}<p class="muted">${available ? 'En iPhone, elige «Guardar imagen» en el menú de compartir para añadirla a Fotos. Después puedes usarla en Instagram.' : 'Si tu navegador no admite compartir imágenes, el botón abrirá la imagen en iPhone o descargará el PNG en otros dispositivos.'}</p>${beta ? btn('Descargar PNG', 'downloadPNG()') : ''}${btn('Volver', 'showSummary(summaryExport)')}</div>`,
    );
  });
}
function downloadPNG() {
  if (!previewURL) return;
  let a = document.createElement('a');
  a.href = previewURL;
  a.download = 'sendit-entrenamiento.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
function fallbackExportPNG() {
  if (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  ) {
    show(
      `<h2>Guardar imagen</h2><p>Mantén pulsada la imagen y elige «Guardar imagen» si está disponible.</p><img class="png-preview" src="${previewURL}" alt="Resumen de entrenamiento">${btn('Descargar PNG', 'downloadPNG()')}${btn('Volver', 'showSummary(summaryExport)')}`,
    );
  } else downloadPNG();
}
async function sharePNG() {
  if (!previewURL) return;
  if (!canSharePNG()) {
    fallbackExportPNG();
    return;
  }
  try {
    await navigator.share({ files: [currentExportFile] });
  } catch (e) {
    if (e.name !== 'AbortError') fallbackExportPNG();
  }
}

function reloadDetail(id) {
  const version = dialogVersion;
  run(async () => {
    await load();
    render();
    if (version === dialogVersion && modal.open) detail(id);
  });
}
