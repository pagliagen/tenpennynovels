#!/usr/bin/env bash
# Include gli snippet comuni (IP vero dietro Cloudflare, blocco .php) nei soli vhost TenPenny (il server ospita anche altri siti). Si può rilanciare.
# Uso, sul server: sudo bash apply-snippets.sh
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Va lanciato con sudo"; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"

snippets=(cloudflare-real-ip tenpenny-block-php)
for s in "${snippets[@]}"; do install -m 644 "$s.conf" "/etc/nginx/snippets/$s.conf"; done
backup=/root/nginx-backup-snippets-$(date +%Y%m%d%H%M%S); mkdir -p "$backup"
for f in /etc/nginx/sites-enabled/*tenpennynovels*; do
  cp -L "$f" "$backup/"
  for s in "${snippets[@]}"; do
    grep -q "snippets/$s.conf" "$f" || sed -i --follow-symlinks "/^\s*server_name /a\    include snippets/$s.conf;" "$f"
  done
done
if ! nginx -t; then
  echo "Configurazione non valida: ripristino"
  for f in "$backup"/*; do cp "$f" "$(readlink -f "/etc/nginx/sites-enabled/$(basename "$f")")"; done
  exit 1
fi
systemctl reload nginx
