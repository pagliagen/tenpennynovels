#!/usr/bin/env bash
# Uso, sul SECONDO server: sudo bash install-pull.sh <host> <porta ssh> "<chiave host ed25519 del server di produzione>"
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Va lanciato con sudo"; exit 1; }
[[ $# -eq 3 ]] || { echo "Uso: install-pull.sh <host> <porta ssh> \"<chiave host>\""; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"
id tenpennybackup &>/dev/null || useradd --system --create-home --shell /usr/sbin/nologin tenpennybackup
ssh_dir=/home/tenpennybackup/.ssh
install -d -m 700 -o tenpennybackup -g tenpennybackup $ssh_dir /var/backups/tenpenny-remote
[[ -f $ssh_dir/id_ed25519 ]] || sudo -u tenpennybackup ssh-keygen -q -t ed25519 -N "" -C tenpenny-backup-pull -f $ssh_dir/id_ed25519
# la chiave host arriva da un canale fidato: niente "accetta al primo contatto"
printf '[%s]:%s %s\n' "$1" "$2" "$3" > $ssh_dir/known_hosts
printf 'SOURCE_HOST=%q\nSOURCE_PORT=%q\n' "$1" "$2" > /etc/tenpenny-backup-pull.env
chmod 644 /etc/tenpenny-backup-pull.env
chown tenpennybackup: $ssh_dir/known_hosts
install -m 755 pull.sh /usr/local/bin/tenpenny-backup-pull
cat > /etc/systemd/system/tenpenny-backup-pull.service <<'UNIT'
[Unit]
Description=Ritiro dei backup di TenPenny
[Service]
Type=oneshot
User=tenpennybackup
ExecStart=/usr/local/bin/tenpenny-backup-pull
UNIT
cat > /etc/systemd/system/tenpenny-backup-pull.timer <<'UNIT'
[Unit]
Description=Ritiro dei backup di TenPenny ogni notte
[Timer]
OnCalendar=*-*-* 04:15:00
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now tenpenny-backup-pull.timer
echo "Chiave pubblica da passare a install.sh sul server di produzione:"
cat $ssh_dir/id_ed25519.pub
