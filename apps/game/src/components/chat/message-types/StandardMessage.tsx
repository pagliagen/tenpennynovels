/**
 * Standard Message Component
 *
 * Default message type for in-character actions and dialogue.
 * Contains complete message structure with avatar, menu, content, and footer.
 * Uses useMessageInteractions hook for shared logic.
 *
 * @module components/chat/message-types/StandardMessage
 * @since 2.0.0
 */

'use client';

import { useMessageInteractions } from '@/hooks/useMessageInteractions';
import styles from '@/styles/components/chat/message-types/StandardMessage.module.scss';

import { MessageAvatar } from '../MessageAvatar';
import { MessageContent } from '../MessageContent';
import { MessageFooter } from '../MessageFooter';
import { MessageShell, type MessageTypeProps } from './MessageShell';

export function StandardMessage({ message, currentCharacterId }: MessageTypeProps): JSX.Element {
  const interactions = useMessageInteractions(message, currentCharacterId);

  return (
    <MessageShell
      message={message}
      interactions={interactions}
      styles={styles}
      left={
        <div className={styles.messageCardLeft}>
          <span className={styles.characterName}>{message.characterName}</span>
          <MessageAvatar
            avatar={message.characterAvatar}
            characterName={message.characterName}
            onClick={interactions.handleAvatarClick}
            isMasked={message.isMasked}
            characterId={message.characterId}
          />
        </div>
      }
    >
      <div className={styles.messageContent}>
        <div className={styles.messageTimestampContainer}>
          <time className={styles.messageTimestamp}>{interactions.formattedTime}</time>
          <MessageFooter message={message} onPositionClick={interactions.handlePositionClick} />
        </div>
        <MessageContent content={message.content} />
      </div>
    </MessageShell>
  );
}
