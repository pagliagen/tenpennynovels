#!/usr/bin/env bash
# Gira sul secondo server: ritira le copie cifrate dalla produzione. Niente --delete: ciò che sparisce là resta qui.
set -euo pipefail
DEST=/var/backups/tenpenny-remote
rsync -a --exclude='.*' -e "ssh -p 31904 -i /home/tenpennybackup/.ssh/id_ed25519 -o BatchMode=yes" backuppull@51.83.47.109:./ "$DEST/"
find "$DEST" -type f -mtime +29 -delete
