'use strict';
function editProfile() {
  show(
    `<h2>Editar perfil</h2><form id="edit"><label>Nombre de usuario<input name="username" required pattern="[a-zA-Z0-9_]{3,25}" title="Entre 3 y 25 letras sin tilde, números o guion bajo, sin espacios" value="${esc(profile.username)}"><small>3–25 caracteres: letras sin tilde, números y guion bajo (_). Sin espacios.</small></label><label>Bio<textarea name="bio">${esc(profile.bio)}</textarea></label><label>Escalo desde<input type="month" name="since" value="${esc(profile.climbing_since?.slice(0, 7))}"></label><label>Privacidad<select name="privacy">${['public', 'followers', 'private'].map((x, i) => `<option value="${x}" ${profile.privacy === x ? 'selected' : ''}>${['Público', 'Seguidores aprobados', 'Privado'][i]}</option>`).join('')}</select></label><button class="primary">Guardar</button></form>${btn('Cancelar', 'closeModal()')}`,
  );
  form('#edit', async (f) => {
    await persistProfile(
      api
        .from('profiles')
        .update({
          display_name: f.get('username').toLowerCase(),
          username: f.get('username').toLowerCase(),
          bio: f.get('bio'),
          climbing_since: f.get('since') ? f.get('since') + '-01' : null,
          privacy: f.get('privacy'),
        })
        .eq('id', user.id)
        .eq('edit_version', profile.edit_version)
        .select()
        .maybeSingle(),
    );
    closeModal();
    render();
  });
}
function editLevel(g) {
  show(
    `<h2>Nivel habitual</h2><form id="level"><select aria-label="Nivel" name="grade" id="levelgrade">${gradeOptions(g)}</select><button class="primary">Guardar</button></form>${btn('Cancelar', 'closeModal()')}`,
  );
  $('#levelgrade').value = favorites.find((x) => x.gym_id === g)?.declared_grade_id || '';
  form('#level', async (f) => {
    await q(api.rpc('save_user_gym', { target_gym: g, target_grade: f.get('grade') || null }));
    closeModal();
    if (await boot(user)) go('Perfil');
  });
}
function addGym() {
  let options = gyms.filter((g) => !favorites.some((f) => f.gym_id === g.id));
  if (!options.length) {
    toast('Ya tienes todos los rocódromos');
    return;
  }
  show(
    `<h2>Añadir rocódromo</h2><form id="addgym"><select aria-label="Centro" id="ag" name="gym">${options.map((g) => `<option value="${tokenId(g.id)}">${esc(g.name)}</option>`).join('')}</select><select aria-label="Nivel" id="agr" name="grade"></select><button class="primary">Añadir</button></form>${btn('Cancelar', 'closeModal()')}`,
  );
  let change = () => ($('#agr').innerHTML = gradeOptions($('#ag').value));
  $('#ag').onchange = change;
  change();
  form('#addgym', async (f) => {
    await q(api.rpc('save_user_gym', { target_gym: f.get('gym'), target_grade: f.get('grade') || null }));
    closeModal();
    if (await boot(user)) go('Perfil');
  });
}
function theme() {
  document.body.classList.toggle('light');
  prefs.setItem('sendit-theme', document.body.classList.contains('light') ? 'light' : 'dark');
}
function primaryGym(id) {
  run(async () => {
    await q(api.rpc('set_primary_gym', { target_gym: id }));
    if (await boot(user)) go('Perfil');
  });
}
function removeGym(id) {
  if (!confirm('¿Quitar de favoritos? Se conservarán tus entrenamientos.')) return;
  run(async () => {
    await q(api.rpc('remove_favorite_gym', { target_gym: id }));
    if (await boot(user)) go('Perfil');
  });
}
async function loadProfileExtras() {
  const uid = user.id,
    area = $('#level-area'),
    medalArea = $('#medal-area'),
    avatar = $('#avatar-area');
  const active = () => user?.id === uid && tab === 'Perfil' && area && area === $('#level-area');
  async function levelsTask() {
    try {
      const levels = await pool(favorites, 4, async (f) => ({
        f,
        l: (await q(api.rpc('get_my_gym_level', { target_gym: f.gym_id })))[0],
      }));
      if (active())
        area.innerHTML = beta
          ? levels
              .map(
                ({ f, l }) =>
                  `<p>${esc(gyms.find((g) => g.id === f.gym_id)?.name || 'Rocódromo')} · ${dot(l?.estimated_grade_id)}${esc(grade(l?.estimated_grade_id).name || 'Nivel por determinar')}</p>`,
              )
              .join('') || 'Nivel por determinar'
          : levels.map(({ f, l }) => gymProfileCard(f, l)).join('') ||
            '<p class="muted">Todavía no tienes rocódromos favoritos.</p>';
    } catch (e) {
      if (e !== obsolete && active())
        area.insertAdjacentHTML('beforeend', '<p>No se pudo actualizar el nivel.</p>');
    }
  }
  async function medalsTask() {
    try {
      let m;
      try {
        m = await pages(() =>
          api
            .from('medals')
            .select('*,seasons(name,gym_id,starts_on,ends_on)', { count: 'exact' })
            .eq('user_id', uid),
        );
      } catch (e) {
        if (e === obsolete) return;
        // El historial básico sigue disponible si falla la relación con temporadas.
        m = await pages(() => api.from('medals').select('*', { count: 'exact' }).eq('user_id', uid));
      }
      if (!active() || !medalArea) return;
      $('#medal-area').innerHTML =
        m
          .map((x) => {
            let colors = ['#EBC34B', '#D1D8DE', '#C88D61'],
              c = colors[x.position - 1],
              s = x.seasons,
              g = gyms.find((g) => g.id === s?.gym_id),
              category =
                x.category === 'general'
                  ? 'General'
                  : grade(String(x.category || '').replace('division:', '')).name || 'División';
            return `<div class="row medal-row"><svg viewBox="0 0 70 82" width="58" aria-hidden="true"><path d="M15 2H30L43 34L28 42ZM55 2H40L27 34L42 42Z" fill="#467D80"/><circle cx="35" cy="53" r="27" fill="${c}"/><circle cx="35" cy="53" r="22" fill="none" stroke="#0004"/><text x="35" y="63" font-size="28" font-weight="800" text-anchor="middle" fill="#141618">${esc(x.position)}</text></svg><div><strong>${['Oro', 'Plata', 'Bronce'][x.position - 1]} · ${esc(category)}</strong><br><small>${esc(g?.name || 'Rocódromo')} · ${esc(s?.name || 'Temporada')}</small></div></div>`;
          })
          .join('') || 'Todavía no tienes medallas.';
    } catch (e) {
      if (e !== obsolete && active() && medalArea) medalArea.textContent = 'Medallas sin actualizar.';
    }
  }
  async function avatarTask() {
    if (!profile.avatar_url) return;
    try {
      const url = await q(api.storage.from('avatars').createSignedUrl(profile.avatar_url, 3600));
      if (active() && avatar)
        avatar.innerHTML = `<img style="width:76px;height:76px;object-fit:cover;border-radius:50%" alt="Foto de perfil" src="${esc(url.signedUrl)}">`;
    } catch (e) {
      if (e !== obsolete && active() && avatar) avatar.title = 'Foto no disponible';
    }
  }
  await Promise.all([levelsTask(), medalsTask(), avatarTask()]);
}
function avatarUI() {
  show(
    `<h2>Foto de perfil</h2><form id="avatarform"><label>Elegir foto<input name="photo" type="file" accept="image/*" required></label><button class="primary">Guardar foto</button></form>${profile.avatar_url ? btn('Quitar foto', 'removeAvatar()') : ''}${btn('Cerrar', 'closeModal()')}`,
  );
  form('#avatarform', async (f) => {
    let blob = await compress(f.get('photo'));
    if (blob.size > 1000000) throw Error('La foto supera 1 MB');
    let path = `${user.id}/${crypto.randomUUID()}.jpg`,
      old = profile.avatar_url;
    await q(api.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg' }));
    await persistProfile(
      api
        .from('profiles')
        .update({ avatar_url: path })
        .eq('id', user.id)
        .eq('edit_version', profile.edit_version)
        .select()
        .maybeSingle(),
    );
    closeModal();
    render();
    if (old) await retireAvatar(old);
  });
}
function removeAvatar() {
  run(async () => {
    let old = profile.avatar_url;
    await persistProfile(
      api
        .from('profiles')
        .update({ avatar_url: null })
        .eq('id', user.id)
        .eq('edit_version', profile.edit_version)
        .select()
        .maybeSingle(),
    );
    closeModal();
    render();
    if (old) await retireAvatar(old);
  });
}
async function retireAvatar(old) {
  if (!old.startsWith(user.id + '/')) {
    toast('No se pudo verificar el propietario de la foto anterior.');
    return;
  }
  try {
    await q(api.storage.from('avatars').remove([old]));
  } catch (e) {
    if (e === obsolete) throw e;
    toast('Perfil guardado. No se confirmó la retirada de la foto anterior.');
  }
}
let earnedKeys = [],
  notificationReads = [],
  notificationItems = [],
  gymDraft = [];
const achievementGroups = [
  [
    'send',
    'Encadenamientos',
    [1, 10, 50, 100, 500, 1000],
    ['Primer send', 'Despegando', 'Imparable', 'Centenario', 'Máquina', 'Leyenda'],
    '✓',
  ],
  [
    'flash',
    'Flashes',
    [1, 10, 50, 100, 250, 500],
    ['Primer flash', 'Chispa', 'Relámpago', 'Tormenta', 'Alta tensión', 'Electrizante'],
    'ϟ',
  ],
  [
    'session',
    'Constancia',
    [1, 10, 25, 50, 100, 250],
    ['El comienzo', 'Creando hábito', 'Constancia', 'Vida vertical', 'Modo escalada', 'Veteranía'],
    '◷',
  ],
];
const specialAchievements = [
  ['project', 'Proyecto resuelto', 'Completar tu primer proyecto', '◎'],
  ['explore', 'Exploración', 'Escalar en 3 rocódromos', '⌖'],
  ['debut', 'Debut', 'Completar tu primera liga', '♜'],
  ['promotion', 'Nuevo nivel', 'Ascender de división', '↗'],
  ['versatile', 'Todoterreno', 'Completar 5 niveles en una sesión', '▦'],
  ['community', 'Comunidad', 'Primera propuesta aprobada', '✓'],
];
function achievementCard(key, title, description, symbol, color = '#F2C230', progress = null) {
  let ok = earnedKeys.includes(key);
  return `<div class="achievement-v3 ${ok ? 'unlocked' : 'locked'}"><div class="achievement-symbol" style="--award:${esc(color)}">${esc(symbol)}</div><strong>${esc(title)}</strong><small>${esc(description)}</small>${progress !== null ? `<progress max="100" value="${Math.min(100, progress)}"></progress>` : ''}<small>${ok ? 'Desbloqueado' : 'Pendiente'}</small></div>`;
}
function achievementsUI() {
  let a = usableAttempts(null).filter((a) =>
      allBlockMeta
        .concat(blocks)
        .some((b) => b.id === a.block_id && b.approved_at && ['active', 'archived'].includes(b.status)),
    ),
    first = new Map();
  for (let x of [...a].sort((a, b) => byTime(a, b))) if (!first.has(x.block_id)) first.set(x.block_id, x);
  let counts = {
    send: new Set(a.filter((x) => x.successful).map((x) => x.block_id)).size,
    flash: [...first.values()].filter((x) => x.successful).length,
    session: sessions.filter((s) => s.ended_at).length,
  };
  show(
    `<h2>Mis logros</h2><p>${earnedKeys.length} desbloqueados · personales y permanentes</p>${achievementGroups.map(([key, label, ns, names, icon]) => `<h3>${label}</h3><div class="awards-grid">${ns.map((n, i) => achievementCard(key + ':' + n, names[i], `${n} ${label.toLowerCase()}`, icon + ' ' + n, key === 'session' ? '#80BDB1' : '#F2C230', (100 * counts[key]) / n)).join('')}</div>`).join('')}<h3>Niveles · ${esc(gyms.find((g) => g.id === gym)?.name)}</h3><div class="awards-grid">${grades
      .filter((g) => g.gym_id === gym)
      .map((g) => achievementCard('grade:' + g.id, g.name, 'Primer bloque de este nivel', '●', g.hex_color))
      .join(
        '',
      )}</div><h3>Especiales</h3><div class="awards-grid">${specialAchievements.map(([k, t, d, i]) => achievementCard(k, t, d, i)).join('')}</div>${btn('Cerrar', 'closeModal()')}`,
  );
}
function exportHistoryCSV() {
  const meta = new Map([...allBlockMeta, ...blocks].map((b) => [b.id, b]));
  let rows = [['Fecha', 'Rocódromo', 'Bloque', 'Nivel', 'Encadenado', 'Entrenamiento']];
  for (let a of attempts) {
    let b = meta.get(a.block_id);
    rows.push([
      a.attempted_at,
      gyms.find((g) => g.id === a.gym_id)?.name || a.gym_id,
      a.block_id,
      grade(b?.grade_id).name || '',
      a.successful ? 'Sí' : 'No',
      a.session_id || '',
    ]);
  }
  let cell = (v) =>
    '"' +
    String(v ?? '')
      .replace(/^[=+\-@\t\r]/, "'$&")
      .replace(/"/g, '""') +
    '"';
  let blob = new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
    url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = 'sendit-historial.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function gymProfileCard(f, l) {
  let g = gyms.find((x) => x.id === f.gym_id),
    decl = f.declared_grade_id,
    est = l?.estimated_grade_id;
  return `<article class="gym-profile-card"><div class="row"><div class="grow"><h3>${esc(g?.name || 'Rocódromo')}</h3><small>${f.is_primary ? '★ Rocódromo principal' : 'Favorito'}</small></div></div><div class="gym-profile-level"><div><small>Nivel habitual · elegido por ti</small><strong>${decl ? dot(decl) : ''}${esc(grade(decl).name || 'Sin declarar')}</strong></div>${btn('Cambiar nivel', `editLevel('${tokenId(f.gym_id)}')`)}</div><div class="gym-profile-level"><div><small>Nivel estimado · calculado por Sendit</small><strong>${est ? dot(est) : ''}${esc(grade(est).name || 'Por determinar')}</strong></div>${'<button aria-label="Explicación del nivel" onclick="levelHelp()">ⓘ</button>'}</div>${!est ? '<small>Encadena 3 bloques distintos y aprobados del mismo nivel en los últimos 3 meses para obtener una estimación.</small>' : ''}<div class="profile-settings" style="margin-top:12px">${f.is_primary ? '' : btn('Hacer principal', `primaryGym('${tokenId(f.gym_id)}')`)}${btn('Quitar de favoritos', `removeGym('${tokenId(f.gym_id)}')`)}</div></article>`;
}
function levelHelp() {
  show(
    `<h2>¿Qué significa mi nivel?</h2><p><strong>Nivel habitual:</strong> el que eliges según lo que sueles escalar. Puedes cambiarlo.</p><p><strong>Nivel estimado:</strong> el nivel más alto del que has encadenado al menos tres bloques distintos y aprobados durante los últimos tres meses, en este rocódromo. Si no hay datos suficientes, aparece «Por determinar».</p><p><strong>División de liga:</strong> tu categoría competitiva. Al inscribirte se usa el mayor entre el nivel habitual y el estimado. Los ascensos se calculan con tu historial y no puedes bajar manualmente durante la temporada.</p>${btn('Entendido', 'closeModal()', 'primary')}`,
  );
}
function awardSymbol(kind, n, color) {
  let glyph =
    kind === 'send'
      ? '<path d="M30 58l10 10 18-21" fill="none" stroke="' +
        color +
        '" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'
      : kind === 'flash'
        ? '<path d="M48 13L30 37H43L38 51L61 28H46Z" fill="' + color + '"/>'
        : kind === 'session'
          ? '<rect x="28" y="18" width="32" height="28" rx="4" fill="none" stroke="' +
            color +
            '" stroke-width="3"/><path d="M28 27H60M35 14V23M53 14V23" stroke="' +
            color +
            '" stroke-width="3" stroke-linecap="round"/>'
          : kind === 'grade'
            ? '<path d="M24 33Q17 22 37 19Q55 13 67 34Q77 48 53 64Q41 75 29 56Z" fill="' +
              color +
              '" stroke="#ffffff88"/><circle cx="44" cy="41" r="4" fill="#15383e" stroke="#888"/>'
            : `<text x="44" y="57" font-size="37" font-weight="800" text-anchor="middle" fill="${color}">${esc(n)}</text>`;
  let number = ['send', 'flash', 'session'].includes(kind)
    ? `<text x="44" y="${kind === 'send' ? 48 : 72}" font-size="${String(n).length > 3 ? 21 : 27}" text-anchor="middle" font-weight="850" fill="white">${n}</text>`
    : '';
  return `<svg class="award-symbol" viewBox="0 0 88 88" aria-hidden="true"><path d="M44 3L79 23V65L44 85L9 65V23Z" fill="#15383e" stroke="${color === '#171717' ? '#777' : color}" stroke-width="3"/><path d="M44 10L72 27V61L44 78L16 61V27Z" fill="none" stroke="${color}" stroke-opacity=".35"/>${glyph}${number}</svg>`;
}
function awardCard(key, title, description, kind, symbol, color, current, target) {
  let ok = earnedKeys.includes(key),
    v = ok ? target : Math.max(0, Math.min(target, current || 0));
  return `<article class="achievement-v3 ${ok ? 'unlocked' : 'locked'}">${awardSymbol(kind, symbol, color)}<strong>${esc(title)}</strong><small>${esc(description)}</small><b class="award-count" style="font-size:16px">${v}/${target}</b><div class="award-progress" role="progressbar" aria-label="${esc(title)}" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${v}"><i style="width:${(100 * v) / target}%"></i></div><span class="award-status ${ok ? 'done' : ''}">${ok ? '✓ Desbloqueado' : v === target ? 'Por confirmar' : 'Pendiente'}</span></article>`;
}
function awardCollection() {
  let meta = new Map(allBlockMeta.concat(blocks).map((b) => [b.id, b])),
    a = usableAttempts(null).filter(
      (x) =>
        ['active', 'archived'].includes(meta.get(x.block_id)?.status) && meta.get(x.block_id)?.approved_at,
    ),
    first = new Map(),
    done = a.filter((x) => x.successful);
  for (let x of [...a].sort((a, b) => byTime(a, b))) if (!first.has(x.block_id)) first.set(x.block_id, x);
  let counts = {
      send: new Set(done.map((x) => x.block_id)).size,
      flash: [...first.values()].filter((x) => x.successful).length,
      session: sessions.filter((s) => s.ended_at).length,
    },
    bySession = new Map();
  for (let x of done) {
    if (!x.session_id) continue;
    let set = bySession.get(x.session_id) || new Set();
    set.add(meta.get(x.block_id)?.grade_id);
    bySession.set(x.session_id, set);
  }
  let relevantGyms = new Set([...favorites.map((f) => f.gym_id), gym, ...attempts.map((a) => a.gym_id)]),
    gs = grades.filter((g) => relevantGyms.has(g.gym_id) || earnedKeys.includes('grade:' + g.id));
  let keys = [
      ...achievementGroups.flatMap(([k, , ns]) => ns.map((n) => k + ':' + n)),
      ...gs.map((g) => 'grade:' + g.id),
      ...specialAchievements.map((x) => x[0]),
    ],
    unlocked = keys.filter((k) => earnedKeys.includes(k)).length;
  let specials = {
    explore: new Set(usableAttempts(null).map((a) => a.gym_id)).size,
    versatile: Math.max(0, ...[...bySession.values()].map((s) => s.size)),
  };
  return `<section class="panel"><div class="row"><h2 class="grow">Mis logros</h2>${awardsReady ? '' : '<small>Desbloqueos sin sincronizar</small>'}<span class="award-count">${unlocked}/${keys.length}</span></div><small>Logros desbloqueados · personales y permanentes</small><div class="award-total"><div class="award-progress"><i style="width:${(100 * unlocked) / Math.max(1, keys.length)}%"></i></div></div>${achievementGroups.map(([k, label, ns, names]) => `<h3 class="award-category">${label}</h3><div class="awards-grid">${ns.map((n, i) => awardCard(k + ':' + n, names[i], `${n} ${k === 'send' ? 'bloques distintos' : k === 'flash' ? 'flashes' : 'entrenamientos'}`, k, n, k === 'session' ? '#80BDB1' : k === 'send' ? ['#80BDB1', '#80BDB1', '#C58B62', '#C7CDD4', '#F2C230', '#F2C230'][i] : '#F2C230', counts[k], n)).join('')}</div>`).join('')}${[
    ...new Set(gs.map((g) => g.gym_id)),
  ]
    .map(
      (id) =>
        `<h3 class="award-category">Dificultad · ${esc(gyms.find((g) => g.id === id)?.name || 'Rocódromo')}</h3><div class="awards-grid">${gs
          .filter((g) => g.gym_id === id)
          .sort((a, b) => a.difficulty_order - b.difficulty_order)
          .map((g) =>
            awardCard(
              'grade:' + g.id,
              g.name,
              'Primer bloque de este nivel',
              'grade',
              '',
              /^#[0-9a-f]{6}$/i.test(g.hex_color) ? g.hex_color : '#888888',
              0,
              1,
            ),
          )
          .join('')}</div>`,
    )
    .join(
      '',
    )}<h3 class="award-category">Especiales</h3><div class="awards-grid">${specialAchievements.map(([k, t, d, i], idx) => awardCard(k, t, d, 'special', i, ['#AE91DB', '#80BDB1', '#F2C230', '#92B5DE', '#ED9566', '#80BDB1'][idx], specials[k] || 0, k === 'explore' ? 3 : k === 'versatile' ? 5 : 1)).join('')}</div><small>Los encadenamientos y flashes de logros se calculan sobre bloques aprobados. Los niveles se adaptan a cada rocódromo.</small></section>`;
}
function betaSummary() {
  let n = new Set(attempts.filter((a) => a.successful).map((a) => a.block_id)).size;
  return `<div class="hero"><h2>${esc(profile.username)}</h2><p>@${esc(profile.username)}</p><p>${esc(profile.bio)}</p>${btn('Editar perfil', 'editProfile()')}</div><div class="grid"><div class="panel"><div class="stat">${n}</div>Bloques globales</div><div class="panel"><div class="stat">${attempts.length}</div>Pegues globales</div></div><h2>Mis rocódromos</h2>${favorites.map((f) => `<div class="panel">${esc(gyms.find((g) => g.id === f.gym_id)?.name)} ${f.is_primary ? '· Principal' : ''}<p>${dot(f.declared_grade_id)}${esc(grade(f.declared_grade_id).name || 'Sin nivel')}</p>${btn('Cambiar nivel', `editLevel('${tokenId(f.gym_id)}')`)}</div>`).join('')}${btn('Añadir rocódromo', 'addGym()')}${globalAdmin || roles.length ? btn('Administración', "go('Admin')", 'primary') : ''}<div class="panel">${btn('Cambiar apariencia', 'theme()')}${btn('Cerrar sesión', 'logout()')}</div>`;
}
function betaProfile() {
  return (
    `<div class="panel row"><div id="avatar-area" class="grow">Foto de perfil</div>${btn('Cambiar foto', 'avatarUI()')}</div>` +
    (betaSummary() +
      `<div class="panel"><h3>Gestionar favoritos</h3>${favorites.map((f) => `<div class="row"><span class="grow">${esc(gyms.find((g) => g.id === f.gym_id)?.name || 'Rocódromo')}</span>${f.is_primary ? 'Principal' : btn('Hacer principal', `primaryGym('${tokenId(f.gym_id)}')`)}${btn('Quitar', `removeGym('${tokenId(f.gym_id)}')`)}</div>`).join('')}</div>`) +
    `<div class="panel"><h3>Nivel estimado</h3><div id="level-area">Calculando…</div></div><div class="panel"><h3>Medallas</h3><div id="medal-area">Cargando…</div></div>` +
    `<section class="panel"><h3>Logros personales</h3><p>${earnedKeys.length} desbloqueados</p>${btn('Ver colección de logros', 'achievementsUI()')}</section>` +
    `<section class="panel"><h3>Mis datos</h3>${btn('Exportar historial CSV', 'exportHistoryCSV()')}</section>`
  );
}
function profileView() {
  if (beta) return betaProfile();
  return (
    `<section class="hero profile-cover"><div id="avatar-area" class="avatar-slot">${esc((profile.username || '?').slice(0, 2).toUpperCase())}</div><div class="grow"><h2>@${esc(profile.username)}</h2>${profile.bio ? `<p>${esc(profile.bio)}</p>` : ''}${globalAdmin ? '<small>Admin Sendit</small>' : ''}<div class="row profile-actions">${btn('Cambiar foto', 'avatarUI()')}${btn('Editar perfil', 'editProfile()')}</div></div></section><section class="panel"><div class="row"><h2 class="grow">Medallas destacadas</h2>${btn('Elegir', 'socialChooseAwards()')}</div><div id="social-featured">Cargando…</div></section><section class="panel"><div class="row"><h2 class="grow">Mis rocódromos</h2>${btn('+ Añadir', 'addGym()')}</div><div id="level-area">${favorites.map((f) => gymProfileCard(f, null)).join('') || '<p>Sin favoritos.</p>'}</div></section><section class="panel"><h2>Medallas de liga</h2><div id="medal-area">Cargando…</div><h3>Ligas privadas</h3><div id="private-medals">Cargando…</div></section>${awardCollection()}<section class="panel"><h2>Ajustes</h2><div class="profile-settings">${btn('Privacidad social', 'socialSettings()', 'primary')}${btn('Privacidad y datos personales','legalSettings()')}${btn('Cambiar apariencia', 'theme()')}${btn('Exportar historial CSV', 'exportHistoryCSV()')}${globalAdmin || roles.length ? btn('Administración', "go('Admin')", 'primary') : ''}${btn('Cerrar sesión', 'logout()')}</div></section>` +
    `<section class="panel"><h2>Ayuda y contacto</h2><p class="muted">Cuéntanos qué podemos mejorar.</p>${btn('Enviar mensaje', 'supportForm()', 'primary')} ${btn('Mis solicitudes', 'supportList(false)')}</section>`
  );
}

async function persistProfile(request) {
  const next = await q(request);
  if (!next) throw Error('Perfil modificado. Conserva los cambios y actualiza antes de volver a guardar.');
  profile = next;
}
