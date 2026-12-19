/**
 * Dettaglio e azioni di un ticket (gestionale). Contratti: `services/unified-backend/src/features/tickets/routes/admin.ts`.
 */
import { api } from './client';

export type TicketStatus = 'open' | 'assigned' | 'in_progress' | 'waiting_user' | 'closed' | 'reopened';
export type TicketPriority = 'low' | 'medium' | 'high' | 'critical';

export interface TicketDetail {
  id: string;
  title: string;
  category: string;
  categoryLabel: string;
  priority: TicketPriority;
  status: TicketStatus;
  department: string;
  createdBy: { id: string; name: string };
  createdAt: string;
  assignedTo?: { id: string; name: string };
  assignedAt?: string;
  closedAt?: string;
  closedBy?: { id: string; name: string };
  internalNotes?: string;
  messageCount?: number;
}

export interface TicketMessageItem {
  id: string;
  content: string;
  sender: { type: 'character' | 'staff'; id: string; name: string };
  sentAt: string;
  isInternal: boolean;
}

export interface TicketDetailResponse {
  ticket: TicketDetail;
  messages: TicketMessageItem[];
}

interface Envelope<T> { success: boolean; data?: T; error?: string }

function unwrap<T>(body: Envelope<T>, fallback: string): T {
  if (!body.success || body.data === undefined) throw new Error(body.error || fallback);
  return body.data;
}

const base = (id: string) => `/admin/tickets/${encodeURIComponent(id)}`;

export const adminTicketDetailApi = {
  async get(id: string): Promise<TicketDetailResponse> {
    return unwrap((await api.get(base(id))) as Envelope<TicketDetailResponse>, 'Ticket non caricato');
  },
  async sendMessage(id: string, content: string, isInternal: boolean): Promise<{ messageId: string; ticketStatus: TicketStatus }> {
    return unwrap(
      (await api.post(`${base(id)}/messages`, { content, isInternal })) as Envelope<{ messageId: string; ticketStatus: TicketStatus }>,
      'Messaggio non inviato'
    );
  },
  async take(id: string): Promise<void> {
    unwrap((await api.post(`${base(id)}/take`, {})) as Envelope<unknown>, 'Presa in carico non riuscita');
  },
  async release(id: string): Promise<void> {
    unwrap((await api.post(`${base(id)}/release`, {})) as Envelope<unknown>, 'Rilascio non riuscito');
  },
  async setPriority(id: string, priority: TicketPriority, reason?: string): Promise<void> {
    unwrap((await api.put(`${base(id)}/priority`, { priority, reason })) as Envelope<unknown>, 'Priorità non aggiornata');
  },
  async saveNote(id: string, note: string): Promise<void> {
    unwrap((await api.put(`${base(id)}/internal-note`, { note })) as Envelope<unknown>, 'Nota non salvata');
  },
  /** `resolution` è mostrata al GIOCATORE come messaggio «Ticket chiuso: …» (a meno di `notifyUser: false`). */
  async close(id: string, resolution: string): Promise<void> {
    unwrap((await api.put(`${base(id)}/close`, { resolution, notifyUser: true })) as Envelope<unknown>, 'Chiusura non riuscita');
  },
};
