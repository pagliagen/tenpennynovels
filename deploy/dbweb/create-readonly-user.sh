#!/usr/bin/env bash
# Crea (o aggiorna) l'utente Mongo di SOLA LETTURA. Uso, sul server: sudo bash create-readonly-user.sh
# ATTENZIONE: riavvia MongoDB due volte (pochi secondi) e per quel tempo il database è senza password,
# raggiungibile solo da loopback. MongoDB è condiviso: si fermano anche le altre app che lo usano.
set -euo pipefail
conf=/etc/mongod.conf
orig=$conf.orig-$(date +%Y%m%d%H%M%S)
cp -p $conf $orig
js=$(mktemp)
wait_mongo() { for i in $(seq 60); do mongosh --quiet --port 27017 --eval 'db.hello().isWritablePrimary' 2>/dev/null | grep -q true && return 0; sleep 1; done; return 1; }
restored=0
restore() {
  [[ $restored == 1 ]] && return
  restored=1; rm -f $js
  cp -p $orig $conf; systemctl restart mongod
  wait_mongo && echo "configurazione originale ripristinata" || echo "ATTENZIONE: mongod non risponde dopo il ripristino"
}
trap restore EXIT

install -d -m 700 /etc/mongoku
[[ -f /etc/mongoku/password ]] || (umask 077; openssl rand -hex 24 > /etc/mongoku/password)
chmod 600 $js
cat > $js <<JS
const d = db.getSiblingDB('tenpennynovels');
const roles = [{ role: 'read', db: 'tenpennynovels' }];
const pwd = '$(cat /etc/mongoku/password)';
if (d.getUser('tenpenny_readonly')) d.updateUser('tenpenny_readonly', { pwd, roles });
else d.createUser({ user: 'tenpenny_readonly', pwd, roles });
print('utente creato');
JS

# senza il blocco security niente password (solo loopback, per pochi secondi)
sed -i '/^security:/,/^replication:/{/^replication:/!d}' $conf
start=$(date +%s)
systemctl restart mongod
wait_mongo
mongosh --quiet --port 27017 --file $js
restore
echo "durata: $(( $(date +%s) - start )) s"
grep -A3 '^security' $conf
mongosh --quiet --eval 'try { db.getSiblingDB("tenpennynovels").users.countDocuments(); print("SENZA PASSWORD: ACCESSIBILE") } catch (e) { print("senza password: " + e.codeName) }'
