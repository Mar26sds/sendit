'use strict';
const supportCategories = {
    error: 'Error',
    idea: 'Sugerencia',
    gym: 'Nuevo rocódromo',
    account: 'Cuenta',
    other: 'Otros',
  },
  supportStatuses = { new: 'Nuevo', review: 'En revisión', resolved: 'Resuelto', dismissed: 'Descartado' };
function supportForm() {
  show(
    `<h2>Ayúdanos a mejorar Sendit</h2><form id="supportform"><label>Motivo<select name="kind">${Object.entries(
      supportCategories,
    )
      .map(([v, l]) => `<option value="${v}">${l}</option>`)
      .join(
        '',
      )}</select></label><label>Mensaje<textarea name="body" required minlength="10" maxlength="4000" rows="5" placeholder="Describe el problema o tu propuesta"></textarea></label><label>Captura opcional<input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label><p class="muted">Guardaremos tu usuario, rocódromo y versión de Sendit para atenderte. El contenido del mensaje se envía por correo al equipo de soporte. Evita adjuntar contraseñas o datos sensibles.</p><label><input class="check" type="checkbox" name="diagnostics"> Incluir navegador y dispositivo</label><div class="stack"><button class="primary">Enviar mensaje</button></div></form>${btn('Cancelar', 'closeModal()')}`,
  );
  form('#supportform', async (f) => {
    let path = null;
    try {
      let file = f.get('image');
      if (file?.size) {
        let blob = await compress(file);
        path = `${user.id}/${crypto.randomUUID()}.jpg`;
        await q(api.storage.from('support-screenshots').upload(path, blob, { contentType: 'image/jpeg' }));
      }
      await q(
        api.rpc('submit_support_ticket', {
          kind: f.get('kind'),
          body: f.get('body'),
          target_gym: gym || null,
          image_path: path,
          version: '0.9.0-dev',
          device: f.has('diagnostics') ? navigator.userAgent.slice(0, 500) : null,
        }),
      );
      closeModal();
      toast('Mensaje recibido. Gracias por ayudarnos.');
    } catch (e) {
      if (e === obsolete) throw e;
      if (path) throw Error('No se confirmó el envío. Revisa Mis solicitudes antes de volver a enviar.');
      throw e;
    }
  });
}
let supportRows = [],
  supportAdminMode = false,
  supportFilter = 'all',
  supportPeople = {},
  supportReplies = [];
