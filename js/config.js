// GitHub Pages replaces this file when repository variables are configured.
// The nginx site and branch-based Pages build serve this file directly.
const isMplProduction = ['https://mpl.mindpath.tech', 'https://alokdeveloperai.github.io']
  .includes(globalThis.location?.origin);
export const SUPABASE_URL = isMplProduction ? 'https://ltawowbdjllyupqshsco.supabase.co' : '';
export const SUPABASE_PUBLISHABLE_KEY = isMplProduction ? 'sb_publishable_qhy2u3wHA17HddIwr_R8Nw_8klCpgsE' : '';
