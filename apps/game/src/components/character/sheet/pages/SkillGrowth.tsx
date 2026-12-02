'use client';

import classNames from 'classnames';
import { useState } from 'react';

import { useCharacterProgression, useImproveSkill, type CatalogSkill } from '@/hooks/useCharacterProgression';
import type { CharacterSheetData } from '@/hooks/useCharacterSheetData';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import type { SkillEdit } from './SkillsPage';
import { Button, Empty, ErrorNote } from './ui';

const SKILL_CAP = 99;

interface SkillGrowthProps {
  characterId: string;
  /** Dalla scheda: serve il valore di base per distinguere le acquisite */
  skills: CharacterSheetData['character']['skills'];
  canSpend: boolean;
  /** Master: corregge valori e punti, e spende anche senza punti disponibili */
  onEdit?: (edit: SkillEdit) => void;
  search: string;
  onSearch: (value: string) => void;
}

export function SkillGrowth({ characterId, skills: owned, canSpend, onEdit, search, onSearch }: SkillGrowthProps): JSX.Element {
  const { data, isLoading, error } = useCharacterProgression(characterId);
  const improve = useImproveSkill(characterId);

  if (isLoading) return <Empty>Caricamento…</Empty>;
  if (!data) return <ErrorNote error={error ?? new Error('Dati non disponibili.')} />;

  const query = search.trim().toLowerCase();
  const skills = data.catalog.filter((skill) => !query || skill.name.toLowerCase().includes(query));

  return (
    <>
      <dl className={styles.points}>
        <div><dd>{data.availableSkillPoints}</dd><dt>PX disponibili</dt></div>
        <div><dd>{data.totalSkillPointsSpent}</dd><dt>PX spesi</dt></div>
        <div><dd>{data.availableSkillPoints + data.totalSkillPointsSpent}</dd><dt>PX totali</dt></div>
        <p>Costo<br />1 PX = +1%</p>
        {onEdit && (
          <Button quiet onClick={() => onEdit({ kind: 'points', available: data.availableSkillPoints, spent: data.totalSkillPointsSpent })}>
            Modifica PX
          </Button>
        )}
      </dl>
      <label className={styles.field}>
        <span>Ricerca rapida</span>
        <input type="search" placeholder="Cerca una skill…" value={search} onChange={(e) => onSearch(e.target.value)} />
      </label>
      <ErrorNote error={improve.error} />
      {skills.length === 0 && <p className={styles.meta}>Nessuna skill corrispondente.</p>}
      <ul className={classNames(styles.growth, onEdit && styles.master)}>
        {skills.map((skill) => (
          <GrowthRow
            key={skill._id}
            skill={skill}
            acquired={skill.value > (owned?.[skill._id]?.base ?? skill.value)}
            available={data.availableSkillPoints}
            canSpend={canSpend}
            isMaster={!!onEdit}
            onEdit={onEdit && (() => onEdit({ kind: 'skill', skill }))}
            pending={improve.isPending}
            onBuy={(points) => improve.mutate({ skillId: skill._id, points })}
          />
        ))}
      </ul>
    </>
  );
}

function GrowthRow({ skill, acquired, available, canSpend, isMaster, pending, onBuy, onEdit }: {
  skill: CatalogSkill;
  acquired: boolean;
  available: number;
  canSpend: boolean;
  isMaster: boolean;
  pending: boolean;
  onBuy: (points: number) => void;
  onEdit?: () => void;
}): JSX.Element {
  const [points, setPoints] = useState(1);
  // Le abilità riservate non si comprano: le assegna il master con «Modifica»
  const locked = skill.lockedForPlayer;
  const allowed = points >= 1 && skill.value + points <= SKILL_CAP && (isMaster || points <= available);

  return (
    <li>
      <span>{skill.name}</span>
      <strong>{skill.value}%</strong>
      <small>{skill.lockedForPlayer ? 'Riservata' : acquired ? 'Acquisita' : 'Base'}</small>
      {locked ? (
        <em>{isMaster ? '' : 'Solo master'}</em>
      ) : canSpend ? (
        <>
          <input
            type="number"
            min={1}
            max={Math.max(1, SKILL_CAP - skill.value)}
            value={points}
            aria-label={`Punti da spendere in ${skill.name}`}
            onChange={(e) => setPoints(Math.max(1, Math.floor(Number(e.target.value)) || 1))}
          />
          <Button quiet disabled={!allowed || pending} onClick={() => { onBuy(points); setPoints(1); }}>+{points}% · {points} PX</Button>
        </>
      ) : (
        <em>—</em>
      )}
      {onEdit && <Button quiet onClick={onEdit}>Modifica</Button>}
    </li>
  );
}
