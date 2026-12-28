#!/usr/bin/env bash
# Gira sul secondo server: ritira le copie cifrate dalla produzione. Niente --delete: ciò che sparisce là resta qui.
set -euo pipefail
DEST=/var/backups/tenpenny-remote
# SOURCE_HOST e SOURCE_PORT li scrive install-pull.sh: il repo è pubblico, l'indirizzo non sta qui
. /etc/tenpenny-backup-pull.env
rsync -a --exclude='.*' -e "ssh -p $SOURCE_PORT -i /home/tenpennybackup/.ssh/id_ed25519 -o BatchMode=yes" "backuppull@$SOURCE_HOST:./" "$DEST/"
find "$DEST" -type f -mtime +29 -delete