const fullDate = (x) =>
  x
    ? new Date(x).toLocaleString('es-ES', {
        timeZone: 'Europe/Madrid',
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : '—';
function supportList(asAdmin) {
  run(() => loadSupportList(asAdmin));
}
async function loadSupportList(asAdmin) {
  if (!user || (asAdmin && !globalAdmin)) return;
  const check = checkpoint(),
    version = dialogVersion,
    uid = user.id;
  const tickets = await pages(() => {
    let query = api.from('support_tickets').select('*', { count: 'exact' });
    return asAdmin ? query : query.eq('user_id', uid);
  });
  check();
  if (version !== dialogVersion) return;
  const people = {};
  if (asAdmin) {
    try {
      for (const u of await q(api.rpc('admin_list_users', { target_gym: null, search_text: '' })))
        people[u.user_id] = u.username;
    } catch (e) {
      if (e === obsolete) return;
    }
  }
  const replies = (
    await pool(batches(tickets.map((t) => t.id)), 3, (ids) =>
      pages(() =>
        api
          .from('support_replies')
          .select('id,ticket_id,from_admin,created_at', { count: 'exact' })
          .in('ticket_id', ids),
      ),
    )
  ).flat();
  check();
  if (version !== dialogVersion || (asAdmin && !globalAdmin)) return;
  supportRows = tickets.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  supportPeople = people;
  supportReplies = replies.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  supportAdminMode = asAdmin;
  supportFilter = asAdmin && supportRows.some((t) => t.status === 'new') ? 'new' : 'all';
  renderSupportList();
}
function supportName(t) {
  return supportPeople[t.user_id] ? '@' + supportPeople[t.user_id] : t.user_id.slice(0, 8);
}
function renderSupportList() {
  let rows = supportRows.filter((t) => supportFilter === 'all' || t.status === supportFilter);
  show(
    `<h2>${supportAdminMode ? 'Soporte y sugerencias' : 'Mis solicitudes'}</h2><p class="muted">${supportAdminMode ? 'Gestiona las conversaciones y el estado de cada solicitud.' : 'Consulta tus mensajes y las respuestas del equipo.'} · ${supportRows.length} solicitudes</p><div class="ticket-counts">${Object.entries(
      { all: 'Todas', ...supportStatuses },
    )
      .map(
        ([k, l]) =>
          `<button class="${supportFilter === k ? 'active' : ''}" onclick="supportFilter='${k}';renderSupportList()"><strong>${supportRows.filter((t) => k === 'all' || t.status === k).length}</strong>${l}</button>`,
      )
      .join(
        '',
      )}</div><label>Buscar<input id="ticket-search" placeholder="Mensaje, categoría, usuario o rocódromo"></label><div id="ticket-list"></div>${btn('Cerrar', 'closeModal()')}`,
  );
  const latest = new Map();
  for (const r of supportReplies) if (!latest.has(r.ticket_id)) latest.set(r.ticket_id, r);
  const draw = () => {
    let search = $('#ticket-search').value.toLowerCase();
    $('#ticket-list').innerHTML =
      rows
        .filter((t) =>
          [
            t.message,
            supportCategories[t.category],
            supportName(t),
            gyms.find((g) => g.id === t.gym_id)?.name,
          ]
            .join(' ')
            .toLowerCase()
            .includes(search),
        )
        .map((t) => {
          let last = latest.get(t.id);
          return `<button class="ticket-card ${esc(t.status)}" onclick="supportDetail('${tokenId(t.id)}')"><div class="row"><strong class="grow">${esc(supportCategories[t.category])}</strong><span class="pill">${esc(supportStatuses[t.status])}</span></div><small>${supportAdminMode ? esc(supportName(t)) + ' · ' : ''}${esc(fullDate(t.updated_at))}</small><p>${esc(t.message.slice(0, 180))}${t.message.length > 180 ? '…' : ''}</p><small>${t.screenshot_path ? '📎 Captura · ' : ''}${last ? (last.from_admin ? 'Última respuesta: equipo Sendit' : 'Última respuesta: usuario') : 'Sin respuestas'}</small></button>`;
        })
        .join('') || '<p class="muted">No hay solicitudes en esta vista.</p>';
  };
  $('#ticket-search').oninput = draw;
  draw();
}
function supportDetail(id) {
  run(() => loadSupportDetail(id));
}
async function loadSupportDetail(id) {
  try {
    const check = checkpoint(),
      version = dialogVersion;
    let query = api.from('support_tickets').select('*').eq('id', id);
    if (!(supportAdminMode && globalAdmin)) query = query.eq('user_id', user.id);
    let t = await q(query.single());
    if (!t) return;
    check();
    if (version !== dialogVersion || (!(supportAdminMode && globalAdmin) && t.user_id !== user.id)) return;
    let adminMode = supportAdminMode && globalAdmin,
      note = '',
      photo = '';
    if (adminMode) {
      let n = await q(api.from('support_notes').select('note').eq('ticket_id', id).maybeSingle());
      note = n?.note || '';
    }
    if (t.screenshot_path) {
      try {
        let r = await q(api.storage.from('support-screenshots').createSignedUrl(t.screenshot_path, 300));
        photo = r.signedUrl;
      } catch (e) {
        if (e === obsolete) return;
      }
    }
    check();
    let replies = (
      await pages(() => api.from('support_replies').select('*', { count: 'exact' }).eq('ticket_id', id))
    ).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    check();
    if (version !== dialogVersion || (adminMode && !globalAdmin)) return;
    show(
      `<h2>${esc(supportCategories[t.category])}</h2><div class="row"><span class="pill">${esc(supportStatuses[t.status])}</span><small>${fullDate(t.created_at)}</small></div><div class="ticket-meta"><div><small>Usuario</small><br>${esc(adminMode ? supportName(t) : 'Tú')}</div><div><small>Rocódromo</small><br>${esc(gyms.find((g) => g.id === t.gym_id)?.name || 'Sin centro')}</div><div><small>Versión</small><br>${esc(t.app_version || '—')}</div><div><small>Actualizado</small><br>${fullDate(t.updated_at)}</div></div><h3>Conversación</h3><div class="panel ticket-bubble"><strong>${adminMode ? esc(supportName(t)) : 'Tú'}</strong><p class="ticket-msg">${esc(t.message)}</p>${photo ? `<a href="${esc(photo)}" target="_blank" rel="noopener"><img class="photo" style="object-fit:contain;max-height:300px" src="${esc(photo)}" alt="Captura adjunta"></a>` : t.screenshot_path ? '<small>Captura no disponible</small>' : ''}<small>${fullDate(t.created_at)}</small></div>${replies.map((r) => `<div class="panel ticket-bubble ${r.from_admin ? 'admin' : ''}"><strong>${r.from_admin ? 'Equipo Sendit' : adminMode ? esc(supportName(t)) : 'Tú'}</strong><p class="ticket-msg">${esc(r.message)}</p><small>${fullDate(r.created_at)}</small></div>`).join('')}${adminMode || !['resolved', 'dismissed'].includes(t.status) ? `<form id="supportreply"><label>${adminMode ? 'Responder al usuario (visible para él)' : 'Responder al equipo'}<textarea name="body" required maxlength="4000" rows="3" placeholder="Escribe tu respuesta…"></textarea></label><button class="primary" style="width:100%">Enviar respuesta</button></form>` : '<p class="muted">Esta solicitud está cerrada.</p>'}${
        adminMode
          ? `<details class="panel"><summary>Información técnica</summary><p class="ticket-msg">${esc(t.device_info || 'No facilitada')}</p><small>${esc(t.id)}</small></details><form id="supportedit" class="panel"><h3>Gestión interna</h3><label>Estado<select name="status">${Object.entries(
              supportStatuses,
            )
              .map(([v, l]) => `<option value="${v}" ${v === t.status ? 'selected' : ''}>${l}</option>`)
              .join(
                '',
              )}</select></label><label>Nota privada (no visible para el usuario)<textarea name="note" maxlength="4000">${esc(note)}</textarea></label><button class="primary">Guardar cambios</button></form>`
          : ''
      }${btn('Volver a la bandeja', `supportList(${adminMode})`)}`,
    );
    if ($('#supportreply'))
      form('#supportreply', async (f) => {
        await q(api.rpc('reply_support_ticket', { target_ticket: id, body: f.get('body') }));
        await refreshTicket(id, 'Respuesta enviada');
      });
    if (adminMode)
      form('#supportedit', async (f) => {
        await q(
          api.rpc('update_ticket_checked', {
            target_ticket: id,
            expected_version: t.edit_version,
            new_status: f.get('status'),
            internal_note: f.get('note'),
          }),
        );
        await refreshTicket(id, 'Solicitud actualizada');
      });
  } catch (e) {
    if (e !== obsolete) throw e;
  }
}
async function refreshTicket(id, message) {
  const check = checkpoint();
  closeModal();
  try {
    await loadSupportDetail(id);
    check();
    toast(message);
  } catch (e) {
    if (e !== obsolete) toast(message + '. No se pudo actualizar la conversación.');
  }
}
function openSupportNotification(id) {
  supportAdminMode = false;
  supportDetail(id);
}
