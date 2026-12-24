import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { CustomerLocation } from '../types';
import { DEFAULT_LOCATION } from '../lib/geo';

interface LocationContextValue {
  location: CustomerLocation;
  setLocation: (loc: CustomerLocation) => void;
  isModalOpen: boolean;
  openLocationModal: () => void;
  closeLocationModal: () => void;
}

const STORAGE_KEY = 'aurivon_customer_location';
const LocationContext = createContext<LocationContextValue | undefined>(undefined);

export function LocationProvider({ children }: { children: ReactNode }) {
  const [location, setLocationState] = useState<CustomerLocation>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved) as CustomerLocation;
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_LOCATION;
  });
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(location));
    } catch {
      // Ignore storage errors
    }
  }, [location]);

  return (
    <LocationContext.Provider
      value={{
        location,
        setLocation: setLocationState,
        isModalOpen,
        openLocationModal: () => setIsModalOpen(true),
        closeLocationModal: () => setIsModalOpen(false),
      }}
    >
      {children}
    </LocationContext.Provider>
  );
}

export function useLocationContext() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocationContext must be used inside LocationProvider');
  return ctx;
}
