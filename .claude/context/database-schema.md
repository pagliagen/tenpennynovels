# Database schema — dove trovare la verità

Questo file **non** elenca più i modelli: la lista si de-sincronizzava a ogni aggiunta. Lo schema si muove spesso — il forum è in sviluppo attivo — quindi qui trovi solo come ottenere il dato aggiornato.

## Fonte autorevole: il codice

```bash
ls services/unified-backend/src/database/models/ services/unified-backend/src/{core,features}/*/models/
```

I modelli stanno in **tre** posti (`database/`, `core/*`, `features/*`): guardarne uno solo ne perde la maggior parte.

## Documentazione descrittiva

`docs/tecnica/infrastructure/mongodb-schemas.md` — catalogo per dominio e dettaglio campi/indici dei modelli più centrali (User, Character, Location, Document, …). Può essere indietro rispetto al codice.

Per un modello non descritto lì, leggi il file sorgente.

## Relazioni principali

```
Character ──userId──────────────► User
          ──currentLocationId──► Location
          ──corporationId─────► Corporation  (opzionale)
          ──relations─────────► CharacterRelation
          └─ CharacterFinances · CharacterProgression · CharacterNotes  (1:1 / 1:N)

Location  ──occupants[]────────► Character
          └─ Chat · LocationProperty · Shop

Document  └─ DocumentChunk (1:N, per embedding) · DocumentSubtype
```

## Convenzioni non negoziabili

- **`_id`, mai `id`** in tutte le response → `.claude/rules/00-critical.md` §1
- **Soft delete** = `softDeletePlugin`: il record viene **spostato** in `DeletedRecord` e tolto dalla sua collection, in transazione (serve un replica set). Non filtrare per `deletedAt`, salvo i modelli che lo gestiscono a mano (note master): vedi `20-backend.md`
- Codici errore: `services/unified-backend/src/shared/utils/errorCodes.ts` (registry: `docs/tecnica/backend/error-codes.md`)

## Quando aggiungi un modello

Aggiorna `docs/tecnica/infrastructure/mongodb-schemas.md` nello stesso commit.
