'use client';

import { useState } from 'react';

import { useUpdatePost, useDeletePost, useTogglePinPost } from '@/hooks/useForumPosts';
import { useAuthStore } from '@/store/authStore';
import { useForumStore } from '@/store/forumStore';
import { useUIStore } from '@/store/uiStore';
import styles from '@/styles/components/forum/PostCard.module.scss';
import type { ForumPost } from '@/types/forum';

import { ForumRichTextEditor } from '../ui/ForumRichTextEditor';

interface PostCardProps {
  post: ForumPost;
  isOwn?: boolean;
  /** Parent topic's mode: 'ON' caps editing to 15 minutes after posting, 'OFF'/undefined leaves it unlimited. */
  topicMode?: 'ON' | 'OFF';
  /** Scrolls to the reply box without quoting this post. */
  onReply?: () => void;
  /** Scrolls to the reply box and seeds it with a quote of this post. */
  onQuote?: (postId: string) => void;
}

const EDIT_WINDOW_MS = 15 * 60 * 1000;

function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString('it-IT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PostCard({ post, isOwn: isOwnProp, topicMode, onReply, onQuote }: PostCardProps): JSX.Element {
  const topicSlug = useForumStore((s) => s.topicSlug);
  const discussionSlug = useForumStore((s) => s.discussionSlug);
  const selectedCharacter = useAuthStore((s) => s.selectedCharacter);
  // Proxy for "might be staff" - same flag the app already uses to show/hide
  // the admin panel link. Real authorization is always enforced server-side;
  // hiding the button for non-staff is a UX nicety, not a security boundary.
  const canModerate = useAuthStore((s) => s.adminPanelAccessFromSession);
  const addToast = useUIStore((s) => s.addToast);
  const isOwn = isOwnProp ?? post.isOwnPost ?? selectedCharacter?._id === post.author.characterId;
  const withinEditWindow = topicMode !== 'ON' || (Date.now() - new Date(post.createdAt).getTime()) < EDIT_WINDOW_MS;
  const canEdit = isOwn && withinEditWindow;

  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(post.content);

  const updatePost = useUpdatePost();
  const deletePost = useDeletePost();
  const togglePin = useTogglePinPost();

  const handleCopyLink = () => {
    if (!topicSlug || !discussionSlug) return;
    const hash = `#bacheca/${topicSlug}/${discussionSlug}/${post.id}`;
    void navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}${hash}`).then(
      () => addToast({ type: 'success', message: 'Link copiato negli appunti' }),
      () => addToast({ type: 'error', message: 'Impossibile copiare il link' })
    );
  };

  const handleSaveEdit = async () => {
    if (!topicSlug || !discussionSlug || editContent === post.content) {
      setIsEditing(false);
      return;
    }
    try {
      await updatePost.mutateAsync({
        postId: post.id,
        content: editContent,
        topicSlug,
        discussionSlug,
      });
      setIsEditing(false);
    } catch {
      // Error handled by mutation
    }
  };

  const handleDelete = async () => {
    if (!topicSlug || !discussionSlug || !confirm('Eliminare questo messaggio?')) return;
    try {
      await deletePost.mutateAsync({ postId: post.id, topicSlug, discussionSlug });
    } catch {
      // Error handled by mutation
    }
  };

  const handleTogglePin = async () => {
    if (!topicSlug || !discussionSlug) return;
    try {
      await togglePin.mutateAsync({ postId: post.id, pinned: !post.isPinned, topicSlug, discussionSlug });
    } catch {
      addToast({ type: 'error', message: 'Impossibile aggiornare il pin' });
    }
  };

  if (post.isDeleted) {
    return (
      <article id={`post-${post.id}`} className={`${styles.card} ${styles.deleted}`}>
        <div className={styles.content}>[Post eliminato]</div>
      </article>
    );
  }

  return (
    <article id={`post-${post.id}`} className={`${styles.card} ${post.isPinned ? styles.pinned : ''}`}>
      <div className={styles.layout}>
        <div className={styles.avatarCol}>
          <img
            src={post.author.characterAvatar || '/images/sidebar/miniavatar_default.png'}
            alt=""
            className={styles.avatar}
          />
          <span className={styles.author}>{post.author.characterName}</span>
          <span className={styles.date}>{formatDate(post.createdAt)}</span>
        </div>

        <div className={styles.body}>
          {(post.isPinned || post.isAnonymous || post.isEdited) && (
            <div className={styles.header}>
              {post.isPinned && <span className={styles.edited}>📌 fissato</span>}
              {post.isAnonymous && (
                <span className={styles.edited} title={isOwn ? 'Visibile solo a te e allo staff' : undefined}>
                  anonimo
                </span>
              )}
              {post.isEdited && <span className={styles.edited}>modificato</span>}
            </div>
          )}
          {isEditing ? (
            <div className={styles.editArea}>
              <ForumRichTextEditor content={editContent} onChange={setEditContent} disabled={updatePost.isPending} />
              <div className={styles.editActions}>
                <button type="button" className={styles.cancelEditBtn} onClick={() => setIsEditing(false)}>
                  Annulla
                </button>
                <button type="button" className={styles.saveEditBtn} onClick={handleSaveEdit} disabled={updatePost.isPending}>
                  Salva
                </button>
              </div>
            </div>
          ) : (
            <>
              {post.quotedContent && (
                <div className={styles.quotedContent}>
                  <span className={styles.quotedAuthor}>{post.quotedContent.authorCharacterName} ha scritto:</span>
                  <div dangerouslySetInnerHTML={{ __html: post.quotedContent.excerptHtml }} />
                </div>
              )}
              <div className={styles.content} dangerouslySetInnerHTML={{ __html: post.content }} />
            </>
          )}
          <div className={styles.actions}>
            <div className={styles.primaryActions}>
              {onReply && (
                <button type="button" className={styles.actionBtn} onClick={onReply}>
                  Rispondi
                </button>
              )}
              {onQuote && (
                <>
                  <span className={styles.actionSep}>|</span>
                  <button type="button" className={styles.actionBtn} onClick={() => onQuote(post.id)}>
                    Quota
                  </button>
                </>
              )}
            </div>
            <button type="button" className={styles.actionBtn} onClick={handleCopyLink}>
              Copia link
            </button>
            {canModerate && (
              <button type="button" className={styles.actionBtn} onClick={handleTogglePin} disabled={togglePin.isPending}>
                {post.isPinned ? 'Rimuovi pin' : 'Fissa'}
              </button>
            )}
            {isOwn && !isEditing && (
              <>
                {canEdit && (
                  <button type="button" className={styles.actionBtn} onClick={() => setIsEditing(true)}>
                    Modifica
                  </button>
                )}
                <button type="button" className={styles.actionBtn} onClick={handleDelete} disabled={deletePost.isPending}>
                  Elimina
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
