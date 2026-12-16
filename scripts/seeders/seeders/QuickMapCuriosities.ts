/**
 * Quick Map Curiosities - Standalone Script (SOLO DB LOCALE)
 *
 * Importa in `Location.curiosities` le 37 curiosità del prototipo della mappa rapida
 * (data/quick-map-curiosities.json: `quote`, `reference` scritto a mano, `source` = link
 * esterno, senza il parametro di tracciamento `utm_source`).
 *
 * Abbinamento fatto → location: per NOME normalizzato (senza accenti, apostrofi, punteggiatura
 * e «the»), più pochi alias espliciti qui sotto per i nomi scritti diversamente. Niente
 * indovinelli: un fatto senza location (o con più di una) viene ELENCATO e SALTATO.
 *
 * Idempotente: una curiosità con lo stesso `reference` non si ripete. Rispetta il tetto di 10
 * per location. Rifiuta di girare su un database non locale (la produzione si decide a parte).
 *
 *   npm run seed:dev:quick-map-curiosities              # applica
 *   npm run seed:dev:quick-map-curiosities -- --dry-run # mostra cosa farebbe
 *   npm run seed:dev:quick-map-curiosities -- --demo-conditions # in più: livelli di pericolo e avvisi di PROVA
 *
 * @since 2026-12-16
 */

import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { getConnection } from '../utils/connection.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_PATH = join(__dirname, '../data/quick-map-curiosities.json');
const MAX_CURIOSITIES = 10; // = CURIOSITY_LIMITS del backend (locationCuriosities.ts)

interface Fact {
  location: string | null;
  quote: string;
  reference: string;
  source: string;
}

/**
 * Nome nel prototipo → candidati nel DB (provati in ordine, vale il primo con UNA sola
 * corrispondenza). I primi sono le differenze di scrittura rispetto a produzione, di identità
 * certa. Gli ultimi (commento «locale») sono i nomi più vicini nel DB di sviluppo, che ha un
 * dataset diverso: servono solo a vedere la mappa con qualche curiosità, NON sono un abbinamento
 * affidabile (non usarli per decidere cosa mettere in produzione).
 */
const ALIASES: Record<string, string[]> = {
  'The Ledger Café': ['The Ledger'],
  'Harrington Chemistry': ['Harrington & Co., Chemists'],
  'The Asbury Club': ['The Ashbury Club'],
  "Claridge's": ['The Claridge’s', "Claridge's Hotel" /* locale */],
  'Minerva Club': ['The Minerva Club'],
  "Speakers' Corner": ['Speaker’s Corner'],
  'Camden Town': ['Strade di Camden Town'],
  'Tenuta degli Scrope': ['Casa degli Scrope'],
  // — solo dataset locale —
  'Parliament Square': ['Houses of Parliament'],
  'Covent Garden Market': ['Covent Garden Piazza'],
  'The Serpentine': ['Serpentine Lake'],
  'Viali di Hyde Park': ['Rotten Row'],
  'Zoo di Regent’s Park': ["Regent's Park"],
  "Zoo di Regent's Park": ["Regent's Park"],
  Docks: ['London Docks'],
  'Alloggio di Dorset Court': ['Dorset Street'],
  'Highgate Cemetery': ['Hampstead'],
  'Campagna inglese': ['Epping Forest'],
};

/**
 * Livelli di pericolo e avvisi del prototipo, che li marca «condizioni dimostrative»: NON sono
 * dati di gioco e non vanno in produzione. Servono a vedere il livello e la Signal Board.
 * Nomi = DB locale (location più vicine a quelle del prototipo).
 */
const DEMO_CONDITIONS: { names: string[]; dangerLevel?: string; notice?: string }[] = [
  { names: ['London Docks'], dangerLevel: 'cautela', notice: 'Parte dei moli temporaneamente interdetta al passaggio.' },
  { names: ['Ratcliff Highway'], dangerLevel: 'cautela' },
  { names: ['Dorset Street'], dangerLevel: 'pericolosa' },
  { names: ["Jacob's Island"], dangerLevel: 'pericolosa' },
  { names: ['Epping Forest'], dangerLevel: 'sicura' }, // riporta a «sicura» il valore messo per errore
  { names: ['Royal Exchange'], notice: 'Macerie dell’incendio del 7/11/1895. Prestare attenzione.' },
  { names: ['Houses of Parliament'], notice: 'Transito delle carrozze temporaneamente sospeso.' },
];

