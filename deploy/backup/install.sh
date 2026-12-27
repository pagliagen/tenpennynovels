#!/usr/bin/env bash
# Uso, sul server di produzione: sudo bash install.sh
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Va lanciato con sudo"; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"
install -m 700 backup.sh /usr/local/sbin/tenpenny-backup
install -m 644 tenpenny-backup.service tenpenny-backup.timer /etc/systemd/system/
install -d -m 700 /var/backups/tenpenny
touch /var/log/tenpenny-backup.log; chown root:adm /var/log/tenpenny-backup.log; chmod 640 /var/log/tenpenny-backup.log
systemctl daemon-reload
systemctl enable --now tenpenny-backup.timer

# Seconda copia: chiave di cifratura e utente che può SOLO leggere i file cifrati
install -d -m 700 /etc/tenpenny-backup
if [[ ! -f /etc/tenpenny-backup/passphrase ]]; then
  (umask 077; openssl rand -base64 33 > /etc/tenpenny-backup/passphrase)
  install -m 600 -o ubuntu -g ubuntu /etc/tenpenny-backup/passphrase /home/ubuntu/backup-passphrase.txt
fi
id backuppull &>/dev/null || useradd --system --create-home --shell /bin/sh backuppull
install -d -m 750 -o root -g backuppull /var/backups/tenpenny-offsite
# Uso: sudo bash install.sh "<chiave pubblica del secondo server>" <suo IP>
if [[ -n ${1:-} && -n ${2:-} ]]; then
  install -d -m 755 /home/backuppull/.ssh
  printf 'from="%s",restrict,command="/usr/bin/rrsync -ro /var/backups/tenpenny-offsite" %s\n' "$2" "$1" > /home/backuppull/.ssh/authorized_keys
  chmod 644 /home/backuppull/.ssh/authorized_keys
fi
