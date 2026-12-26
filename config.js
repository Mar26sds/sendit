const beta = false;
const settings =
  location.origin + location.pathname.replace(/index[.]html$/, '') === 'https://mar26sds.github.io/sendit/'
    ? {
        url: 'https://lvrmyceujhtiwlyhamds.supabase.co',
        key: 'sb_publishable_p8B2mLkn57WC8PdC_d3Oog_mOUG_Ehc',
      }
    : { url: '', key: '' };