const normalize = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, '');

async function run() {
  console.log('🗂️  Quick Map Curiosities\n');
  const dryRun = process.argv.includes('--dry-run');
  const uri = process.env.MONGO_URI || 'mongodb://mongo:27017/tenpennynovels';
  if (!/(@|\/\/)(mongo|localhost|127\.0\.0\.1)(:\d+)?\//.test(uri)) {
    throw new Error('Rifiuto di girare su un database non locale: la produzione si decide a parte.');
  }
  const { client, db } = await getConnection();

  try {
    const facts = JSON.parse(readFileSync(DATA_PATH, 'utf-8')) as Fact[];
    const locations = db.collection('locations');
    const all = (await locations
      .find({}, { projection: { name: 1, curiosities: 1 } })
      .toArray()) as { _id: unknown; name: string; curiosities?: { reference: string }[] }[];
    const byName = new Map<string, typeof all>();
    for (const loc of all) {
      const key = normalize(loc.name);
      byName.set(key, [...(byName.get(key) ?? []), loc]);
    }

    let added = 0;
    let already = 0;
    const skipped: string[] = [];

    for (const fact of facts) {
      const label = `${fact.reference}`;
      if (!fact.location) {
        skipped.push(`${label} — nessun luogo indicato`);
        continue;
      }
      const candidates = [fact.location, ...(ALIASES[fact.location] ?? [])];
      const matches =
        candidates.map((c) => byName.get(normalize(c)) ?? []).find((m) => m.length === 1) ??
        byName.get(normalize(fact.location)) ??
        [];
      if (matches.length !== 1) {
        skipped.push(`${label} — ${matches.length === 0 ? `nessuna location «${fact.location}»` : `${matches.length} location «${fact.location}»`}`);
        continue;
      }
      const target = matches[0]!;
      const current = target.curiosities ?? [];
      if (current.some((c) => c.reference === fact.reference)) {
        already++;
        continue;
      }
      if (current.length >= MAX_CURIOSITIES) {
        skipped.push(`${label} — «${target.name}» ha già ${MAX_CURIOSITIES} curiosità`);
        continue;
      }
      if (!dryRun) {
        await locations.updateOne(
          { _id: target._id },
          { $push: { curiosities: { quote: fact.quote, reference: fact.reference, source: fact.source } } }
        );
      }
      target.curiosities = [...current, { reference: fact.reference }];
      added++;
      console.log(`  + ${target.name}: ${fact.reference}`);
    }

    if (process.argv.includes('--demo-conditions')) {
      console.log('\nCondizioni dimostrative:');
      for (const demo of DEMO_CONDITIONS) {
        const target = demo.names.map((n) => byName.get(normalize(n)) ?? []).find((m) => m.length === 1)?.[0];
        if (!target) {
          console.log(`  ⏭  ${demo.names.join(' / ')} — non trovata`);
          continue;
        }
        const $set = { ...(demo.dangerLevel ? { dangerLevel: demo.dangerLevel } : {}), ...(demo.notice ? { notice: demo.notice } : {}) };
        if (!dryRun) await locations.updateOne({ _id: target._id }, { $set });
        console.log(`  ~ ${target.name}: ${JSON.stringify($set)}`);
      }
    }

    console.log(`\n${dryRun ? '[dry-run] ' : ''}Aggiunte: ${added} · già presenti: ${already} · saltate: ${skipped.length}`);
    for (const s of skipped) console.log(`  ⏭  ${s}`);
  } finally {
    await client.close();
  }
}

run().catch((error: unknown) => {
  console.error('❌ Import fallito:', error);
  process.exit(1);
});
