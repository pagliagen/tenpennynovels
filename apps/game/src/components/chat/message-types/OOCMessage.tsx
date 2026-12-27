/**
 * OOC Message Component
 *
 * Out-of-character message for meta-game discussion.
 * Features italic styling with muted gray colors and [OOC] prefix.
 * Contains complete message structure with avatar, menu, content, and footer.
 * Uses useMessageInteractions hook for shared logic.
 *
 * @module components/chat/message-types/OOCMessage
 * @since 2.0.0
 */

'use client';

import { useMessageInteractions } from '@/hooks/useMessageInteractions';
import styles from '@/styles/components/chat/message-types/OOCMessage.module.scss';

import { MessageShell, MessageSender, type MessageTypeProps } from './MessageShell';

export function OOCMessage({ message, currentCharacterId }: MessageTypeProps): JSX.Element {
  const interactions = useMessageInteractions(message, currentCharacterId);

  return (
    <MessageShell
      message={message}
      interactions={interactions}
      styles={styles}
      withFooter
      left={<MessageSender message={message} interactions={interactions} styles={styles} beforeName={<span className={styles.oocPrefix}>[OOC]</span>} />}
    >
      <div className={styles.messageContent}>{message.content}</div>
    </MessageShell>
  );
}
