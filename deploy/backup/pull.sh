#!/usr/bin/env bash
# Gira sul secondo server: ritira le copie cifrate dalla produzione. Niente --delete: ciò che sparisce là resta qui.
set -euo pipefail
DEST=/var/backups/tenpenny-remote
# SOURCE_HOST e SOURCE_PORT li scrive install-pull.sh: il repo è pubblico, l'indirizzo non sta qui
. /etc/tenpenny-backup-pull.env
rsync -a --exclude='.*' -e "ssh -p $SOURCE_PORT -i /home/tenpennybackup/.ssh/id_ed25519 -o BatchMode=yes" "backuppull@$SOURCE_HOST:./" "$DEST/"
# Oltre 30 giorni si cancella, ma le 14 copie più recenti restano qualunque età abbiano:
# se la produzione smette di crearne, qui non devono sparire le ultime buone. I nomi sono date, quindi si ordinano.
find "$DEST" -maxdepth 1 -type f -name '*.tar.gpg' | sort | head -n -14 |
  while IFS= read -r old; do find "$old" -mtime +29 -delete; done
