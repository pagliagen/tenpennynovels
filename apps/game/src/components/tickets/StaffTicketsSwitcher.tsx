/**
 * Ticket dello staff: due viste nella stessa finestra.
 * «Gestione» = i ticket degli altri (StaffTicketPanel); «I miei ticket» = quelli che lo staff apre
 * come giocatore (TicketPanelContent). Prima lo staff vedeva solo la gestione e non poteva aprirne uno.
 *
 * @module components/tickets/StaffTicketsSwitcher
 */

'use client';

import { useState } from 'react';

import styles from '@/styles/components/tickets/StaffTicketsSwitcher.module.scss';

import { StaffTicketPanel } from './StaffTicketPanel';
import { TicketPanelContent } from './TicketPanelContent';

type Mode = 'manage' | 'mine';

const TABS: ReadonlyArray<{ mode: Mode; label: string }> = [
  { mode: 'manage', label: 'Gestione (Staff)' },
  { mode: 'mine', label: 'I miei ticket' },
];

export function StaffTicketsSwitcher() {
  const [mode, setMode] = useState<Mode>('manage');

  return (
    <div className={styles.root}>
      <div className={styles.tabs} role="tablist" aria-label="Ticket">
        {TABS.map((tab) => {
          const active = tab.mode === mode;
          return (
            <button
              key={tab.mode}
              type="button"
              role="tab"
              aria-selected={active}
              className={active ? styles.tabActive : styles.tab}
              onClick={() => setMode(tab.mode)}
            >
              {active ? '▸ ' : ''}{tab.label}
            </button>
          );
        })}
      </div>
      <div className={styles.body} role="tabpanel">
        {mode === 'manage' ? <StaffTicketPanel /> : <TicketPanelContent />}
      </div>
    </div>
  );
}
