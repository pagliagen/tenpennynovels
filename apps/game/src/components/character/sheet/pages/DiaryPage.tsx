'use client';

import { useState } from 'react';

import styles from '@/styles/components/character/sheet/Pages.module.scss';
import type { CharacterSheetData, SheetCapabilities } from '@/hooks/useCharacterSheetData';

import { DiaryEntries } from './DiaryEntries';
import { Encounters } from './Encounters';
import { Roles } from './Roles';
import { SubTabs } from './ui';

type Tab = 'entries' | 'people' | 'roles';

interface DiaryPageProps {
  character: CharacterSheetData['character'];
  capabilities: SheetCapabilities;
}

export function DiaryPage({ character, capabilities }: DiaryPageProps): JSX.Element {
  const [tab, setTab] = useState<Tab>('entries');

  // Form e lettore occupano tutto il pannello: titolo e schede li mostra solo la vista elenco
  const header = (
    <>
      <h1 className={`${styles.title} ${styles.sectionTitle}`}>Diario</h1>
      <SubTabs<Tab>
        tabs={[['entries', 'Diario'], ['people', 'Personaggi incontrati'], ['roles', 'Role']]}
        value={tab}
        onChange={setTab}
      />
    </>
  );

  return (
    <div className={styles.page}>
      {tab === 'entries' && <DiaryEntries header={header} characterId={character._id} canWrite={capabilities.writeDiary} />}
      {tab === 'people' && <Encounters header={header} characterId={character._id} canWrite={capabilities.writeDiary} />}
      {tab === 'roles' && <Roles header={header} character={character} canEditSummary={capabilities.editRoleSummary} />}
    </div>
  );
}
