#!/usr/bin/env bash
# Include cloudflare-real-ip.conf nei soli vhost TenPenny (il server ospita anche altri siti). Si può rilanciare.
# Uso, sul server: sudo bash apply-real-ip.sh
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Va lanciato con sudo"; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"

install -m 644 cloudflare-real-ip.conf /etc/nginx/snippets/cloudflare-real-ip.conf
backup=/root/nginx-backup-realip-$(date +%Y%m%d%H%M%S); mkdir -p "$backup"
for f in /etc/nginx/sites-enabled/*tenpennynovels*; do
  cp -L "$f" "$backup/"
  grep -q 'cloudflare-real-ip' "$f" || sed -i --follow-symlinks "/^\s*server_name /a\    include snippets/cloudflare-real-ip.conf;" "$f"
done
if ! nginx -t; then
  echo "Configurazione non valida: ripristino"
  for f in "$backup"/*; do cp "$f" "$(readlink -f "/etc/nginx/sites-enabled/$(basename "$f")")"; done
  exit 1
fi
systemctl reload nginx
