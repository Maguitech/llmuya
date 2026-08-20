import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './i18n/index'
import App from './App.tsx'

// Auth deep-link guard: Supabase invite/recovery links carry the session in the
// URL hash (#access_token=...&type=invite|recovery). If the redirect lands on a
// path other than /accept-invite (e.g. the Site URL root because the redirect URL
// isn't allowlisted), force the app to boot on /accept-invite while preserving the
// hash so Supabase can still read the tokens. Without this, an invited user lands
// straight on the dashboard and never sets a password.
const authHash = window.location.hash;
if (
  (authHash.includes('type=invite') || authHash.includes('type=recovery')) &&
  window.location.pathname !== '/accept-invite'
) {
  window.history.replaceState(null, '', '/accept-invite' + window.location.search + authHash);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
