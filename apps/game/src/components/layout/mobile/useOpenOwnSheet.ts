'use client';

import { useRouter } from 'next/router';
import { useCallback } from 'react';

import { useAuthStore } from '@/store/authStore';
import { useWindowManagerStore } from '@/store/windowManagerStore';

import { openExclusive } from './panels';

/**
 * Apre la scheda del proprio personaggio (stessa logica di CharacterProfile nella
 * sidebar desktop): in bozza porta al wizard, altrimenti apre la finestra scheda.
 */
export function useOpenOwnSheet(): { open: () => void; name: string; avatar?: string } {
  const router = useRouter();
  const selectedCharacter = useAuthStore((s) => s.selectedCharacter);
  const hasGamePermission = useAuthStore((s) => s.hasGamePermission);
  const openWindow = useWindowManagerStore((s) => s.openWindow);

  const open = useCallback(() => {
    if (!selectedCharacter) return;
    if (hasGamePermission('game:character:wizard') && selectedCharacter.playerStatus === 'draft') {
      void router.push('/character/wizard');
      return;
    }
    openExclusive(() =>
      openWindow('characterSheet', {
        characterId: selectedCharacter._id,
        characterName: selectedCharacter.name || 'Personaggio',
        avatar: selectedCharacter.avatar,
      })
    );
  }, [selectedCharacter, hasGamePermission, router, openWindow]);

  return { open, name: selectedCharacter?.name ?? 'Personaggio', avatar: selectedCharacter?.avatar ?? undefined };
}
