import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { AuthProvider } from './features/auth/AuthProvider';
import { registerSW } from 'virtual:pwa-register';

registerSW({
  onNeedRefresh() {
    // Update checks are intentionally quiet. Reloading is left to the user.
  },
  onOfflineReady() {
    window.dispatchEvent(new CustomEvent('couponloop:offline-ready'));
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
);
