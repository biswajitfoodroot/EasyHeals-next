/**
 * Maps and places behind one interface (plan item 33), so the provider can change without touching
 * callers. Today's provider is Google Places; with no key it returns the small built-in fallback list.
 */
import { CITY_COORDS, fetchCityHospitals, fetchPlaceDetails, type RawPlace } from "@/lib/places";

export interface MapsProvider {
  readonly name: string;
  /** Coordinates of a known city, or null. */
  cityCoordinates(city: string): { lat: number; lng: number } | null;
  /** Hospitals around a point. */
  hospitalsNear(city: string, lat: number, lng: number, radiusMeters?: number): Promise<RawPlace[]>;
  placeDetails(placeId: string): Promise<Partial<RawPlace>>;
}

export const googlePlacesProvider: MapsProvider = {
  name: "google-places",
  cityCoordinates: (city) => CITY_COORDS[city] ?? null,
  hospitalsNear: (city, lat, lng, radius) => fetchCityHospitals(city, lat, lng, radius),
  placeDetails: (placeId) => fetchPlaceDetails(placeId),
};

let current: MapsProvider = googlePlacesProvider;
export const getMapsProvider = (): MapsProvider => current;
/** For tests and for switching provider. */
export const setMapsProvider = (provider: MapsProvider) => { current = provider; };
