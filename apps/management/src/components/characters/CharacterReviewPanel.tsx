/**
 * CharacterReviewPanel - il personaggio com'è, per chi deve decidere se approvarlo
 *
 * Mostra ciò che il giocatore ha scritto e scelto: anagrafica, descrizioni, background, statistiche,
 * abilità, equipaggiamento e storico delle revisioni. Chi approva è staff, quindi vede anche i campi
 * riservati (descrizione privata, paure, segreti), segnati come tali.
 */

import React from 'react';
import type { CharacterReviewDetail } from '@/types/api/Character';
import styles from '@/styles/components/CharacterReviewPanel.module.scss';

const STAT_LABELS: Record<string, string> = {
  strength: 'Forza (FOR)',
  constitution: 'Costituzione (COS)',
  size: 'Taglia (TAG)',
  dexterity: 'Destrezza (DES)',
  appearance: 'Aspetto (APP)',
  intelligence: 'Intelligenza (INT)',
  power: 'Potere (POT)',
  education: 'Educazione (EDU)'
};

const DERIVED_LABELS: Record<string, string> = {
  hitPoints: 'Punti ferita',
  sanity: 'Sanità',
  magicPoints: 'Punti magia',
  ideaRoll: 'Tiro Idea',
  luckRoll: 'Tiro Fortuna',
  knowledge: 'Conoscenze',
  movementRate: 'Movimento',
  bonusDamage: 'Bonus al danno',
  build: 'Corporatura'
};

const BACKGROUND_FIELDS: Array<{ key: keyof CharacterReviewDetail['background']; label: string; restricted?: boolean }> = [
  { key: 'briefHistory', label: 'Storia in breve' },
  { key: 'personality', label: 'Personalità' },
  { key: 'significantEvents', label: 'Fatti salienti' },
  { key: 'importantRelationships', label: 'Relazioni importanti' },
  { key: 'ideology', label: 'Ideologia / Credo' },
  { key: 'significantPlaces', label: 'Luoghi significativi' },
  { key: 'goalsAndMotivations', label: 'Obiettivi e motivazioni' },
  { key: 'fearsAndPhobias', label: 'Paure e fobie', restricted: true },
  { key: 'secrets', label: 'Segreti', restricted: true }
];

/** Campi anagrafici del wizard che sono testo semplice sul dettaglio. `restricted`: la scheda pubblica non li mostra. */
const ANAGRAPHIC_TEXT_FIELDS: Array<{ key: keyof CharacterReviewDetail; label: string; restricted?: boolean }> = [
  { key: 'birthPlace', label: 'Luogo di nascita', restricted: true },
  { key: 'birthDate', label: 'Data di nascita', restricted: true },
  { key: 'educationTitle', label: 'Titolo di studio', restricted: true },
  { key: 'currentOccupation', label: 'Occupazione attuale' },
  { key: 'maritalStatus', label: 'Stato civile', restricted: true },
  { key: 'criminalRecord', label: 'Fedina penale', restricted: true },
  { key: 'height', label: 'Altezza' },
  { key: 'weight', label: 'Peso' },
  { key: 'eyeColor', label: 'Colore degli occhi' },
  { key: 'hairColor', label: 'Colore dei capelli' },
  { key: 'visibleMarks', label: 'Segni particolari visibili' },
  { key: 'hiddenMarks', label: 'Segni particolari non visibili', restricted: true },
  { key: 'illnesses', label: 'Patologie', restricted: true },
  { key: 'pathologies', label: 'Patologie psicologiche o fisiche', restricted: true },
  { key: 'prestavolto', label: 'Prestavolto' }
];

const ACTION_LABELS: Record<string, string> = {
  approve: 'Approvato',
  reject: 'Rifiutato',
  draft: 'Riportato in bozza'
};

const GENDER_LABELS: Record<string, string> = { male: 'Uomo', female: 'Donna' };

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' });
}

function Section({ title, children, open = true }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details className={styles.section} open={open}>
      <summary className={styles.sectionTitle}>{title}</summary>
      <div className={styles.sectionBody}>{children}</div>
    </details>
  );
}

function Text({ value, empty = 'Non compilato' }: { value?: string | null; empty?: string }) {
  return value && value.trim() ? <p className={styles.text}>{value}</p> : <p className={styles.empty}>{empty}</p>;
}

export interface CharacterReviewPanelProps {
  detail: CharacterReviewDetail;
}

