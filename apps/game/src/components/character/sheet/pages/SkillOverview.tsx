'use client';

import classNames from 'classnames';
import { useState } from 'react';

import type { CharacterSheetData } from '@/hooks/useCharacterSheetData';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import { Empty } from './ui';

type StatKey = keyof NonNullable<CharacterSheetData['character']['stats']>;

const STATS: Array<[StatKey, string, string, string]> = [
  ['strength', 'FOR', 'Forza', 'Potenza fisica. Con TAG determina il BD.'],
  ['constitution', 'COS', 'Costituzione', 'Salute e resistenza fisica. Con TAG determina i PV.'],
  ['size', 'TAG', 'Taglia', 'Stazza corporea; concorre a PV e BD.'],
  ['intelligence', 'INT', 'Intelligenza', 'Ragionamento e deduzione; Tiro Idea = INT. INT × 2 punti interessi personali.'],
  ['dexterity', 'DES', 'Destrezza', 'Agilità e rapidità; determina l’ordine di azione.'],
  ['power', 'POT', 'Potere', 'Resistenza mentale; SAN iniziale = POT.'],
  ['appearance', 'CAR', 'Carisma', 'Influenza personale e impressione generale.'],
  ['education', 'EDU', 'Educazione', 'Istruzione ed esperienza; EDU × 4 punti professionali.']
];

export function SkillOverview({ character }: { character: CharacterSheetData['character'] }): JSX.Element {
  const [help, setHelp] = useState<string | null>(null);
  const derived = character.derived ?? {};
  const maxHP = character.maxHP ?? derived.hitPoints;
  const secondary: Array<[string, string, string]> = [
    ['PV', `${character.currentHP ?? maxHP ?? '—'} / ${maxHP ?? '—'}`, '(COS + TAG) ÷ 10. A 0 incoscienza; a −2 o meno morte.'],
    ['BD', String(derived.bonusDamage ?? '—'), 'FOR + TAG, da confrontare con la tabella BD.'],
    ['SAN', `${derived.sanity ?? '—'}% / ${derived.maxSanity ?? 99}%`, 'Iniziale pari a POT, massimo 99%.']
  ];
  const acquired = Object.entries(character.skills ?? {})
    .filter(([, skill]) => skill.total > (skill.base ?? 0))
    .sort(([, a], [, b]) => a.name.localeCompare(b.name));
  const helpText =
    STATS.find(([, short]) => short === help)?.[3] ?? secondary.find(([label]) => label === help)?.[2];

  const toggle = (key: string) => setHelp(help === key ? null : key);

  return (
    <>
      <div className={styles.stats}>
        {STATS.map(([key, short, label]) => (
          <button key={key} type="button" title={label} aria-pressed={help === short} onClick={() => toggle(short)}>
            <span>{short}</span>
            <strong>{character.stats?.[key] ?? '—'}%</strong>
          </button>
        ))}
      </div>

      <h2 className={styles.subtitle}>Valori secondari</h2>
      <div className={classNames(styles.stats, styles.three)}>
        {secondary.map(([label, value]) => (
          <button key={label} type="button" aria-pressed={help === label} onClick={() => toggle(label)}>
            <span>{label}</span>
            <strong>{value}</strong>
          </button>
        ))}
      </div>
      <p className={styles.help} aria-live="polite">{helpText ?? 'Tocca un valore per leggere a cosa serve.'}</p>

      <h2 className={styles.subtitle}>Esperienza pregressa</h2>
      {character.occupation ? (
        <>
          <p className={styles.cardText}>
            <strong>{character.occupation.name}</strong>
            {character.occupation.description ? ` — ${character.occupation.description}` : ''}
          </p>
          {character.occupation.contacts && <p className={styles.cardText}>✦ Contatti: {character.occupation.contacts}</p>}
        </>
      ) : (
        <Empty>Nessuna esperienza registrata.</Empty>
      )}

      <h2 className={styles.subtitle}>Skill acquisite</h2>
      {acquired.length === 0 ? (
        <Empty>Nessuna competenza oltre i valori di base.</Empty>
      ) : (
        <ul className={styles.skills}>
          {acquired.map(([id, skill]) => (
            <li key={id}>
              <span>{skill.name}</span>
              <strong>{skill.total}%</strong>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
