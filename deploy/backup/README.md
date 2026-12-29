# Backup di TenPenny

Ogni notte alle 03:30 UTC, in `/var/backups/tenpenny/<data>/` (solo root), 14 giorni: database, immagini della CDN, `.env.production`.
Esito su vedetta: `source:backup`. Installazione: `scp -r deploy/backup <server>: && ssh <server> 'sudo bash ~/backup/install.sh'`.

**Seconda copia, sul secondo server** (30 giorni, e comunque sempre le ultime 14): è lui a ritirarla alle 04:15 UTC, con una chiave che può solo leggere la cartella dei file cifrati. Installazione: `sudo bash install-pull.sh <host di produzione> <porta ssh> "<chiave host di produzione>"` sul secondo server, poi `sudo bash install.sh "<chiave pubblica stampata>" <IP del secondo server>` su produzione. Se non passa per più di 26 ore: errore in `source:backup`.

**La chiave di cifratura** (`/etc/tenpenny-backup/passphrase`) va salvata nel gestore di password: senza, le copie esterne non si aprono. Per aprirne una: `gpg -d <data>.tar.gpg | tar -x`.

**Limite:** entrambi i server sono nello stesso fornitore. Ogni tanto scaricare una copia altrove.

**Ripristino** (cancella e riscrive le collection esistenti, fermare prima i servizi):

    mongorestore --uri "$MONGODB_URI" --gzip --archive=mongo.archive.gz --drop
    sudo tar -C /var/www -xzf cdn.tar.gz

Qdrant ed Elasticsearch non sono inclusi: si rigenerano dai documenti.
