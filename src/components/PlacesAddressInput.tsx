import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { MapPin, X } from 'lucide-react';
import GoogleMapsProvider, { useMapsAvailability } from './GoogleMapsProvider';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import type { ResolvedPlaceSelection } from '../lib/google-maps';

interface PlacesAddressInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSelectPlace?: (place: ResolvedPlaceSelection) => void;
  placeholder?: string;
  inputRef?: MutableRefObject<HTMLInputElement | null>;
  className?: string;
  showPinIcon?: boolean;
  ariaLabel?: string;
  /** When true (e.g. showing an example address), focusing selects all text so typing replaces it immediately. */
  selectAllOnFocus?: boolean;
  onClear?: () => void;
}

function PlacesAutocompleteField({
  id,
  value,
  onChange,
  onSelectPlace,
  placeholder,
  inputRef,
  className,
  showPinIcon,
  ariaLabel,
  selectAllOnFocus,
  onClear,
}: PlacesAddressInputProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [suppressQuery, setSuppressQuery] = useState(false);

  const { suggestions, isLoading, resetSession } = useAutocompleteSuggestions(
    value,
    isOpen && !suppressQuery
  );

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  async function handleSelectSuggestion(
    suggestion: google.maps.places.AutocompleteSuggestion
  ) {
    const prediction = suggestion.placePrediction;
    if (!prediction) return;

    const fallbackText = prediction.text?.text ?? value;
    setIsOpen(false);
    setSuppressQuery(true);
    setActiveIndex(-1);

    try {
      const place = prediction.toPlace();
      // Uses JS SDK capitalized acronym casing per Places API (New) spec
      // Docs: https://developers.google.com/maps/documentation/javascript/place-details?utm_campaign=gmp_mcp_codeassist_v1_aistudio
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
      });
      resetSession();

      const formattedAddress = place.formattedAddress || fallbackText;
      onChange(formattedAddress);

      if (place.location && onSelectPlace) {
        onSelectPlace({
          formattedAddress,
          displayName: place.displayName ?? undefined,
          location: {
            lat: place.location.lat(),
            lng: place.location.lng(),
          },
          placeId: place.id,
        });
      }
    } catch {
      resetSession();
      onChange(fallbackText);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!isOpen || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
      e.preventDefault();
      void handleSelectSuggestion(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setActiveIndex(-1);
    }
  }

  const showDropdown = isOpen && (suggestions.length > 0 || isLoading);
  const listboxId = `${id}-suggestions`;

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      {showPinIcon && (
        <MapPin
          className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
      )}
      <input
        ref={inputRef}
        id={id}
        type="text"
        value={value}
        onChange={(e) => {
          setSuppressQuery(false);
          setIsOpen(true);
          setActiveIndex(-1);
          onChange(e.target.value);
        }}
        onFocus={(e) => {
          if (selectAllOnFocus && value.trim().length > 0) {
            e.currentTarget.select();
          }
          if (value.trim().length >= 3 && !suppressQuery) {
            setIsOpen(true);
          }
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={showDropdown}
        aria-controls={showDropdown ? listboxId : undefined}
        autoComplete="off"
        className={`${className ?? ''} ${value.trim().length > 0 ? 'pr-9' : ''}`.trim()}
      />

      {value.trim().length > 0 && (
        <button
          type="button"
          aria-label="Clear address"
          onClick={() => {
            setIsOpen(false);
            setSuppressQuery(false);
            onChange('');
            onClear?.();
            inputRef?.current?.focus();
          }}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}

      {showDropdown && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-slate-200 rounded-md shadow-lg overflow-hidden text-left"
        >
          {isLoading && suggestions.length === 0 ? (
            <li className="px-3.5 py-2.5 text-xs text-slate-500">
              Searching U.S. addresses...
            </li>
          ) : (
            suggestions.map((suggestion, idx) => {
              const prediction = suggestion.placePrediction;
              if (!prediction) return null;
              const mainText =
                prediction.mainText?.text || prediction.text?.text || 'Address match';
              const secondaryText = prediction.secondaryText?.text || '';
              const isHighlighted = idx === activeIndex;

              return (
                <li key={prediction.placeId || `${mainText}-${idx}`} role="option" aria-selected={isHighlighted}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void handleSelectSuggestion(suggestion)}
                    className={`w-full px-3.5 py-2.5 text-left flex items-start gap-2.5 transition-colors ${
                      isHighlighted
                        ? 'bg-slate-100 text-[#0A1628]'
                        : 'bg-white hover:bg-slate-50 text-[#0A1628]'
                    }`}
                  >
                    <MapPin
                      className="w-3.5 h-3.5 text-[#2BB5B2] mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium truncate">{mainText}</span>
                      {secondaryText && (
                        <span className="block text-xs text-slate-500 truncate">
                          {secondaryText}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}

function PlacesAddressInputGate(props: PlacesAddressInputProps) {
  const { isConfigured } = useMapsAvailability();

  if (isConfigured) {
    return <PlacesAutocompleteField {...props} />;
  }

  return (
    <div className="relative flex-1 min-w-0">
      {props.showPinIcon && (
        <MapPin
          className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
      )}
      <input
        ref={props.inputRef}
        id={props.id}
        type="text"
        value={props.value}
        onFocus={(e) => {
          if (props.selectAllOnFocus && props.value.trim().length > 0) {
            e.currentTarget.select();
          }
        }}
        onChange={(e) => props.onChange(e.target.value)}
        placeholder={props.placeholder}
        aria-label={props.ariaLabel}
        className={`${props.className ?? ''} ${props.value.trim().length > 0 ? 'pr-9' : ''}`.trim()}
      />
      {props.value.trim().length > 0 && (
        <button
          type="button"
          aria-label="Clear address"
          onClick={() => {
            props.onChange('');
            props.onClear?.();
            props.inputRef?.current?.focus();
          }}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export default function PlacesAddressInput(props: PlacesAddressInputProps) {
  // Maps provider is scoped to this map-bearing component (not app-wide):
  // pages without an address autocomplete must not load the Maps JS API
  // or fire the /api/maps-config fetch.
  return (
    <GoogleMapsProvider>
      <PlacesAddressInputGate {...props} />
    </GoogleMapsProvider>
  );
}
