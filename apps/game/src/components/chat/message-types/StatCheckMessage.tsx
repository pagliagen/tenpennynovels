/**
 * Stat Check Message Component
 *
 * Shows attribute check result (Strength, Dexterity, etc.) as a single line:
 * "{character} tira {attribute} facendo un {esito} ({tiro}/100)" — the full
 * sentence, roll included, is generated server-side (StatCheckActionHandler).
 * Compact layout: no avatar/header/footer, just content and menu.
 * Uses useMessageInteractions hook for shared logic.
 *
 * @module components/chat/message-types/StatCheckMessage
 * @since 2.0.0
 */

'use client';

import { useMessageInteractions } from '@/hooks/useMessageInteractions';
import styles from '@/styles/components/chat/message-types/StatCheckMessage.module.scss';

import { MessageShell, type MessageTypeProps } from './MessageShell';

export function StatCheckMessage({ message, currentCharacterId }: MessageTypeProps): JSX.Element {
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
