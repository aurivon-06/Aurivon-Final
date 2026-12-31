import { useState, FormEvent } from 'react';
import { MapPin, Navigation, X } from 'lucide-react';
import { useLocationContext } from '../contexts/LocationContext';
import {
  findAreaByPincode,
  geocodeManualLocation,
  POPULAR_AREAS,
  requestBrowserCoordinates,
  reverseGeocodeCoordinates,
} from '../lib/geo';

export function LocationModal() {
  const { isModalOpen, closeLocationModal, location, setLocation } = useLocationContext();
  if (!isModalOpen) return null;

  return (
    <LocationModalContent
      key={`${location.pincode}-${location.locality}-${location.city}`}
      initialPincode={location.pincode}
      initialLocality={location.locality}
      initialCity={location.city}
      onClose={closeLocationModal}
      onApply={setLocation}
    />
  );
}

function LocationModalContent({
  initialPincode,
  initialLocality,
  initialCity,
  onClose,
  onApply,
}: {
  initialPincode: string;
  initialLocality: string;
  initialCity: string;
  onClose: () => void;
  onApply: ReturnType<typeof useLocationContext>['setLocation'];
}) {
  const [pincode, setPincode] = useState(initialPincode);
  const [locality, setLocality] = useState(initialLocality);
  const [city, setCity] = useState(initialCity);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [savingManual, setSavingManual] = useState(false);
  const [error, setError] = useState('');

  const handleUseGps = async () => {
    setError('');
    setGpsLoading(true);
    try {
      const coords = await requestBrowserCoordinates();
      const resolved = await reverseGeocodeCoordinates(coords.latitude, coords.longitude);
      const nextLocality = resolved?.locality || 'Current Area';
      const nextCity = resolved?.city || '';
      const nextPincode = resolved?.pincode || '';
      onApply({
        label: nextCity ? `${nextLocality}, ${nextCity}` : nextLocality || 'Current Location (GPS)',
        locality: nextLocality,
        city: nextCity,
        pincode: nextPincode,
        latitude: coords.latitude,
        longitude: coords.longitude,
        source: 'gps',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to detect GPS location.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const matched = findAreaByPincode(pincode);
    let cleanLocality = locality.trim() || matched?.locality || pincode.trim();
    let cleanCity = city.trim() || matched?.city || '';
    const cleanPincode = pincode.trim() || matched?.pincode || '';
    if (!cleanLocality && !cleanPincode) {
      setError('Enter your locality or PIN code.');
      return;
    }

    let lat: number | null = matched?.latitude ?? null;
    let lng: number | null = matched?.longitude ?? null;

    if (lat === null || lng === null || (locality.trim() && matched && locality.trim().toLowerCase() !== matched.locality.toLowerCase())) {
      setSavingManual(true);
      const geocoded = await geocodeManualLocation(cleanPincode, locality.trim(), city.trim());
      setSavingManual(false);
      if (geocoded) {
        lat = geocoded.latitude;
        lng = geocoded.longitude;
        if (!locality.trim() && geocoded.locality) cleanLocality = geocoded.locality;
        if (!city.trim() && geocoded.city) cleanCity = geocoded.city;
      }
    }

    onApply({
      label: cleanCity ? `${cleanLocality}, ${cleanCity}` : cleanLocality,
      locality: cleanLocality,
      city: cleanCity,
      pincode: cleanPincode,
      latitude: lat,
      longitude: lng,
      source: cleanPincode && !locality.trim() ? 'pincode' : 'manual',
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
      <div className="pb-safe max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-neutral-300 sm:hidden" />
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#252525]">Choose Your Location</h2>
            <p className="text-xs text-neutral-500">
              See nearby jewellery shops first and lower your delivery cost.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-neutral-500 hover:bg-neutral-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleUseGps}
          disabled={gpsLoading}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-[#722631] bg-[#722631]/5 px-4 py-2.5 text-sm font-medium text-[#722631] transition hover:bg-[#722631]/10 disabled:opacity-50"
        >
          <Navigation className="h-4 w-4" />
          {gpsLoading ? 'Detecting location...' : 'Use my current GPS location (Optional)'}
        </button>

        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

        <form onSubmit={handleManualSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-neutral-600">PIN Code</label>
              <input
                type="text"
                maxLength={6}
                value={pincode}
                onChange={(e) => {
                  const val = e.target.value;
                  setPincode(val);
                  const found = findAreaByPincode(val);
                  if (found) {
                    setLocality(found.locality);
                    setCity(found.city);
                  }
                }}
                placeholder="e.g. 440034"
                className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm focus:border-[#B38738] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-neutral-600">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Nagpur"
                className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm focus:border-[#B38738] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-neutral-600">Locality / Area</label>
            <input
              type="text"
              value={locality}
              onChange={(e) => setLocality(e.target.value)}
              placeholder="e.g. Dighori, Manewada, Mahal"
              className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm focus:border-[#B38738] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={savingManual}
            className="w-full rounded-xl bg-[#722631] py-2.5 text-sm font-medium text-white transition hover:bg-[#581C25] disabled:opacity-60"
          >
            {savingManual ? 'Finding location...' : 'Apply Location'}
          </button>
        </form>

        <div className="mt-5">
          <p className="text-xs font-semibold tracking-wider text-neutral-500 uppercase">Quick Select Area</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {POPULAR_AREAS.slice(0, 6).map((area) => (
              <button
                key={area.label}
                type="button"
                onClick={() => {
                  onApply({ ...area, source: 'manual' });
                  onClose();
                }}
                className="flex items-center gap-1 rounded-full border border-neutral-200 bg-[#FAF8F5] px-3 py-1 text-xs text-[#252525] hover:border-[#B38738]"
              >
                <MapPin className="h-3 w-3 text-[#B38738]" />
                {area.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
