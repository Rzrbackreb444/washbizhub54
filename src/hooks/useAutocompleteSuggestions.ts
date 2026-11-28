import { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';

// Uses modern Places API (New) AutocompleteSuggestion + AutocompleteSessionToken
// Docs: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data?utm_campaign=gmp_mcp_codeassist_v1_aistudio
export interface UseAutocompleteSuggestionsResult {
  suggestions: google.maps.places.AutocompleteSuggestion[];
  isLoading: boolean;
  error: string | null;
  resetSession: () => void;
}

export function useAutocompleteSuggestions(
  inputString: string,
  enabled = true
): UseAutocompleteSuggestionsResult {
  const placesLib = useMapsLibrary('places');

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const requestIdRef = useRef<number>(0);

  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    setSuggestions([]);
    setError(null);
  }, []);

  useEffect(() => {
    const trimmed = inputString.trim();

    if (!enabled || !placesLib || trimmed.length < 3) {
      setSuggestions([]);
      setIsLoading(false);
      return;
    }

    const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;

    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new AutocompleteSessionToken();
    }

    const currentReqId = ++requestIdRef.current;
    const timer = window.setTimeout(() => {
      setIsLoading(true);
      setError(null);

      const request: google.maps.places.AutocompleteRequest = {
        input: trimmed,
        sessionToken: sessionTokenRef.current ?? undefined,
        includedRegionCodes: ['us'],
      };

      AutocompleteSuggestion.fetchAutocompleteSuggestions(request)
        .then((response) => {
          if (requestIdRef.current !== currentReqId) return;
          setSuggestions(response.suggestions ?? []);
          setIsLoading(false);
        })
        .catch(() => {
          if (requestIdRef.current !== currentReqId) return;
          setSuggestions([]);
          setIsLoading(false);
          setError('Address suggestions are temporarily unavailable.');
        });
    }, 200);

    return () => {
      window.clearTimeout(timer);
    };
  }, [inputString, enabled, placesLib]);

  return {
    suggestions,
    isLoading,
    error,
    resetSession,
  };
}
