'use strict';
function community() {
  return `<h2>Comunidad</h2><div class="panel"><form id="search" onsubmit="event.preventDefault();searchUsers()"><label>Buscar por nombre o usuario<input id="searchtext" minlength="2" required></label><button class="primary">Buscar</button></form><div id="results"></div></div>${btn('Solicitudes y seguidos', 'followList()')}`;
}
function searchUsers() {
  run(async () => {
    const output = $('#results');
    const [r, connections] = await Promise.all([
      q(api.rpc('search_users', { search_text: $('#searchtext').value })),
      pages(
        () => api.from('follows').select('followed_id,status', { count: 'exact' }).eq('follower_id', user.id),
        'followed_id',
      ),
    ]);
    if (output !== $('#results')) return;
    const states = new Map(connections.map((x) => [x.followed_id, x.status]));
    if (tab !== 'Comunidad' || !$('#results')) return;
    $('#results').innerHTML =
      r
        .map(
          (p) =>
            `<div class="row panel"><span class="grow">${esc(p.username)}<br><small>@${esc(p.username)}</small></span><span data-follow="${tokenId(p.id)}">${p.id === user.id ? 'Tú' : states.get(p.id) === 'accepted' ? 'Siguiendo' : states.get(p.id) === 'pending' ? 'Pendiente' : btn('Seguir', `follow('${tokenId(p.id)}')`)}</span></div>`,
        )
        .join('') || '<p>Sin resultados.</p>';
  });
}
function follow(id) {
  run(async () => {
    await q(api.rpc('request_follow', { target_id: id }));
    const control = document.querySelector('[data-follow="' + tokenId(id) + '"]');
    if (control) control.textContent = 'Solicitud enviada';
    toast('Solicitud enviada');
    try {
      const rows = await q(
        api.from('follows').select('status').eq('follower_id', user.id).eq('followed_id', id),
      );
      if (control?.isConnected && rows.length)
        control.textContent = rows[0].status === 'accepted' ? 'Siguiendo' : 'Pendiente';
    } catch (e) {
      if (e === obsolete) throw e;
    }
  });
}
async function connectionNames() {
  try {
    let rows = await pages(() => api.rpc('my_connection_names', {}, { count: 'exact' }), 'user_id');
    return new Map(rows.map((r) => [r.user_id, r.username]));
  } catch (e) {
    if (e === obsolete) throw e;
    console.warn('Nombres de conexiones:', e.message);
    return new Map();
  }
}
function followList() {
  run(async () => {
    let [r, names] = await Promise.all([
      Promise.all([
        pages(
          () => api.from('follows').select('*', { count: 'exact' }).eq('follower_id', user.id),
          'followed_id',
        ),
        pages(
          () => api.from('follows').select('*', { count: 'exact' }).eq('followed_id', user.id),
          'follower_id',
        ),
      ]).then((x) => x.flat()),
      beta ? new Map() : connectionNames(),
    ]);
    show(
      `<h2>Conexiones</h2>${
        r
          .map((x) => {
            let outgoing = x.follower_id === user.id,
              id = outgoing ? x.followed_id : x.follower_id,
              name = names.get(id);
            return `<div class="panel"><strong>${esc(name ? '@' + name : beta ? id.slice(0, 8) : 'Usuario de Sendit')}</strong><p><small>${outgoing ? 'Siguiendo' : 'Seguidor'} · ${x.status === 'pending' ? 'Pendiente' : x.status === 'accepted' ? 'Aceptado' : 'Sin confirmar'}</small></p>${!outgoing && x.status === 'pending' ? btn('Aceptar solicitud', `accept('${tokenId(id)}')`, 'primary') : ''}${btn('Ver perfil', `socialOpenProfile('${tokenId(id)}')`)}${btn('Eliminar', `unfollow('${tokenId(x.follower_id)}','${tokenId(x.followed_id)}')`)}</div>`;
          })
          .join('') || '<p>No hay conexiones.</p>'
      }${btn('Cerrar', 'closeModal()')}`,
    );
  });
}
function showFollowerNotice(id) {
  run(async () => {
    let [rows, names] = await Promise.all([
      q(api.from('follows').select('*').eq('followed_id', user.id).eq('follower_id', id)),
      connectionNames(),
    ]);
    let x = rows[0],
      name = names.get(id);
    show(
      `<h2>${x?.status === 'pending' ? 'Solicitud de seguimiento' : 'Nuevo seguidor'}</h2><div class="panel"><strong>${esc(name ? '@' + name : 'Usuario de Sendit')}</strong><p>${!x ? 'La conexión ya no está disponible.' : x.status === 'pending' ? 'Quiere seguirte.' : 'Te sigue.'}</p>${x?.status === 'pending' ? btn('Aceptar solicitud', `accept('${tokenId(id)}')`, 'primary') : ''}${x ? btn(x.status === 'pending' ? 'Rechazar solicitud' : 'Eliminar seguidor', `unfollow('${tokenId(id)}','${tokenId(user.id)}')`) : ''}</div>${btn('Todas las conexiones', 'followList()')}${btn('Cerrar', 'closeModal()')}`,
    );
  });
}
function accept(id) {
  run(async () => {
    await q(api.rpc('accept_follow', { requester_id: id }));
    closeModal();
    pollNotices(true);
    toast('Solicitud aceptada');
  });
}
function unfollow(a, b) {
  run(async () => {
    const removed = await q(
      api.from('follows').delete().eq('follower_id', a).eq('followed_id', b).select('follower_id'),
    );
    closeModal();
    pollNotices(true);
    if ($('#results')) $('#results').replaceChildren();
    toast(removed?.length ? 'Conexión eliminada' : 'La conexión ya no está disponible o no se pudo eliminar');
  });
}
function drawNotificationBadge() {
  if (beta) return;
  let b = $('.bell-button');
  if (!b) return;
  let n = notificationItems.filter((x) => !notificationReads.includes(x.k)).length;
  let badge = b.querySelector('.bell-count');
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'bell-count';
    b.append(badge);
  }
  badge.hidden = !n;
  badge.textContent = n > 99 ? '99+' : String(n);
  b.setAttribute('aria-label', `Notificaciones: ${n} sin leer`);
}
let readsAt = 0,
  displayedNotices = [],
  pollJob = null,
  noticePollUser = null,
  noticePollSeen = new Set(),
  lastPoll = 0,
  readRevision = 0;
