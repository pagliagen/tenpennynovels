# Glossary

**Navigation**: [Home](./INDEX.md) > Glossary

**Status**: ✅ Reference | **Last Updated**: 2026-03-22

Terminologia Victorian e tecnica usata nel progetto TenPennyNovels.

---

## Victorian Terminology

### Appellatives & Social Conventions

**Master** / **Mistress**
- Appellativo formale per personaggi di alto status sociale
- Utilizzato nei dialoghi dei bot per mantenere l'ambientazione
- Esempio: "Good evening, Master Smith"

**Esquire** (Esq.)
- Titolo onorifico per gentiluomini
- Usato in corrispondenza formale
- Esempio: "John Smith, Esq."

**Guillemets** (« »)
- Virgolette francesi usate nei dialoghi Victorian
- Standard nei testi dei bot
- Esempio: « I shall consider your proposal, sir »

**Victorian Narrative Style**
- Tono formale e letterario
- Riferimenti a Agatha Christie, Arthur Conan Doyle
- Evitare modernismi e slang contemporaneo

---

## Game System Terminology

### Call of Cthulhu d100 System

**d100**
- Sistema di gioco basato su percentili (1-100)
- Skill checks: roll under skill value to succeed
- Critical success: ≤5, Critical failure: ≥96

**Characteristics / Stats**
- STR (Strength), CON (Constitution), DEX (Dexterity)
- INT (Intelligence), POW (Power), APP (Appearance)
- EDU (Education), SIZ (Size)
- Valori base: 40-90, totale disponibile: ~400 punti

**Skills**
- Abilità specialistiche (Archaeology, Medicine, Persuade, etc.)
- Skill cap durante creation: 75 (finale: 80 post-approval)
- Bonus skills da occupation

**Occupation**
- Professione del personaggio (Detective, Physician, Artist, etc.)
- 55 occupazioni disponibili in ambientazione Victorian
- Determina bonus skills e credit rating

**Experience Points (XP)**
- Punti esperienza per avanzamento personaggio
- Daily XP: 2 punti base giornalieri
- Skill advancement via sessioni di gioco

**Credit Rating**
- Indicatore di ricchezza e status sociale
- Range: 0-99
- Influenza interazioni sociali e access a locations

---

## Technical Terminology

### Backend Architecture

**Unified Backend**
- Backend monolitico modulare (porta 3001 diretta; in prod il client usa di solito API Gateway :8000)
- Moduli principali sotto `src/modules/`: auth, game, admin, forum, documents, tickets
- Le code Bull per gli embedding non girano qui: sono in **embeddings-worker**

**API Gateway**
- Single entry point per tutte le richieste (port 8000)
- Proxy routing verso unified-backend
- WebSocket upgrade handling
- CORS e rate limiting

**Middleware**
- Funzioni intermedie per auth, validation, logging
- Dual-token JWT: auth_token + character_context
- Character session manager per unicità sessione

**Redis Pub/Sub**
- Publish/subscribe per embedding (`embedding:document:*`, `embedding:chat:*`, `embedding:forum_post:*`, ecc.) verso **embeddings-worker**
- Canale game `character:events` per il bus eventi interno (subscriber nel unified-backend)
- Adapter Redis per Socket.IO quando si scalano più istanze di backend

**WebSocket**
- Comunicazione real-time bi-direzionale (Socket.IO 4.8.3)
- Room-based broadcasting (location_{id}, user_{id}, character_{id})
- **CRITICAL**: No direct socket.on/emit in components

---

### Database & Persistence

**MongoDB**
- Database NoSQL document-oriented (v7.0)
- 44+ schemas (User, Character, Location, Document, etc.)
- Mongoose 9.2.1 ORM

**Schema**
- Struttura dati MongoDB definita via Mongoose
- Esempi: UserSchema, CharacterSchema, LocationSchema
- Indexes per performance (compound, unique, sparse)

**_id**
- Primary key MongoDB (ObjectId, 24 hex chars)
- **Standard progetto**: Sempre `_id` (non `id`)
- Conversione toString() per JSON responses

**Embedding** (MongoDB)
- Array di 384 float (contentEmbedding field)
- Vector representation per semantic search
- Generato via embeddings-service

---

### AI & Machine Learning

**Embeddings**
- Vector representation di testo (384 dimensioni)
- Model: intfloat/multilingual-e5-small (dal 2026-12-12; prima paraphrase-multilingual-MiniLM-L12-v2)
- Usato per semantic search

**Vector Database**
- Qdrant (port 6333) per Approximate Nearest Neighbor (ANN) search
- Collections: documents, document_chunks
- Point ID: UUID string (non ObjectId)

**Semantic Search**
- Ricerca per significato (non keyword)
- Dual-level: L1 (full text) + L2 (vector similarity)
- Threshold cosine similarity: >0.7

**Qdrant Point**
- Record in vector database
- Structure: { id: UUID, vector: float[], payload: {} }

**Cosine Similarity**
- Metrica distanza tra vectors (range: -1 to 1)
- >0.7 = molto simile, <0.3 = dissimile

---

### Bot di chat (bot-service)

