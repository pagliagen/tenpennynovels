/**
 * Dettaglio di una giocata nel Diario: titolo, riassunto e trascrizione.
 *
 * Il riassunto si genera in differita: quando il proprietario apre una giocata che non lo ha, lo si
 * chiede al backend (una volta per scena, vale per tutti i partecipanti). Se l'AI non c'è, il campo
 * resta vuoto e si scrive a mano con «Modifica».
 */

'use client';

import { useEffect, useRef } from 'react';

import { Modal } from '@/components/shared/Modal';
import { useRequestSceneSummary, useSceneTranscript, type CharacterChatScene, type SceneSummaryStatus } from '@/hooks/useCharacterDiary';
import styles from '@/styles/components/character/CharacterSheetTab.module.scss';

interface SceneDetailModalProps {
  characterId: string;
  scene: CharacterChatScene;
  isOwner: boolean;
  onClose: () => void;
}

const EMPTY_MESSAGE: Record<SceneSummaryStatus, string> = {
  ready: '',
  locked: 'Nessun riassunto. Puoi scriverlo con «Modifica».',
  pending: 'Il riassunto è in preparazione: riapri la giocata fra poco.',
  private: 'Per le giocate nei luoghi privati il riassunto si scrive a mano, con «Modifica».',
  unavailable: 'Il riassunto automatico non è disponibile: puoi scriverlo con «Modifica».',
  failed: 'Il riassunto automatico non è riuscito: riprova più tardi o scrivilo con «Modifica».'
};

export function SceneDetailModal({ characterId, scene, isOwner, onClose }: SceneDetailModalProps): JSX.Element {
  const { data, isLoading, error } = useSceneTranscript(characterId, scene._id);
  const summary = useRequestSceneSummary(characterId);
  const requested = useRef(false);
  const { mutate } = summary;

  useEffect(() => {
    // Una richiesta per apertura; solo il proprietario la fa partire.
    if (!isOwner || scene.summary || requested.current) return;
    requested.current = true;
    mutate(scene._id);
  }, [isOwner, scene._id, scene.summary, mutate]);

  const emptyMessage = summary.isPending
    ? 'Sto preparando il riassunto…'
    : summary.isError
      ? EMPTY_MESSAGE.failed
      : summary.data
        ? EMPTY_MESSAGE[summary.data.status]
        : 'Nessun riassunto.';

  return (
    <Modal isOpen onClose={onClose} title={scene.title} size="large">
      <p className={styles.reviewMeta}>{new Date(scene.startedAt).toLocaleString('it-IT')}</p>
      <h4 className={styles.formLabel}>Riassunto</h4>
      <p className={styles.reviewNotes}>{scene.summary || emptyMessage}</p>
      <h4 className={styles.formLabel}>Trascrizione</h4>
      {isLoading && <p className={styles.lockTextPlain}>Caricamento…</p>}
      {error && <p className={styles.lockTextPlain}>Impossibile leggere la trascrizione.</p>}
      {data && (
        <div style={{ maxHeight: '40vh', overflowY: 'auto', whiteSpace: 'pre-wrap' }}>
          {data.transcript || '(nessun messaggio)'}
        </div>
      )}
    </Modal>
  );
}
