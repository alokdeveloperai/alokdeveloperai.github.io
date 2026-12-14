// GitHub Pages replaces this file when repository variables are configured.
// The nginx site serves this file directly, so use its public config on the live origin.
const isMplProduction = globalThis.location?.origin === 'https://mpl.mindpath.tech';
export const SUPABASE_URL = isMplProduction ? 'https://ltawowbdjllyupqshsco.supabase.co' : '';
export const SUPABASE_PUBLISHABLE_KEY = isMplProduction ? 'sb_publishable_qhy2u3wHA17HddIwr_R8Nw_8klCpgsE' : '';
