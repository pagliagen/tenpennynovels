# Correzioni al regolamento pubblicato

Testi da incollare dal gestionale, pagina per pagina. Valgono **dopo il deploy** dei fix sul codice
(danno, difese, età, lingue, rendita). Dove una regola non è automatizzata il testo la affida a Master e giocatori.

## Personaggio → Caratteristiche

**In coda all'introduzione, aggiungere:**
> In creazione si distribuiscono 400 punti fra le otto caratteristiche. Nessuna può superare 85 e al massimo due possono superare 80.

**Destrezza, sostituire** «In combattimento determina l'ordine di azione. Agisce per primo chi possiede la DES più alta, salvo circostanze particolari stabilite dal master.» **con:**
> In uno scontro l'ordine di azione si stabilisce con un tiro di Destrezza, gestito in gioco dai partecipanti o dal Master.

**Valori secondari, Punti Vita, sostituire** «Con 0 PV il personaggio perde conoscenza. Se i PV scendono a −2 o meno, il personaggio muore.» **con:**
> Con 0 PV il personaggio perde conoscenza. Negli scontri i PV non scendono sotto lo zero; solo durante una quest o per intervento del Master possono diventare negativi, e a −2 il personaggio muore.

**Sanità Mentale, sostituire** «✦ Massimo: 99%» **con:**
> ✦ Massimo: pari a POT

**Educazione e Intelligenza**: i punti abilità di creazione sono EDU × 4 (professione) e INT × 2 (interessi personali), **più 200 punti liberi**. Aggiungere sotto Educazione:
> A questi si aggiungono 200 punti uguali per tutti.

## Personaggio → Skill

**Aggiungere sotto «Arti e mestieri»:**
> Artigianato (05%)
> L'abilità di creare e riparare oggetti con le proprie mani, utilizzando strumenti e materiali vari.

**Finanza, sostituire** il primo paragrafo («La skill determina tre elementi… risorse a disposizione del personaggio.») **con:**
> La skill determina tre elementi: il patrimonio iniziale, la rendita settimanale e la classe economica di appartenenza, ovvero il Valore di Credito. La fascia in cui ricade il punteggio stabilisce la rendita e l'intervallo entro cui viene assegnato il patrimonio iniziale. La rendita non spesa si accumula fino a un massimo di quattro settimane.

**Sostituire** «In tutte le classi economiche, ad eccezione dell'Indigenza, garantisce la disponibilità di uno spazio privato coerente con il livello di vita raggiunto.» **con:**
> Dalla Piccola borghesia in su garantisce la disponibilità di uno spazio privato coerente con il livello di vita raggiunto; per le fasce inferiori va concordato con lo Staff.

**Sostituire le dieci fasce con le otto del gioco** (importi in penny; 240 penny = 1 sterlina). Le descrizioni attuali si possono accorpare.

| Fascia | Valore di Credito | Rendita settimanale | Patrimonio iniziale |
|---|---|---|---|
| Indigente | 01-09 | 480 | 1.200 - 3.600 |
| Povero | 10-19 | 1.200 | 4.800 - 9.600 |
| Modesto (Sottoproletariato e Classe Lavoratrice) | 20-39 | 3.600 | 12.000 - 24.000 |
| Piccola borghesia | 40-49 | 7.200 | 36.000 - 72.000 |
| Media borghesia (Middle e Upper Middle) | 50-69 | 18.000 | 96.000 - 192.000 |
| Ricco | 70-79 | 36.000 | 240.000 - 480.000 |
| Facoltoso | 80-89 | 72.000 | 720.000 - 1.200.000 |
| Élite | 90-99 | 120.000 | 1.920.000 - 3.600.000 |

## Personaggio → Esperienze pregresse (nomi di abilità inesistenti)

| Esperienza | Scritto | Sostituire con |
|---|---|---|
| Intrattenitore | Camuffare | Camuffarsi |
| Acrobata | Individuare | Percezione |
| Missionario | Altre Lingue | Lingua straniera |
| Contrabbandiere (bonus) | Camuffare | Camuffarsi |
| Falsario | Disegno | Pittura e Disegno |
| Cowboy/Cowgirl | Prerequisiti | Requisiti |
| Avvocato | Persuasione | Persuadere |
| Inventore | Disegno, Riparazioni elettriche, Riparazioni meccaniche | Pittura e Disegno, Riparazione elettrica, Riparazione meccanica |
| Becchino | Camuffare | Camuffarsi |
| Servitù | percepire | Percezione |

«Infermiere/a» e «Professore/Insegnante» in gioco si chiamano **Infermiere** e **Professore**: uniformare i titoli.
Confrontare le righe con `scripts/seeders/data/occupations.csv` mentre si corregge: Inventore non è stato verificato riga per riga.

## Regole base → Basic Role Playing

