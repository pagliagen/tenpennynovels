'use client';

import { useState } from 'react';

import type { CharacterSheetData, SheetCapabilities } from '@/hooks/useCharacterSheetData';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import { SkillGrowth } from './SkillGrowth';
import { SkillOverview } from './SkillOverview';
import { SubTabs } from './ui';

type Tab = 'overview' | 'growth';

interface SkillsPageProps {
  character: CharacterSheetData['character'];
  capabilities: SheetCapabilities;
}

export function SkillsPage({ character, capabilities }: SkillsPageProps): JSX.Element {
  const [tab, setTab] = useState<Tab>('overview');

  return (
    <div className={styles.page}>
      <h1 className={`${styles.title} ${styles.sectionTitle}`}>Skill</h1>
      <SubTabs<Tab>
        tabs={[['overview', 'Scheda e competenze'], ['growth', 'Crescita e PX']]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'overview' ? (
        <SkillOverview character={character} />
      ) : (
        <SkillGrowth characterId={character._id} skills={character.skills} canSpend={capabilities.spendSkillPoints} isUnrestricted={capabilities.editSkills} />
      )}
    </div>
  );
}