async function readKeys(uid) {
  return (
    await pages(
      () => api.from('notification_reads').select('notification_key', { count: 'exact' }).eq('user_id', uid),
      'notification_key',
    )
  ).map((r) => r.notification_key);
}
async function collectNotifications() {
  const uid = user.id,
    items = [],
    check = checkpoint(),
    failed = [];
  const category = async (name, fn) => {
    try {
      return await fn();
    } catch (e) {
      if (e === obsolete) throw e;
      failed.push(name);
      return [];
    }
  };
  const centers = [...new Set([gym, ...favorites.map((x) => x.gym_id)])];
  const [f, ownBlocks, recent, medals, replies] = await Promise.all([
    category('conexiones', () =>
      pages(
        () =>
          api
            .from('follows')
            .select('*', { count: 'exact' })
            .eq('followed_id', uid)
            .in('status', beta ? ['pending'] : ['pending', 'accepted']),
        'follower_id',
      ),
    ),
    category('propuestas', () =>
      pages(() =>
        api
          .from('blocks')
          .select('id,block_number,status,approved_at,created_at', { count: 'exact' })
          .eq('created_by', uid),
      ),
    ),
    category('bloques', () =>
      pages(() =>
        api
          .from('blocks')
          .select('id,block_number,gym_id,created_at', { count: 'exact' })
          .eq('status', 'active')
          .in('gym_id', centers)
          .gte('created_at', new Date(Date.now() - 7 * 86400000).toISOString()),
      ),
    ),
    category('medallas', () =>
      pages(() => api.from('medals').select('id,position,awarded_at', { count: 'exact' }).eq('user_id', uid)),
    ),
    beta
      ? []
      : category('soporte', async () => {
          const tickets = await pages(() =>
            api.from('support_tickets').select('id', { count: 'exact' }).eq('user_id', uid),
          );
          return (
            await pool(batches(tickets.map((t) => t.id)), 3, (ids) =>
              pages(() =>
                api
                  .from('support_replies')
                  .select('id,ticket_id,created_at', { count: 'exact' })
                  .in('ticket_id', ids)
                  .eq('from_admin', true),
              ),
            )
          ).flat();
        }),
  ]);
  check();
  const names = f.length && !beta ? await connectionNames() : new Map();
  check();
  for (const x of f) {
    const name = names.get(x.follower_id),
      label = name ? '@' + name : 'Un usuario de Sendit';
    items.push({
      k: 'follow:' + x.follower_id + ':' + x.created_at + (x.status === 'accepted' ? ':accepted' : ''),
      t: x.status === 'pending' ? 'Solicitud de seguimiento' : 'Nuevo seguidor',
      d: label + (x.status === 'pending' ? ' quiere seguirte.' : ' ha empezado a seguirte.'),
      at: x.created_at,
      action: 'follow',
      followerId: x.follower_id,
      actionLabel: beta ? 'Ver solicitudes' : x.status === 'pending' ? 'Ver solicitud' : 'Ver seguidor',
    });
  }
  for (const b of ownBlocks.filter((b) => b.approved_at))
    items.push({
      k: 'approved:' + b.id,
      t: `Bloque #${esc(b.block_number)} aprobado`,
      d: 'Tu propuesta ya forma parte del catálogo.',
      at: b.approved_at,
    });
  for (const b of recent.filter((b) => b.created_at && Date.now() - Date.parse(b.created_at) < 7 * 86400000))
    items.push({
      k: 'new:' + b.id,
      t: `Nuevo bloque #${esc(b.block_number)}`,
      d: gyms.find((g) => g.id === b.gym_id)?.name || 'Rocódromo',
      at: b.created_at,
    });
  for (const m of medals)
    items.push({
      k: 'medal:' + m.id,
      t: 'Nueva medalla de liga',
      d: `${m.position}ª posición`,
      at: m.awarded_at,
    });
  for (const r of replies)
    items.push({
      k: 'support:' + r.id,
      t: 'Respuesta de Sendit',
      d: 'El equipo de soporte ha respondido a tu solicitud.',
      at: r.created_at,
      action: 'support',
      ticket: r.ticket_id,
      actionLabel: 'Ver respuesta',
    });
  const [socialNotices, newAwards] = await Promise.all([
    category('comunidad', () => q(api.rpc('sendit_social_notifications'))),
    category('logros sociales', () => q(api.rpc('sendit_social_award_notices')))
  ]);
  check();
  for (const n of socialNotices || []) items.push({k:n.key,t:n.kind==='like'?'Nuevo me gusta':'Nuevo comentario',d:'@'+n.username+(n.kind==='like'?' ha indicado que le gusta tu actividad.':' ha comentado tu actividad.'),at:n.created_at,action:'social',activity:n.activity_id,actionLabel:'Ver actividad'});
  for(const a of newAwards||[]) {
    const k=a.kind==='medal'?'medal:'+a.source_key:'achievement:'+a.source_key;
    const existing=items.find(n=>n.k===k);
    const award={k,t:a.kind==='medal'?'Nueva medalla de liga':'¡Nuevo logro!',d:a.kind==='medal'?a.position+'º · '+a.label:socialAwardName(a.label),at:a.created_at,award:true};
    if(existing)Object.assign(existing,award);else items.push(award);
  }
  return { items: items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)), failed };
}
async function pollNotices(force = false) {
  if (
    beta ||
    !user ||
    !profile ||
    !gym ||
    document.hidden ||
    pollJob ||
    (!force && Date.now() - lastPoll < 25000)
  )
    return;
  const token = (pollJob = {}),
    uid = user.id,
    rev = readRevision,
    center = gym;
  lastPoll = Date.now();
  try {
    const [{ items, failed }, reads] = await Promise.all([
      collectNotifications(),
      !force && Date.now() - readsAt < 15000 ? notificationReads : readKeys(uid),
    ]);
    if (pollJob !== token || gym !== center || user?.id !== uid) return;
    if (readRevision === rev) {
      notificationReads = reads;
      readsAt = Date.now();
    }
    notificationItems = items;
    const fresh = items.filter(
      (x) =>
        !notificationReads.includes(x.k) &&
        !noticePollSeen.has(x.k) &&
        ['follow', 'support', 'social'].includes(x.action),
    );
    if (noticePollUser === uid && fresh.length)
      toast(fresh.length === 1 ? fresh[0].t : `${fresh.length} nuevas notificaciones`);
    noticePollUser = uid;
    if (!failed.length) noticePollSeen = new Set(items.map((x) => x.k));
    drawNotificationBadge();
    if (!modal.open && !busy) {
      const awards=items.filter(x=>x.award&&!notificationReads.includes(x.k));
      if(awards.length) {
        show('<div class="social-celebration"><span aria-hidden="true">🏅</span><h2>¡Buen trabajo!</h2>'+awards.slice(0,5).map(a=>'<p><strong>'+esc(a.d)+'</strong></p>').join('')+(awards.length>5?'<p>Y '+(awards.length-5)+' más</p>':'')+btn('¡Genial!', 'closeModal()', 'primary')+'</div>');
        await markRows(awards);
      }
    }
  } catch (e) {
    if (e !== obsolete) console.warn('No se pudieron actualizar los avisos');
  } finally {
    if (token === pollJob) pollJob = null;
  }
}
function notificationsUI() {
  run(async () => {
    const { items, failed } = await collectNotifications();
    notificationItems = items;
    displayedNotices = items.slice();
    drawNotificationBadge();
    show(
      `<h2>Notificaciones</h2>${failed.length ? '<p>Sin actualizar: ' + esc(failed.join(', ')) + '</p>' : ''}${btn('Marcar todas como leídas', 'markNotifications()')}${
        items
          .map((n, i) => {
            const read = notificationReads.includes(n.k);
            return `<div class="panel ${read ? 'notice-read' : ''}" data-notice="${i}"><strong><span class="unread-dot">${read ? '' : '● '}</span>${esc(n.t)}</strong><p>${esc(n.d)}</p><small>${date(n.at)}</small>${n.action ? btn(n.actionLabel, beta ? 'followList()' : `openNotice(${i})`) : ''}</div>`;
          })
          .join('') || '<p>No tienes notificaciones.</p>'
      }${btn('Cerrar', 'closeModal()')}`,
    );
  });
}
async function markRows(items) {
  const uid = user.id,
    check = checkpoint();
  for (const group of batches(
    items.filter((x) => !notificationReads.includes(x.k)),
    100,
  )) {
    check();
    await q(
      api.from('notification_reads').upsert(
        group.map((x) => ({ user_id: uid, notification_key: x.k })),
        { ignoreDuplicates: true },
      ),
    );
    readRevision++;
    notificationReads = [...new Set([...notificationReads, ...group.map((x) => x.k)])];
    drawNotificationBadge();
  }
}
async function openNotice(i) {
  const n = displayedNotices[i],
    version = dialogVersion;
  if (!n || !user) return;
  try {
    await markRows([n]);
    if (version !== dialogVersion || !modal.open) return;
    if (n.action === 'support') openSupportNotification(n.ticket);
    else if (n.action === 'follow') showFollowerNotice(n.followerId);
    else if (n.action === 'social') socialOpenActivity(n.activity);
  } catch (e) {
    if (e !== obsolete) toast(e.message);
  }
}
function markNotifications() {
  run(async () => {
    const version = dialogVersion;
    await markRows(displayedNotices.slice());
    if (version !== dialogVersion) return;
    modal.querySelectorAll('[data-notice]').forEach((e) => {
      e.classList.add('notice-read');
      e.querySelector('.unread-dot').textContent = '';
    });
    toast('Notificaciones marcadas como leídas');
  });
}
