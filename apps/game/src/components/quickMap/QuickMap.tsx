/**
 * Mappa rapida: il «libro» a due pagine che si apre dal bottone della TopBar.
 *
 * Indice a sinistra (zona → quartieri → location, oppure i risultati della ricerca), lettura a
 * destra (zona, quartiere o location). Nella vista zona c'è il «Cabinet of Curiosities»; nella
 * vista location il livello di pericolosità, l'avviso («Signal Board») e «Entra in chat».
 *
 * I dati sono quelli del `locationStore` (location accessibili al personaggio): stessa regola
 * di accesso della mappa grafica. Logica pura in `quickMapModel.ts`.
 *
 * Desktop (≥1280): foglio 880×658 scalato in proporzione. Mobile (≤1279, l'unico breakpoint
 * del gioco): una pagina alla volta, indice oppure lettura.
 */

'use client';

import { useRouter } from 'next/router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useIsMobile } from '@/hooks/useIsCompactLayout';
import styles from '@/styles/components/quickMap/quickMap.module.scss';
import type { AccessibleLocation } from '@/types/location';

import { CuriosityReference } from './CuriosityReference';
import {
  buildQuickMap,
  drawCuriosity,
  findPlace,
  paginate,
  searchQuickMap,
  toParagraphs,
  type QuickMapHit,
  type QuickMapPlace,
  type QuickMapQuarter,
  type QuickMapZone,
} from './quickMapModel';

import { QUICK_MAP_BOARD_OVERHANG, QUICK_MAP_SHEET } from '@/components/windows/popupGeometry';
import { backdropClose } from '@/lib/utils/backdrop';

const IMG = '/images/quick-map';
const SHEET_W = QUICK_MAP_SHEET.width;
const SHEET_H = QUICK_MAP_SHEET.height;
/** Spazio a destra riservato alla Signal Board, che sporge dal foglio. */
const BOARD_OVERHANG = QUICK_MAP_BOARD_OVERHANG;

type Selection =
  | { view: 'zone'; zoneId: string }
  | { view: 'quarter'; zoneId: string; quarterId: string }
  | { view: 'place'; zoneId: string; quarterId: string; placeId: string };

interface FactState { index: number; deck: number[] }

interface QuickMapProps {
  locations: AccessibleLocation[];
  /** La mappa si apre sulla zona in cui si trova il personaggio. */
  currentLocationId?: string | null | undefined;
  onClose: () => void;
  /**
   * Dentro una finestra del window manager (desktop): niente sfondo scuro né click-fuori per chiudere,
   * scala decisa dalla finestra, chiusura e trascinamento nella sua barra. Assente = modale (mobile).
   */
  windowScale?: number;
}

/** Modale (mobile): sfondo scuro, un click fuori chiude. */
function ModalShell({ onClose, children }: { onClose: () => void; children: ReactNode }): JSX.Element {
  return (
    <div className={styles.overlay} onClick={backdropClose(onClose)} role="presentation">
      {children}
    </div>
  );
}

/** Finestra (desktop): il contenitore, la posizione e la barra di trascinamento li dà `QuickMapWindow`. */
function WindowShell({ children }: { onClose: () => void; children: ReactNode }): JSX.Element {
  return <>{children}</>;
}

/** Scala del foglio per farlo stare nella finestra (solo desktop). */
function useSheetScale(enabled: boolean): number {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    if (!enabled) return;
    const update = (): void => {
      setScale(Math.min(1, (window.innerWidth - 32) / (SHEET_W + 2 * BOARD_OVERHANG), (window.innerHeight - 62) / SHEET_H));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [enabled]);
  return scale;
}

function pickInitialFact(zone: QuickMapZone): FactState {
  const first = drawCuriosity(zone.curiosities.length, null, []);
  return { index: first.index, deck: first.deck };
}

