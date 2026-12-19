/**
 * Location Types
 *
 * Frontend types for the locations/map system.
 * Based on backend ILocation interface but simplified for frontend needs.
 *
 * @module types/location
 * @since 2.0.0
 */

/**
 * Location Settings (control switches)
 */
export interface LocationSettings {
  visible: boolean;    // Location appears in navigation
  chat: boolean;       // Chat functionality available
  shop: boolean;       // Commerce/trading functionality
  private: boolean;    // Access control system activated
}

/**
 * Location Occupant (real-time presence)
 */
export interface LocationOccupant {
  characterId: string;
  characterName: string;
  enteredAt: string;
  lastSeen: string;
  isActive: boolean;
  currentTag?: string; // Position tag (e.g., "Tavolo", "Bancone del Bar")
}

/**
 * Location Statistics
 */
export interface LocationStatistics {
  totalVisits: number;
  uniqueVisitors: number;
  averageStayTime: number; // in minutes
  messagesExchanged: number;
  lastActivityAt?: string;
  peakHours: string[];
}

/** «Cabinet of curiosities»: citazione + riferimento scritto a mano, che porta a `source` (link esterno). */
export interface LocationCuriosity {
  quote: string;
  /** Citazione con stili e immagini, già sanificata dal backend; assente = testo semplice in `quote`. */
  quoteHtml?: string;
  reference: string;
  source?: string;
}

/**
 * Accessible Location (frontend representation)
 *
 * This is the main location type used throughout the frontend.
 * Includes only data accessible to the current character.
 */
export interface AccessibleLocation {
  // Basic info
  _id: string;
  name: string;
  slug: string;
  description: string;
  /** Descrizione con stili e immagini, già sanificata dal backend; assente = vale `description`. */
  descriptionHtml?: string;
  district: string;
  parentLocation?: string;
  imageUrl?: string;
  image?: string; // Filename statico in /artifacts/locations/, fallback quando imageUrl non è definito
  descriptionImages?: string[]; // URL immagini mostrate accanto alla descrizione nel popup info location

  // Settings (may not be returned by backend)
  settings?: LocationSettings;

  // Hierarchy
  locationLevel: 'root' | 'district' | 'quartiere' | 'location';
  sortOrder: number;

  // Marker position on the London map (percentage-based 0-100), set via the
  // management "Posiziona Mappa" tool. Undefined = not positioned, not shown on the map.
  mapPosition?: { x: number; y: number };

  // Real-time data
  occupants: LocationOccupant[];
  occupantCount?: number; // Computed field for quick access

  // Statistics (may not be returned by backend)
  statistics?: LocationStatistics;

  // Features
  hasChat: boolean;    // Computed from settings.chat
  hasShop: boolean;    // Computed from settings.shop
  isPrivate: boolean;  // Computed from settings.private

  // Physical positions within location (for chat position tags + location info popup)
  positions?: Array<{ name: string; description?: string; descriptionHtml?: string; image?: string }>;

  // Cabinet of curiosities, pericolosità e avviso (popup info location)
  curiosities?: LocationCuriosity[];
  dangerLevel?: string;
  dangerLabel?: string;
  notice?: string;

  // Tree structure (computed on frontend)
  children?: AccessibleLocation[];
  depth?: number; // Tree depth for styling/indentation

  // Timestamps
  createdAt: string;
  updatedAt: string;
}

/**
 * Location Tree Node (for recursive rendering)
 *
 * Extended version of AccessibleLocation with tree-specific metadata.
 */
export interface LocationTreeNode extends AccessibleLocation {
  children: LocationTreeNode[];
  depth: number;
  isExpanded?: boolean;
  isSelected?: boolean;
  hasChildren: boolean;
}

/**
 * Location API Response Types
 */
export interface LocationsResponse {
  locations: AccessibleLocation[];
  totalCount: number;
}

export interface LocationTreeResponse {
  tree: AccessibleLocation[];
}

export interface LocationDetailResponse {
  location: AccessibleLocation;
}

/**
 * Root Location (London) — excluded from AccessibleLocation lists since it's
 * not enterable as a normal location, but still needed by the topbar as the
 * default "no currentLocation" state.
 */
export interface RootLocation {
  _id: string;
  slug: string;
  name: string;
  description?: string;
  descriptionHtml?: string;
  imageUrl?: string;
  image?: string;
  positions?: Array<{ name: string; description?: string; descriptionHtml?: string; image?: string }>;
  descriptionImages?: string[];
}

export interface RootLocationResponse {
  rootLocation: RootLocation;
}
