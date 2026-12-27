#!/usr/bin/env bash
# Installa VictoriaLogs, Vector, cloudflared e la pagina protetta. Si può rilanciare.
# Uso, sul server: sudo bash install.sh
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Va lanciato con sudo"; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"

VL_VERSION=v1.57.0
VL_SHA=f4f6b09eb65ce29570ab80db615c324192069be4eeed80f5db5077bd9ac4273c
VECTOR_VERSION=0.64.0
VECTOR_SHA=d84f6c3bf3faa3e07ab9af4149ebf68428ec062d197851078070a87d3895615b
CF_VERSION=2026.12.2
CF_SHA=758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2

command -v setfacl >/dev/null || apt-get install -y acl

tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
fetch() { curl -fsSL -o "$tmp/$1" "$2"; echo "$3  $tmp/$1" | sha256sum -c --quiet; }

fetch vl.tar.gz "https://github.com/VictoriaMetrics/VictoriaLogs/releases/download/$VL_VERSION/victoria-logs-linux-amd64-$VL_VERSION.tar.gz" $VL_SHA
tar xzf "$tmp/vl.tar.gz" -C "$tmp" && install -m 755 "$tmp/victoria-logs-prod" /usr/local/bin/victoria-logs
fetch vector.tar.gz "https://github.com/vectordotdev/vector/releases/download/v$VECTOR_VERSION/vector-$VECTOR_VERSION-x86_64-unknown-linux-gnu.tar.gz" $VECTOR_SHA
tar xzf "$tmp/vector.tar.gz" -C "$tmp" && install -m 755 "$tmp"/vector-x86_64-unknown-linux-gnu/bin/vector /usr/local/bin/vector
fetch cloudflared "https://github.com/cloudflare/cloudflared/releases/download/$CF_VERSION/cloudflared-linux-amd64" $CF_SHA
install -m 755 "$tmp/cloudflared" /usr/local/bin/cloudflared

for u in victorialogs vector cloudflared; do id "$u" &>/dev/null || useradd --system --no-create-home --shell /usr/sbin/nologin "$u"; done

# mongod.log è 0600 e rinasce a ogni rotazione: il permesso di lettura va rimesso dopo ogni giro
setfacl -m u:vector:r /var/log/mongodb/mongod.log
grep -q 'setfacl -m u:vector' /etc/logrotate.d/mongodb ||
  sed -i '/pkill -SIGUSR1 mongod/a\        sleep 2; setfacl -m u:vector:r /var/log/mongodb/mongod.log' /etc/logrotate.d/mongodb

# Un access log per ciascun vhost TenPenny: quello comune contiene anche gli altri siti
backup=/root/nginx-backup-$(date +%Y%m%d%H%M%S); mkdir -p "$backup"
for f in /etc/nginx/sites-enabled/*tenpennynovels*; do
  cp -L "$f" "$backup/"
  grep -q 'access_log /var' "$f" && continue
  name=$(basename "$f" .conf | tr . -)
  sed -i --follow-symlinks "/^\s*server_name /a\    access_log /var/log/nginx/$name-access.log;" "$f"
done

install -m 644 nginx-vedetta.conf /etc/nginx/sites-enabled/vedetta.conf
if [[ ! -f /etc/nginx/vedetta.htpasswd ]]; then
  password=$(openssl rand -base64 24)
  printf 'vedetta:%s\n' "$(openssl passwd -6 "$password")" > /etc/nginx/vedetta.htpasswd
  (umask 077; printf 'utente: vedetta\npassword: %s\n' "$password" > /home/ubuntu/vedetta-password.txt)
  chown ubuntu:ubuntu /home/ubuntu/vedetta-password.txt
fi
chown root:www-data /etc/nginx/vedetta.htpasswd; chmod 640 /etc/nginx/vedetta.htpasswd
nginx -t && systemctl reload nginx

install -D -m 644 vector.yaml /etc/vector/vector.yaml
install -m 644 victoria-logs.service vector.service cloudflared-vedetta.service /etc/systemd/system/
install -m 644 logrotate-tenpennynovels /etc/logrotate.d/tenpennynovels
logrotate -d /etc/logrotate.d/tenpennynovels >/dev/null 2>&1

systemctl daemon-reload
systemctl enable --now victoria-logs vector
systemctl restart victoria-logs vector
if [[ -f /etc/cloudflared/vedetta.env ]]; then
  systemctl enable --now cloudflared-vedetta && systemctl restart cloudflared-vedetta
else
  echo "Tunnel non ancora configurato: sudo bash set-tunnel-token.sh"
fi
echo "Fatto. Credenziali in /home/ubuntu/vedetta-password.txt"
