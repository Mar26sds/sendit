// Sendit v0.8.3 · entorno de pruebas independiente; NO usar en producción.
const beta = false; // Activa todas las funciones del cliente principal para probarlas.
const settings =
  location.origin + location.pathname.replace(/index[.]html$/, '') === 'https://mar26sds.github.io/sendit/beta-083/'
    ? {
        url: 'https://xhkbvltfrvjivhxyjklo.supabase.co',
        key: 'sb_publishable_pNIwdG6S2coNZJf7SM19GQ_J7XJWKcm'
      }
    : { url: '', key: '' };
