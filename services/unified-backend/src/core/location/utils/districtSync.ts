/**
 * Riallinea `Location.district` (derivato dalla gerarchia) su tutte le location.
 * Chiamarla dopo creare, spostare, cambiare livello o rinominare un distretto: il valore è denormalizzato
 * per filtri e statistiche, ma la fonte è `parentLocation`. Scrive solo i valori cambiati.
 */
import { Location } from '../models/Location';
import { computeDistrictNames } from './hierarchyRules';

export async function syncLocationDistricts(): Promise<number> {
  const nodes = await Location.find({}).select('_id name locationLevel parentLocation district').lean();
  const target = computeDistrictNames(nodes);
  const ops = nodes
    .filter((n) => (n.district ?? '') !== target.get(String(n._id)))
    .map((n) => ({ updateOne: { filter: { _id: n._id }, update: { $set: { district: target.get(String(n._id)) ?? '' } } } }));
  if (ops.length === 0) return 0;
  const result = await Location.bulkWrite(ops);
  return result.modifiedCount;
}
