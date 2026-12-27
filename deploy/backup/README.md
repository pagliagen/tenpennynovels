# Backup di TenPenny

Ogni notte alle 03:30 UTC, in `/var/backups/tenpenny/<data>/` (solo root), 14 giorni: database, immagini della CDN, `.env.production`.
Esito su vedetta: `source:backup`. Installazione: `scp -r deploy/backup <server>: && ssh <server> 'sudo bash ~/backup/install.sh'`.

**Limite:** la copia sta sullo stesso disco. Non protegge dalla perdita del server: serve una destinazione esterna.

**Ripristino** (cancella e riscrive le collection esistenti, fermare prima i servizi):

    mongorestore --uri "$MONGODB_URI" --gzip --archive=mongo.archive.gz --drop
    sudo tar -C /var/www -xzf cdn.tar.gz

Qdrant ed Elasticsearch non sono inclusi: si rigenerano dai documenti.
