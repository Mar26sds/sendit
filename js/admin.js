'use strict';
function leaguePanel() {
  if (!season) return '<h2>Liga</h2><p>No hay temporada activa.</p>';
  return `<div class="hero"><small>LIGA · ${esc(gyms.find((g) => g.id === gym)?.name)}</small><h2>${esc(season.name)}</h2><p>${esc(season.starts_on)} — ${esc(season.ends_on)}</p>${entry ? `<p id="standing-division">${dot(entry.division_grade_id)}División ${esc(grade(entry.division_grade_id).name)}</p>` : btn('Inscribirme', 'joinLeague()', 'primary')}</div><div id="ranking">Cargando clasificación…</div>`;
}
async function loadRanking() {
  let id = season?.id;
  if (!id) return;
  try {
    let rows = await leaderboardRows(id);
    if (tab !== 'Liga' || season?.id !== id || !$('#ranking')) return;
    ranking = rows;
    let me = rows.find((x) => x.user_id === user.id);
    if (me && entry && me.division_id && me.division_id !== entry.division_grade_id) {
      entry = { ...entry, division_grade_id: me.division_id };
      const currentDivision = $('#standing-division');
      if (currentDivision)
        currentDivision.innerHTML = dot(me.division_id) + 'División ' + esc(grade(me.division_id).name);
    }
    const list = (items, scope) =>
      items.map((x) => rankLine(x, scope, x.username || x.display_name || 'Escalador/a')).join('');
    $('#ranking').innerHTML =
      `${me ? `<div class="panel">${esc(me.general_points)} puntos generales · ${esc(me.general_blocks)}/30 bloques<br>${esc(me.division_points)} puntos de división · ${esc(me.division_blocks)}/30 bloques</div>` : ''}<h2>General · ${rows.length} participantes</h2>${list(rows, 'general') || '<p class="muted">Aún no hay participantes.</p>'}${
        entry
          ? `<h2 style="margin-top:24px">Mi división</h2>${list(
              rows
                .filter((x) => x.division_id === entry.division_grade_id)
                .sort((a, b) => a.division_position - b.division_position),
              'division',
            )}`
          : ''
      }`;
  } catch (e) {
    if (e !== obsolete && season?.id === id && $('#ranking')) $('#ranking').textContent = e.message;
  }
}
function joinLeague() {
  if (
    !confirm(
      'Tu nombre de usuario y puntuación serán visibles para participantes y otros usuarios registrados. ¿Inscribirte?',
    )
  )
    return;
  run(async () => {
    await q(api.rpc('join_league', { target_season: season.id }));
    await refresh();
  });
}
function league() {
  let h = leaguePanel();
  if (!season) return h + btn('Temporadas', 'seasonHistory()');
  const start = Date.parse(season.starts_on + 'T00:00:00Z'),
    end = Date.parse(dayShift(season.ends_on, 1) + 'T00:00:00Z'),
    today = Date.parse(madridDay(Date.now()) + 'T00:00:00Z');
  const days = Math.max(0, (end - today) / 86400000),
    progress = Math.max(0, Math.min(100, ((today - start) / (end - start)) * 100));
  return (
    h +
    `<div class="panel"><p>${days} días restantes</p><progress max="100" value="${progress}" style="width:100%"></progress>${btn('¿Cómo funciona la liga?', 'leagueHelp()')}${btn('Temporadas', 'seasonHistory()')}</div>`
  );
}
function leagueHelp() {
  show(
    `<h2>Tu liga</h2><p>La inscripción es voluntaria por rocódromo y temporada. Cuenta el primer encadenamiento de cada bloque si se produjo dentro de la temporada y desde la inscripción, con o sin entrenamiento.</p><p>Puntúan los 30 mejores bloques de cada clasificación. En la general, el flash añade un 20 % con puntos enteros. En división cuentan solo los bloques de tu color, con 10 puntos o 12 en flash.</p><p>En caso de empate a puntos gana quien tenga más flashes puntuables. Si persiste el empate se comparte puesto y medalla. Tras dos primeros viene el tercero.</p><p>Los pendientes puntúan al aprobarse si la liga sigue abierta. Con tres bloques distintos aprobados de un color superior en los últimos tres meses asciendes de inmediato. Se recalcula tu división y conservas la puntuación general.</p>${btn('Cerrar', 'closeModal()')}`,
  );
}
function ensureSeasonsUI() {
  run(async () => {
    await q(api.rpc('ensure_league_seasons'));
    await refresh();
    toast('Calendario actualizado');
  });
}
function seasonHistory() {
  run(async () => {
    let rows = (
      await pages(() => api.from('seasons').select('*', { count: 'exact' }).eq('gym_id', gym))
    ).sort((a, b) => b.starts_on.localeCompare(a.starts_on));
    show(
      `<h2>Temporadas</h2>${rows.map((s) => `<div class="panel">${esc(s.name)}<p>${esc(s.starts_on)} — ${esc(s.ends_on)}</p>${btn('Clasificación', `pastRanking('${tokenId(s.id)}')`)}</div>`).join('')}${btn('Cerrar', 'closeModal()')}`,
    );
  });
}
function pastRanking(id) {
  run(async () => {
    let closed = (await q(api.from('season_closures').select('*').eq('season_id', id))).length;
    if (!closed) {
      const row = globalAdmin
        ? await q(api.from('seasons').select('ends_on').eq('id', id).maybeSingle())
        : null;
      const canClose = row?.ends_on && row.ends_on < madridDay(Date.now());
      let r = await leaderboardRows(id);
      const label = (x) => x.username || 'Participante';
      show(
        `<h2>Clasificación provisional</h2>${r.map((x) => rankLine(x, 'general', label(x))).join('') || '<p>Sin participantes.</p>'}${divisionHistory(r, label)}${canClose ? btn('Cerrar temporada y entregar medallas', `finalizeUI('${tokenId(id)}')`, 'primary') : ''}${btn('Volver', 'seasonHistory()')}`,
      );
    } else {
      let r = (
        await pages(
          () => api.from('season_results').select('*', { count: 'exact' }).eq('season_id', id),
          'user_id',
        )
      ).sort((a, b) => a.general_position - b.general_position);
      let names = (
        await pool(batches(r.map((x) => x.user_id)), 3, (ids) =>
          pages(() => api.from('profiles').select('id,username', { count: 'exact' }).in('id', ids)),
        )
      ).flat();
      const visible = new Map(names.map((x) => [x.id, x.username]));
      const label = (x) => visible.get(x.user_id) || 'Participante';
      show(`<h2>Resultados definitivos</h2>${r[0]?.revision ? `<p>Corrección registrada · revisión ${esc(r[0].revision)}</p>` : ''}${r.map((x) => rankLine(x, 'general', label(x))).join('') || '<p>Sin participantes.</p>'}${divisionHistory(r, label)}
        ${globalAdmin && r.length ? '<button id="correct-history">Corregir clasificación</button>' : ''}${btn('Volver', 'seasonHistory()')}`);
      if ($('#correct-history')) $('#correct-history').onclick = () => correctionForm(id, r, label);
    }
  });
}
function finalizeUI(id) {
  if (!confirm('¿Cerrar definitivamente esta temporada y entregar medallas?')) return;
  run(async () => {
    if (!globalAdmin) return;
    const row = await q(api.from('seasons').select('ends_on').eq('id', id).single());
    if (!row?.ends_on || row.ends_on >= madridDay(Date.now()))
      throw Error('Esta temporada aún no ha terminado.');
    let n = await q(api.rpc('finalize_season', { target_season: id }));
    closeModal();
    await refresh();
    toast(`${n} medallas registradas`);
  });
}
function moderate(ids, status) {
  if (!ids.length) return;
  if (!confirm('¿Confirmar cambio de estado?')) return;
  run(async () => {
    await q(api.rpc('moderate_blocks', { target_blocks: ids, new_status: status }));
    await refresh();
  });
}
function resolveReport(id, status) {
  run(async () => {
    await q(api.rpc('resolve_block_report', { target_report: id, new_status: status }));
    await refresh();
  });
}
function editBlockUI(id) {
  let b = blocks.find((x) => x.id === id);
  if (!manager() || !available(b) || b.status === 'rejected') return;
  dialogVersion++;
  delete modal.dataset.block;
  modal.innerHTML = `<h2>Gestionar #${esc(b.block_number)}</h2><form id="blockedit"><label>Color<select name="grade">${grades
    .filter((g) => g.gym_id === b.gym_id)
    .map(
      (g) =>
        `<option value="${tokenId(g.id)}" ${g.id === b.grade_id ? 'selected' : ''}>${esc(g.name)}</option>`,
    )
    .join(
      '',
    )}</select></label><label>Fotografía nueva (opcional)<input type="file" name="photo" accept="image/*"></label><label>Estilos separados por comas<input name="styles" value="${esc((b.styles || []).join(', '))}"></label><button class="primary">Guardar cambios</button></form><div class="stack">${b.status === 'pending' ? btn('Aprobar', `manageOne('${tokenId(id)}','active')`) + btn('Rechazar', `manageOne('${tokenId(id)}','rejected')`) : b.status === 'active' ? btn('Archivar', `manageOne('${tokenId(id)}','archived')`) : b.status === 'archived' ? btn('Restaurar', `manageOne('${tokenId(id)}','active')`) : ''}${globalAdmin && !b.deleted_at ? btn('Eliminar bloque', `deleteBlockUI('${tokenId(id)}')`, 'danger') : ''}${btn('Cerrar', 'closeModal()')}</div>`;
  form('#blockedit', async (f) => {
    let file = f.get('photo'),
      path = null;
    if (file?.size) {
      let blob = await compress(file);
      path = `${user.id}/${crypto.randomUUID()}.jpg`;
      await q(api.storage.from('block-photos').upload(path, blob, { contentType: 'image/jpeg' }));
    }
    await q(
      api.rpc('edit_block_checked', {
        target_block: id,
        expected_version: b.edit_version,
        new_grade: f.get('grade'),
        new_photo_path: path,
        new_styles: f
          .get('styles')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    );
    closeModal();
    await refresh();
    toast('Bloque actualizado');
  });
}
function manageOne(id, status) {
  if (!confirm('¿Confirmar cambio?')) return;
  run(async () => {
    await q(api.rpc('moderate_blocks', { target_blocks: [id], new_status: status }));
    closeModal();
    await refresh();
  });
}
function deleteBlockUI(id) {
  let reason = prompt('Motivo de eliminación (se conserva el historial):');
  if (!reason?.trim() || !confirm('¿Eliminar este bloque del catálogo?')) return;
  run(async () => {
    await q(api.rpc('delete_block', { target_block: id, reason }));
    closeModal();
    await refresh();
  });
}
function suspendUI(id, suspended) {
  let reason = suspended ? prompt('Motivo de suspensión') : null;
  if (suspended && !reason?.trim()) return;
  run(async () => {
    await q(api.rpc('set_user_suspension', { target_user: id, suspended, suspension_reason: reason }));
    closeModal();
    toast('Cuenta actualizada');
  });
}
function mergeHistoryUI() {
  run(async () => {
    let rows = (
      await pages(() =>
        api
          .from('block_merge_history')
          .select('id,source_block,target_block,gym_id,merged_at,reverted_at', { count: 'exact' })
          .eq('gym_id', gym),
      )
    ).sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at));
    show(
      `<h2>Fusiones</h2>${rows.map((r) => `<div class="panel">${date(r.merged_at)} · ${r.reverted_at ? 'Revertida' : 'Activa'}<p>${esc(r.source_block.slice(0, 8))} → ${esc(r.target_block.slice(0, 8))}</p>${globalAdmin && !r.reverted_at ? btn('Deshacer', `revertMergeUI('${tokenId(r.id)}')`) : ''}</div>`).join('') || '<p>No hay fusiones.</p>'}${btn('Cerrar', 'closeModal()')}`,
    );
  });
}
function revertMergeUI(id) {
  if (!confirm('¿Deshacer esta fusión?')) return;
  run(async () => {
    await q(api.rpc('revert_block_merge', { target_merge: id }));
    closeModal();
    await refresh();
    toast('Fusión revertida');
  });
}
let auditRows = [],
  auditPeople = {};
