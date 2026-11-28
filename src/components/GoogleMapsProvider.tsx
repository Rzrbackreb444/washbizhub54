import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { getGoogleMapsApiKey } from '../lib/google-maps';

interface GoogleMapsContextValue {
  apiKey: string;
  isConfigured: boolean;
  configResolved: boolean;
}

const GoogleMapsContext = createContext<GoogleMapsContextValue>({
  apiKey: '',
  isConfigured: false,
  configResolved: false,
});

export function useMapsAvailability(): GoogleMapsContextValue {
  return useContext(GoogleMapsContext);
}

interface GoogleMapsProviderProps {
  children: ReactNode;
}

export default function GoogleMapsProvider({ children }: GoogleMapsProviderProps) {
  const initialKey = getGoogleMapsApiKey();
  const [apiKey, setApiKey] = useState<string>(initialKey);
  const [configResolved, setConfigResolved] = useState<boolean>(Boolean(initialKey));
  const [mapsAuthFailed, setMapsAuthFailed] = useState<boolean>(false);

  useEffect(() => {
    const win = window as unknown as { gm_authFailure?: () => void };
    const previousHandler = win.gm_authFailure;
    win.gm_authFailure = () => {
      setMapsAuthFailed(true);
      if (typeof previousHandler === 'function') {
        previousHandler();
      }
    };
    return () => {
      win.gm_authFailure = previousHandler;
    };
  }, []);

  useEffect(() => {
    if (initialKey) return;
    let cancelled = false;

    async function loadRuntimeMapsKey() {
      try {
        const resp = await fetch('/api/maps-config');
        if (!resp.ok) return;
        const data = (await resp.json()) as { apiKey?: string };
        const runtimeKey = (data.apiKey ?? '').trim();
        if (!cancelled && runtimeKey) {
          setApiKey(runtimeKey);
        }
      } catch {
        // Keep unconfigured fallback state if runtime config endpoint is unreachable
      } finally {
        if (!cancelled) {
          setConfigResolved(true);
        }
      }
    }

    void loadRuntimeMapsKey();
    return () => {
      cancelled = true;
    };
  }, [initialKey]);

  const contextValue: GoogleMapsContextValue = {
    apiKey: mapsAuthFailed ? '' : apiKey,
    isConfigured: Boolean(apiKey) && !mapsAuthFailed,
    configResolved,
  };

  if (!apiKey || mapsAuthFailed) {
    return (
      <GoogleMapsContext.Provider value={contextValue}>
        {children}
      </GoogleMapsContext.Provider>
    );
  }

  return (
    <GoogleMapsContext.Provider value={contextValue}>
      <APIProvider
        apiKey={apiKey}
        libraries={['places', 'marker', 'geometry']}
        language="en"
        region="US"
        onError={() => setMapsAuthFailed(true)}
      >
        {children}
      </APIProvider>
    </GoogleMapsContext.Provider>
  );
}
