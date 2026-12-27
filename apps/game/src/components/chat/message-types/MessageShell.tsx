/**
 * Scheletro comune dei messaggi: conferma di eliminazione, colonna sinistra,
 * menu, contenuto (o editor) e footer.
 *
 * @module components/chat/message-types/MessageShell
 */

'use client';

import type { ReactNode } from 'react';

import type { useMessageInteractions } from '@/hooks/useMessageInteractions';
import type { ChatMessage } from '@/types/chat';

import { ConfirmDeleteDialog } from '../ConfirmDeleteDialog';
import { MessageAvatar } from '../MessageAvatar';
import { MessageEditableContent } from '../MessageEditableContent';
import { MessageFooter } from '../MessageFooter';
import { MessageMenu } from '../MessageMenu';

export interface MessageTypeProps {
  message: ChatMessage;
  currentCharacterId: string;
}

type Interactions = ReturnType<typeof useMessageInteractions>;
type Styles = Readonly<Record<string, string>>;

interface MessageShellProps {
  message: ChatMessage;
  interactions: Interactions;
  styles: Styles;
  /** Colonna sinistra; assente nei messaggi compatti */
  left?: ReactNode;
  withFooter?: boolean;
  /** Contenuto quando il messaggio non è in modifica */
  children: ReactNode;
}

export function MessageShell({
  message, interactions, styles, left, withFooter, children,
}: MessageShellProps): JSX.Element {
  return (
    <>
      <ConfirmDeleteDialog
        isOpen={interactions.showDeleteDialog}
        onConfirm={interactions.handleConfirmDelete}
        onCancel={interactions.handleCancelDelete}
      />

      {left}

      <div className={styles.messageCardRight}>
        {interactions.canEdit && (
          <div className={styles.messageHeaderActions}>
            <button
              className={styles.messageMenuButton}
              onClick={interactions.handleMenuToggle}
              data-menu-button
              type="button"
              aria-label="Opzioni messaggio"
              aria-expanded={interactions.menuOpen}
            >
              ⋮
            </button>
            {interactions.menuOpen && (
              <MessageMenu
                ref={interactions.menuRef}
                isEditing={interactions.isEditing}
                onEdit={interactions.handleEdit}
                onSaveEdit={interactions.handleSaveEdit}
                onCancelEdit={interactions.handleCancelEdit}
                onDelete={interactions.handleDelete}
              />
            )}
          </div>
        )}

        <div className={styles.messageCardContent}>
          {interactions.isEditing ? (
            <MessageEditableContent
              content={interactions.editedContent}
              onChange={interactions.setEditedContent}
            />
          ) : (
            children
          )}
        </div>

        {withFooter && (
          <MessageFooter message={message} onPositionClick={interactions.handlePositionClick} />
        )}
      </div>
    </>
  );
}

interface MessageSenderProps {
  message: ChatMessage;
  interactions: Interactions;
  styles: Styles;
  beforeName?: ReactNode;
  afterName?: ReactNode;
}

/** Colonna sinistra con avatar, nome e ora */
export function MessageSender({
  message, interactions, styles, beforeName, afterName,
}: MessageSenderProps): JSX.Element {
  return (
    <div className={styles.messageCardLeft}>
      <MessageAvatar
        avatar={message.characterAvatar}
        characterName={message.characterName}
        onClick={interactions.handleAvatarClick}
        characterId={message.characterId}
      />
      {beforeName}
      <span className={styles.characterName}>{message.characterName}</span>
      {afterName}
      <time className={styles.messageTimestamp}>{interactions.formattedTime}</time>
    </div>
  );
}
