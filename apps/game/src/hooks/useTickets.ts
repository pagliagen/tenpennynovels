/**
 * Tickets Hooks
 *
 * React hooks for ticket-related data fetching and mutations
 *
 * @module hooks/useTickets
 */

'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

// Types
export interface Ticket {
  _id: string;
  title: string;
  category: string;
  categoryLabel: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'assigned' | 'in_progress' | 'waiting_user' | 'closed' | 'reopened';
  department: string;
  createdAt: string;
  unreadMessages: number;
  assignedTo?: {
    id: string;
    name: string;
  } | null;
  escalationLevel?: number;
}

export interface TicketMessage {
  _id: string;
  ticketId: string;
  content: string;
  sender: {
    type: 'character' | 'staff';
    id: string;
    name: string;
  };
  sentAt: string;
  isInternal: boolean;
  readAt?: {
    character?: string;
    staff?: string;
  };
}

export interface TicketCategory {
  value: string;
  label: string;
  description: string;
  descriptionHtml?: string;
  department?: string;
}

// Fetch user tickets
export function useUserTickets(status?: string) {
  return useQuery({
    queryKey: ['tickets', 'list', status],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (status) params.append('status', status);

      const response = await api.get<{ list: Ticket[] }>(`/game/tickets?${params.toString()}`);
      return response.list;
    },
    refetchInterval: 60000 // Fallback polling every 60s
  });
}

// Fetch unread tickets count (for badge)
export function useUnreadTicketsCount() {
  return useQuery({
    queryKey: ['tickets', 'unreadCount'],
    queryFn: async () => {
      const response = await api.get<{ data: { unreadCount: number } }>('/game/tickets/unread-count');
      return response.data.unreadCount;
    },
    refetchInterval: 60000
  });
}

// Fetch ticket messages
export function useTicketMessages(ticketId: string | null) {
  return useQuery({
    queryKey: ['tickets', ticketId, 'messages'],
    queryFn: async () => {
      if (!ticketId) return [];

      const response = await api.get<{ data: { messages: TicketMessage[] } }>(`/game/tickets/${ticketId}/messages`);
      return response.data.messages;
    },
    enabled: !!ticketId,
    // L'app ha `refetchOnMount: false`: con il ticket chiuso (nessun osservatore) l'evento «risposta dello
    // staff» marca la cache come vecchia ma riaprendo si rivedevano i messaggi di prima. Aprire = rileggere.
    refetchOnMount: 'always'
  });
}

// Fetch ticket categories
export function useTicketCategories() {
  return useQuery({
    queryKey: ['tickets', 'categories'],
    queryFn: async () => {
      const response = await api.get<{ data: { categories: TicketCategory[] } }>('/game/tickets/categories');
      return response.data.categories;
    }
  });
}

// Create ticket mutation
export function useCreateTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: { title: string; category: string; content: string }) => {
      return await api.post<{ ticket: Ticket }>('/game/tickets', data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tickets', 'list'] });
      queryClient.invalidateQueries({ queryKey: ['tickets', 'unreadCount'] });
      // Lo staff (anche lo stesso personaggio) lo vede in «Gestione»: elenco non osservato se si è su «I miei»
      queryClient.invalidateQueries({ queryKey: ['tickets', 'staff'], refetchType: 'all' });
    }
  });
}

// Add message mutation
export function useAddTicketMessage() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: { ticketId: string; content: string }) => {
      return await api.post<{ message: TicketMessage }>(`/game/tickets/${data.ticketId}/messages`, {
        content: data.content
      });
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['tickets', variables.ticketId, 'messages'] });
      queryClient.invalidateQueries({ queryKey: ['tickets', 'list'] });
    }
  });
}

// Close ticket mutation
export function useCloseTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: { ticketId: string; reason?: string }) => {
      return await api.put<{ ticket: Ticket }>(`/game/tickets/${data.ticketId}/close`, {
        reason: data.reason
      });
    },
    onSuccess: (_data, variables) => {
      // Chiudere aggiunge un messaggio alla conversazione: va riletto (prefisso `['tickets', id]` = dettaglio e messaggi)
      queryClient.invalidateQueries({ queryKey: ['tickets', variables.ticketId] });
      queryClient.invalidateQueries({ queryKey: ['tickets', 'staff'] });
      queryClient.invalidateQueries({ queryKey: ['tickets', 'list'] });
      queryClient.invalidateQueries({ queryKey: ['tickets', 'unreadCount'] });
    }
  });
}

// ── Staff (pannello `/admin/tickets`, stesso permesso del ramo master della chat) ──────────────

/** Elenco e dettaglio staff usano `id`, non `_id` (regola 1 non applicata dal backend: vedi 20-backend.md) */
export interface StaffTicket {
  id: string;
  title: string;
  category: string;
  categoryLabel: string;
  priority: Ticket['priority'];
  status: Ticket['status'];
  createdAt: string;
  unreadMessages?: number;
  createdBy?: { id?: string; name?: string };
  assignedTo?: { id: string; name: string } | null;
  /** Solo nel dettaglio: assegnato a chi lo guarda (lo calcola il backend) */
  assignedToMe?: boolean;
}

