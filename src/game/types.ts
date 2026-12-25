export type TimeMode = 'auto' | 'morning' | 'afternoon' | 'sunset' | 'night';
export type WeatherMode = 'auto' | 'sunny' | 'hazy' | 'rain' | 'storm';
export type VehicleType = 'car' | 'auto' | 'bike' | 'scooter';
export type GamePhase = 'title' | 'home' | 'ride' | 'play' | 'cook';
export type RideOption = 'auto' | 'car' | 'scooter' | 'walk';

export const TIME_MODES: TimeMode[] = ['auto', 'morning', 'afternoon', 'sunset', 'night'];
export const TIME_LABELS: Record<TimeMode, string> = {
  auto: 'Auto',
  morning: 'Morning',
  afternoon: 'Afternoon',
  sunset: 'Sunset',
  night: 'Night',
};

export const WEATHER_MODES: WeatherMode[] = ['auto', 'sunny', 'hazy', 'rain', 'storm'];
export const WEATHER_LABELS: Record<WeatherMode, string> = {
  auto: 'Auto',
  sunny: 'Sunny',
  hazy: 'Hazy',
  rain: 'Rain',
  storm: 'Storm',
};

export interface VendorConfig {
  id: string;
  name: string;
  stallTitle: string;
  item: string;
  quantity: string;
  emoji: string;
  x: number;
  z: number;
  side: -1 | 1; // -1 = left side of road, +1 = right side
  zone: 'mandi' | 'kiryana';
  basePrice: number;
  fairPrice: number;
  minPrice: number;
  awningA: string;
  awningB: string;
  shirtHex: number;
  produceHex: number;
  produceKind: 'veggies' | 'fruits' | 'spices' | 'dairy' | 'flowers' | 'dryfruits' | 'sweets' | 'tea' | 'grains' | 'pots';
  callout: string;
  greeting: string;
  flatterLine: string;
  firmLine: string;
  angryLine: string;
  acceptLine: string;
}

export interface PurchasedItem {
  vendorId: string;
  item: string;
  emoji: string;
  paid: number;
  basePrice: number;
  boughtFromName?: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  cash: number;
  boughtCount: number;
  totalVendors: number;
  timeMode: TimeMode;
  weatherMode: WeatherMode;
  thirdPerson: boolean;
  muted: boolean;
  nearVendorId: string | null;
  nearVendorName: string | null;
  nearVendorItem: string | null;
  nearVendorEmoji: string | null;
  nearVendorBought: boolean;
  drivingVehicleType: VehicleType | null;
  nearVehicleType: VehicleType | null;
  hint: string;
  speedKmh: number;
  chatter: string | null;
  activePeriodLabel: string;
  activeWeatherLabel: string;
  rideProgress: number;
  rideVehicleLabel: string;
  rideFare: number;
  zoneLabel: string;
}
