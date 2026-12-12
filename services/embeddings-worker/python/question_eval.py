#!/usr/bin/env python3
"""Calcola i coseni domanda -> sezione/pezzo per `src/scripts/questionEval.ts`.

Per ogni variante (sezione intera, pezzi) il punteggio di una sezione è il
coseno MIGLIORE fra i suoi pezzi, come farà la ricerca dopo il raggruppamento.
Il testo di ogni pezzo è `prefisso + pezzo`, come nel worker.
"""
import json
import sys

import numpy as np
from sentence_transformers import SentenceTransformer

data = json.load(open(sys.argv[1], encoding='utf-8'))
model_name = data['model']
model = SentenceTransformer(model_name, local_files_only=True)
E5 = 'e5' in model_name.lower()


def enc(texts, kind):
    if E5:
        texts = [('query: ' if kind == 'q' else 'passage: ') + t for t in texts]
    return model.encode(texts, normalize_embeddings=True, batch_size=32, show_progress_bar=False)


qs = data['questions'] + [dict(id=u['id'], q=u['q'], expected=[]) for u in data['uncovered']]
Q = enc([q['q'] for q in qs], 'q')
n_cov = len(data['questions'])
rows = []

for variant in data['variants']:
    ids, texts = [], []
    for s in variant['sections']:
        for p in s['pieces']:
            ids.append(s['id'])
            texts.append(s['prefix'] + p)
    P = enc(texts, 'p')
    sim = Q @ P.T
    sec_ids = sorted(set(ids))
    idx = {sid: [i for i, x in enumerate(ids) if x == sid] for sid in sec_ids}
    score = np.stack([sim[:, idx[sid]].max(axis=1) for sid in sec_ids], axis=1)

    ranks, margins, top_unc, details = [], [], [], []
    for qi, q in enumerate(qs):
        order = np.argsort(-score[qi])
        ranked = [sec_ids[j] for j in order]
        if qi < n_cov:
            exp = [e for e in q['expected'] if e in sec_ids]
            rank = min(ranked.index(e) + 1 for e in exp)
            best_exp = max(score[qi][sec_ids.index(e)] for e in exp)
            best_other = max(score[qi][j] for j, sid in enumerate(sec_ids) if sid not in q['expected'])
            ranks.append(rank)
            margins.append(best_exp - best_other)
            details.append((q['id'], rank, best_exp, best_other, ranked[0]))
        else:
            top_unc.append(float(score[qi].max()))
    ranks = np.array(ranks)
    rows.append(dict(
        name=variant['name'], points=len(ids), r1=(ranks <= 1).mean(), r3=(ranks <= 3).mean(),
        r5=(ranks <= 5).mean(), mrr=(1 / ranks).mean(), margin=float(np.median(margins)),
        cos_exp=float(np.median([d[2] for d in details])),
        cos_exp_p10=float(np.percentile([d[2] for d in details], 10)),
        unc_max=max(top_unc), unc_med=float(np.median(top_unc)),
        sep=float(np.mean(np.array([d[2] for d in details]) > max(top_unc))),
        details=details))

print(f"\nmodello: {model_name} · {n_cov} domande coperte, {len(qs) - n_cov} non coperte\n")
head = f"{'variante':<24}{'punti':>6}{'r@1':>7}{'r@3':>7}{'r@5':>7}{'MRR':>7}{'cos att.':>10}{'p10':>7}{'margine':>9}{'non cop.max':>13}{'att.>nc':>9}"
print(head)
print('-' * len(head))
for r in rows:
    print(f"{r['name']:<24}{r['points']:>6}{r['r1']:>7.0%}{r['r3']:>7.0%}{r['r5']:>7.0%}{r['mrr']:>7.2f}{r['cos_exp']:>10.3f}{r['cos_exp_p10']:>7.3f}{r['margin']:>9.3f}{r['unc_max']:>13.3f}{r['sep']:>9.0%}")
print("\ncos att. = coseno mediano della sezione attesa; margine = attesa - miglior sezione NON attesa (mediana);")
print("non cop.max = coseno più alto raggiunto da una domanda senza risposta; att.>nc = quota di domande coperte il cui coseno supera quel massimo.\n")

base = rows[0]['details']
for r in rows[1:]:
    print(f"--- {r['name']} contro {rows[0]['name']}: posizione della sezione attesa ---")
    for (a, b) in zip(base, r['details']):
        flag = '  ' if a[1] == b[1] else ('▲ ' if b[1] < a[1] else '▼ ')
        if a[1] != b[1] or b[1] > 3:
            print(f"{flag}{a[0]:<22} {a[1]:>3} -> {b[1]:>3}   cos {a[2]:.3f} -> {b[2]:.3f}")
    print()
