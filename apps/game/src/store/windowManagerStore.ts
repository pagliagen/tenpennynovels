/**
 * Window Manager Store (Zustand)
 *
 * Centralized state management for ALL window types:
 * - Character sheets
 * - Messages (on-game/off-game)
 * - Utility windows
 *
 * Handles multi-window management, dragging, minimize/restore, z-index.
 *
 * @module store/windowManagerStore
 * @since 2.0.0
 */

import { getSheetWindowSize } from '@/components/character/sheet/sheetGeometry';
import { create } from 'zustand';
import { logger } from '@/lib/logger';

import {
  WindowType,
  WindowData,
  WindowState,
  WindowManagerActions,
  DEFAULT_SIZES,
} from '@/types/window-manager';

/**
 * Window Manager Store State + Actions
 *
 * @interface WindowManagerStore
 * @since 2.0.0
 */
interface WindowManagerStore {
  /** Array of open windows */
  windows: WindowState[];

  /** Actions (see WindowManagerActions interface) */
  openWindow: WindowManagerActions['openWindow'];
  closeWindow: WindowManagerActions['closeWindow'];
  minimizeWindow: WindowManagerActions['minimizeWindow'];
  restoreWindow: WindowManagerActions['restoreWindow'];
  focusWindow: WindowManagerActions['focusWindow'];
  updatePosition: WindowManagerActions['updatePosition'];
}

/**
 * Generate unique window ID
 *
 * @returns {string} Unique ID
 */
