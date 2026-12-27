/**
 * Whisper Message Component
 *
 * Private message visible only to sender, target(s), and masters.
 * No avatar column — instead a header line renders
 * "Sender sussurra a Target1, Target2: " with each name a link to its
 * character sheet, matching how the mention parser links names inline.
 * Uses useMessageInteractions hook for shared logic.
 *
 * @module components/chat/message-types/WhisperMessage
 * @since 2.0.0
 */

'use client';

import { useWindowManagerStore } from '@/store/windowManagerStore';
import { useMessageInteractions } from '@/hooks/useMessageInteractions';
import styles from '@/styles/components/chat/message-types/WhisperMessage.module.scss';

import { MessageContent } from '../MessageContent';
import { MessageShell, type MessageTypeProps } from './MessageShell';

export function WhisperMessage({ message, currentCharacterId }: MessageTypeProps): JSX.Element {
  const interactions = useMessageInteractions(message, currentCharacterId);
  const openWindow = useWindowManagerStore((state) => state.openWindow);

  const targetIds = message.whisper?.targetCharacterIds ?? [];
  const targetNames = message.whisper?.targetCharacterNames ?? [];

  return (
    <MessageShell
      message={message}
      interactions={interactions}
      styles={styles}
    >
      <div className={styles.messageContent}>
        <p className={styles.whisperHeader}>
          {message.isMasked ? (
            <span className={styles.whisperName}>{message.characterName}</span>
          ) : (
            <button
              type="button"
              className={styles.whisperNameLink}
              onClick={interactions.handleAvatarClick}
            >
              {message.characterName}
            </button>
          )}
          {' sussurra'}
          {targetIds.length > 0 && (
            <>
              {' a '}
              {targetIds.map((id, i) => (
                <span key={id}>
                  <button
                    type="button"
                    className={styles.whisperNameLink}
                    onClick={() =>
                      openWindow('characterSheet', {
                        characterId: id,
                        characterName: targetNames[i],
                        avatar: undefined,
                      })
                    }
                  >
                    {targetNames[i] ?? 'Sconosciuto'}
                  </button>
                  {i < targetIds.length - 1 && (i === targetIds.length - 2 ? ' e ' : ', ')}
                </span>
              ))}
            </>
          )}
          {': '}
        </p>
        <MessageContent content={message.content} />
      </div>
    </MessageShell>
  );
}
