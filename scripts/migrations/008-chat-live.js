// chat_backups -> chat_live. Idempotente, si può eseguire a servizi accesi (dopo il deploy):
// sono le ultime 3 ore di chat, che il codice nuovo scrive già in chat_live.
// Uso:  mongosh "$MONGODB_URI" --file scripts/migrations/008-chat-live.js
if (!db.getCollectionNames().includes('chat_backups')) {
  print('già a posto');
} else {
  db.chat_live.createIndex({ timestamp: 1 }, { expireAfterSeconds: 3 * 60 * 60 });
  let copied = 0;
  db.chat_backups.find().forEach((doc) => {
    if (!db.chat_live.findOne({ _id: doc._id }, { _id: 1 })) { db.chat_live.insertOne(doc); copied++; }
  });
  db.chat_backups.drop();
  print(`copiati ${copied} messaggi, chat_backups eliminata`);
}
