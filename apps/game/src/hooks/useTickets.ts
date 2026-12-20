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
    enabled: !!ticketId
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
      queryClient.invalidateQueries({ queryKey: ['tickets', variables.ticketId] });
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
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filter === 'unassigned') params.append('unassigned', 'true');
      else if (filter === 'mine') params.append('assignedToMe', 'true');
      const response = await api.get<{ list?: StaffTicket[] }>(`/admin/tickets?${params.toString()}`);
      return response.list ?? [];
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
    // successResponse: il payload sta in `data` (la lista invece è `listResponse`, `list` al primo livello)
    queryFn: async () => {
      const response = await api.get<{ data: { ticket: StaffTicket; messages: StaffTicketMessage[] } }>(`/admin/tickets/${ticketId}`);
      return response.data;
    }
  });
}

export function useStaffTicketActions(ticketId: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['tickets', 'staff'] });

  const reply = useMutation({
    mutationFn: async (content: string) => api.post(`/admin/tickets/${ticketId}/messages`, { content }),
    onSuccess: refresh
  });
  // `assign` vuole assignedTo+assignedToName: l'auto-assegnazione è `take`, senza body
  const take = useMutation({
    mutationFn: async () => api.post(`/admin/tickets/${ticketId}/take`, {}),
    onSuccess: refresh
  });
  return { reply, take };
}
