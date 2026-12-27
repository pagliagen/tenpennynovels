#!/usr/bin/env bash
# Copia giornaliera di database, immagini caricate e file di configurazione. Conserva 14 giorni.
# ATTENZIONE: sta sullo stesso disco. Protegge da cancellazioni ed errori, non dalla perdita del server.
set -euo pipefail
umask 077
DEST=/var/backups/tenpenny
APP=/home/ubuntu/tenpennynovels
LOG=/var/log/tenpenny-backup.log
OFFSITE=/var/backups/tenpenny-offsite          # ciò che il secondo server viene a prendersi
PASSPHRASE=/etc/tenpenny-backup/passphrase
log() { echo "$(date -u +%FT%TZ) $*" >> "$LOG"; }
trap 'log "[ERROR] backup fallito alla riga $LINENO"' ERR

day=$(date -u +%Y%m%d-%H%M)
out=$DEST/$day
mkdir -p "$out"

# l'URI passa da un file, non dalla riga di comando (si vedrebbe in ps)
config=$(mktemp); trap 'rm -f "$config"' EXIT
uri=$(sed -n 's/^MONGODB_URI=//p' "$APP/services/unified-backend/.env.production" | tr -d '"')
printf 'uri: "%s"\n' "$uri" > "$config"

mongodump --config="$config" --archive="$out/mongo.archive.gz" --gzip --quiet
tar -C /var/www -czf "$out/cdn.tar.gz" cdn-cache
tar -C "$APP" -czf "$out/env.tar.gz" $(cd "$APP" && ls apps/*/.env.production services/*/.env.production)
for f in "$out"/*.gz; do gzip -t "$f"; done

# seconda copia: un solo file cifrato. Il nome definitivo compare solo a file completo.
tar -C "$DEST" -cf - "$day" | gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$PASSPHRASE" \
  --symmetric --cipher-algo AES256 -o "$OFFSITE/.$day.part"
chgrp backuppull "$OFFSITE/.$day.part"; chmod 640 "$OFFSITE/.$day.part"
mv "$OFFSITE/.$day.part" "$OFFSITE/$day.tar.gpg"
find "$OFFSITE" -type f -mtime +13 -delete

# il secondo server si è fatto vivo? Se non passa da più di un giorno si deve vedere su vedetta
if [[ -s /home/backuppull/.ssh/authorized_keys ]] &&
  ! journalctl -u ssh --since "-26 hours" --no-pager | grep -q "Accepted publickey for backuppull"; then
  log "[ERROR] il secondo server non ritira le copie da oltre un giorno"
fi

find "$DEST" -mindepth 1 -maxdepth 1 -type d -mtime +13 -exec rm -rf {} +
log "[INFO] backup $day riuscito: $(du -sh "$out" | cut -f1)"