export function CharacterReviewPanel({ detail }: CharacterReviewPanelProps): React.ReactElement {
  const occupationName = typeof detail.occupation === 'object' && detail.occupation ? detail.occupation.name : null;
  const lastRejection = [...detail.reviewHistory].reverse().find(entry => entry.action === 'reject');
  const filledBackground = BACKGROUND_FIELDS.filter(field => detail.background[field.key]?.trim());
  const emptyBackground = BACKGROUND_FIELDS.filter(field => !detail.background[field.key]?.trim());

  return (
    <div className={styles.panel}>
      <dl className={styles.facts}>
        <div><dt>Nome</dt><dd>{detail.characterName} {detail.characterSurname}</dd></div>
        <div><dt>Giocatore</dt><dd>{detail.username}</dd></div>
        <div><dt>Inviato</dt><dd>{formatDateTime(detail.submittedAt)}</dd></div>
      </dl>

      {lastRejection && detail.playerStatus !== 'approved' && (
        <p className={styles.alert} role="note">
          <strong>Già rifiutato</strong> il {formatDateTime(lastRejection.reviewedAt)}
          {lastRejection.reviewedBy.username ? ` da ${lastRejection.reviewedBy.username}` : ''}
          {lastRejection.note ? `: «${lastRejection.note}»` : '.'}
        </p>
      )}

      <Section title="Anagrafica">
        <dl className={styles.facts}>
          <div><dt>Età</dt><dd>{detail.age ?? '—'}{detail.apparentAge && detail.apparentAge !== detail.age ? ` (ne dimostra ${detail.apparentAge})` : ''}</dd></div>
          <div><dt>Genere</dt><dd>{detail.gender ? (GENDER_LABELS[detail.gender] ?? detail.gender) : '—'}</dd></div>
          <div><dt>Occupazione</dt><dd>{occupationName ?? '—'}</dd></div>
          <div><dt>Classe sociale</dt><dd>{detail.socialClass
            ? (detail.socialClass.predicted
              ? <>{detail.socialClass.name} <span className={styles.empty}>(prevista, da Finanza {detail.socialClass.financeSkill}: si assegna all’approvazione)</span></>
              : detail.socialClass.name)
            : 'Nessuna fascia per questa Finanza'}</dd></div>
          {ANAGRAPHIC_TEXT_FIELDS.map(field => {
            const value = detail[field.key];
            const text = typeof value === 'string' && value.trim() ? value : null;
            return (
              <div key={field.key}>
                <dt>{field.label}{field.restricted && <span className={styles.restricted}>riservato</span>}</dt>
                <dd>{text ?? <span className={styles.empty}>Non compilato</span>}</dd>
              </div>
            );
          })}
        </dl>
      </Section>

      <Section title="Aspetto e descrizioni">
        <h4 className={styles.label}>Aspetto fisico</h4>
        <Text value={detail.physicalDescription} />
        <h4 className={styles.label}>Descrizione pubblica</h4>
        <Text value={detail.publicDescription} />
        <h4 className={styles.label}>Descrizione privata <span className={styles.restricted}>riservata allo staff</span></h4>
        <Text value={detail.privateDescription} />
      </Section>

      <Section title={`Background (${filledBackground.length}/${BACKGROUND_FIELDS.length} campi compilati)`}>
        {filledBackground.length === 0 && <p className={styles.empty}>Nessun campo del background è stato compilato.</p>}
        {filledBackground.map(field => (
          <React.Fragment key={field.key}>
            <h4 className={styles.label}>
              {field.label}
              {field.restricted && <span className={styles.restricted}>riservato allo staff</span>}
            </h4>
            <Text value={detail.background[field.key]} />
          </React.Fragment>
        ))}
        {filledBackground.length > 0 && emptyBackground.length > 0 && (
          <p className={styles.empty}>Non compilati: {emptyBackground.map(field => field.label).join(', ')}.</p>
        )}
      </Section>

      <Section title="Statistiche">
        {detail.stats ? (
          <ul className={styles.grid}>
            {Object.entries(STAT_LABELS).map(([key, label]) => (
              <li key={key}><span>{label}</span><strong>{detail.stats?.[key] ?? '—'}</strong></li>
            ))}
          </ul>
        ) : <p className={styles.empty}>Statistiche non assegnate.</p>}
        {detail.derived && (
          <ul className={styles.grid}>
            {Object.entries(DERIVED_LABELS).map(([key, label]) => (
              <li key={key}><span>{label}</span><strong>{String(detail.derived?.[key] ?? '—')}</strong></li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Abilità (${detail.skills.length})`} open={false}>
        {detail.skills.length === 0 && <p className={styles.empty}>Nessuna abilità.</p>}
        <ul className={styles.grid}>
          {detail.skills.map(skill => (
            <li key={skill._id} title={skill.base !== null ? `Base ${skill.base} · punti ${skill.manualPoints ?? 0} · professione ${skill.occupationBonus ?? 0}` : undefined}>
              <span>{skill.name}</span><strong>{skill.total}</strong>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={`Equipaggiamento (${detail.equipment.length})`} open={false}>
        {detail.equipment.length === 0 && <p className={styles.empty}>Nessun oggetto.</p>}
        <ul className={styles.list}>
          {detail.equipment.map(item => (
            <li key={`${item.source}-${item._id}`}>
              {item.name}{item.quantity > 1 ? ` × ${item.quantity}` : ''}
              {item.source === 'occupation' && <span className={styles.restricted}>dalla professione</span>}
            </li>
          ))}
        </ul>
      </Section>

      <Section title={`Storico revisioni (${detail.reviewHistory.length})`} open={detail.reviewHistory.length > 0 && detail.reviewHistory.length <= 4}>
        {detail.reviewHistory.length === 0 && <p className={styles.empty}>Mai revisionato.</p>}
        <ul className={styles.list}>
          {[...detail.reviewHistory].reverse().map(entry => (
            <li key={entry._id}>
              <strong>{ACTION_LABELS[entry.action] ?? entry.action}</strong>
              {' · '}{formatDateTime(entry.reviewedAt)}
              {entry.reviewedBy.username ? ` · ${entry.reviewedBy.username}` : ''}
              {entry.note && <span className={styles.note}>«{entry.note}»</span>}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