export function QuickMap({ locations, currentLocationId, onClose, windowScale }: QuickMapProps): JSX.Element {
  const router = useRouter();
  const isMobile = useIsMobile();
  const modalScale = useSheetScale(!isMobile && windowScale === undefined);
  const scale = windowScale ?? modalScale;
  const inWindow = windowScale !== undefined;
  const zones = useMemo(() => buildQuickMap(locations), [locations]);

  const [selection, setSelection] = useState<Selection | null>(() => {
    const here = findPlace(zones, currentLocationId);
    const zone = here?.zone ?? zones[0];
    return zone ? { view: 'zone', zoneId: zone._id } : null;
  });
  const [query, setQuery] = useState('');
  const [searchPage, setSearchPage] = useState(0);
  const [reading, setReading] = useState(false);
  const [facts, setFacts] = useState<Record<string, FactState>>(() => {
    const zone = findPlace(zones, currentLocationId)?.zone ?? zones[0];
    return zone ? { [zone._id]: pickInitialFact(zone) } : {};
  });
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
    // Nella finestra niente Esc: le altre finestre non si chiudono così e qui scriveresti nella ricerca
    if (inWindow) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, inWindow]);

  const zone = zones.find((z) => z._id === selection?.zoneId) ?? zones[0];
  const quarter: QuickMapQuarter | undefined =
    selection && selection.view !== 'zone' ? zone?.quarters.find((q) => q._id === selection.quarterId) : undefined;
  const place: QuickMapPlace | undefined =
    selection?.view === 'place' ? quarter?.places.find((p) => p._id === selection.placeId) : undefined;

  const reset = useCallback((): void => {
    setQuery('');
    setSearchPage(0);
  }, []);

  const selectZone = useCallback((zoneId: string, read = true): void => {
    const target = zones.find((z) => z._id === zoneId);
    setSelection({ view: 'zone', zoneId });
    if (target) setFacts((prev) => (prev[zoneId] ? prev : { ...prev, [zoneId]: pickInitialFact(target) }));
    reset();
    if (read) setReading(true);
  }, [zones, reset]);

  const selectQuarter = useCallback((zoneId: string, quarterId: string): void => {
    setSelection({ view: 'quarter', zoneId, quarterId });
    reset();
    setReading(true);
  }, [reset]);

  const selectPlace = useCallback((zoneId: string, quarterId: string, placeId: string): void => {
    setSelection({ view: 'place', zoneId, quarterId, placeId });
    reset();
    setReading(true);
  }, [reset]);

  const onHit = (hit: QuickMapHit): void => {
    if (hit.kind === 'quarter') selectQuarter(hit.zoneId, hit.quarterId);
    else selectPlace(hit.zoneId, hit.quarterId, hit.placeId);
  };

  const enterChat = (target: QuickMapPlace): void => {
    onClose();
    void router.push(`/locations/${target.slug}/chat`);
  };

  const nextFact = (): void => {
    if (!zone) return;
    setFacts((prev) => {
      const cur = prev[zone._id];
      const drawn = drawCuriosity(zone.curiosities.length, cur?.index ?? null, cur?.deck ?? []);
      return { ...prev, [zone._id]: { index: drawn.index, deck: drawn.deck } };
    });
  };

  if (!zone || !selection) {
    return (
      <div className={styles.overlay} onClick={backdropClose(onClose)} role="presentation">
        <div className={styles.empty} role="dialog" aria-modal={!inWindow} aria-label="Mappa rapida">
          <p>Non c&apos;è nessun luogo da mostrare, per ora.</p>
          <button type="button" className={styles.enter} onClick={onClose}>CHIUDI</button>
        </div>
      </div>
    );
  }

  const hits = searchQuickMap(zones, query);
  const results = paginate(hits, searchPage);
  const searching = query.trim() !== '';
  const view = selection.view;
  const fact = facts[zone._id];
  const curiosity = fact && fact.index >= 0 ? zone.curiosities[fact.index] : undefined;

  const readerTitle = view === 'place' ? place?.name : view === 'quarter' ? quarter?.name : zone.name;
  const readerText =
    view === 'place' ? place?.description : view === 'quarter' ? quarter?.description : zone.description;

  const searchInput = (
    <input
      className={styles.searchInput}
      type="search"
      placeholder="Cerca un luogo"
      aria-label="Cerca un luogo in tutta Londra"
      autoComplete="off"
      value={query}
      onChange={(e) => { setQuery(e.target.value); setSearchPage(0); }}
    />
  );

  const sheetStyle = isMobile ? undefined : { transform: `scale(${scale})` };
  const frameStyle = isMobile ? undefined : { width: SHEET_W * scale, height: SHEET_H * scale };

  const Shell = inWindow ? WindowShell : ModalShell;

  return (
    <Shell onClose={onClose}>
      <div className={styles.frame} style={frameStyle}>
        <div
          className={`${styles.sheet} ${isMobile ? styles.sheetMobile : ''} ${isMobile && reading ? styles.reading : ''}`}
          style={sheetStyle}
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-map-title"
        >
          {!inWindow && (
            <button type="button" className={styles.close} onClick={onClose} aria-label="Chiudi mappa" title="Chiudi">×</button>
          )}

          {/* ---- Pagina sinistra: indice ---- */}
          <aside className={styles.left} aria-label="Indice dei luoghi">
            <h1 id="quick-map-title" ref={titleRef} tabIndex={-1} className={`${styles.decorated} ${styles.mapTitle}`}>
              <span className={styles.headingText}>mappa rapida</span>
            </h1>
            <select
              className={styles.zoneSelect}
              aria-label="Seleziona macroarea"
              value={zone._id}
              onChange={(e) => selectZone(e.target.value, false)}
            >
              {zones.map((z) => <option key={z._id} value={z._id}>{z.name}</option>)}
            </select>
            {isMobile && (
              <>
                <button type="button" className={styles.zoneOverview} onClick={() => selectZone(zone._id)}>
                  Leggi la panoramica della zona ›
                </button>
                <div className={styles.mobileSearch}>{searchInput}</div>
              </>
            )}

            <nav className={styles.index} aria-label="Quartieri e location">
              {searching ? (
                <>
                  {results.items.length === 0 && <p className={styles.emptyHint}>Nessun luogo corrispondente.</p>}
                  {results.items.map((hit) => (
                    <button
                      key={hit.kind === 'place' ? `p-${hit.placeId}` : `q-${hit.quarterId}`}
                      type="button"
                      className={`${styles.place} ${styles.searchResult}`}
                      onClick={() => onHit(hit)}
                    >
                      {hit.name}
                      <span className={styles.resultPath}>{hit.path}</span>
                    </button>
                  ))}
                  {results.pages > 1 && (
                    <div className={styles.resultPages}>
                      <button type="button" disabled={results.page === 0} aria-label="Risultati precedenti" onClick={() => setSearchPage(results.page - 1)}>‹</button>
                      <span>{results.page + 1} / {results.pages}</span>
                      <button type="button" disabled={results.page >= results.pages - 1} aria-label="Risultati successivi" onClick={() => setSearchPage(results.page + 1)}>›</button>
                    </div>
                  )}
                </>
              ) : (
                zone.quarters.map((q) => {
                  const quarterActive = view === 'quarter' && quarter?._id === q._id;
                  const showHeading = !q.synthetic;
                  return (
                    <section key={q._id} className={styles.group}>
                      {showHeading && (
                        <button
                          type="button"
                          className={styles.district}
                          aria-current={quarterActive ? 'true' : undefined}
                          onClick={() => selectQuarter(zone._id, q._id)}
                        >
                          {q.name}
                          {quarterActive && <img className={styles.marker} src={`${IMG}/marker.webp`} alt="" />}
                        </button>
                      )}
                      {q.places.map((p) => {
                        const active = view === 'place' && place?._id === p._id;
                        return (
                          <button
                            key={p._id}
                            type="button"
                            className={styles.place}
                            aria-current={active ? 'true' : undefined}
                            onClick={() => selectPlace(zone._id, q._id, p._id)}
                          >
                            {p.name}
                            {active && <img className={styles.marker} src={`${IMG}/marker.webp`} alt="" />}
                          </button>
                        );
                      })}
                    </section>
                  );
                })
              )}
            </nav>
            <div className={`${styles.decorated} ${styles.year}`}><span className={styles.headingText}>1895, LONDON</span></div>
          </aside>

          {/* ---- Pagina destra: lettura ---- */}
          <main className={styles.right} data-view={view}>
            {isMobile && (
              <button type="button" className={styles.back} onClick={() => setReading(false)}>‹ Indice della mappa</button>
            )}
            <div className={styles.topbar}>
              <nav className={styles.crumb} aria-label="Percorso">
                <button type="button" onClick={() => selectZone(zone._id)} title={zone.name}>{zone.name}</button>
                {view !== 'zone' && quarter && !quarter.synthetic && (
                  <>
                    <span aria-hidden="true">/</span>
                    <button type="button" onClick={() => selectQuarter(zone._id, quarter._id)} title={quarter.name}>{quarter.name}</button>
                  </>
                )}
              </nav>
              {!isMobile && (
                <label className={styles.searchBox}>
                  {searchInput}
                  {query && (
                    <button type="button" className={styles.clear} aria-label="Cancella ricerca" onClick={() => { setQuery(''); setSearchPage(0); }}>×</button>
                  )}
                  <span className={styles.mag} aria-hidden="true" />
                </label>
              )}
            </div>

            <h2 className={styles.readTitle}>{readerTitle}</h2>

            {view === 'place' && place?.notice && (
              <aside className={styles.signal} aria-label="Signal Board" role="note">
                <div className={styles.signalContent}>
                  <h3 className={styles.boardTitle}>attenzione!</h3>
                  <p className={styles.signalText}>{place.notice}</p>
                </div>
              </aside>
            )}

            <div className={styles.description} role="region" tabIndex={0} aria-label="Descrizione del luogo">
              {toParagraphs(readerText).map((p, i) => <p key={i}>{p}</p>)}
              {toParagraphs(readerText).length === 0 && <p className={styles.emptyHint}>Descrizione in preparazione.</p>}
              {view === 'place' && place?.positions.map((pos) => (
                <section key={pos.name} className={styles.tag}>
                  <h3>{pos.name}</h3>
                  {toParagraphs(pos.description).map((p, i) => <p key={i}>{p}</p>)}
                </section>
              ))}
            </div>

            {view === 'zone' && curiosity && (
              <>
                <div className={styles.bottomRule} />
                <section className={styles.cabinet} aria-label="Cabinet of Curiosities">
                  <h3 className={styles.cabinetTitle}>cabinet of curiosities</h3>
                  <img className={styles.stamp} src={`${IMG}/stamp.webp`} alt="" />
                  <div className={styles.factScroll} role="region" tabIndex={0} aria-label="Curiosità">
                    {curiosity.quoteHtml ? (
                      // HTML sanificato dal backend (lista di permessi, immagini solo dalla nostra CDN), come la bacheca.
                      <div className={`${styles.factText} ${styles.factRich}`} aria-live="polite" dangerouslySetInnerHTML={{ __html: curiosity.quoteHtml }} />
                    ) : (
                      <p className={styles.factText} aria-live="polite">
                        {curiosity.quote}
                      </p>
                    )}
                    <div className={styles.factMeta}>
                      <CuriosityReference reference={curiosity.reference} source={curiosity.source} className={styles.factSource} />
                      <button
                        type="button"
                        className={styles.refresh}
                        title="Un'altra curiosità"
                        aria-label="Mostra una nuova curiosità"
                        disabled={zone.curiosities.length < 2}
                        onClick={nextFact}
                      >↻</button>
                    </div>
                  </div>
                  <div className={styles.weird}>London Weird Facts</div>
                </section>
              </>
            )}

            {view === 'place' && place && (
              <>
                <div className={styles.bottomRule} />
                <footer className={styles.locationFooter}>
                  <div className={styles.danger}>
                    <img src={`${IMG}/danger-icon.webp`} alt="" />
                    <div className={styles.dangerLabel}>
                      Livello pericolosità:
                      <span className={styles.dangerLevel}>{place.dangerLabel ?? 'Zona sicura'}</span>
                    </div>
                  </div>
                  {place.hasChat && (
                    <button type="button" className={styles.enter} onClick={() => enterChat(place)}>ENTRA IN CHAT ›</button>
                  )}
                </footer>
              </>
            )}
          </main>
        </div>
      </div>
    </Shell>
  );
}
