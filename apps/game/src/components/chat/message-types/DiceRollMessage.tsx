/**
 * Dice Roll Message Component
 *
 * Shows dice roll as a single line: "{character} tira {formula} facendo {totale}"
 * — the full sentence, result included, is generated server-side (DiceRollActionHandler).
 * Compact layout: no avatar/header/footer, just content and menu (dice icon via CSS).
 * Uses useMessageInteractions hook for shared logic.
 *
 * @module components/chat/message-types/DiceRollMessage
 * @since 2.0.0
 */

'use client';

import { useMessageInteractions } from '@/hooks/useMessageInteractions';
import styles from '@/styles/components/chat/message-types/DiceRollMessage.module.scss';

import { MessageShell, type MessageTypeProps } from './MessageShell';

export function DiceRollMessage({ message, currentCharacterId }: MessageTypeProps): JSX.Element {
  const interactions = useMessageInteractions(message, currentCharacterId);

  return (
    <MessageShell
      message={message}
      interactions={interactions}
      styles={styles}
    >
      <div className={styles.messageContent}>
        {message.content}
      </div>
    </MessageShell>
  );
}