if (!beta) {
  window.auditUI = function () {
    if (!manager()) return;
    run(async () => {
      auditRows = await q(
        api.from('moderation_log').select('*').order('created_at', { ascending: false }).limit(100),
      );
      auditPeople = {};
      try {
        let people = await q(
          api.rpc('admin_list_users', { target_gym: globalAdmin ? null : gym, search_text: '' }),
        );
        for (let u of people) auditPeople[u.user_id] = u.username;
      } catch (e) {
        if (e === obsolete) return;
      }
      renderAudit();
    });
  };
} else {
  window.auditUI = function () {
    run(async () => {
      let rows = await q(
        api.from('moderation_log').select('*').order('created_at', { ascending: false }).limit(100),
      );
      show(
        `<h2>Historial de moderación</h2>${rows.map((r) => `<div class="panel">${esc(r.action)} · ${date(r.created_at)}<p>${esc(r.reason || '')}</p></div>`).join('') || '<p>No hay cambios.</p>'}${btn('Cerrar', 'closeModal()')}`,
      );
    });
  };
}
function auditSnapshot(r, side) {
  if (side === 'old' && r.previous_data != null) return r.previous_data;
  return (
    r[side + '_data'] ??
    r[side + '_row'] ??
    r[side + '_values'] ??
    r[side + '_state'] ??
    r[side + '_snapshot'] ??
    r[side === 'old' ? 'before' : 'after'] ??
    r[side] ??
    null
  );
}
function auditValue(k, v) {
  if (v === null || v === undefined) return '—';
  if (k === 'grade_id') return grades.find((g) => g.id === v)?.name || String(v);
  if (k === 'status')
    return { active: 'Activo', pending: 'Pendiente', archived: 'Archivado', rejected: 'Rechazado' }[v] || v;
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
function renderAudit() {
  show(
    `<h2>Historial de moderación</h2><p class="muted">Últimos 100 cambios registrados. Consulta quién, cuándo y qué cambió cuando esos datos estén disponibles.</p><label>Buscar<input id="audit-search" placeholder="Acción, bloque, usuario, rocódromo"></label><div id="audit-list"></div>${btn('Cerrar', 'closeModal()')}`,
  );
  const draw = () => {
    let term = $('#audit-search').value.toLowerCase();
    $('#audit-list').innerHTML =
      auditRows
        .map((r) => {
          let before = auditSnapshot(r, 'old'),
            after = auditSnapshot(r, 'new'),
            b = blocks.find((b) => b.id === (r.block_id ?? (r.entity_type === 'block' ? r.entity_id : null))),
            actor = r.actor_id ?? r.user_id ?? r.performed_by ?? r.moderator_id ?? r.changed_by ?? r.admin_id,
            gn = gyms.find((g) => g.id === (r.gym_id ?? after?.gym_id ?? before?.gym_id))?.name || '',
            num = b?.block_number ?? after?.block_number ?? before?.block_number ?? r.block_number,
            who = auditPeople[actor] ? '@' + auditPeople[actor] : actor || 'No registrado',
            action =
              {
                edit_block: 'Edición de bloque',
                status_change: 'Estado del bloque',
                merge_change: 'Cambio de fusión',
                delete_block: 'Baja de bloque',
                update: 'Edición de bloque',
                insert: 'Creación',
                delete: 'Eliminación',
                approve: 'Aprobación',
                archive: 'Archivado',
                restore: 'Restauración',
                reject: 'Rechazo',
                merge: 'Fusión',
                edit: 'Edición',
              }[r.action] ||
              r.action ||
              'Cambio',
            keys =
              before && after && typeof before === 'object' && typeof after === 'object'
                ? [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
                    (k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]),
                  )
                : [];
          if (![JSON.stringify(r), gn, num, who, action].join(' ').toLowerCase().includes(term)) return '';
          return `<article class="panel"><div class="row"><strong class="grow">${esc(action)}</strong><small>${fullDate(r.created_at)}</small></div><p>${num ? 'Bloque #' + esc(num) : r.block_id ? 'Bloque ' + esc(r.block_id.slice(0, 8)) : 'Registro'}${gn ? ' · ' + esc(gn) : ''}</p><small>Por: ${esc(who)}</small>${r.reason ? `<p class="ticket-msg">Motivo: ${esc(r.reason)}</p>` : ''}${keys.map((k) => `<div style="margin-top:8px"><small>${esc({ status: 'Estado', grade_id: 'Nivel', styles: 'Estilos', photo_path: 'Foto', merged_into: 'Fusionado en', deleted_at: 'Eliminación' }[k] || k)}</small><div class="audit-change"><div><small>Antes</small><br>${esc(auditValue(k, before[k]))}</div><div><small>Después</small><br>${esc(auditValue(k, after[k]))}</div></div></div>`).join('')}<details style="margin-top:10px"><summary>Datos registrados</summary><pre class="audit-details">${esc(JSON.stringify(r, null, 2))}</pre></details></article>`;
        })
        .join('') || '<p>No hay cambios.</p>';
  };
  $('#audit-search').oninput = draw;
  draw();
}
let adminSection = 'Resumen',
  adminStatus = 'pending';
