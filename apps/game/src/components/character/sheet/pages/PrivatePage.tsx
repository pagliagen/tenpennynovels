'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';

import { CreateTicketModal } from '@/components/tickets/CreateTicketModal';
import type { CharacterSheetData } from '@/hooks/useCharacterSheetData';
import styles from '@/styles/components/character/sheet/Pages.module.scss';

import { PrivateForm } from '../MasterForms';

import { Button } from './ui';

interface PrivatePageProps {
  character: CharacterSheetData['character'];
  canEdit: boolean;
}

export function PrivatePage({ character, canEdit }: PrivatePageProps): JSX.Element {
  const reserved: Array<[string, string | number | undefined]> = [
    ['Età reale', character.age],
    // Il modello la salva già come testo gg/mm/aaaa: new Date() non lo legge
    ['Data di nascita', character.birthDate],
    ['Luogo di nascita', character.birthPlace],
    ['Stato civile', character.maritalStatus],
    ['Titolo di studio', character.educationTitle],
    ['Precedenti penali', character.criminalRecord],
    ['Patologie', character.pathologies],
    ['Segni non visibili', character.hiddenMarks]
  ];
  const filled = reserved.filter(([, value]) => value);
  const sections = character.privateSections ?? [];
  const [requesting, setRequesting] = useState(false);
  const [editing, setEditing] = useState(false);

  if (editing) return <PrivateForm character={character} onDone={() => setEditing(false)} />;

  return (
    <article className={styles.page}>
      <p className={styles.kicker}>Documento riservato · {canEdit ? 'modificabile dal master' : 'sola lettura'}</p>
      <h1 className={styles.title}>Background privato</h1>
      {canEdit && (
        <div className={styles.corner}>
          <Button quiet onClick={() => setEditing(true)}>✎ Modifica</Button>
        </div>
      )}
      {!canEdit && (
        <button type="button" className={styles.link} onClick={() => setRequesting(true)}>
          Richiedi una modifica al master
        </button>
      )}
      {requesting && createPortal(
        <CreateTicketModal
          onClose={() => setRequesting(false)}
          initialTitle={`Richiesta modifica background — ${character.name}`}
          initialContent={`Vorrei richiedere la modifica del background privato del personaggio "${character.name}".\n\nModifiche richieste:\n`}
        />,
        document.body
      )}

      {filled.length > 0 && (
        <dl className={styles.facts}>
          {filled.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {sections.map((section) => (
        <section key={section.key}>
          <h2 className={styles.subtitle}>{section.label}</h2>
          <p className={styles.prose}>{section.text}</p>
        </section>
      ))}

      {sections.length === 0 && filled.length === 0 && <p className={styles.empty}>Il documento è vuoto.</p>}
    </article>
  );
}
