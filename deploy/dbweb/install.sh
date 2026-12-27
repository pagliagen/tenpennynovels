#!/usr/bin/env bash
# Installa o aggiorna la pagina del database. Prima, una volta: create-readonly-user.sh
# Uso, sul server: sudo bash install.sh
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Va lanciato con sudo"; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"
[[ -s /etc/mongoku/password ]] || { echo "Manca l'utente: sudo bash create-readonly-user.sh"; exit 1; }

NODE_BIN=/home/ubuntu/.nvm/versions/node/v24.18.0/bin
install -d -o ubuntu -g ubuntu /opt/mongoku
sudo -u ubuntu env PATH="$NODE_BIN:$PATH" npm install --prefix /opt/mongoku --omit=dev --ignore-scripts --no-audit --no-fund mongoku@2.12.0
id mongoku &>/dev/null || useradd --system --no-create-home --shell /usr/sbin/nologin mongoku

(umask 077; cat > /etc/mongoku/env <<ENV
MONGOKU_DEFAULT_HOST=mongodb://tenpenny_readonly:$(cat /etc/mongoku/password)@127.0.0.1:27017/tenpennynovels?authSource=tenpennynovels&directConnection=true
MONGOKU_DATABASE_FILE=/var/lib/mongoku/servers.db
MONGOKU_READ_ONLY_MODE=true
MONGOKU_SERVER_HOST=127.0.0.1
MONGOKU_SERVER_PORT=9440
MONGOKU_SERVER_ORIGIN=https://db.tenpennynovels.com
NODE_ENV=production
ENV
)

if [[ ! -f /etc/nginx/db.htpasswd ]]; then
  password=$(openssl rand -base64 24)
  printf 'db:%s\n' "$(openssl passwd -6 "$password")" > /etc/nginx/db.htpasswd
  (umask 077; printf 'utente: db\npassword: %s\n' "$password" > /home/ubuntu/db-password.txt)
  chown ubuntu:ubuntu /home/ubuntu/db-password.txt
fi
chown root:www-data /etc/nginx/db.htpasswd; chmod 640 /etc/nginx/db.htpasswd
install -m 644 nginx-db.conf /etc/nginx/sites-enabled/db.conf
nginx -t && systemctl reload nginx

install -m 644 mongoku.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now mongoku
systemctl restart mongoku
