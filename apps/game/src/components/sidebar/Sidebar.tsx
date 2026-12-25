/**
 * Sidebar
 *
 * Colonna sinistra del gioco: data, profilo del personaggio, luna e meteo,
 * elenco dei presenti e giornale («The Voices of London»).
 *
 * Sopra i 1600px sta inline nel flusso flex; sotto (`isCompactLayout`) non c'è
 * più spazio e diventa un drawer, montato solo quando aperto (backdrop +
 * pannello) invece di restare sempre nel DOM.
 *
 * Estratta da `GameLayout`: lo stato di apertura del drawer resta lì perché
 * lo condivide con il bottone della `TopBar`.
 *
 * @module components/sidebar/Sidebar
 */

import styles from '@/styles/components/Sidebar.module.scss';

import { CharacterProfile } from './CharacterProfile';
import { CharactersList } from './CharactersList';
import { DateDisplay } from './DateDisplay';
import { MoonPhase } from './MoonPhase';
import { NewspaperTicker } from './NewspaperTicker';
import { WeatherDisplay } from './WeatherDisplay';

interface SidebarProps {
  /** Sotto COMPACT_LAYOUT_BREAKPOINT la sidebar è un drawer. */
  isCompactLayout: boolean;
  /** Solo in layout compatto: drawer aperto. */
  isDrawerOpen: boolean;
  /** Chiude il drawer (backdrop e pulsante ✕). */
  onClose: () => void;
}

export function Sidebar({ isCompactLayout, isDrawerOpen, onClose }: SidebarProps): JSX.Element | null {
  if (isCompactLayout && !isDrawerOpen) return null;

  return (
    <>
      {isCompactLayout && (
        <div className={styles.sidebarBackdrop} onClick={onClose} aria-hidden="true" />
      )}
      <aside className={`${styles.sidebar} ${isCompactLayout ? styles.sidebarDrawer : ''}`.trim()}>
        {isCompactLayout && (
          <button
            type="button"
            className={styles.sidebarDrawerClose}
            onClick={onClose}
            aria-label="Chiudi menu personaggio"
          >
            ✕
          </button>
        )}

        {/* Clock Upper - Date, Profile, Weather */}
        <div className={styles.clockUpper}>
          <div className={styles.dateSection}>
            <DateDisplay />
          </div>

          <div className={styles.profileSection}>
            <CharacterProfile />
          </div>

          {/* Moon Phase and Weather */}
          <div className={styles.moonWeatherSection}>
            <MoonPhase />
            <WeatherDisplay />
          </div>
        </div>

        {/* Clock Middle - Characters List (Presenze) */}
        <div className={styles.clockMiddle}>
          <div className={styles.headerClockMiddle}>
            <img
              src="/images/sidebar/clock_middle.png"
              alt="Clock Pattern"
              className={styles.clockPattern}
            />
          </div>
          <div className={styles.charactersSection}>
            <CharactersList />
          </div>
        </div>

        {/* Clock Base - Footer */}
        <div className={styles.clockBase}>
          <div className={styles.footerText}>THE VOICES OF LONDON</div>
          <NewspaperTicker />
        </div>
      </aside>
    </>
  );
}
