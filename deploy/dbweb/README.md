# db.tenpennynovels.com

Il database di produzione dal browser, in **sola lettura**: Cloudflare Access → tunnel `vedetta` → nginx (password) → Mongoku → utente Mongo `tenpenny_readonly`.

Installazione: `create-readonly-user.sh` (una volta, riavvia MongoDB), poi `install.sh`.
Cloudflare: prima l'applicazione Access su `db.tenpennynovels.com`, poi nel tunnel la rotta verso `http://localhost:9441`.
Credenziali della pagina: `~/db-password.txt` sul server.

La sola lettura è garantita dal ruolo Mongo, non dalla pagina. Si vede però **tutto**, dati personali compresi.
