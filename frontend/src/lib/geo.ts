import { CustomerLocation } from '../types';

export interface AreaPreset {
  label: string;
  locality: string;
  city: string;
  pincode: string;
  latitude: number;
  longitude: number;
}

export const POPULAR_AREAS: AreaPreset[] = [
  { label: 'Dighori, Nagpur', locality: 'Dighori', city: 'Nagpur', pincode: '440034', latitude: 21.1145, longitude: 79.1332 },
  { label: 'Manewada, Nagpur', locality: 'Manewada', city: 'Nagpur', pincode: '440024', latitude: 21.1065, longitude: 79.1045 },
  { label: 'Sakkardara, Nagpur', locality: 'Sakkardara', city: 'Nagpur', pincode: '440024', latitude: 21.1243, longitude: 79.1157 },
  { label: 'Mahal, Nagpur', locality: 'Mahal', city: 'Nagpur', pincode: '440032', latitude: 21.1458, longitude: 79.1064 },
  { label: 'Sitabuldi (Bardi), Nagpur', locality: 'Sitabuldi', city: 'Nagpur', pincode: '440012', latitude: 21.1433, longitude: 79.0806 },
  { label: 'Dharampeth, Nagpur', locality: 'Dharampeth', city: 'Nagpur', pincode: '440010', latitude: 21.1419, longitude: 79.0626 },
  { label: 'Kothrud, Pune', locality: 'Kothrud', city: 'Pune', pincode: '411038', latitude: 18.5074, longitude: 73.8077 },
  { label: 'Bandra West, Mumbai', locality: 'Bandra West', city: 'Mumbai', pincode: '400050', latitude: 19.0596, longitude: 72.8295 },
  { label: 'Indiranagar, Bengaluru', locality: 'Indiranagar', city: 'Bengaluru', pincode: '560038', latitude: 12.9784, longitude: 77.6408 },
];

export const DEFAULT_LOCATION: CustomerLocation = {
  label: 'Dighori, Nagpur',
  locality: 'Dighori',
  city: 'Nagpur',
  pincode: '440034',
  latitude: 21.1145,
  longitude: 79.1332,
  source: 'manual',
};

export function requestBrowserCoordinates(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by your browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      (err) => reject(new Error(err.message || 'Location permission was declined.')),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  });
}

export function findAreaByPincode(pincode: string): AreaPreset | undefined {
  return POPULAR_AREAS.find((a) => a.pincode === pincode.trim());
}
