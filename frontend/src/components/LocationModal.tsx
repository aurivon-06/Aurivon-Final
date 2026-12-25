import { useState, FormEvent } from 'react';
import { MapPin, Navigation, X } from 'lucide-react';
import { useLocationContext } from '../contexts/LocationContext';
import { findAreaByPincode, POPULAR_AREAS, requestBrowserCoordinates } from '../lib/geo';

export function LocationModal() {
  const { isModalOpen, closeLocationModal, location, setLocation } = useLocationContext();
  const [pincode, setPincode] = useState(location.pincode);
  const [locality, setLocality] = useState(location.locality);
  const [city, setCity] = useState(location.city);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isModalOpen) return null;

  const handleUseGps = async () => {
    setError('');
    setGpsLoading(true);
    try {
      const coords = await requestBrowserCoordinates();
      setLocation({
        label: 'Current Location (GPS)',
        locality: locality || 'Nearby Area',
        city: city || 'Your City',
        pincode: pincode || '',
        latitude: coords.latitude,
        longitude: coords.longitude,
        source: 'gps',
      });
      closeLocationModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to detect GPS location.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const matched = findAreaByPincode(pincode);
    const cleanLocality = locality.trim() || matched?.locality || pincode.trim();
    const cleanCity = city.trim() || matched?.city || '';
    if (!cleanLocality && !pincode.trim()) {
      setError('Enter your locality or PIN code.');
      return;
    }
    setLocation({
      label: cleanCity ? `${cleanLocality}, ${cleanCity}` : cleanLocality,
      locality: cleanLocality,
      city: cleanCity,
      pincode: pincode.trim(),
      latitude: matched?.latitude ?? null,
      longitude: matched?.longitude ?? null,
      source: pincode.trim() && !locality.trim() ? 'pincode' : 'manual',
    });
    closeLocationModal();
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
            onClick={closeLocationModal}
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
            className="w-full rounded-xl bg-[#722631] py-2.5 text-sm font-medium text-white transition hover:bg-[#581C25]"
          >
            Apply Location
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
                  setLocation({ ...area, source: 'manual' });
                  closeLocationModal();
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
