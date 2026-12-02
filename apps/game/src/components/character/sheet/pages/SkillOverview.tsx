'use client';

import classNames from 'classnames';
import { useState } from 'react';

import type { CharacterSheetData } from '@/hooks/useCharacterSheetData';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import type { SkillEdit } from './SkillsPage';
import { Button } from './ui';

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

export function SkillOverview({ character, onEdit }: {
  character: CharacterSheetData['character'];
  /** Solo master */
  onEdit?: (edit: SkillEdit) => void;
}): JSX.Element {
  const derived = character.derived ?? {};
  const maxHP = character.maxHP ?? derived.hitPoints;
  const primary: StatBox[] = STATS.map(([key, short, name, help]) => ({
    short, name, help, value: character.stats?.[key] === undefined ? '—' : `${character.stats[key]}%`
  }));
  const secondary: StatBox[] = [
    { short: 'PV', name: 'Punti Vita', value: `${character.currentHP ?? maxHP ?? '—'}/${maxHP ?? '—'}`, help: '(COS + TAG) ÷ 10. A 0 incoscienza; a −2 o meno morte.' },
    { short: 'BD', name: 'Bonus di Danno', value: String(derived.bonusDamage ?? '—'), help: 'FOR + TAG, da confrontare con la tabella BD.' },
    { short: 'SAN', name: 'Sanità Mentale', value: `${derived.sanity ?? '—'}% / ${derived.maxSanity ?? 99}%`, help: 'Iniziale pari a POT, massimo 99%.' }
  ];
  const acquired = Object.entries(character.skills ?? {})
    .filter(([, skill]) => skill.total > (skill.base ?? 0))
    .sort(([, a], [, b]) => a.name.localeCompare(b.name));

  return (
    <>
      <div className={styles.toolbar}>
        <h2>Statistiche</h2>
        {onEdit && <Button quiet onClick={() => onEdit({ kind: 'stats' })}>Modifica</Button>}
      </div>
      <StatGrid boxes={primary} />

      <h2 className={styles.subtitle}>Valori secondari</h2>
      <StatGrid boxes={secondary} narrow />

      <div className={styles.record}>
        {character.occupation ? (
          <>
            <p><strong>Esperienza pregressa:</strong> {character.occupation.name}</p>
            {/* nel catalogo i contatti sono separati da «|» */}
            {character.occupation.contacts && <p><strong>✦ Contatti:</strong> {character.occupation.contacts.split('|').join(', ')}</p>}
          </>
        ) : (
          <p>Nessuna esperienza registrata.</p>
        )}
        {onEdit && (
          <div className={styles.itemActions}>
            <Button quiet onClick={() => onEdit({ kind: 'experience' })}>Modifica</Button>
          </div>
        )}
      </div>

      <h2 className={styles.subtitle}>Skill acquisite</h2>
      {acquired.length === 0 ? (
        <p className={styles.meta}>Nessuna competenza oltre i valori di base.</p>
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

interface StatBox {
  short: string;
  name: string;
  value: string;
  help: string;
}

/** Riquadri delle statistiche: un clic apre sotto la spiegazione */
function StatGrid({ boxes, narrow }: { boxes: StatBox[]; narrow?: boolean }): JSX.Element {
  const [open, setOpen] = useState<string | null>(null);
  const current = boxes.find((box) => box.short === open);

  return (
    <>
      <div className={classNames(styles.stats, narrow && styles.three)}>
        {boxes.map((box) => (
          <button
            key={box.short}
            type="button"
            title={`${box.name} — ${box.help}`}
            aria-expanded={open === box.short}
            onClick={() => setOpen(open === box.short ? null : box.short)}
          >
            <span>{box.short} <small>ⓘ</small></span>
            <strong>{box.value}</strong>
          </button>
        ))}
      </div>
      {current && (
        <p className={styles.help} aria-live="polite"><strong>{current.name}</strong> — {current.help}</p>
      )}
    </>
  );
}
