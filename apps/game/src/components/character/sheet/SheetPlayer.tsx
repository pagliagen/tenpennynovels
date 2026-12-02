/** Musica del personaggio: il player vero è AudioManagerController */
'use client';

import { useAudioManagerStore } from '@/store/audioManagerStore';
import styles from '@/styles/components/character/sheet/CharacterSheet.module.scss';

import { PlayIcon, UploadIcon } from './icons';

interface SheetPlayerProps {
  characterId: string;
  canEditMusic: boolean;
  onEditMusic: () => void;
}

export function SheetPlayer({ characterId, canEditMusic, onEditMusic }: SheetPlayerProps): JSX.Element {
  const hasTrack = useAudioManagerStore((s) => !!s.registrations[characterId]?.audioUrl);
  const isActive = useAudioManagerStore((s) => s.activeCharacterId === characterId);
  const paused = useAudioManagerStore((s) => s.manuallyPaused);
  const togglePause = useAudioManagerStore((s) => s.togglePause);
  const playing = hasTrack && isActive && !paused;
  const playLabel = !hasTrack ? 'Nessuna musica' : playing ? 'Pausa musica' : 'Riproduci musica';

  return (
    <div className={styles.player}>
      <button type="button" onClick={togglePause} disabled={!hasTrack} aria-label={playLabel} title={playLabel}>
        <PlayIcon playing={playing} />
      </button>
      {canEditMusic && (
        <button type="button" onClick={onEditMusic} aria-label="Carica musica" title="Carica musica">
          <UploadIcon />
        </button>
      )}
    </div>
  );
}
