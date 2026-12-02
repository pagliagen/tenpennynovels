'use client';

import { useState } from 'react';

import type { CatalogSkill } from '@/hooks/useCharacterProgression';
import type { CharacterSheetData, SheetCapabilities } from '@/hooks/useCharacterSheetData';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import { ExperienceForm, ProgressionForm, SkillValueForm, StatsForm } from '../MasterForms';

import { SkillGrowth } from './SkillGrowth';
import { SkillOverview } from './SkillOverview';
import { SubTabs } from './ui';

type Tab = 'overview' | 'growth';

interface SkillsPageProps {
  character: CharacterSheetData['character'];
  capabilities: SheetCapabilities;
}

/** Il modulo del master aperto: prende il posto della pagina, che poi torna dov'era */
export type SkillEdit =
  | { kind: 'stats' }
  | { kind: 'experience' }
  | { kind: 'skill'; skill: CatalogSkill }
  | { kind: 'points'; available: number; spent: number };

export function SkillsPage({ character, capabilities }: SkillsPageProps): JSX.Element {
  const [tab, setTab] = useState<Tab>('overview');
  const [search, setSearch] = useState('');
  const [edit, setEdit] = useState<SkillEdit | null>(null);
  const done = () => setEdit(null);

  switch (edit?.kind) {
    case 'stats':
      return <StatsForm character={character} onDone={done} />;
    case 'experience':
      return <ExperienceForm character={character} onDone={done} />;
    case 'skill':
      return <SkillValueForm characterId={character._id} skill={edit.skill} onDone={done} />;
    case 'points':
      return <ProgressionForm characterId={character._id} available={edit.available} spent={edit.spent} onDone={done} />;
  }

  return (
    <div className={styles.page}>
      <h1 className={`${styles.title} ${styles.sectionTitle}`}>Skill</h1>
      <SubTabs<Tab>
        tabs={[['overview', 'Scheda e competenze'], ['growth', 'Crescita e PX']]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'overview' ? (
        <SkillOverview character={character} onEdit={capabilities.editStats ? setEdit : undefined} />
      ) : (
        <SkillGrowth
          characterId={character._id}
          skills={character.skills}
          canSpend={capabilities.spendSkillPoints}
          onEdit={capabilities.editSkills ? setEdit : undefined}
          search={search}
          onSearch={setSearch}
        />
      )}
    </div>
  );
}
