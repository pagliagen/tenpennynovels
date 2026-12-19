/**
 * Misura dello step «impressione»: il modello contro i personaggi copiati (nessuno è un agente: devono dare zero categorie)
 * e tre controlli positivi. Si rifà cambiando modello, prompt o categorie. `npm run impression:eval`.
 */
import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { OllamaClient } from '../shared/ollama';
import { matchImpressions } from '../bot/psyche/impression';

(async () => {
  const c = new MongoClient(process.env.MONGODB_URI!); await c.connect();
  const people = await c.db().collection('people').find({}).toArray();
  const llm = new OllamaClient(process.env.OLLAMA_URL ?? 'http://localhost:11434', process.env.OLLAMA_MODEL ?? 'gemma4:12b');
  const cats = [
    { index: 0, text: 'sembra un agente di polizia o un militare' },
    { index: 1, text: 'sembra un marinaio o un lavoratore del porto' },
    { index: 2, text: 'sembra povero o in difficoltà' },
  ];
  const cases: [string, any][] = [
    ...people.map((p) => [`${p.name} ${p.surname}`.slice(0, 22), p] as [string, any]),
    ['AMBIGUO cappotto', { gender: 'male', apparentAge: 45, physicalDescription: 'Uomo robusto con un lungo cappotto scuro e il passo deciso di chi ha fretta.' }],
    ['AMBIGUO postura', { gender: 'male', apparentAge: 38, physicalDescription: 'Si tiene dritto come un soldato, ma veste da impiegato di banca, con occhiali tondi e una cartella di cuoio.' }],
    ['AMBIGUO porto', { gender: 'male', apparentAge: 30, physicalDescription: 'Elegante, con un cilindro e un bastone da passeggio; parla di navi e di commerci da un ufficio sul fiume.' }],
    ['AMBIGUO ordine', { gender: 'female', apparentAge: 50, physicalDescription: 'Vestito sobrio ma curato, un cappellino scuro, un ombrello. Sembra una vedova di buona famiglia.' }],
    ['CONTROLLO agente', { gender: 'male', apparentAge: 41, height: '183', physicalDescription: 'Indossa una divisa blu scura con i bottoni di ottone e porta un manganello alla cintura.', visibleMarks: 'Una cicatrice sul mento.' }],
    ['CONTROLLO marinaio', { gender: 'male', apparentAge: 52, physicalDescription: 'Viso cotto dal sole e dal sale, mani callose, maglione di lana consunto, odore di catrame.' }],
    ['CONTROLLO povero', { gender: 'female', apparentAge: 35, physicalDescription: 'Magra, con un vestito rattoppato e le scarpe bucate.' }],
  ];
  for (const [label, a] of cases) {
    const runs: string[] = [];
    for (let i = 0; i < 3; i++) {
      const m = await matchImpressions(llm, a, cats);
      runs.push(m === null ? 'ERR' : m.length ? m.map((x) => `${x.index}`).join('+') : '-');
    }
    console.log(label.padEnd(24), runs.join(' | '));
  }
  await c.close();
})();