function generateId(): string {
  return `window-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Position for a new window: centered in the viewport.
 *
 * Una finestra nuova nasce sempre al centro dello schermo (non a cascata): è quella su
 * cui l'utente sta lavorando. Se la finestra è più grande del viewport resta ancorata
 * in alto a sinistra, così l'header (da cui si trascina) è sempre raggiungibile.
 * Sotto i 768px lo shell `Window` ignora la posizione (schermo intero).
 *
 * @param {{ width: number; height: number }} size - Window size
 * @returns {{ x: number; y: number }} Position
 */
function getCenteredPosition(size: { width: number; height: number }): { x: number; y: number } {
  if (typeof window === 'undefined') return { x: 0, y: 0 };

  return {
    x: Math.max(0, Math.round((window.innerWidth - size.width) / 2)),
    y: Math.max(0, Math.round((window.innerHeight - size.height) / 2)),
  };
}

/**
 * Check if two windows are the same
 *
 * Compares type + data to determine if window already open.
 *
 * @param {WindowState} window - Window to check
 * @param {WindowType} type - Type to match
 * @param {Omit<WindowData, 'type'>} data - Data to match
 * @returns {boolean} True if window matches type + data
 */
function isSameWindow(
  window: WindowState,
  type: WindowType,
  data: Omit<WindowData, 'type'>
): boolean {
  if (window.type !== type) return false;

  switch (type) {
    case 'characterSheet':
      return (
        window.data.type === 'characterSheet' &&
        'characterId' in data &&
        window.data.characterId === data.characterId
      );
    case 'messageOnGame':
      return (
        window.data.type === 'messageOnGame' &&
        'conversationId' in data &&
        window.data.conversationId === data.conversationId
      );
    case 'messageOffGame':
      return (
        window.data.type === 'messageOffGame' &&
        'conversationId' in data &&
        window.data.conversationId === data.conversationId
      );
    case 'utility':
      return (
        window.data.type === 'utility' &&
        'utilityName' in data &&
        window.data.utilityName === data.utilityName
      );
    default:
      return false;
  }
}

/**
 * Window Manager Store Hook
 *
 * Zustand store for managing all window types.
 *
 * @constant
 * @since 2.0.0
 *
 * @example
 * ```typescript
 * // In a component
 * const { openWindow, closeWindow, windows } = useWindowManagerStore();
 *
 * // Open character sheet
 * openWindow('characterSheet', {
 *   characterId: '123',
 *   characterName: 'John Doe',
 *   avatar: '/avatar.jpg'
 * });
 *
 * // Open message window
 * openWindow('messageOnGame', {
 *   conversationId: '456',
 *   conversationTitle: 'Chat with Jane'
 * });
 *
 * // Close window
 * closeWindow(windowId);
 * ```
 */
export const useWindowManagerStore = create<WindowManagerStore>()((set) => ({
  // Initial state
  windows: [],

  /**
   * Open Window
   *
   * If window already open (same type + data) → restore/focus
   * Otherwise → create new window
   */
  openWindow: (type, data) => {
    set((state) => {
      // Check if window already open
      const existingWindow = state.windows.find((w) => isSameWindow(w, type, data));

      if (existingWindow) {
        // Window already open
        const nextZIndex = Math.max(...state.windows.map((w) => w.zIndex), 1000) + 1;

        // Update data if new data has prefilledRecipientId (for mail window switching recipients)
        const shouldUpdateData =
          'prefilledRecipientId' in data && data.prefilledRecipientId !== undefined;
        const updatedData = shouldUpdateData ? { ...existingWindow.data, ...data } : existingWindow.data;

        return {
          windows: state.windows.map((w) =>
            w.id === existingWindow.id
              ? {
                  ...w,
                  isMinimized: false,
                  zIndex: nextZIndex,
                  data: updatedData as WindowData,
                }
              : w
          ),
        };
      }

      // Create new window
      const nextZIndex = Math.max(...state.windows.map((w) => w.zIndex), 1000) + 1;

      // Determine window size (custom sizes for specific utilities)
      let windowSize = DEFAULT_SIZES[type];
      if (type === 'characterSheet') {
        windowSize = getSheetWindowSize(window.innerWidth, window.innerHeight);
      } else if (type === 'utility' && 'utilityName' in data) {
        logger.info('data.utilityName', { utilityName: data.utilityName });
        switch (data.utilityName) {
          case 'character-directory':
            windowSize = { width: 957, height: 600 };
            break;
          case 'character-faceclaim':
            windowSize = { width: 1200, height: 700 };
            break;
          case 'market':
            // Serve spazio per lo scaffale illustrato; tetto al viewport (il window manager non clampa)
            windowSize = {
              width: Math.min(1000, window.innerWidth - 40),
              height: Math.min(780, window.innerHeight - 40),
            };
            break;
          case 'presenti':
            // Orizzontale come nel mockup; tetto al viewport (il window manager non clampa)
            windowSize = {
              width: Math.min(1000, window.innerWidth - 40),
              height: Math.min(760, window.innerHeight - 40),
            };
            break;
          // Add more custom utility sizes here as needed
        }
      }

      const newWindow: WindowState = {
        id: generateId(),
        type,
        data: { type, ...data } as WindowData, // Merge type into data
        position: getCenteredPosition(windowSize),
        size: windowSize,
        isMinimized: false,
        zIndex: nextZIndex,
      };

      return { windows: [...state.windows, newWindow] };
    });
  },

  /**
   * Close Window
   */
  closeWindow: (id) => {
    set((state) => ({
      windows: state.windows.filter((w) => w.id !== id),
    }));
  },

  /**
   * Minimize Window
   */
  minimizeWindow: (id) => {
    set((state) => ({
      windows: state.windows.map((w) => (w.id === id ? { ...w, isMinimized: true } : w)),
    }));
  },

  /**
   * Restore Window
   */
  restoreWindow: (id) => {
    set((state) => {
      const nextZIndex = Math.max(...state.windows.map((w) => w.zIndex), 1000) + 1;

      return {
        windows: state.windows.map((w) =>
          w.id === id ? { ...w, isMinimized: false, zIndex: nextZIndex } : w
        ),
      };
    });
  },

  /**
   * Focus Window
   */
  focusWindow: (id) => {
    set((state) => {
      const nextZIndex = Math.max(...state.windows.map((w) => w.zIndex), 1000) + 1;

      return {
        windows: state.windows.map((w) => (w.id === id ? { ...w, zIndex: nextZIndex } : w)),
      };
    });
  },

  /**
   * Update Window Position
   */
  updatePosition: (id, position) => {
    set((state) => ({
      windows: state.windows.map((w) => (w.id === id ? { ...w, position } : w)),
    }));
  },
}));