export interface StaffTicketMessage {
  id?: string;
  _id?: string;
  content: string;
  sender: { type: 'character' | 'staff'; id?: string; name: string };
  sentAt: string;
  isInternal?: boolean;
}

export type StaffTicketFilter = 'all' | 'unassigned' | 'mine';

export function useStaffTickets(filter: StaffTicketFilter, enabled: boolean) {
  return useQuery({
    queryKey: ['tickets', 'staff', 'list', filter],
    enabled,
    // Cambiare scheda rimonta la query: con `refetchOnMount: false` globale si vedeva l'elenco di prima
    refetchOnMount: 'always',
    queryFn: async () => {
      // `/admin/tickets` filtra con `assignedTo=unassigned|<id>` (i vecchi `unassigned=true` e
      // `assignedToMe=true` non sono letti da nessuno: i filtri non filtravano nulla).
      // «Miei» = assegnati a me: lo dice `/admin/tickets/my`.
      const url = filter === 'mine' ? '/admin/tickets/my' : filter === 'unassigned' ? '/admin/tickets?assignedTo=unassigned' : '/admin/tickets';
      const response = await api.get<{ list?: StaffTicket[] }>(url);
      const list = response.list ?? [];
      // Un ticket chiuso senza essere stato preso in carico non è «libero»: non c'è niente da fare
      return filter === 'unassigned' ? list.filter((t) => t.status !== 'closed') : list;
    },
    refetchInterval: 60000
  });
}

/**
 * Dettagli + messaggi in una chiamata: `GET /game/tickets/:id/messages` controlla che il ticket sia
 * del personaggio loggato e per lo staff fallisce quasi sempre.
 */
export function useStaffTicket(ticketId: string | null) {
  return useQuery({
    queryKey: ['tickets', 'staff', 'detail', ticketId],
    enabled: !!ticketId,
    refetchOnMount: 'always', // vedi useTicketMessages
    // successResponse: il payload sta in `data` (la lista invece è `listResponse`, `list` al primo livello)
    queryFn: async () => {
      const response = await api.get<{ data: { ticket: StaffTicket; messages: StaffTicketMessage[] } }>(`/admin/tickets/${ticketId}`);
      return response.data;
    }
  });
}

export function useStaffTicketActions(ticketId: string) {
  const queryClient = useQueryClient();
  // Lo staff può rispondere a un ticket suo (stesso personaggio): si rileggono anche i messaggi e l'elenco
  // lato giocatore, altrimenti «I miei ticket» resta indietro (si rileggono all'apertura: `refetchOnMount`).
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['tickets', 'staff'] }),
      queryClient.invalidateQueries({ queryKey: ['tickets', 'list'] }),
      // Solo marcata come vecchia (non riletta in background): leggere i messaggi lato giocatore li segna
      // «letti» dal giocatore, e il numero su «I miei ticket» spariva prima di essere visto. Si rilegge all'apertura.
      queryClient.invalidateQueries({ queryKey: ['tickets', ticketId, 'messages'] }),
      queryClient.invalidateQueries({ queryKey: ['tickets', 'unreadCount'] })
    ]);

  const reply = useMutation({
    mutationFn: async (content: string) => api.post(`/admin/tickets/${ticketId}/messages`, { content }),
    onSuccess: refresh
  });
  // `assign` vuole assignedTo+assignedToName: l'auto-assegnazione è `take`, senza body
  const take = useMutation({
    mutationFn: async () => api.post(`/admin/tickets/${ticketId}/take`, {}),
    onSuccess: refresh
  });
  // Il gioco chiude con `resolution`: il testo arriva al GIOCATORE come «Ticket chiuso: …»
  const close = useMutation({
    mutationFn: async (resolution: string) =>
      api.put(`/admin/tickets/${ticketId}/close`, { ticketId, resolution: resolution || undefined, notifyUser: true }),
    onSuccess: refresh
  });
  // `release` vale solo per chi ha preso in carico il ticket (403 altrimenti)
  const release = useMutation({
    mutationFn: async () => api.post(`/admin/tickets/${ticketId}/release`, {}),
    onSuccess: refresh
  });
  const setPriority = useMutation({
    mutationFn: async (priority: StaffTicket['priority']) => api.put(`/admin/tickets/${ticketId}/priority`, { ticketId, priority }),
    onSuccess: refresh
  });
  return { reply, take, close, release, setPriority };
}

/** Non letti dello staff: messaggi dei giocatori nei ticket non chiusi (un ticket nuovo conta 1). Si azzerano aprendo il ticket da «Gestione». */
export function countStaffUnread(list: ReadonlyArray<StaffTicket> | undefined): number {
  return (list ?? []).reduce((n, t) => n + (t.status === 'closed' ? 0 : (t.unreadMessages ?? 0)), 0);
}