**Scheda del bot**
- Salvata nel database `botservice` (collezione `bots`), creata e modificata dal tab «Bot» del sito su `http://127.0.0.1:8790`: persona (testo), scheda psicologica, stile, luogo dove lavora
- Il bot non è collegato al gioco: non risponde nelle chat del gioco (vedi `bot-service/README.md`)

**Big Five (OCEAN)**
- Apertura, Coscienziosità, Estroversione, Gradevolezza, Nevroticismo, ciascuno 1-100
- Il carattere di fondo: non cambia. I numeri non arrivano mai al modello, sono tradotti in frasi

**Enneagramma (paura e desiderio)**
- La motivazione profonda del bot: ciò che teme e ciò che vuole di più

**PAD (Piacere, Attivazione, Dominanza)**
- Umore del bot, tre valori in -1..1, uno per bot
- Cambia dopo ogni scambio e decade verso l'umore di base col tempo

**Rapporto (fiducia, rispetto, sospetto)**
- Tre punteggi 0-100 per ogni coppia bot-giocatore, più conteggio incontri, data, fatti appresi
- Primo incontro / già visto è deterministico; il nome e i fatti li ricava l'AI

**Straniero**
- Come il bot vede un giocatore che non si è mai presentato, anche se il suo nome è visibile in chat
- Il nome entra solo se il giocatore lo dice e compare davvero nel suo testo

**Position (tag di posizione)**
- Tag libero di un messaggio ("Ingresso", "Bancone"); il bot risponde nello stesso tag

---

### Game Systems

**Location**
- Ambiente di gioco (district, building, room)
- Hierarchical: root > district > location
- Settings: { visible, chat, shop, private }

**Occupants**
- Lista characters attualmente in una location
- Real-time tracking via WebSocket
- Cleanup automatico on disconnect

**Turn-Based System**
- Sistema turni per sessioni di gioco
- Master avanza turni manualmente
- Turn order tracking

**Master**
- Game Master / Dungeon Master
- Ruolo speciale con permessi elevated
- Gestisce sessioni, outcomes, turn order

**Session**
- Partita di gioco organizzata
- Template-based (investigation, social, combat)
- XP grant al termine

**Corporation**
- Organizzazione in-game (company, club, secret society)
- Membership, treasury, properties
- Integration con housing system

**Housing Property**
- Proprietà immobiliare (rent o purchase)
- Automated rent collection (cron daily 6am)
- Eviction dopo 14+ giorni overdue

---

### Frontend Architecture

**Next.js**
- React framework per SSR/SSG (v16.1.6)
- File-based routing
- 4 app separate: landing, game, documents, management

**Zustand**
- Lightweight state management (v5.0.3)
- Alternative a Redux
- Usato in game e management apps

**TanStack Query**
- Data fetching e caching library (v5.62.11)
- Formerly React Query
- Server state management

**WebSocketContext**
- React Context per WebSocket connection
- Subscription methods: subscribeToLocation, subscribeToCharacter
- **CRITICAL**: No direct socket access

**Optimistic Update**
- UI update immediato prima di API response
- Rollback automatico on error
- Pattern usato in GameContext (joinLocation, leaveLocation)

---

### Development & Operations

**Docker Compose**
- Orchestrazione multi-container (nell’ordine: MongoDB, Redis, embeddings-worker, Qdrant, Elasticsearch, unified-backend, api-gateway)
- File `docker-compose.yml` in root del monorepo
- Bind mount di `./cdn-storage` per asset serviti dal gateway/backend

**Health Check**
- Endpoint /health per service status
- Liveness e readiness probes
- Used in Docker depends_on conditions

**Bull Queue**
- Redis-backed job queue per async processing
- Worker concurrency: 5 jobs
- Retry strategy: 3 attempts, exponential backoff

**Hot-Reload**
- Auto-restart on code changes
- Volume mounts: src:ro, node_modules
- Development-only feature

**Cron Job**
- Scheduled tasks (dailyExperience, rentCollection)
- Node-cron syntax
- Timezone-aware (Europe/Rome)

---

### Common Acronyms

- **API**: Application Programming Interface
- **ANN**: Approximate Nearest Neighbor (vector search)
- **CORS**: Cross-Origin Resource Sharing
- **JWT**: JSON Web Token (authentication)
- **ORM**: Object-Relational Mapping (Mongoose)
- **SSR**: Server-Side Rendering (Next.js)
- **SSG**: Static Site Generation (Next.js)
- **XP**: Experience Points
- **NPC**: Non-Player Character (bot)
- **CoC**: Call of Cthulhu (game system)
- **d100**: Percentile dice system (1-100)

---

## Documentazione collegata

- [Indice documentazione](./INDEX.md)
- [Documentazione tecnica](./tecnica/README.md)
- [Documentazione funzionale](./funzionale/README.md)
- [Deploy / produzione](../deploy/README.md)
- [Banco di prova locale per bot di chat (indipendente dal gioco)](../bot-service/README.md)
- Terminologia di gioco (CoC, skill, occupation): sezioni **Game System Terminology** e **Bot di chat** in questo glossario
