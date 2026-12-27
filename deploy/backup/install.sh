#!/usr/bin/env bash
# Uso, sul server: sudo bash install.sh
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Va lanciato con sudo"; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"
install -m 700 backup.sh /usr/local/sbin/tenpenny-backup
install -m 644 tenpenny-backup.service tenpenny-backup.timer /etc/systemd/system/
install -d -m 700 /var/backups/tenpenny
touch /var/log/tenpenny-backup.log; chown root:adm /var/log/tenpenny-backup.log; chmod 640 /var/log/tenpenny-backup.log
systemctl daemon-reload
systemctl enable --now tenpenny-backup.timer
