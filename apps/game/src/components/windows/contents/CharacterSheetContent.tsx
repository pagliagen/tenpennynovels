/**
 * Carica i dati della scheda e gestisce attesa ed errori. Finché non c'è il
 * fascicolo, un riquadro con i propri comandi (la finestra non ha cornice).
 */

'use client';

import { useRouter } from 'next/router';
import { useEffect } from 'react';

import { CharacterSheet } from '@/components/character/sheet/CharacterSheet';
import { useSheetWindow } from '@/components/character/sheet/SheetWindowContext';

import { useCharacterSheetData } from '@/hooks/useCharacterSheetData';
import { useAudioManagerStore } from '@/store/audioManagerStore';
import { useAuthStore } from '@/store/authStore';
import styles from '@/styles/components/character/sheet/SheetWindow.module.scss';

/**
 * Character Sheet Content Props
 *
 * @interface CharacterSheetContentProps
 * @since 2.0.0
 */
interface CharacterSheetContentProps {
  /** Character MongoDB _id */
  characterId: string;
}

/**
 * Character Sheet Content Router Component
 *
 * Fetches character data and routes to type-specific sheet component.
 *
 * @component
 * @param {CharacterSheetContentProps} props - Component props
 * @returns {JSX.Element} Type-specific character sheet
 * @since 2.0.0
 */
export function CharacterSheetContent({ characterId }: CharacterSheetContentProps): JSX.Element {
  // Fetch character data (includes characterType for routing)
  const { data, isLoading, isError, error, refetch } = useCharacterSheetData(characterId);

  // Registra il brano di questo personaggio: se questa scheda diventa quella in
  // primo piano, AudioManagerController lo riprodurrà (vedi audioManagerStore).
  // Va prima di ogni return anticipato (Rules of Hooks): usa i dati non appena disponibili.
  const character = data?.character;
  useEffect(() => {
    if (!character) return;
    const { register, unregister } = useAudioManagerStore.getState();
    register(character._id, character.audioTheme, character.name);
    return () => unregister(character._id);
  }, [character?._id, character?.audioTheme, character?.name]);

  // La propria bozza non ha una scheda: da qualunque punto la si apra si va al
  // wizard, che lavora solo sul personaggio con cui si è entrati.
  const router = useRouter();
  const { close } = useSheetWindow();
  const isSelected = useAuthStore((s) => s.selectedCharacter?._id === characterId);
  const canUseWizard = useAuthStore((s) => s.hasGamePermission('game:character:wizard'));
  const goToWizard = !!data?.capabilities.openWizard && isSelected && canUseWizard;
  useEffect(() => {
    if (!goToWizard) return;
    close();
    void router.push('/character/wizard');
  }, [goToWizard]);

  if (goToWizard) {
    return <Placeholder message="Apertura del wizard…" />;
  }

  if (isLoading) {
    return <Placeholder message="Caricamento scheda personaggio..." />;
  }

  if (isError || !data || !character) {
    return (
      <Placeholder message={error?.message || 'Impossibile caricare la scheda del personaggio.'} onRetry={() => refetch()} />
    );
  }

  return <CharacterSheet data={data} />;
}

function Placeholder({ message, onRetry }: { message: string; onRetry?: () => void }): JSX.Element {
  const { close } = useSheetWindow();
  return (
    <div className={styles.placeholder} role="status">
      <p>{message}</p>
      <div>
        {onRetry && <button type="button" onClick={onRetry}>Riprova</button>}
        <button type="button" onClick={close}>Chiudi</button>
      </div>
    </div>
  );
}
