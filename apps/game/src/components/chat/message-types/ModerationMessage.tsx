/**
 * Moderation Message Component
 *
 * System or moderator message (warnings, bans, etc.).
 * Features warning-themed styling with red/orange colors.
 * Contains complete message structure with avatar, menu, content, and footer.
 * Uses useMessageInteractions hook for shared logic.
 *
 * @module components/chat/message-types/ModerationMessage
 * @since 2.0.0
 */

'use client';

import { useMessageInteractions } from '@/hooks/useMessageInteractions';
import styles from '@/styles/components/chat/message-types/ModerationMessage.module.scss';

import { MessageShell, MessageSender, type MessageTypeProps } from './MessageShell';

export function ModerationMessage({ message, currentCharacterId }: MessageTypeProps): JSX.Element {
  const interactions = useMessageInteractions(message, currentCharacterId);

  return (
    <MessageShell
      message={message}
      interactions={interactions}
      styles={styles}
      withFooter
      left={<MessageSender message={message} interactions={interactions} styles={styles} beforeName={<span className={styles.moderationIcon}>⚠️</span>} />}
    >
      <div className={styles.messageContent}>{message.content}</div>
    </MessageShell>
  );
}
