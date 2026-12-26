'use strict';
// Private competition views keep no global participant cache; every RPC validates membership.
let privateLeagueInvite=new URL(location.href).searchParams.get('liga');
const privateStatus={none:'Pendiente',send:'Encadenado',flash:'Flash'};
const privateTime=t=>new Date(t).toLocaleString('es-ES',{dateStyle:'medium',timeStyle:'short'});
function leagueNav(){return '<div class="social-tabs">'+btn('Oficiales','officialLeagueUI()','primary')+btn('Privadas','privateLeagueUI()')+'</div>';}
function officialLeagueUI(){if(tab==='Liga')render();}
async function privateLeagueUI(){
 if(tab!=='Liga')return;
 const view=$('#view');
 view.innerHTML='<div class="social-tabs">'+btn('Oficiales','officialLeagueUI()')+btn('Privadas','privateLeagueUI()','primary')+'</div><div class="hero"><h2>Tu grupo, tu competición</h2><p>Crea una liga de unas horas o de varias semanas.</p><div class="social-event-actions">'+btn('+ Crear liga','privateCreateUI()','primary')+btn('Unirme con código','privateJoinUI()')+'</div></div><div id="private-list">Cargando…</div>';
 const list=$('#private-list');
 try {const rows=await q(api.rpc('sendit_private_list'));if(!list.isConnected)return;list.innerHTML=rows.map(l=>'<button class="panel private-list-card" onclick="privateOpen(\''+tokenId(l.id)+'\')"><strong>'+esc(l.name)+'</strong><small>'+esc(l.gym_name)+' · '+esc(l.closed_at?'Finalizada':Date.now()>=Date.parse(l.ends_at)?'Pendiente de cierre':Date.now()<Date.parse(l.starts_at)?'Próximamente':'En curso')+'</small><small>'+esc(privateTime(l.starts_at))+' – '+esc(privateTime(l.ends_at))+'</small></button>').join('')||'<p class="panel muted">Todavía no participas en ninguna liga privada.</p>';}catch(e){if(e!==obsolete&&list.isConnected)list.textContent=e.message;}
}
function privateLocalDate(d){return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
function privateScoringPreview(mode,base,bonus,availableGrades){
 const fixed=mode==='fixed',pct=Math.max(0,Math.min(100,Number(bonus)||0));
 const points=n=>Math.max(1,Math.min(1000,Math.round(Number(n)||1)));
 const flash=p=>p+Math.round(p*pct/100);
 if(fixed){const p=points(base);return '<p>Todos los bloques valen lo mismo, independientemente de su dificultad.</p><small>Encadenado: '+p+' pt · Flash: '+flash(p)+' pt.</small>';}
 return '<p>La puntuación de cada bloque se toma de la dificultad configurada en este rocódromo al añadirlo a la liga.</p>'+ (availableGrades.length?'<div class="panel">'+availableGrades.map(g=>{const p=points(g.points);return '<div class="row">'+dot(g.id)+'<span class="grow">'+esc(g.name)+'</span><small>'+p+' pt · Flash '+flash(p)+' pt</small></div>';}).join('')+'</div>':'<small>No hay dificultades configuradas.</small>');
}
function privateCreateUI(){
 const active=blocks.filter(b=>b.status==='active'&&b.approved_at&&!b.deleted_at&&!b.merged_into).sort((a,b)=>a.block_number-b.block_number);
 show('<h2>Crear liga privada</h2><form id="private-create"><label>Nombre<input name="name" required minlength="3" maxlength="80" placeholder="La liga del roco"></label><p>'+esc(gyms.find(g=>g.id===gym)?.name)+'</p><label>Inicio<input name="start" type="datetime-local" value="'+privateLocalDate(new Date())+'" required></label><label>Fin<input name="end" type="datetime-local" value="'+privateLocalDate(new Date(Date.now()+3*3600000))+'" required></label><label>Puntuación<select name="mode"><option value="fixed">Mismos puntos por bloque</option><option value="difficulty">Según la dificultad del rocódromo</option></select></label><div id="private-fixed-points"><label>Puntos fijos por bloque<input name="points" type="number" min="1" max="1000" value="10" required></label></div><label>Bonus flash (%)<input name="bonus" type="number" min="0" max="100" value="20" required></label><div id="private-score-preview" aria-live="polite"></div><label>Bloques<select name="selection" id="private-selection"><option value="all">Todos los activos ahora</option><option value="manual">Elegir bloques del catálogo</option><option value="new">Solo bloques propios de la competición</option></select></label><div id="private-select-blocks" hidden class="private-block-picker">'+active.map(b=>'<label class="social-toggle"><span>'+dot(b.grade_id)+' #'+esc(b.block_number)+'</span><input type="checkbox" class="check" name="block" value="'+tokenId(b.id)+'"></label>').join('')+'</div><small>Los pegues cuentan desde el inicio, la inscripción y la incorporación del bloque. En caso de empate, más flashes y después puesto compartido. Puedes añadir fotografías propias después. Los pegues de los bloques exclusivos solo puntúan en esta liga.</small><button class="primary">Crear competición</button></form>');
 const scoringForm=$('#private-create'),mode=scoringForm.elements.mode,points=scoringForm.elements.points,bonus=scoringForm.elements.bonus;
 const updateScoring=()=>{
  const fixed=mode.value==='fixed';
  $('#private-fixed-points').hidden=!fixed;
  points.disabled=!fixed;
  points.required=fixed;
  $('#private-score-preview').innerHTML=privateScoringPreview(mode.value,points.value,bonus.value,grades.filter(g=>g.gym_id===gym));
 };
 mode.onchange=updateScoring;points.oninput=updateScoring;bonus.oninput=updateScoring;updateScoring();
 $('#private-selection').onchange=()=>{$('#private-select-blocks').hidden=$('#private-selection').value!=='manual';};
 form('#private-create',async f=>{
  const start=new Date(f.get('start')),end=new Date(f.get('end'));
  if(!Number.isFinite(+start)||!Number.isFinite(+end)||end<=start)return toast('Revisa las fechas');
  const sel=f.get('selection'), chosen=sel==='manual'?f.getAll('block'):[];
  if(sel==='manual'&&!chosen.length)return toast('Selecciona al menos un bloque');
  const id=await q(api.rpc('sendit_private_create',{target_gym:gym,league_name:f.get('name'),start_time:start.toISOString(),end_time:end.toISOString(),score_mode:f.get('mode'),points_per_block:f.get('mode')==='fixed'?Number(f.get('points')):10,bonus:Number(f.get('bonus')),all_active:sel==='all',selection:chosen}));
  closeModal();await privateLeagueUI();toast('Liga creada');await privateDetailContent(id);
 });
}
function privateJoinUI(code=''){
 show('<h2>Unirme a una liga</h2><p>Solo las personas invitadas podrán consultar la competición. Tu nombre y puntuación estarán disponibles para el grupo.</p><form id="private-join"><label>Código de invitación<input name="code" required maxlength="32" minlength="32" value="'+esc(code)+'" autocapitalize="off" autocomplete="off"></label><button class="primary">Unirme</button></form>');
 form('#private-join',async f=>{const id=await q(api.rpc('sendit_private_join',{code:String(f.get('code')).trim().toLowerCase()}));privateLeagueInvite=null;const u=new URL(location.href);u.searchParams.delete('liga');history.replaceState(null,'',u.href);closeModal();go('Liga');await privateLeagueUI();await privateDetailContent(id);});
}
function privateOpen(id){return run(()=>privateDetailContent(id));}
async function privateDetailContent(id){
 const l=await q(api.rpc('sendit_private_detail',{lid:id}));
 const now=Date.now(),open=!l.closed_at&&now>=Date.parse(l.starts_at)&&now<Date.parse(l.ends_at), beforeEnd=!l.closed_at&&now<Date.parse(l.ends_at),closeable=!l.closed_at&&now>=Date.parse(l.ends_at)&&(l.own||now>=Date.parse(l.ends_at)+86400000);
 show('<h2>'+esc(l.name)+'</h2><p>'+esc(privateTime(l.starts_at))+' – '+esc(privateTime(l.ends_at))+'</p><p class="muted">'+(l.mode==='fixed'?esc(l.base_points)+' puntos por bloque':'Puntos por dificultad')+' · bonus flash '+esc(l.flash_bonus)+'% · '+(l.closed_at?'Resultados definitivos':open?'En curso':beforeEnd?'Próxima':'Pendiente de cierre')+'</p>'+
 (l.invite?'<div class="panel"><h3>Invitar al grupo</h3><input readonly aria-label="Código de invitación" value="'+esc(l.invite)+'">'+btn('Compartir enlace',"privateShare('"+tokenId(l.invite)+"')")+btn('Renovar código',"privateRotate('"+tokenId(id)+"')")+'</div>':'')+
 '<h3>Clasificación</h3>'+l.ranking.map(r=>'<div class="rank private-rank"><strong>'+esc(r.position)+'º</strong><span class="grow">@'+esc(r.username)+'</span><span><strong>'+esc(r.points)+'</strong> pt<br><small>'+esc(r.blocks)+' bloques · '+esc(r.flashes)+' flashes</small></span></div>').join('')+
 '<div class="row"><h3 class="grow">Bloques · '+l.blocks.length+'</h3>'+(l.own&&beforeEnd?btn('+ Foto privada',"privatePhotoUI('"+tokenId(id)+"','"+tokenId(l.gym_id)+"')",'primary'):'')+'</div>'+
 (l.blocks.map(b=>'<div class="panel private-block"><div class="private-photo" data-private-photo="'+tokenId(b.id)+'"></div><div class="grow"><strong><span class="dot" style="background:'+colorHex(b.color)+'"></span> '+esc(b.label)+'</strong><p>'+esc(b.grade_name)+' · '+esc(b.points)+' pt · '+esc(privateStatus[b.outcome]||'Pendiente')+'</p><small>'+esc(b.attempts)+' pegues'+(!b.catalog_id?' · Exclusivo de esta liga':'')+'</small>'+(open&&b.available&&b.outcome==='none'?'<div class="social-event-actions">'+btn('+1 pegue',"privateAttempt('"+tokenId(id)+"','"+tokenId(b.id)+"',false)")+btn('Encadenado',"privateAttempt('"+tokenId(id)+"','"+tokenId(b.id)+"',true)",'primary')+'</div>':'')+'</div></div>').join('')||'<p class="muted">Todavía no hay bloques.</p>')+
 (l.own&&!l.closed_at&&l.blocks.length&&l.ranking.length?btn('Corregir resultado',"privateCorrectionUI('"+tokenId(id)+"')"):'')+
 (closeable?btn('Cerrar competición y entregar medallas',"privateClose('"+tokenId(id)+"')",'primary'):'')+
 '<h3>Historial de correcciones</h3>'+(l.audit.map(a=>'<div class="panel"><strong>'+esc(a.username||'Participante')+' · '+esc(a.label||'Bloque')+'</strong><p>'+esc(privateStatus[a.previous])+' → '+esc(privateStatus[a.revised])+'</p><p>'+esc(a.reason)+'</p><small>'+esc(privateTime(a.created_at))+'</small></div>').join('')||'<p class="muted">Sin correcciones.</p>'));
 for(const b of l.blocks){const slot=modal.querySelector('[data-private-photo="'+tokenId(b.id)+'"]');if(b.private_photo||b.catalog_photo)privateImage(slot,b.private_photo?'private-league-photos':'block-photos',b.private_photo||b.catalog_photo);}
}
async function privateImage(slot,bucket,path){try{const r=await q(api.storage.from(bucket).createSignedUrl(path,300));if(slot?.isConnected&&r?.signedUrl)slot.innerHTML='<img alt="Foto del bloque" loading="lazy" src="'+esc(r.signedUrl)+'">';}catch(e){if(e!==obsolete&&slot?.isConnected)slot.textContent='Sin foto';}}
async function privateShare(code){const u=new URL(URL_SITE);u.searchParams.set('liga',code);try{if(navigator.share){await navigator.share({title:'Liga privada de Sendit',url:u.href});}else if(navigator.clipboard){await navigator.clipboard.writeText(u.href);toast('Enlace copiado');}else show('<h2>Enlace de invitación</h2><input readonly value="'+esc(u.href)+'">');}catch(e){if(e.name!=='AbortError')show('<h2>Enlace de invitación</h2><input readonly value="'+esc(u.href)+'">');}}
function privateRotate(id){if(!confirm('El enlace anterior dejará de permitir nuevas inscripciones. ¿Renovarlo?'))return;run(async()=>{await q(api.rpc('sendit_private_rotate',{lid:id}));await privateDetailContent(id);});}
function privatePhotoUI(id,gid){
 show('<h2>Añadir bloque exclusivo</h2><form id="private-photo"><label>Nombre o número<input name="name" maxlength="80" required placeholder="Bloque 1"></label><label>Dificultad<select name="grade" required>'+grades.filter(g=>g.gym_id===gid).map(g=>'<option value="'+tokenId(g.id)+'">'+esc(g.name)+'</option>').join('')+'</select></label><label>Fotografía<input type="file" name="photo" accept="image/*" required></label><small>Solo participantes y moderación pueden consultar la foto. No incluyas personas reconocibles, datos personales ni imágenes sin autorización.</small><button class="primary">Añadir bloque</button></form>');
 form('#private-photo',async f=>{const blob=await compress(f.get('photo')),path=user.id+'/'+id+'/'+crypto.randomUUID()+'.jpg';
 await q(api.storage.from('private-league-photos').upload(path,blob,{contentType:'image/jpeg'}));
 try{await q(api.rpc('sendit_private_add_photo',{lid:id,block_name:f.get('name'),grade_id:f.get('grade'),image_path:path}));}catch(e){if(e!==obsolete){try{await q(api.storage.from('private-league-photos').remove([path]));}catch{} }throw e;}
 toast('Bloque añadido');await privateDetailContent(id);
 });
}
function privateAttempt(id,bid,success){run(async()=>{const args={lid:id,bid,success,request_key:crypto.randomUUID()};try{await q(api.rpc('sendit_private_attempt',args));}catch(e){if(e===obsolete||e.status!==0)throw e;await q(api.rpc('sendit_private_attempt',args));}await refresh();await privateLeagueUI();await privateDetailContent(id);toast(success?'Encadenado registrado':'Pegue registrado');});}
function privateCorrectionUI(id){run(async()=>{const l=await q(api.rpc('sendit_private_detail',{lid:id}));show('<h2>Corregir resultado</h2><p>El cambio y su motivo serán visibles para los miembros.</p><form id="private-correction"><label>Participante<select name="participant">'+l.ranking.map(r=>'<option value="'+tokenId(r.user_id)+'">'+esc(r.username)+'</option>').join('')+'</select></label><label>Bloque<select name="block">'+l.blocks.map(b=>'<option value="'+tokenId(b.id)+'">'+esc(b.label)+'</option>').join('')+'</select></label><label>Resultado<select name="outcome"><option value="none">Sin encadenar</option><option value="send">Encadenado</option><option value="flash">Flash</option></select></label><label>Motivo<textarea required maxlength="500" name="reason"></textarea></label><button class="primary">Registrar corrección</button></form>');form('#private-correction',async f=>{await q(api.rpc('sendit_private_correct',{lid:id,bid:f.get('block'),participant:f.get('participant'),new_outcome:f.get('outcome'),reason_text:f.get('reason')}));await privateDetailContent(id);toast('Corrección registrada');});});}
function privateClose(id){if(!confirm('Los resultados quedarán cerrados y se otorgarán las medallas. ¿Confirmar?'))return;run(async()=>{const n=await q(api.rpc('sendit_private_close',{lid:id}));await privateDetailContent(id);toast(n+' medallas entregadas');pollNotices(true);});}
async function privateMedals(){const slot=$('#private-medals');if(!slot)return;try{const r=await q(api.rpc('sendit_social_my_awards'));if(slot.isConnected)slot.innerHTML=r.available.filter(a=>a.category==='private').map(socialAwardCard).join('')||'<p class="muted">Todavía no tienes medallas privadas.</p>';}catch(e){if(e!==obsolete&&slot.isConnected)slot.textContent='Medallas sin actualizar';}}
