import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import GoogleMapsProvider from './components/GoogleMapsProvider';
import { ActiveDealProvider } from './context/ActiveDealContext';
import { CreditsProvider } from './context/CreditsContext';
import { OtpAuthProvider } from './context/OtpAuthContext';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    registerSW({ immediate: true });
  } else {
    void navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const reg of registrations) {
        void reg.unregister();
      }
    });
  }
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root mount element "#root" was not found in index.html.');
}

// Failsafe: App removes the branded boot splash (#wbh-boot-splash from
// index.html) in a layout effect on mount. If the tree fails before that,
// never leave the splash covering the screen (e.g. over the ErrorBoundary).
window.setTimeout(() => {
  document.getElementById('wbh-boot-splash')?.remove();
}, 3000);

createRoot(rootElement).render(
  <StrictMode>
    <ErrorBoundary>
      <GoogleMapsProvider>
        <OtpAuthProvider>
          <ActiveDealProvider>
            <CreditsProvider>
              <App />
            </CreditsProvider>
          </ActiveDealProvider>
        </OtpAuthProvider>
      </GoogleMapsProvider>
    </ErrorBoundary>
  </StrictMode>
);
