#!/usr/bin/env bash
# Salva il token del tunnel senza mostrarlo né lasciarlo nella cronologia. Uso: sudo bash set-tunnel-token.sh
set -euo pipefail
read -rsp "Token del tunnel Cloudflare: " token; echo
[[ -n $token ]] || { echo "Token vuoto"; exit 1; }
install -d -m 700 /etc/cloudflared
(umask 077; printf 'TUNNEL_TOKEN=%s\n' "$token" > /etc/cloudflared/vedetta.env)
systemctl enable --now cloudflared-vedetta
systemctl restart cloudflared-vedetta
systemctl --no-pager status cloudflared-vedetta | head -4
