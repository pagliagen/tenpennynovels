/**
 * Item Use Message Component
 *
 * Shows item usage action with item details and effects.
 * Displays item name, description, and target character if applicable.
 * Contains complete message structure with avatar, menu, content, and footer.
 * Uses useMessageInteractions hook for shared logic.
 *
 * @module components/chat/message-types/ItemUseMessage
 * @since 2.0.0
 */

'use client';

import { useMessageInteractions } from '@/hooks/useMessageInteractions';
import styles from '@/styles/components/chat/message-types/ItemUseMessage.module.scss';

import { MessageShell, MessageSender, type MessageTypeProps } from './MessageShell';

export function ItemUseMessage({ message, currentCharacterId }: MessageTypeProps): JSX.Element {
  const interactions = useMessageInteractions(message, currentCharacterId);
  const itemUse = message.itemEffect;

  return (
    <MessageShell
      message={message}
      interactions={interactions}
      styles={styles}
      withFooter
      left={<MessageSender message={message} interactions={interactions} styles={styles} afterName={<span className={styles.itemIcon}>📦</span>} />}
    >
      <>
        <div className={styles.messageContent}>{message.content}</div>
        {itemUse && (
          <div className={styles.itemUseDetails}>
            <strong>{itemUse.itemName}</strong>
            {itemUse.itemDescription && <p>{itemUse.itemDescription}</p>}
            {itemUse.targetCharacterName && (
              <span>→ {itemUse.targetCharacterName}</span>
            )}
          </div>
        )}
      </>
    </MessageShell>
  );
}