const sections = ['Resumen', 'Bloques', 'Incidencias', 'Usuarios', 'Rocódromos', 'Ligas'];
function adminGo(x) {
  adminSection = x;
  render();
  if (manager() && x === 'Usuarios') adminUsersUI();
  if (x === 'Rocódromos') gymAdminUI();
}
function administration() {
  if (!manager() && !roles.length)
    return '<p>Sin permisos en este centro. Selecciona un rocódromo autorizado.</p>';
  let body = '';
  if (!manager()) body = '<p>Selecciona un rocódromo que gestionas.</p>';
  else if (adminSection === 'Resumen')
    body = `<div class="grid">${[
      ['Pendientes', blocks.filter((b) => available(b) && b.status === 'pending').length],
      ['Activos', blocks.filter((b) => available(b) && b.status === 'active').length],
      ['Incidencias', reports.filter((r) => blocks.some((b) => b.id === r.block_id)).length],
      ['Antiguos', blocks.filter((b) => available(b) && b.status === 'archived').length],
    ]
      .map(([l, n]) => `<div class="panel"><div class="stat">${n}</div>${l}</div>`)
      .join('')}</div>${btn('Historial de moderación', 'auditUI()')}`;
  else if (adminSection === 'Bloques') {
    let list = blocks.filter((b) =>
      adminStatus === 'deleted' ? b.deleted_at : available(b) && b.status === adminStatus,
    );
    body = `<select aria-label="Estado del bloque" onchange="adminStatus=this.value;render()">${[
      ['pending', 'Pendientes'],
      ['active', 'Actuales'],
      ['archived', 'Antiguos'],
      ['rejected', 'Rechazados'],
      ['deleted', 'Eliminados'],
    ]
      .map(([v, l]) => `<option value="${v}" ${v === adminStatus ? 'selected' : ''}>${l}</option>`)
      .join(
        '',
      )}</select><div class="stack">${list.map((b) => `<div class="panel"><div class="row"><input type="checkbox" aria-label="Seleccionar bloque ${esc(b.block_number)}" class="check modcheck" value="${tokenId(b.id)}">${tile(b)}</div>${available(b) && b.status !== 'rejected' ? btn('Gestionar', `editBlockFromAdmin('${tokenId(b.id)}')`) : ''}</div>`).join('') || '<p>No hay bloques.</p>'}</div>${adminStatus === 'pending' ? btn('Aprobar selección', "bulkMod('active')") + btn('Rechazar selección', "bulkMod('rejected')") : adminStatus === 'active' ? btn('Archivar selección', "bulkMod('archived')") : adminStatus === 'archived' ? btn('Restaurar selección', "bulkMod('active')") : ''}${btn('Fusionar duplicados', 'mergeCompareUI()')}${btn('Historial de fusiones', 'mergeHistoryUI()')}`;
  } else if (adminSection === 'Incidencias')
    body = `${
      reports
        .filter((r) => blocks.some((b) => b.id === r.block_id))
        .map(
          (r) =>
            `<div class="panel">${esc(r.reason)} · #${esc(blocks.find((b) => b.id === r.block_id)?.block_number)}<p>${esc(r.description)}</p>${btn('Ver bloque', `detail('${tokenId(r.block_id)}')`)}${btn('Resolver', `resolveReport('${tokenId(r.id)}','resolved')`)}${btn('Rechazar', `resolveReport('${tokenId(r.id)}','rejected')`)}</div>`,
        )
        .join('') || '<p>Sin reportes pendientes.</p>'
    }${btn('Revisar discrepancias', 'disputesUI()')}`;
  else if (adminSection === 'Usuarios') body = btn('Buscar y gestionar usuarios', 'adminUsersUI()');
  else if (adminSection === 'Rocódromos')
    body = globalAdmin
      ? btn('Gestionar rocódromos y colores', 'gymAdminUI()')
      : '<p>Solo administración global.</p>';
  else
    body = `<p>${esc(season?.name || 'Sin temporada activa')}</p>${btn('Ver clasificación', "go('Liga')")}${btn('Historial de temporadas', 'seasonHistory()')}${btn('Actualizar calendario', 'ensureSeasonsUI()')}`;
  return `<h2>Administración</h2><p class="muted">${esc(gyms.find((g) => g.id === gym)?.name)}</p><div class="tabs admin-tabs">${sections
    .filter((x) => x !== 'Rocódromos' || globalAdmin)
    .map((x) => btn(x, `adminGo('${x}')`, x === adminSection ? 'active' : ''))
    .join('')}</div>${body}`;
}
function editBlockFromAdmin(id) {
  show('<p>Cargando…</p>');
  editBlockUI(id);
}
function bulkMod(status) {
  moderate(
    [...document.querySelectorAll('.modcheck:checked')].map((x) => x.value),
    status,
  );
}
function disputesUI() {
  run(async () => {
    if (!manager()) return;
    const results = await pages(
      () => api.rpc('gym_disputes', { target_gym: gym }, { count: 'exact' }),
      'block_id',
    );
    const currentBlocks = new Map(blocks.filter(liveBlock).map((b) => [b.id, b]));
    const rows = results
      .filter((item) => currentBlocks.has(item.block_id))
      .map((item) => ({ b: currentBlocks.get(item.block_id), v: item.votes }));
    const errors = results.length - rows.length;
    show(
      `<h2>Discrepancias</h2>${errors ? '<p>Sin comprobar: ' + errors + '</p>' : ''}${
        rows
          .filter((x) => x.v.some((v) => Number(v.disputes) > 0))
          .map(
            ({ b, v }) =>
              `<div class="panel">${tile(b)}<p>${v.map((x) => `${esc(x.validation_type)}: ${esc(x.disputes)} discrepancias`).join(' · ')}</p>${btn('Gestionar', `editBlockUI('${tokenId(b.id)}')`)}</div>`,
          )
          .join('') || '<p>Sin discrepancias.</p>'
      }${btn('Cerrar', 'closeModal()')}`,
    );
  });
}
function mergeCompareUI() {
  let bs = blocks.filter(liveBlock);
  let opts = bs
    .map(
      (b) =>
        `<option value="${tokenId(b.id)}">#${esc(b.block_number)} · ${esc(grade(b.grade_id).name)}</option>`,
    )
    .join('');
  show(
    `<h2>Comparar duplicados</h2><form id="mergecompare"><div class="grid"><div><label>Duplicado<select id="ms" name="source">${opts}</select></label><div id="msp"></div></div><div><label>Conservar como oficial<select id="mt" name="target">${opts}</select></label><div id="mtp"></div></div></div><p>Se conserva la foto del bloque oficial y se trasladan los pegues.</p><button class="primary">Fusionar</button></form>${btn('Cerrar', 'closeModal()')}`,
  );
  let change = () => {
    for (let [a, p] of [
      ['ms', 'msp'],
      ['mt', 'mtp'],
    ]) {
      let b = bs.find((b) => b.id === $('#' + a).value);
      $('#' + p).innerHTML =
        b && photos[b.photo_path]
          ? `<img class="photo" src="${esc(photos[b.photo_path])}" alt="Bloque ${esc(b.block_number)}">`
          : '';
    }
  };
  $('#ms').onchange = $('#mt').onchange = change;
  change();
  form('#mergecompare', async (f) => {
    let a = bs.find((b) => b.id === f.get('source')),
      b = bs.find((b) => b.id === f.get('target'));
    if (!liveBlock(a) || !liveBlock(b) || a.id === b.id || a.grade_id !== b.grade_id || b.status !== 'active')
      throw Error('Elige dos bloques distintos del mismo color y un destino activo');
    if (!confirm('¿Confirmar fusión?')) return;
    await q(api.rpc('merge_blocks', { source_block: a.id, target_block: b.id }));
    closeModal();
    await refresh();
  });
}
let adminGyms = [];
function gymAdminUI() {
  if (!globalAdmin) return;
  run(async () => {
    adminGyms = (await pages(() => api.from('gyms').select('*', { count: 'exact' }))).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    show(
      `<h2>Rocódromos</h2>${adminGyms.map((g) => `<div class="panel"><strong>${esc(g.name)}</strong><p>${esc(g.city)} · ${g.active ? 'Activo' : 'Desactivado'}</p>${btn('Editar centro', `gymEditUI('${tokenId(g.id)}')`)}${btn('Colores', `gradesUI('${tokenId(g.id)}')`)}</div>`).join('')}${btn('Crear rocódromo', 'createGymUI()', 'primary')}${btn('Cerrar', 'closeModal()')}`,
    );
  });
}
function gradesUI(id) {
  show(
    `<h2>Colores</h2>${grades
      .filter((g) => g.gym_id === id)
      .map(
        (g) =>
          `<div class="panel row"><span class="grow">${dot(g.id)}${esc(g.name)} · ${esc(g.points)} puntos</span>${btn('Editar', `gradeEditUI('${tokenId(id)}','${tokenId(g.id)}')`)}</div>`,
      )
      .join(
        '',
      )}${btn('Añadir color', `gradeEditUI('${tokenId(id)}','')`, 'primary')}${btn('Atrás', 'gymAdminUI()')}`,
  );
}
function gradeEditUI(g, id) {
  let x = grade(id);
  show(
    `<h2>Configurar color</h2><form id="gradeedit"><label>Nombre<input name="name" required value="${esc(x.name)}"></label><label>Color<input name="color" type="color" value="${esc(x.hex_color || '#aaaaaa')}"></label><label>Orden de dificultad<input type="number" min="1" name="order" required value="${Number(x.difficulty_order) || Math.max(0, ...grades.filter((y) => y.gym_id === g).map((y) => y.difficulty_order)) + 1}"></label><label>Puntos<input name="points" type="number" min="1" required value="${esc(x.points || 10)}"></label><label><input class="check" name="provisional" type="checkbox" ${x.provisional ? 'checked' : ''}> Provisional</label><button class="primary">Guardar</button></form>${btn('Atrás', `gradesUI('${tokenId(g)}')`)}`,
  );
  form('#gradeedit', async (f) => {
    await q(
      api.rpc('admin_save_grade', {
        target_gym: g,
        target_grade: id || null,
        grade_name: f.get('name'),
        grade_color: f.get('color'),
        grade_order: Number(f.get('order')),
        grade_points: Number(f.get('points')),
        is_provisional: f.has('provisional'),
      }),
    );
    grades = (await pages(() => api.from('gym_grades').select('*', { count: 'exact' }))).sort(
      (a, b) => a.difficulty_order - b.difficulty_order,
    );
    gradesUI(g);
  });
}
function adminUsersUI(search = '') {
  if (!manager()) return;
  run(async () => {
    let rows = await q(api.rpc('admin_list_users', { target_gym: gym, search_text: search }));
    show(
      `<h2>Usuarios · ${esc(gyms.find((g) => g.id === gym)?.name)}</h2><form id="ausearch"><input aria-label="Buscar usuario" name="search" placeholder="Nombre de usuario" value="${esc(search)}"><button>Buscar</button></form>${rows.map((u) => `<div class="panel"><strong>@${esc(u.username || 'Sin nombre')}</strong><p>${u.global_admin ? 'Administración global' : u.suspended ? 'Suspendido' : esc(u.gym_role || 'Usuario')}</p>${globalAdmin && !u.global_admin ? btn(u.suspended ? 'Reactivar' : 'Suspender', `suspendUI('${tokenId(u.user_id)}',${!u.suspended})`) + btn(u.trust_restricted ? 'Restaurar confianza' : 'Restringir confianza', `trustUI('${tokenId(u.user_id)}',${!u.trust_restricted})`) : ''}${globalAdmin && !u.global_admin ? btn(u.gym_role === 'collaborator' ? 'Retirar colaborador' : 'Nombrar colaborador', `collabUI('${tokenId(u.user_id)}',${u.gym_role !== 'collaborator'})`) : ''}</div>`).join('') || '<p>Sin resultados.</p>'}${btn('Cerrar', 'closeModal()')}`,
    );
    $('#ausearch').onsubmit = (e) => {
      e.preventDefault();
      adminUsersUI(new FormData(e.target).get('search'));
    };
  });
}
function collabUI(id, enabled) {
  if (!confirm('¿Modificar permisos en este rocódromo?')) return;
  run(async () => {
    await q(api.rpc('set_gym_collaborator', { target_gym: gym, target_user: id, enabled }));
    closeModal();
    toast('Permisos actualizados');
  });
}
function trustUI(id, restricted) {
  let reason = restricted ? prompt('Motivo de restricción') : null;
  if (restricted && !reason?.trim()) return;
  run(async () => {
    await q(
      api.rpc('set_trust_restriction', {
        target_gym: gym,
        target_user: id,
        restricted,
        restriction_reason: reason,
      }),
    );
    closeModal();
    toast('Confianza actualizada');
  });
}
function gymFields(g = {}) {
  return `<label>Dirección<input name="address" value="${esc(g.address)}"></label><div class="row"><label class="grow">Código postal<input name="postal_code" value="${esc(g.postal_code)}"></label><label class="grow">País<input name="country" value="${esc(g.country || 'España')}"></label></div><label>Web<input name="website" type="url" value="${esc(g.website)}"></label><label>Enlace a Google Maps<input name="maps_url" type="url" value="${esc(g.maps_url)}"></label><label>URL de portada (opcional)<input name="cover_url" type="url" value="${esc(g.cover_url)}"></label>`;
}
function gymDetails(f) {
  return Object.fromEntries(
    ['address', 'postal_code', 'country', 'website', 'maps_url', 'cover_url'].map((k) => [
      k,
      String(f.get(k) || '').trim(),
    ]),
  );
}
function createGymUI() {
  gymDraft = [{ name: '', color: '#47AD65', points: 10 }];
  show(
    `<h2>Nuevo rocódromo</h2><form id="fullgym"><label>Nombre<input name="name" required></label><label>Ciudad<input name="city" required></label>${gymFields()}<h3>Niveles de dificultad</h3><p class="muted">Orden de menor a mayor dificultad.</p><label>Copiar niveles de otro centro<select onchange="copyGymLevels(this.value)"><option value="">Configurar desde cero</option>${gyms.map((g) => `<option value="${tokenId(g.id)}">${esc(g.name)}</option>`).join('')}</select></label><div id="gym-level-draft"></div><button type="button" onclick="addDraftLevel()">+ Añadir nivel</button><p><label><input class="check" name="active" type="checkbox" checked> Activar al guardar</label></p><button class="primary">Crear rocódromo</button></form>${btn('Cancelar', 'closeModal()')}`,
  );
  drawDraftLevels();
  form('#fullgym', async (f) => {
    if (gymDraft.some((x) => !x.name.trim() || !Number.isInteger(Number(x.points)) || Number(x.points) < 1))
      throw Error('Completa todos los niveles y puntos');
    if (new Set(gymDraft.map((x) => x.name.trim().toLowerCase())).size !== gymDraft.length)
      throw Error('Los nombres de niveles deben ser distintos');
    await q(
      api.rpc('admin_create_full_gym', {
        gym_name: f.get('name'),
        gym_city: f.get('city'),
        details: gymDetails(f),
        levels: gymDraft.map((x) => ({ ...x, points: Number(x.points) })),
        enable_gym: f.has('active'),
      }),
    );
    closeModal();
    if (!(await boot(user))) return;
    go('Admin');
    toast('Rocódromo creado');
  });
}
function drawDraftLevels() {
  let el = $('#gym-level-draft');
  if (!el) return;
  el.innerHTML = gymDraft
    .map(
      (l, i) =>
        `<div class="draft-level"><strong>${i + 1}</strong><input aria-label="Color" type="color" value="${esc(l.color)}" onchange="gymDraft[${i}].color=this.value"><input aria-label="Nombre del nivel" placeholder="Nivel" value="${esc(l.name)}" oninput="gymDraft[${i}].name=this.value" required><input aria-label="Puntos" type="number" min="1" value="${esc(l.points)}" oninput="gymDraft[${i}].points=this.value" required><button type="button" onclick="moveDraft(${i},-1)" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" onclick="moveDraft(${i},1)" ${i === gymDraft.length - 1 ? 'disabled' : ''}>↓</button><button type="button" onclick="removeDraft(${i})" ${gymDraft.length === 1 ? 'disabled' : ''}>×</button></div>`,
    )
    .join('');
}
function copyGymLevels(id) {
  if (!id) return;
  gymDraft = grades
    .filter((g) => g.gym_id === id)
    .sort((a, b) => a.difficulty_order - b.difficulty_order)
    .map((g) => ({ name: g.name, color: g.hex_color, points: g.points }));
  if (!gymDraft.length) gymDraft = [{ name: '', color: '#47AD65', points: 10 }];
  drawDraftLevels();
}
function addDraftLevel() {
  if (gymDraft.length >= 40) return;
  gymDraft.push({ name: '', color: '#888888', points: Number(gymDraft.at(-1)?.points || 0) + 10 });
  drawDraftLevels();
}
function removeDraft(i) {
  if (gymDraft.length > 1) gymDraft.splice(i, 1);
  drawDraftLevels();
}
function moveDraft(i, d) {
  let j = i + d;
  if (j < 0 || j >= gymDraft.length) return;
  [gymDraft[i], gymDraft[j]] = [gymDraft[j], gymDraft[i]];
  drawDraftLevels();
}
function gymEditUI(id) {
  let g = adminGyms.find((x) => x.id === id);
  if (!g) return;
  show(
    `<h2>Editar rocódromo</h2><form id="gymedit"><label>Nombre<input name="name" value="${esc(g.name)}" required></label><label>Ciudad<input name="city" value="${esc(g.city)}" required></label>${gymFields(g)}<label><input type="checkbox" class="check" name="active" ${g.active ? 'checked' : ''}> Activo</label><button class="primary">Guardar</button></form>${btn('Atrás', 'gymAdminUI()')}`,
  );
  form('#gymedit', async (f) => {
    await q(
      api.rpc('admin_update_gym', {
        target_gym: id,
        new_name: f.get('name'),
        new_city: f.get('city'),
        new_active: f.has('active'),
        details: gymDetails(f),
      }),
    );
    closeModal();
    if (!(await boot(user))) return;
    go('Admin');
    toast('Rocódromo actualizado');
  });
}
function adminView() {
  return (
    administration() +
    (!beta && globalAdmin
      ? `<section class="panel"><h2>Soporte y sugerencias</h2><p class="muted">Mensajes, respuestas y seguimiento de incidencias.</p>${btn('Abrir bandeja de soporte', 'supportList(true)', 'primary')}</section><section class="panel"><h2>Denuncias de comunidad</h2>${btn('Revisar denuncias','socialAdminReports()','primary')}</section>`
      : '')
  );
}

