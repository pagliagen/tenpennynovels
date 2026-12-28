---
name: server-ovh-1
description: Connessione SSH al server di produzione di TenPennyNovels. Usa per diagnostica, log, PM2, Docker e query sul MongoDB di produzione.
---

# Server di produzione

**Il repository è pubblico: in questo file niente IP, porte, utenti, percorsi di chiavi o di credenziali.** Stanno in `.env` e in `NOTE.local.md` di questa cartella (entrambi ignorati da git). **Leggi `NOTE.local.md` prima di operare**: fatti sulla macchina, datati, da riverificare. Se manca (clone nuovo), chiedi all'utente.

È produzione, e MongoDB è condiviso con altre app: non eseguire comandi distruttivi (reboot, riavvio di servizi condivisi, firewall, SSH, DNS) senza conferma esplicita.

## Setup (una volta sola)

`cp .claude/skills/server-ovh-1/.env.example .claude/skills/server-ovh-1/.env` e compila.

## Uso

```bash
bash .claude/skills/server-ovh-1/scripts/run.sh "<comando remoto>"
```

- `pm2` e `node` non sono nel `PATH` di una sessione non interattiva: prima `source ~/.nvm/nvm.sh`.
- Riavvii: `pm2 startOrRestart`; Docker `stop` + `up -d`, mai `restart` dopo una build (`.claude/rules/40-workflow.md`).

## MongoDB

Solo in loopback: si interroga da dentro il server con `run.sh`, non con un tunnel. L'URI è `MONGODB_URI` nel `.env.production` di unified-backend sul server: leggerlo al bisogno, non copiarlo in file tracciati.

- Per script lunghi: `--eval` multi-riga fra doppi apici, URI e JS fra apici singoli, stdout su file (il banner va su stderr).
- Gli `_id` non coincidono fra produzione e locale: copiando dati, rimappare **per nome**.
- Configurazioni: collection `system_configurations` (con underscore); dopo una scrittura a mano svuotare la chiave Redis `system_config:<key>`.
- `redis-cli -u "$REDIS_URL"` fallisce (WRONGPASS): usare un one-liner `node` con `ioredis` dentro `services/unified-backend`.
