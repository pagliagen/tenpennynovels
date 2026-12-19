---
name: generate-bot
description: Create a chat bot in the bot-service test site. Use when you need to add or edit a bot to test conversations locally (bot-service).
user-invocable: true
---

## Overview
Il `bot-service` è un banco di prova **locale e indipendente dal gioco**: i bot non sono personaggi del gioco e non rispondono nelle sue chat. Si creano dal sito su `http://127.0.0.1:8790`, tab **Bot** (stato nel database `botservice`). Dettagli: `bot-service/README.md`.

## Procedure
1. `cd bot-service && nvm use && npm run dev` (servono Ollama con `gemma4:12b` e `bge-m3`, e Mongo locale).
2. Se mancano i dati, premi **Aggiorna dalla sorgente** (copia luoghi, personaggi pubblici, notizie e lore dal Mongo locale).
3. Tab **Bot → Nuovo bot**: parte da una scheda di esempio. Scegli il luogo dove lavora, scrivi la persona (seconda persona, inizia con «Sei…»), Big Five (1-100), Enneagramma, umore di fondo (PAD, -1..1). Rapporti con persone precise e atteggiamenti verso categorie si scrivono come JSON; `appearsLike` è una frase («sembra un agente di polizia»), non parole chiave.
4. Tab **Chat**: scegli bot e chi sei (un personaggio copiato o un ospite), scrivi; sotto ogni battuta «Come l'ha prodotta» mostra passi, tempi, difetti e conoscenza usata.

## Note
- Un bot ha un solo luogo; la memoria (umore e rapporti) si azzera dal tab Bot.
- La persona non deve contenere esempi con nomi propri (il bot li ripeterebbe).
