'use strict';
// Social 0.9: no acceso directo a tablas sociales. Todas las lecturas/escrituras usan RPC.
const socialFields = {
  session: 'Entrenamientos terminados', achievement: 'Logros personales', maximum: 'Nuevos máximos de dificultad', medal: 'Premios de liga',
  attempts: 'Pegues', completed: 'Bloques encadenados', flashes: 'Flashes', sessions: 'Número de entrenamientos',
  duration: 'Tiempo de escalada', levels: 'Niveles habituales', projects: 'Proyectos en común'
};
const socialActions = {session:'Terminó un entrenamiento',achievement:'Desbloqueó un logro',maximum:'Nuevo máximo de dificultad',medal:'Ganó una medalla de liga'};
function socialAwardName(key) {
  key=String(key||'').replace(/^achievement:/,'');
  for(const [kind,,ns,names] of achievementGroups) {
    const index=ns.findIndex(n=>kind+':'+n===key);
    if(index>=0) return names[index];
  }
  const special=specialAchievements.find(a=>a[0]===key);
  if(special) return special[1];
  if(key.startsWith('grade:')) return 'Nivel '+(grade(key.slice(6)).name||'desbloqueado');
  return 'Logro personal';
}
function socialAwardCard(a) {
  const league=a.kind==='league', medal=['🥇','🥈','🥉'][Number(a.position)-1]||'🏅';
  return '<div class="social-medal"><span aria-hidden="true">'+(league?medal:'🏅')+'</span><strong>'+esc(league?a.position+'º · '+a.label:socialAwardName(a.label))+'</strong><small>'+esc(league?[a.gym_name,a.category==='private'?'Liga privada':a.category==='general'?'General':'División',a.earned_at?new Date(a.earned_at).getFullYear():''].filter(Boolean).join(' · '):'Logro personal')+'</small></div>';
}
const socialMetricLabel={attempts:'Pegues',completed:'Encadenados',flashes:'Flashes',sessions:'Entrenamientos',duration:'Tiempo'};
function socialMetrics(stats={}) {
  const pairs=Object.entries(stats||{}).filter(([k,v])=>k in socialMetricLabel&&typeof v==='number');
  const metrics=pairs.map(([k,v])=>'<div><strong>'+esc(k==='duration'?Math.floor(v/3600)+' h '+Math.floor(v%3600/60)+' min':v)+'</strong><small>'+socialMetricLabel[k]+'</small></div>').join('');
  return (metrics?'<div class="social-metrics">'+metrics+'</div>':'')+(Array.isArray(stats?.levels)?'<p>'+stats.levels.map(l=>esc(l.gym)+' · '+esc(l.grade||'Sin nivel')).join('<br>')+'</p>':'');
}
function communitySocial() {
  return '<div class="row"><h2 class="grow">Comunidad</h2>'+btn('Conexiones','followList()')+'</div><div class="social-tabs"><button class="primary" data-social-tab="feed" onclick="socialTab(\'feed\')">Actividad</button><button data-social-tab="discover" onclick="socialTab(\'discover\')">Descubrir</button></div><div id="social-view"><p class="muted">Cargando actividad…</p></div>';
}
function socialTab(kind) {
  const area=$('#social-view');
  if(!area)return;
  document.querySelectorAll('[data-social-tab]').forEach(b=>b.classList.toggle('primary',b.dataset.socialTab===kind));
  if(kind==='feed') {area.innerHTML='<p class="muted">Cargando actividad…</p>'; socialLoadFeed(area,0); return;}
  area.innerHTML='<section class="panel"><h3>Buscar personas</h3><form id="social-search"><label>Nombre de usuario<input id="social-searchtext" minlength="2" maxlength="25" required placeholder="@usuario"></label><button class="primary">Buscar</button></form><div id="social-searchresults"></div></section><section class="panel"><h3>En '+esc(gyms.find(g=>g.id===gym)?.name||'tu rocódromo')+'</h3><p class="muted">Perfiles públicos y conexiones autorizadas.</p><div id="social-gymresults">Cargando…</div></section>';
  form('#social-search',async()=>{const r=$('#social-searchresults'),value=$('#social-searchtext').value.trim().replace(/^@/,''); if(value.length<2)return toast('Introduce al menos dos caracteres'); const rows=await q(api.rpc('search_users',{search_text:value})); if(r?.isConnected)r.innerHTML=socialPeople(rows);});
  const target=$('#social-gymresults');
  q(api.rpc('sendit_social_discover',{target_gym:gym})).then(rows=>{if(target?.isConnected)target.innerHTML=socialPeople(rows);}).catch(e=>{if(target?.isConnected&&e!==obsolete)target.textContent='No se pudo cargar el rocódromo.';});
}
function socialPeople(rows) {
  return (rows||[]).map(p=>'<div class="social-person"><div class="social-initial">'+esc((p.username||'?').slice(0,2).toUpperCase())+'</div><strong class="grow">@'+esc(p.username)+'</strong>'+btn('Ver perfil',"socialOpenProfile('"+tokenId(p.id)+"')")+'</div>').join('')||'<p class="muted">No hay perfiles disponibles.</p>';
}
function socialActivityCard(a) {
  const id=tokenId(a.id),own=a.user_id===user.id;
  const label=a.kind==='achievement'?socialAwardName(a.label):a.label;
  return '<article class="panel social-event" data-activity="'+id+'"><div class="social-person"><div class="social-initial" data-social-avatar="'+id+'">'+esc((a.username||'?').slice(0,2).toUpperCase())+'</div><div class="grow"><button class="social-name" onclick="socialOpenProfile(\''+tokenId(a.user_id)+'\')">@'+esc(a.username)+'</button><small>'+esc(date(a.created_at))+(own&&a.hidden?' · Solo tú':'')+'</small></div></div><h3>'+esc(socialActions[a.kind]||'Actividad')+'</h3><p>'+esc(label)+'</p>'+socialMetrics(a.stats)+(a.note?'<p class="social-note">'+esc(a.note)+'</p>':'')+'<div class="social-event-actions">'+(!own?btn((a.liked?'♥ ':'♡ ')+a.likes,"socialLike('"+id+"',"+!a.liked+")",a.liked?'social-liked':''):'<span>♡ '+esc(a.likes)+'</span>')+btn('Comentarios · '+a.comments,"socialComments('"+id+"','"+tokenId(a.user_id)+"')")+(own?btn('Visibilidad',"socialEditActivity('"+id+"')"):'')+'</div></article>';
}
async function socialLoadFeed(area=$('#social-view'),offset=0) {
  if(!area)return;
  try {
    const rows=await q(api.rpc('sendit_social_feed',{page_offset:offset,target_activity:null}));
    if(!area.isConnected||tab!=='Comunidad')return;
    if(!offset)area.innerHTML='';
    area.querySelector('[data-social-more]')?.remove();
    area.insertAdjacentHTML('beforeend',rows.map(socialActivityCard).join('')||(!offset?'<div class="panel"><h3>Tu comunidad empieza aquí</h3><p>Los entrenamientos y logros de las personas que sigues aparecerán en este espacio.</p>'+btn('Descubrir personas',"socialTab('discover')",'primary')+'</div>':''));
    if(rows.length===30)area.insertAdjacentHTML('beforeend','<button data-social-more onclick="socialLoadFeed(document.querySelector(\'#social-view\'),'+(offset+30)+')">Cargar más</button>');
    for(const a of rows) if(a.avatar_url) socialAvatar(area.querySelector('[data-social-avatar="'+tokenId(a.id)+'"]'),a.avatar_url);
  }catch(e){if(e!==obsolete&&area.isConnected)area.innerHTML='<p class="panel">No se pudo cargar la actividad. '+btn('Reintentar',"socialTab('feed')")+'</p>';}
}
async function socialAvatar(slot,path) {
  if(!slot || !path)return;
  try {
    const r=await q(api.storage.from('avatars').createSignedUrl(path,300));
    if(slot?.isConnected&&r?.signedUrl)slot.innerHTML='<img alt="" src="'+esc(r.signedUrl)+'">';
  }catch(e){if(e!==obsolete)console.warn('Avatar no disponible');}
}
function socialOpenProfile(id) {
  return run(async()=>{
    const p=await q(api.rpc('sendit_social_profile',{target:id}));
    if(!p)return toast('Perfil no disponible');
    const own=id===user.id, state=p.following;
    const connection=own?'':state==='accepted'?btn('Dejar de seguir',"socialUnfollow('"+tokenId(id)+"')"):state==='pending'?btn('Cancelar solicitud',"socialUnfollow('"+tokenId(id)+"')"):btn('Seguir',"socialFollow('"+tokenId(id)+"')",'primary');
    show('<div class="social-person"><div id="social-profile-avatar" class="social-initial large">'+esc((p.username||'?').slice(0,2).toUpperCase())+'</div><h2 class="grow">@'+esc(p.username)+'</h2></div>'+connection+(p.visible?'<p class="social-note">'+esc(p.bio||'')+'</p>'+(p.featured?.length?'<h3>Medallas destacadas</h3><div class="social-awards">'+p.featured.map(socialAwardCard).join('')+'</div>':'')+'<h3>Progreso</h3>'+(Object.keys(p.stats||{}).length?socialMetrics(p.stats):'<p class="muted">No hay estadísticas compartidas.</p>')+(p.common_projects?.length?'<h3>Proyectos en común</h3>'+p.common_projects.map(b=>'<p>#'+esc(b.block_number)+' · '+esc(b.grade)+' · '+esc(b.gym)+'</p>').join(''):''):'<p class="panel">Este perfil requiere autorización para ver su progreso.</p>')+(!own?'<div class="social-event-actions">'+btn('Silenciar',"socialRelation('"+tokenId(id)+"','mute')")+btn('Bloquear',"socialRelation('"+tokenId(id)+"','block')")+btn('Denunciar',"socialReport('"+tokenId(id)+"')")+'</div>':''));
    if(p.avatar_url)socialAvatar($('#social-profile-avatar'),p.avatar_url);
  });
}
function socialFollow(id){run(async()=>{await q(api.rpc('request_follow',{target_id:id}));closeModal();toast('Solicitud enviada');});}
function socialUnfollow(id){unfollow(user.id,id);}
function socialRelation(id,operation){
  if(operation==='block'&&!confirm('¿Bloquear esta cuenta? Se eliminará el seguimiento en ambas direcciones.'))return;
  run(async()=>{await q(api.rpc('sendit_social_relation',{target:id,operation}));closeModal();toast('Preferencia guardada');if(tab==='Comunidad')socialTab('feed');});
}
function socialReport(id){
  show('<h2>Denunciar usuario</h2><p>Solo el equipo de moderación verá la denuncia.</p><form id="social-report"><label>Motivo<textarea name="reason" maxlength="500" required></textarea></label><button class="primary">Enviar denuncia</button></form>');
  form('#social-report',async f=>{await q(api.rpc('sendit_social_report',{target:id,reason_text:f.get('reason')}));closeModal();toast('Denuncia enviada');});
}
function socialLike(id,liked){
  run(async()=>{await q(api.rpc('sendit_social_like',{target_activity:id,liked}));const rows=await q(api.rpc('sendit_social_feed',{page_offset:0,target_activity:id}));const el=document.querySelector('[data-activity="'+tokenId(id)+'"]');if(el&&rows[0]){el.outerHTML=socialActivityCard(rows[0]);socialAvatar(document.querySelector('[data-social-avatar="'+tokenId(id)+'"]'),rows[0].avatar_url);}});
}
function socialComments(id,author,offset=0){
  run(async()=>{const rows=await q(api.rpc('sendit_social_comments',{target_activity:id,page_offset:offset}));show('<h2>Comentarios</h2>'+rows.map(c=>'<div class="panel"><strong>@'+esc(c.username)+'</strong><p class="social-note">'+esc(c.message)+'</p><small>'+esc(date(c.created_at))+'</small>'+((c.user_id===user.id||author===user.id)?btn('Eliminar',"socialDeleteComment('"+tokenId(c.id)+"','"+tokenId(id)+"','"+tokenId(author)+"')"):'')+'</div>').join('')+(rows.length===50?btn('Más comentarios',"socialComments('"+tokenId(id)+"','"+tokenId(author)+"',"+(offset+50)+")"):'')+'<form id="social-comment"><label>Tu comentario<textarea name="message" maxlength="500" required></textarea></label><button class="primary">Publicar</button></form>');
    form('#social-comment',async f=>{await q(api.rpc('sendit_social_comment',{target_activity:id,comment_text:f.get('message')}));closeModal();toast('Comentario publicado');if(tab==='Comunidad')socialTab('feed');});
  });
}
function socialDeleteComment(id,activity,author){if(!confirm('¿Eliminar comentario?'))return;run(async()=>{await q(api.rpc('sendit_social_delete_comment',{target_comment:id}));closeModal();toast('Comentario eliminado');if(tab==='Comunidad')socialTab('feed');});}
function socialEditActivity(id){
  run(async()=>{const a=(await q(api.rpc('sendit_social_feed',{page_offset:0,target_activity:id})))[0];if(!a)return toast('Actividad no disponible');show('<h2>Visibilidad de la actividad</h2><form id="social-edit"><label><input class="check" type="checkbox" name="private" '+(a.hidden?'checked':'')+'> Solo yo</label>'+(a.kind==='session'?'<label>Nota del entrenamiento<textarea maxlength="1000" name="note">'+esc(a.note)+'</textarea></label>':'')+'<button class="primary">Guardar</button></form>');form('#social-edit',async f=>{await q(api.rpc('sendit_social_edit_activity',{target_activity:id,private_activity:f.has('private'),activity_note:f.get('note')||''}));closeModal();socialTab('feed');toast('Visibilidad guardada');});});
}
function socialSettings(){
  run(async()=>{const [prefs,relations]=await Promise.all([q(api.rpc('sendit_social_settings')),q(api.rpc('sendit_social_relations'))]);if(!prefs)return toast('Ajustes no disponibles');
    const controls=keys=>keys.map(k=>'<label class="social-toggle"><span>'+esc(socialFields[k])+'</span><input type="checkbox" class="check" name="'+k+'" '+(prefs[k]?'checked':'')+'></label>').join('');
    show('<h2>Privacidad social</h2><form id="social-settings"><h3>Actividad automática</h3><p class="muted">Solo para seguidores aprobados, según la privacidad de tu perfil.</p>'+controls(['session','achievement','maximum','medal'])+'<h3>Estadísticas visibles</h3><p class="muted">Tú eliges qué se muestra a quien tenga acceso a tu perfil.</p>'+controls(['attempts','completed','flashes','sessions','duration','levels','projects'])+'<button class="primary">Guardar preferencias</button></form><h3>Bloqueados</h3>'+((relations?.blocked||[]).map(p=>'<div class="row"><span class="grow">@'+esc(p.username)+'</span>'+btn('Desbloquear',"socialRelation('"+tokenId(p.id)+"','unblock')")+'</div>').join('')||'<p class="muted">Ninguno.</p>')+'<h3>Silenciados</h3>'+((relations?.muted||[]).map(p=>'<div class="row"><span class="grow">@'+esc(p.username)+'</span>'+btn('Dejar de silenciar',"socialRelation('"+tokenId(p.id)+"','unmute')")+'</div>').join('')||'<p class="muted">Ninguno.</p>'));
    form('#social-settings',async f=>{await q(api.rpc('sendit_social_save_settings',{values_json:Object.fromEntries(Object.keys(socialFields).map(k=>[k,f.has(k)]))}));closeModal();toast('Privacidad guardada');});
  });
}
async function socialLoadFeatured(){
  const area=$('#social-featured');if(!area)return;
  try{const r=await q(api.rpc('sendit_social_my_awards'));if(!area.isConnected)return;area.innerHTML='<div class="social-awards">'+(r.featured.map(k=>r.available.find(a=>a.award_key===k)).filter(Boolean).map(socialAwardCard).join('')||'<p class="muted">Destaca hasta tres de tus logros favoritos.</p>')+'</div>';}catch(e){if(e!==obsolete&&area.isConnected)area.textContent='No se pudieron cargar las medallas.';}
}
function socialChooseAwards(){
  run(async()=>{const r=await q(api.rpc('sendit_social_my_awards'));const options=(slot)=>'<option value="">Sin medalla</option>'+r.available.map(a=>'<option value="'+esc(a.award_key)+'" '+(r.featured[slot]===a.award_key?'selected':'')+'>'+esc(a.kind==='league'?a.position+'º · '+a.label+' · '+a.gym_name:socialAwardName(a.label))+'</option>').join('');
    show('<h2>Medallas destacadas</h2><p>Elige hasta tres medallas y su orden.</p><form id="social-featured-form">'+[0,1,2].map(n=>'<label>Posición '+(n+1)+'<select name="slot'+n+'">'+options(n)+'</select></label>').join('')+'<button class="primary">Guardar</button></form>');
    form('#social-featured-form',async f=>{const values=[0,1,2].map(n=>f.get('slot'+n)).filter(Boolean);if(new Set(values).size!==values.length)return toast('Selecciona medallas diferentes');await q(api.rpc('sendit_social_save_featured',{award_keys:values}));closeModal();socialLoadFeatured();toast('Medallas actualizadas');});
  });
}
function socialFinishDialog(){
  const sid=activeSession()?.id;if(!sid)return;
  show('<h2>Terminar entrenamiento</h2><form id="social-finish"><label>Nota del entrenamiento (opcional)<textarea name="note" maxlength="1000" placeholder="¿Cómo ha ido la sesión?"></textarea></label><label class="social-toggle"><span>Solo yo · no compartir en Comunidad</span><input class="check" type="checkbox" name="private"></label><small>Se respetarán también tus preferencias de privacidad.</small><button class="primary">Finalizar entrenamiento</button></form>');
  form('#social-finish',async f=>{if(activeSession()?.id!==sid)throw Error('El entrenamiento ha cambiado');const summary=await q(api.rpc('sendit_social_finish',{target_session:sid,private_session:f.has('private'),session_note:f.get('note')}));await refresh();showSummary(summary);});
}
function socialOpenActivity(id){
  run(async()=>{const a=(await q(api.rpc('sendit_social_feed',{page_offset:0,target_activity:id})))[0];if(!a)return toast('Actividad no disponible');show('<h2>Actividad</h2>'+socialActivityCard(a));});
}
function socialAdminReports(){
  run(async()=>{const rows=await q(api.rpc('sendit_social_admin_reports'));show('<h2>Denuncias de comunidad</h2>'+((rows||[]).map(r=>'<div class="panel"><strong>@'+esc(r.target_name)+'</strong><p>Denunciado por @'+esc(r.reporter_name)+'</p><p class="social-note">'+esc(r.reason)+'</p><small>'+esc(date(r.created_at))+'</small>'+(r.resolved_at?'<p>'+esc(r.resolution)+'</p>':btn('Resolver',"socialResolveReport('"+tokenId(r.id)+"')"))+'</div>').join('')||'<p>Sin denuncias.</p>'));});
}
function socialResolveReport(id){show('<h2>Resolver denuncia</h2><form id="social-resolution"><label>Resolución y medidas tomadas<textarea name="resolution" maxlength="500" required></textarea></label><button class="primary">Registrar resolución</button></form>');form('#social-resolution',async f=>{await q(api.rpc('sendit_social_resolve_report',{report_id:id,resolution_text:f.get('resolution')}));closeModal();toast('Resolución registrada');});}
