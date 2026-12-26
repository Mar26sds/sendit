// Versión de desarrollo aislada. NUNCA usa la base de producción.
const beta = false; // Interfaz completa de la versión estable.
const settings = location.origin + location.pathname.replace(/index[.]html$/, '') === 'https://mar26sds.github.io/sendit/beta-090/'
  ? { url: 'https://xhkbvltfrvjivhxyjklo.supabase.co', key: 'sb_publishable_pNIwdG6S2coNZJf7SM19GQ_J7XJWKcm' }
  : { url: '', key: '' };