async function leaderboardRows(id) {
  const list = await pages(
    () => api.rpc('league_standings', { target_season: id }, { count: 'exact' }),
    'user_id',
  );
  return list.sort((a, b) => a.general_position - b.general_position);
}

function rankLine(x, scope, name) {
  const flashes = x[scope + '_flashes'];
  return `<div class="rank"><span>${esc(x[scope + '_position'])}</span><span>${esc(name)}${x.user_id === user.id ? ' (tú)' : ''}${flashes == null ? '' : `<br><small>${esc(flashes)} ${flashes === 1 ? 'flash puntuable' : 'flashes puntuables'}</small>`}</span><strong>${esc(x[scope + '_points'])}</strong></div>`;
}
function divisionHistory(rows, names) {
  return [...new Set(rows.map((r) => r.division_id))]
    .map(
      (id) =>
        `<h3>División ${esc(grade(id).name || 'del centro')}</h3>` +
        rows
          .filter((r) => r.division_id === id)
          .sort((a, b) => a.division_position - b.division_position)
          .map((r) => rankLine(r, 'division', names(r)))
          .join(''),
    )
    .join('');
}
// El formulario permanece ligado a la versión que se mostró. El servidor calcula puestos y premios.
function correctionForm(id, rows, label) {
  if (!globalAdmin || !rows.length) return;
  const revision = rows[0].revision;
  if (!Number.isInteger(revision) || rows.some((x) => x.revision !== revision)) {
    toast('La clasificación ha cambiado. Actualiza el historial.');
    return;
  }
  const input = (i, key, title, max, value) =>
    `<label>${title}<input type="number" step="1" min="0" max="${max}" name="${key}_${i}" value="${esc(value)}" required></label>`;
  show(`<h2>Corregir liga cerrada</h2><p>Revisión ${revision}. Usa el acta de la temporada. Completa los flashes desconocidos solo si están documentados. Se recalcularán los puestos y las medallas de toda la liga.</p>
    <form id="correct-season"><label>Motivo y referencia del acta<textarea required maxlength="1000" name="reason"></textarea></label>
    ${rows
      .map(
        (r, i) => `<fieldset class="panel"><legend>${esc(label(r))} · ${esc(r.user_id.slice(-8))}</legend>
      ${input(i, 'gp', 'Puntos generales', 77309411280, r.general_points)}
      ${input(i, 'gb', 'Bloques generales', 30, r.general_blocks)}
      ${input(i, 'gf', 'Flashes generales', 30, r.general_flashes)}
      <label>División<select required name="grade_${i}">${grades
        .filter((g) => g.gym_id === gym)
        .map(
          (g) =>
            `<option value="${tokenId(g.id)}" ${r.division_id === g.id ? 'selected' : ''}>${esc(g.name)}</option>`,
        )
        .join('')}</select></label>
      ${input(i, 'db', 'Bloques de división', 30, r.division_blocks)}
      ${input(i, 'df', 'Flashes de división', 30, r.division_flashes)}</fieldset>`,
      )
      .join('')}
      <p>En división se asignan 10 puntos por bloque y 2 adicionales por flash.</p>
      <button class="primary">Registrar corrección</button></form>${btn('Cancelar', 'closeModal()')}`);
  const version = dialogVersion;
  form('#correct-season', async (f) => {
    if (!globalAdmin || !modal.open || version !== dialogVersion) return;
    const reason = f.get('reason').trim();
    if (!reason) throw Error('Escribe una justificación.');
    const revised = rows.map((r, i) => {
      const get = (k) => Number(f.get(k + '_' + i));
      const gb = get('gb'),
        db = get('db'),
        gf = get('gf'),
        df = get('df');
      if (gf > gb || db > gb || df > db || (gb < 30 && (df > gf || db - df > gb - gf)))
        throw Error('Revisa bloques y flashes de ' + label(r));
      return {
        user_id: r.user_id,
        division_id: f.get('grade_' + i),
        general_points: get('gp'),
        division_points: db * 10 + df * 2,
        general_blocks: gb,
        division_blocks: db,
        general_flashes: gf,
        division_flashes: df,
      };
    });
    if (!revised.some((r, i) => Object.keys(r).some((k) => r[k] !== rows[i][k])))
      throw Error('No hay cambios que registrar.');
    if (
      !confirm(
        '¿Confirmar la rectificación del acta y actualizar los premios? Quedará registrada con tu cuenta.',
      )
    )
      return;
    const n = await q(
      api.rpc('correct_season', {
        target_season: id,
        expected_revision: revision,
        justification: reason,
        corrected_rows: revised,
      }),
    );
    if (version === dialogVersion) closeModal();
    await refresh();
    toast(`Corrección registrada. ${n} medallas vigentes.`);
  });
}
