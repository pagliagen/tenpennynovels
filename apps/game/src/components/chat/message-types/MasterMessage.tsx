/**
 * Master Message Component
 *
 * Special announcement from game master.
 * Features gold-themed styling with star prefix and enhanced visibility.
 * Contains complete message structure with avatar, menu, content, and footer.
 * Uses useMessageInteractions hook for shared logic.
 *
 * @module components/chat/message-types/MasterMessage
 * @since 2.0.0
 */

'use client';

import { useMessageInteractions } from '@/hooks/useMessageInteractions';
import styles from '@/styles/components/chat/message-types/MasterMessage.module.scss';

import { MessageContent } from '../MessageContent';
import { MessageShell, type MessageTypeProps } from './MessageShell';

export function MasterMessage({ message, currentCharacterId }: MessageTypeProps): JSX.Element {
  const interactions = useMessageInteractions(message, currentCharacterId);

  return (
    <MessageShell
      message={message}
      interactions={interactions}
      styles={styles}
      withFooter
    >
      <div className={styles.messageContent}>
        <div className={styles.messageTimestampContainer}>
          <span className={styles.characterName}>{message.characterName}</span>
          <time className={styles.messageTimestamp}>{interactions.formattedTime}</time>
        </div>
        <MessageContent content={message.content} mentionVariant="master" />
      </div>
    </MessageShell>
  );
}
