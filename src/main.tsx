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
