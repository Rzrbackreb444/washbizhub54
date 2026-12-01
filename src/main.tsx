import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import GoogleMapsProvider from './components/GoogleMapsProvider';
import { ActiveDealProvider } from './context/ActiveDealContext';
import { CreditsProvider } from './context/CreditsContext';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root mount element "#root" was not found in index.html.');
}

createRoot(rootElement).render(
  <StrictMode>
    <ErrorBoundary>
      <GoogleMapsProvider>
        <ActiveDealProvider>
          <CreditsProvider>
            <App />
          </CreditsProvider>
        </ActiveDealProvider>
      </GoogleMapsProvider>
    </ErrorBoundary>
  </StrictMode>
);
