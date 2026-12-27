// Rinomina le collection scritte senza trattino basso. Idempotente.
// Uso:  mongosh "$MONGODB_URI" --file scripts/migrations/007-collection-names.js
// Prova senza toccare nulla:  DRY_RUN=1 mongosh "$MONGODB_URI" --file ...
// Va eseguita a backend e worker FERMI, col codice nuovo: fra il rilascio e la migrazione
// il codice nuovo vede collection vuote (le crea da sé, e qui vengono eliminate se vuote).
const dry = process.env.DRY_RUN === '1';
const renames = {
  characterfinances: 'character_finances',
  chatbackups: 'chat_backups',
  documentchunks: 'document_chunks',
  documentsubtypes: 'document_subtypes',
  failedembeddingjobs: 'embedding_jobsfailed',
  offgamechats: 'offgame_chats',
  offgamechatmessages: 'offgame_chat_messages',
  offgamechatparticipants: 'offgame_chat_participants',
  socialclassconfigs: 'social_class_configs',
  ticketmessages: 'ticket_messages',
};

let failed = false;
for (const [from, to] of Object.entries(renames)) {
  const names = db.getCollectionNames();
  if (!names.includes(from)) { print(`${from}: già a posto`); continue; }
  const count = db.getCollection(from).countDocuments();
  if (names.includes(to) && db.getCollection(to).countDocuments() > 0) {
    print(`ERRORE ${from} -> ${to}: la destinazione contiene già documenti, non tocco niente`);
    failed = true;
    continue;
  }
  if (dry) { print(`${from} -> ${to} (${count} documenti) [prova]`); continue; }
  if (names.includes(to)) db.getCollection(to).drop();
  db.getCollection(from).renameCollection(to);
  // l'archivio delle eliminazioni ricorda il nome della collection per il ripristino
  db.deleted_records.updateMany({ originalCollection: from }, { $set: { originalCollection: to } });
  print(`${from} -> ${to}: ${db.getCollection(to).countDocuments()}/${count} documenti`);
}
if (failed) quit(1);