- «Ogni tiro percentuale può generare **quattro** possibili esiti» → **sei**.
- «Successo **arduo**» → «Successo **difficile**» (anche negli esempi e nell'elenco dei gradi): è il nome che compare in gioco.
- «Fallimento critico: il risultato è 100%» → «il risultato è 100».
- **Aggiungere** dopo «A parità di successo vince chi ha ottenuto un risultato inferiore.»:
> Se entrambi falliscono, nessuno vince: l'azione non va a segno.

- **Forzare il tiro**, aggiungere in testa: «La richiesta si fa in gioco al Master, che decide se concederla.»

## Regole base → Mani nude

**Eliminare** «Se entrambi i personaggi hanno dichiarato lo scontro… In caso di parità si ripete il tiro.» e **sostituire con:**
> Se entrambi i personaggi hanno dichiarato lo scontro, l'ordine si stabilisce con un tiro di Destrezza gestito in chat.

**Calcolo del danno, sostituire** «Danno base a mani nude: 2 danni» **con:**
> Danno a mani nude: 2 + bonus al danno. Con un successo estremo o critico il danno dell'arma (non il bonus) si somma una seconda volta; a mani nude i 2 punti base non raddoppiano perché non sono un dado.

**Punti ferita e KO, aggiungere:**
> A 0 PF non si può né attaccare né essere attaccati. Un ferito che fallisce il tiro Costituzione non può difendersi: l'attacco va a segno se il tiro dell'attaccante riesce. Negli scontri non si muore (vedi Punti Vita).

## Regole base → Armi ravvicinate

- Primo paragrafo sull'iniziativa: come in Mani nude.
- «seleziona dal pannello di combattimento la skill, il bersaglio **e l'arma utilizzata**» → «seleziona la skill e il bersaglio. Si usa l'arma equipaggiata che richiede quella skill; senza, il colpo vale come a mani nude.»
- La stringa «“PG X ti attacca con [nome skill] usando [nome arma].”» → «Il bersaglio riceve la richiesta di reazione con la skill usata.»
- **Estrazione dell'arma**, aggiungere: «Il turno di estrazione va rispettato in gioco.»
- **Parata**, aggiungere: «Si può parare solo con la skill di un'arma da botta o da taglio equipaggiata.»
- **Disarmo**, sostituire «PG Y fa cadere l'arma cade e il personaggio viene disarmato» con «l'avversario perde l'arma. La perdita va rispettata in gioco (o registrata dal Master).»
- «può subito contrattaccare» / «può contrattaccare»: aggiungere «dichiarando un nuovo attacco».
- **Calcolo del danno**, aggiungere: «Con un successo estremo o critico i dadi dell'arma si tirano due volte.»

## Regole base → Armi a distanza

- Iniziativa: come in Mani nude.
- Selezione dell'arma: come in Armi ravvicinate. La skill **Armi pesanti** va aggiunta all'elenco.
- **Estrazione, Mira e sparo, Sparo rapido**: aggiungere in testa alle tre sezioni: «Questi passaggi non sono automatici: li dichiarano i giocatori in azione e li verifica il Master.» Per lo sparo rapido: «il Master valuta se il grado ottenuto è sufficiente».
- **Disarmo**: stessa correzione di Armi ravvicinate.
- **Calcolo del danno**: «Danno totale: valore dell'arma. Le armi da fuoco non sommano il bonus al danno; gli archi ne sommano metà; le armi da lancio seguono quanto indicato sull'oggetto. Con un successo estremo o critico i dadi dell'arma si tirano due volte.»

## Regole base → Punti Vita

**In testa alle sezioni «Ferite gravi», «Punti Vita recuperabili», «Menomazioni permanenti» aggiungere:**
> Questa regola è gestita dal Master e dallo Staff: il recupero non è automatico sulla scheda.

**Punti Vita recuperabili, sostituire** «Il personaggio recupera automaticamente 1 PV al giorno» **con** «Il personaggio recupera 1 PV al giorno, da richiedere allo Staff tramite ticket».

## Regole base → Sanità Mentale

- «Il valore massimo di Sanità Mentale va da 0 a 99 ed è uguale al livello della caratteristica POTERE» → «Il valore massimo di Sanità Mentale è uguale alla caratteristica POTERE.»
- Il tiro SM non è disponibile nel pannello dei tiri: aggiungere «Il tiro SM si esegue con un tiro libero (d100), confrontato dal Master con il valore in scheda.»
- «Ogni personaggio recupera automaticamente 1 punto SM al giorno» → «Ogni personaggio recupera 1 punto SM al giorno, da richiedere allo Staff tramite ticket».

## Regole base → Sociali

- «Seleziona il bersaglio **o i bersagli**» → «Seleziona il bersaglio (uno per tiro)».
- «Il giocatore bersaglio riceve **solo in caso di successo** un esito» → «Il giocatore bersaglio riceve un esito solo se la sua difesa riesce e vince».
- «Vittoria della difesa con un grado di successo di differenza» → «Vittoria della difesa a parità di grado o con un grado di differenza».
- **Limitazioni**, aggiungere: «Il limite non è imposto dal sistema: lo rispettano i giocatori e lo verifica il Master.»

## Regole base → Interventi Master

- **Eliminare** «[vedi punti esperienza e crescita personaggio]». La pagina sui PX non esiste: va scritta, oppure la frase resta «Alla fine della quest il master assegna dei PX.»
- Timer di 5 minuti e Action Mode non sono automatici: «Il tempo è controllato dal Master.»

## Regole base → Pedinare

«Le CD possono essere influenzate» → «La difficoltà può essere influenzata». «Guidare Carrozze» → «Guidare carrozza». «Camuffare» → «Camuffarsi».

## Regole generali → Azioni, pensieri, turni

- «un limite caratteri a 1200 che scende a 800 in quest» → «un limite di 1200 caratteri; in quest il limite consigliato è 800».
- «I turni sono indicati in chat e nelle free role seguono» → «Nelle free role i turni seguono».

## Regole generali → Chat private

«i giocatori possono creare una chat privata temporanea» → «i giocatori possono richiedere allo Staff, con un ticket, una chat privata temporanea».

## Regole generali → Estemporanee

«tramite sussurro pubblico»: **da provare in gioco** prima di toccarlo; il sussurro richiede dei destinatari. Se non è selezionabile tutta la scena: «tramite un messaggio OOC».

## Regole generali → Ticket

Manca una categoria per le indagini, che il testo indica come canale principale. Va creata dal gestionale (consigliato) invece di cambiare il documento. Stesso discorso per i dubbi sulle regole.
