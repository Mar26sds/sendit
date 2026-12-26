'use strict';
function welcome(mode = authMode) {
  authMode = mode;
  const reg = mode === 'register',
    reset = mode === 'reset',
    recover = mode === 'recover';
  root.innerHTML = `<div class="welcome"><section>${logo}<p style="letter-spacing:2px;color:#f2c230;font-weight:700">CLIMB. LOG. REPEAT.</p><h1>${recover ? 'Nueva contraseña' : reset ? 'Recupera tu cuenta' : 'Tu escalada, sin límites.'}</h1><p>Registra, progresa y comparte cada bloque.</p><form id="auth" class="stack">${recover ? '' : '<label>Correo electrónico<input name="email" type="email" autocomplete="email" required></label>'}${reset ? '' : `<label>Contraseña<input name="password" type="password" minlength="8" autocomplete="${reg || recover ? 'new-password' : 'current-password'}" required></label>`}${reg?legalChecks():''}<button class="primary">${recover ? 'Guardar contraseña' : reset ? 'Enviar enlace' : reg ? 'Crear cuenta' : 'Iniciar sesión'}</button></form><div class="stack" style="margin-top:12px">${recover ? '' : btn(reg || reset ? 'Volver a iniciar sesión' : 'Crear una cuenta', `welcome('${reg || reset ? 'login' : 'register'}')`)}${mode === 'login' ? btn('He olvidado mi contraseña', "welcome('reset')") : ''}</div><p style="margin-top:18px"><small>Sendit. · v${beta ? '0.7.3' : '0.9.0-dev'}</small></p></section></div>`;
  $('.welcome section')?.insertAdjacentHTML('beforeend',legalLinks());
  if (!beta && (mode === 'login' || mode === 'register'))
    $('.welcome section')?.insertAdjacentHTML('beforeend', installBanner());
  form('#auth', async (f) => {
    let email = f.get('email'),
      password = f.get('password');
    if (recover) {
      await q(api.auth.updateUser({ password }));
      authMode = 'login';
      if (await boot(user)) toast('Contraseña actualizada');
    } else if (reset) {
      await q(api.auth.resetPasswordForEmail(email, { redirectTo: URL_SITE }));
      toast('Si la cuenta existe, recibirás un correo.');
    } else if (reg) {
      if(!f.has('adult')||!f.has('terms')||!f.has('privacy'))return toast('Confirma los tres apartados');
      let r = await q(api.auth.signUp({ email, password, options: { emailRedirectTo: URL_SITE } }));
      if (!r.session) {
        welcome('login');
        toast('Revisa tu correo para confirmar la cuenta.');
      }
    } else await q(api.auth.signInWithPassword({ email, password }));
  });
}
function gymOptions() {
  return gyms
    .map((g) => `<option value="${tokenId(g.id)}" ${g.id === gym ? 'selected' : ''}>${esc(g.name)}</option>`)
    .join('');
}
function gradeOptions(g) {
  return (
    '<option value="">Todavía no conozco mi nivel</option>' +
    grades
      .filter((x) => x.gym_id === g)
      .map((x) => `<option value="${tokenId(x.id)}">${esc(x.name)}</option>`)
      .join('')
  );
}
function onboard() {
  root.innerHTML = `<div class="welcome"><section>${logo}<h1>Tu primer bloque empieza aquí.</h1><form id="onboard"><label>Nombre de usuario<input name="username" required pattern="[a-zA-Z0-9_]{3,25}" title="Entre 3 y 25 letras sin tilde, números o guion bajo, sin espacios" value="${esc(profile.username)}"><small>3–25 caracteres: letras sin tilde, números y guion bajo (_). Sin espacios.</small></label><label>Escalo desde (opcional)<input type="month" name="since"></label><label>Rocódromo principal<select name="gym" id="og">${gymOptions()}</select></label><label>Nivel habitual<select name="grade" id="ogr"></select></label><button class="primary">Empezar a escalar</button></form>${btn('Cerrar sesión', 'logout()')}</section></div>`;
  let change = () => ($('#ogr').innerHTML = gradeOptions($('#og').value));
  $('#og').onchange = change;
  change();
  form('#onboard', async (f) => {
    await q(
      api.rpc('save_onboarding', {
        chosen_name: f.get('username').toLowerCase(),
        since_date: f.get('since') ? f.get('since') + '-01' : null,
        target_gym: f.get('gym'),
        target_grade: f.get('grade') || null,
      }),
    );
    await boot(user);
  });
}
function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}
function installHelp() {
  show(
    `<h2>Sendit en tu pantalla de inicio</h2><p>Sendit es una app web. No necesitas descargarla de una tienda.</p><h3>iPhone / iPad</h3><p>Abre Sendit en Safari, pulsa Compartir (cuadrado con flecha hacia arriba) y elige Añadir a pantalla de inicio. Confirma con Añadir.</p><h3>Android</h3><p>Abre Sendit en Chrome, pulsa ⋮ y elige Añadir a pantalla de inicio o Instalar aplicación, si aparece.</p><p class="muted">Si estás dentro del navegador de Instagram, abre primero Sendit en Safari o Chrome.</p>${btn('Entendido', 'closeModal()', 'primary')}`,
  );
}
function installBanner() {
  if (isInstalled() || prefs.getItem('sendit-install-dismissed') === '1') return '';
  return `<aside class="install-tip"><div><strong>Sendit, a un toque</strong><p>Por ahora somos una app web. Añádenos a tu pantalla de inicio y accede como a cualquier otra app.</p><button onclick="installHelp()">Cómo añadir Sendit</button></div><button class="install-close" aria-label="Ocultar aviso" onclick="dismissInstall()">×</button></aside>`;
}
function dismissInstall() {
  prefs.setItem('sendit-install-dismissed', '1');
  document.querySelectorAll('.install-tip').forEach((e) => e.remove());
}
if (prefs.getItem('sendit-theme') === 'light') document.body.classList.add('light');
if (!api)
  root.textContent = !window.supabase
    ? 'No se pudo cargar la conexión. Comprueba internet y recarga.'
    : 'Conexión desactivada. Falta configurar este entorno.';
else {
  root.textContent = 'Conectando…';
  api.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      endLocalSession();
      welcome('login');
      return;
    }
    if (signingOut) return;
    if (event === 'PASSWORD_RECOVERY') {
      endLocalSession();
      user = session?.user;
      welcome(user ? 'recover' : 'login');
      return;
    }
    if (authMode === 'recover') return;
    if (session?.user) {
      if (!user || user.id !== session.user.id) {
        endLocalSession();
        const epoch = authEpoch;
        setTimeout(() => {
          if (epoch === authEpoch) boot(session.user);
        }, 0);
      }
    } else if (event === 'INITIAL_SESSION' && !user) welcome('login');
  });
  setInterval(() => {
    if (!document.hidden && activeSession()) tick();
  }, 1000);
  setInterval(renewPhotos, 60000);
  if (!beta) setInterval(pollNotices, 30000 + Math.floor(Math.random() * 5000));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      tick();
      renewPhotos();
      pollNotices();
    }
  });
}
