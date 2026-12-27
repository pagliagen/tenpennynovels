# vedetta.tenpennynovels.com

Log di produzione: file → Vector (ripulisce e oscura) → VictoriaLogs (30 giorni, max 5 GB) → nginx su loopback → Cloudflare Tunnel + Access.

**Installazione o aggiornamento** (a mano: il deploy di GitHub non tocca questi servizi):

    scp -r deploy/observability <server>:~/observability
    ssh <server> 'sudo bash ~/observability/install.sh'

**Cloudflare** (una volta): Zero Trust → Networks → Tunnels → crea `vedetta` (tipo Cloudflared), copia il token;
Public hostname `vedetta.tenpennynovels.com` → `http://localhost:9430`. Poi Access → Applications → Self-hosted su
`vedetta.tenpennynovels.com`, policy Allow con la sola tua email. Sul server: `sudo bash ~/observability/set-tunnel-token.sh`.

**Credenziali**: `~/vedetta-password.txt` sul server. Per cambiarle: cancella `/etc/nginx/vedetta.htpasswd` e rilancia `install.sh`.

**Ricerche utili** (LogsQL): `level:error` · `service:unified-backend AND "Bibliotecario"` · `source:nginx AND level:error`

**Limiti**: nessun allarme; sta sul server che osserva; Elasticsearch e Qdrant esclusi (servirebbe il gruppo docker, cioè root).
Dopo aver modificato `vector.yaml`: `vector test vector.yaml vector-tests.yaml`.
