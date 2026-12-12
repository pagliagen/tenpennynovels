/**
 * Calibrazione del coseno: dal valore grezzo del modello a una scala comune.
 *
 * Il backend ragiona con soglie di coseno (`NOT_COVERED_BELOW` 0,27, `LORE_MIN_COSINE` 0,41,
 * `minSimilarity` 0,3...) tarate su MiniLM, dove una domanda senza risposta sta a 0,16-0,26 e una
 * con risposta a 0,3-0,6. e5-small ha coseni molto più compressi (misurati il 2026-12-12 su 57
 * domande con risposta e 24 senza, `npm run question:eval`): senza risposta 0,745-0,831, con
 * risposta (migliore sezione) 0,813-0,914. Le stesse soglie lascerebbero passare tutto.
 *
 * Invece di cambiare otto soglie in sette file, il worker restituisce un coseno **calibrato** (e
 * accetta `minScore` calibrato): lineare, con il punto 0,825 grezzo → 0,27 (il confine fra «senza
 * risposta» e «con risposta» misurato) e pendenza 4,4, che porta le risposte forti (~0,9 grezzo)
 * a ~0,6 come con MiniLM. Cambia modello = rifare la misura e queste costanti.
 */
interface Calibration { anchorRaw: number; anchorValue: number; slope: number }

const E5_SMALL: Calibration = { anchorRaw: 0.825, anchorValue: 0.27, slope: 4.4 };
const IDENTITY: Calibration = { anchorRaw: 0, anchorValue: 0, slope: 1 };

export function calibrationFor(model: string): Calibration {
  return model.toLowerCase().includes('e5-small') ? E5_SMALL : IDENTITY;
}

/** Coseno grezzo del modello → scala comune (0-1). */
export function calibrateScore(raw: number, model: string): number {
  const c = calibrationFor(model);
  return Math.max(0, Math.min(1, c.anchorValue + c.slope * (raw - c.anchorRaw)));
}

/** Soglia nella scala comune → soglia sul coseno grezzo (per `score_threshold` di Qdrant). */
export function rawThreshold(calibrated: number, model: string): number {
  const c = calibrationFor(model);
  return c.anchorRaw + (calibrated - c.anchorValue) / c.slope;
}
