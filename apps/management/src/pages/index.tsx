/**
 * Dashboard - lavori in attesa
 *
 * Mostra cosa aspetta un intervento, solo per le code che l'utente può gestire (stessi permessi
 * delle voci di menu). I conteggi sono quelli dei badge della Sidebar (`usePendingCounts`).
 */

import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { ManagementLayout } from '@/components/layout/ManagementLayout';
import { usePendingCounts, type PendingCounts } from '@/hooks/api/usePendingCounts';
import { usePermissionsStore } from '@/store/permissionsStore';
import styles from '@/styles/pages/Dashboard.module.scss';

interface QueueCard {
  key: keyof PendingCounts;
  icon: string;
  title: string;
  label: string;
  href: string;
  permission: string;
}

const QUEUES: QueueCard[] = [
  { key: 'characters-pending', icon: '🎭', title: 'Personaggi', label: 'Da approvare', href: '/characters/character-pending', permission: 'characters.detail.approve' },
  { key: 'tickets-list', icon: '🎫', title: 'Ticket', label: 'Aperti', href: '/tickets/ticket-list', permission: 'tickets.view_stats' },
  { key: 'chat-moderation', icon: '🛡️', title: 'Mod. chat', label: 'Segnalazioni da valutare', href: '/moderation/chat-moderation', permission: 'chat.view_moderation' },
  { key: 'forum-moderation', icon: '🛡️', title: 'Mod. forum', label: 'Segnalazioni da valutare', href: '/moderation/forum-moderation', permission: 'forum.manage' },
  { key: 'documents-librarian', icon: '📚', title: 'Bibliotecario', label: 'Domande da valutare', href: '/documents/librarian-questions', permission: 'librarian.questions.manage' }
];

export default function Dashboard() {
  const counts = usePendingCounts();
  const hasPermission = usePermissionsStore((s) => s.hasPermission);

  const visible = QUEUES.filter((queue) => hasPermission(queue.permission));
  const allKnown = visible.length > 0 && visible.every((queue) => counts[queue.key] !== undefined);
  const allEmpty = allKnown && visible.every((queue) => counts[queue.key] === 0);

  return (
    <ManagementLayout>
      <Head>
        <title>Dashboard · Ten Penny Novels</title>
      </Head>

      <div className={styles.dashboard}>
        <h1 className={styles.title}>Dashboard</h1>

        {visible.length === 0 ? (
          <div className={styles.emptyState}>
            Nessuna coda di lavoro è assegnata al tuo ruolo. Usa il menu a sinistra.
          </div>
        ) : (
          <>
            <div className={styles.cards}>
              {visible.map((queue) => {
                const count = counts[queue.key];
                return (
                  <Link key={queue.key} href={queue.href} className={styles.cardLink}>
                    <div className={styles.card}>
                      <div className={styles.cardIcon} aria-hidden="true">{queue.icon}</div>
                      <div className={styles.cardContent}>
                        <h3 className={styles.cardTitle}>{queue.title}</h3>
                        <p className={styles.cardValue}>{count ?? '–'}</p>
                        <p className={styles.cardLabel}>
                          {queue.label}
                          {count === undefined && ' (conteggio non disponibile)'}
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
            {allEmpty && <p className={styles.emptyState}>✓ Niente in attesa.</p>}
          </>
        )}
      </div>
    </ManagementLayout>
  );
}
