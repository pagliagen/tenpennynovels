import mongoose from 'mongoose';
import { TicketNotification, ITicketNotification } from '../models/TicketNotification';
import { logger } from '@shared/utils/logger';
import { characterIdOf, ticketNumberOf } from '../utils/ticketRef';

/**
 * NotificationService
 * Centralized service per gestione notifiche multi-canale
 *
 * Supporta:
 * - In-app notifications (DB storage con TTL)
 * - WebSocket broadcast (real-time)
 * - Recipients: character, staff (userId), role broadcast (tutti i master, admin, ecc.)
 *
 * Pattern:
 * 1. Save to DB (TicketNotification model)
 * 2. Emit WebSocket event (se channel includes 'websocket')
 * 3. Update unread counters (cached in-memory o Redis)
 */

export interface Notification {
  recipientType: 'character' | 'user' | 'staff' | 'role';
  recipientId?: mongoose.Types.ObjectId | string;    // Per character/user/staff specifico
  recipientRole?: string;                            // Per broadcast a role ('master', 'moderatore', 'amministratore')
  namespace: string;                                 // 'ticket', 'forum', 'game', 'character'
  type: string;                                      // 'ticket:new', 'ticket:replied', 'ticket:escalated'
  title: string;
  message: string;
  data: Record<string, unknown>;                      // Payload custom (ticketId, priority, ecc.)
  channels: ('in_app' | 'websocket')[];
  priority: 'low' | 'normal' | 'high' | 'urgent';
  expiresAt?: Date;
  actionUrl?: string;                                // Deep link (es: /admin/tickets/123)
}

export class NotificationService {
  /**
   * WebSocket server instance (singleton)
   * Inizializzato dinamicamente dal server
   */
  private static io: import('socket.io').Server | null = null;

  /**
   * Initialize WebSocket server instance
   * Chiamato da server.ts dopo che Socket.IO è pronto
   */
  static initialize(socketIOInstance: import('socket.io').Server): void {
    NotificationService.io = socketIOInstance;
    logger.info('[NotificationService] WebSocket instance initialized');
  }

  /**
   * Core method: Send notification
   * @param notification Notification object
   */
  static async send(notification: Notification): Promise<void> {
    // I due canali sono indipendenti: un salvataggio fallito non deve togliere
    // la consegna dal vivo (prima l'errore del DB saltava anche l'emit).
    if (notification.channels.includes('in_app')) {
      try {
        await NotificationService.saveToDatabase(notification);
      } catch (error) {
        logger.error('[NotificationService] Failed to save notification:', error);
      }
    }
    if (notification.channels.includes('websocket')) {
      try {
        await NotificationService.emitWebSocket(notification);
      } catch (error) {
        logger.error('[NotificationService] Failed to emit notification:', error);
      }
    }
  }

  /**
   * Save notification to database (TicketNotification model)
   * @private
   */
  private static async saveToDatabase(notification: Notification): Promise<void> {
    // Only ticket namespace supported for now (extendable to forum, game)
    if (notification.namespace !== 'ticket') {
      logger.warn(`[NotificationService] Namespace "${notification.namespace}" not yet implemented for DB storage`);
      return;
    }

    // Extract ticket info from data payload (with type assertions for document fields)
    const data = notification.data || {};
    const ticketId = data.ticketId as mongoose.Types.ObjectId | string | undefined;
    const ticketNumber = data.ticketNumber as string | undefined;
    const ticketPriority = data.ticketPriority as string | undefined;
    const ticketCategory = data.ticketCategory as string | undefined;
    const triggeredBy = data.triggeredBy as { type: 'character' | 'staff' | 'system'; id?: mongoose.Types.ObjectId; name?: string } | undefined;

    if (!ticketId) {
      logger.error('[NotificationService] ticketId missing in data payload for ticket notification');
      return;
    }

    // Convert recipientId to ObjectId if string
    let recipientIdObj: mongoose.Types.ObjectId | undefined;
    if (notification.recipientId) {
      recipientIdObj = typeof notification.recipientId === 'string'
        ? new mongoose.Types.ObjectId(notification.recipientId)
        : notification.recipientId;
    }

    // Convert ticketId to ObjectId if string
    const ticketIdObj = typeof ticketId === 'string'
      ? new mongoose.Types.ObjectId(ticketId)
      : ticketId;

    // Map recipientType (normalize 'user' → 'staff')
    const mappedRecipientType = notification.recipientType === 'user'
      ? 'staff'
      : notification.recipientType;

    // Create notification document
    const notificationDoc: Partial<ITicketNotification> = {
      recipientType: mappedRecipientType as ITicketNotification['recipientType'],
      recipientId: recipientIdObj,
      recipientRole: notification.recipientRole,
      type: notification.type as ITicketNotification['type'],
      title: notification.title,
      message: notification.message,
      ticketId: ticketIdObj,
      ticketNumber,
      ticketPriority,
      ticketCategory,
      triggeredBy,
      isRead: false,
      createdAt: new Date(),
      actionUrl: notification.actionUrl || `/game/tickets/${ticketId}`
    };

    await TicketNotification.create(notificationDoc);
  }

  /**
   * Emit WebSocket event
   * @private
   */
  private static async emitWebSocket(notification: Notification): Promise<void> {
    if (!NotificationService.io) {
      logger.warn('[NotificationService] WebSocket not initialized, skipping WebSocket emit');
      return;
    }

    if (notification.recipientType !== 'role' && !notification.recipientId) {
      logger.warn(`[NotificationService] ${notification.type}: destinatario mancante, nessun invio dal vivo`);
      return;
    }

    // Determine target room
    let room: string;

    if (notification.recipientType === 'role') {
      // Broadcast a tutti con quel ruolo
      room = 'staff';  // Simplified: broadcast to all staff room
      // TODO: Future enhancement - separate rooms per role (staff_master, staff_moderatore, ecc.)
    } else if (notification.recipientType === 'character') {
      room = `character_${notification.recipientId}`;
    } else {
      // 'staff' or 'user'
      room = `staff_${notification.recipientId}`;
    }

    // Emit event
    const eventName = `notification:${notification.namespace}`;
    const payload = {
      type: notification.type,
      title: notification.title,
      message: notification.message,
      data: notification.data,
      priority: notification.priority,
      actionUrl: notification.actionUrl,
      timestamp: new Date().toISOString()
    };

    NotificationService.io.to(room).emit(eventName, payload);
  }

  /**
   * Avviso dal vivo a TUTTO lo staff (room `staff`), senza salvarlo nel DB.
   * Serve per le azioni del giocatore (risposta, chiusura): `notifyTicketReplied` scrive verso
   * `staff_<userId>`, una room a cui nessun socket si iscrive, quindi «Gestione» non si aggiornava.
   */
  static broadcastToStaff(type: string, title: string, message: string, data: Record<string, unknown>): void {
    if (!NotificationService.io) return;
    NotificationService.io.to('staff').emit('notification:ticket', {
      type,
      title,
      message,
      data,
      priority: 'normal',
      timestamp: new Date().toISOString()
    });
  }

  // ============ CONVENIENCE METHODS PER TICKET ============

  /**
   * Notify: New ticket created (to staff)
   */
  static async notifyNewTicket(ticket: any): Promise<void> {
    await NotificationService.send({
      recipientType: 'role',
      recipientRole: 'amministratore',  // Notify all admins (or department-specific staff)
      namespace: 'ticket',
      type: 'ticket:new',
      title: `Nuovo Ticket #${ticketNumberOf(ticket)}`,
      message: `Categoria: ${ticket.category} | Priorità: ${ticket.priority}`,
      data: {
        ticketId: ticket._id,
        ticketNumber: ticketNumberOf(ticket),
        ticketPriority: ticket.priority,
        ticketCategory: ticket.category,
        triggeredBy: {
          type: 'character',
          id: ticket.createdBy.characterId,
          name: ticket.createdBy.characterName
        }
      },
      channels: ['in_app', 'websocket'],
      priority: ticket.priority === 'critical' ? 'urgent' : 'normal',
      actionUrl: `/admin/tickets/${ticket._id}`
    });
  }

  /**
   * Notify: Ticket replied (to character or staff)
   */
  static async notifyTicketReplied(ticket: any, message: any): Promise<void> {
    // Determine recipient (se message da staff → notify character, viceversa)
    const isStaffReply = message.sender.type === 'staff';

    if (isStaffReply) {
      // Notify character owner
      await NotificationService.send({
        recipientType: 'character',
        recipientId: characterIdOf(ticket),
        namespace: 'ticket',
        type: 'ticket:replied',
        title: `Risposta al Ticket #${ticketNumberOf(ticket)}`,
        message: message.isInternal
          ? 'Lo staff ha aggiunto una nota interna'
          : `${message.sender.name}: ${message.content.substring(0, 100)}...`,
        data: {
          ticketId: ticket._id,
          ticketNumber: ticketNumberOf(ticket),
          ticketPriority: ticket.priority,
          triggeredBy: {
            type: 'staff',
            id: message.sender.id,
            name: message.sender.name
          }
        },
        channels: message.isInternal ? ['in_app'] : ['in_app', 'websocket'],  // No WebSocket for internal notes
        priority: 'normal',
        actionUrl: `/game/tickets/${ticket._id}`
      });
    } else {
      // Notify assigned staff (se ticket è assegnato)
      if (ticket.assignedTo) {
        await NotificationService.send({
          recipientType: 'staff',
          recipientId: ticket.assignedTo,
          namespace: 'ticket',
          type: 'ticket:replied',
          title: `Il personaggio ha risposto al Ticket #${ticketNumberOf(ticket)}`,
          message: `${message.sender.name}: ${message.content.substring(0, 100)}...`,
          data: {
            ticketId: ticket._id,
            ticketNumber: ticketNumberOf(ticket),
            ticketPriority: ticket.priority,
            triggeredBy: {
              type: 'character',
              id: message.sender.id,
              name: message.sender.name
            }
          },
          channels: ['in_app', 'websocket'],
          priority: ticket.priority === 'critical' ? 'high' : 'normal',
          actionUrl: `/admin/tickets/${ticket._id}`
        });
      }
    }
  }

  /**
   * Notify: Ticket assigned (to character and assigned staff)
   */
  static async notifyTicketAssigned(ticket: any, assignedStaff: any): Promise<void> {
    // Notify character owner
    await NotificationService.send({
      recipientType: 'character',
      recipientId: characterIdOf(ticket),
      namespace: 'ticket',
      type: 'ticket:assigned',
      title: `Ticket #${ticketNumberOf(ticket)} Assegnato`,
      message: `Il tuo ticket è stato assegnato a ${assignedStaff.username}`,
      data: {
        ticketId: ticket._id,
        ticketNumber: ticketNumberOf(ticket),
        ticketPriority: ticket.priority,
        assignedTo: {
          id: assignedStaff.userId || assignedStaff._id,
          name: assignedStaff.username
        }
      },
      channels: ['in_app', 'websocket'],
      priority: 'normal',
      actionUrl: `/game/tickets/${ticket._id}`
    });

    // Notify assigned staff
    await NotificationService.send({
      recipientType: 'staff',
      recipientId: assignedStaff.userId || assignedStaff._id,
      namespace: 'ticket',
      type: 'ticket:assigned',
      title: `Ticket #${ticketNumberOf(ticket)} Assegnato a te`,
      message: `Categoria: ${ticket.category} | Priorità: ${ticket.priority}`,
      data: {
        ticketId: ticket._id,
        ticketNumber: ticketNumberOf(ticket),
        ticketPriority: ticket.priority,
        ticketCategory: ticket.category
      },
      channels: ['in_app', 'websocket'],
      priority: ticket.priority === 'critical' ? 'urgent' : 'normal',
      actionUrl: `/admin/tickets/${ticket._id}`
    });
  }

  /**
   * Notify: Ticket released back to the queue (to character, solo dal vivo)
   */
  static async notifyTicketReleased(ticket: any): Promise<void> {
    await NotificationService.send({
      recipientType: 'character',
      recipientId: characterIdOf(ticket),
      namespace: 'ticket',
      type: 'ticket:released',
      title: `Ticket #${ticketNumberOf(ticket)} di nuovo in coda`,
      message: 'Il ticket è tornato in coda e sarà ripreso in carico da un altro membro dello staff',
      data: { ticketId: ticket._id, ticketNumber: ticketNumberOf(ticket) },
      channels: ['websocket'],
      priority: 'low',
      actionUrl: `/game/tickets/${ticket._id}`
    });
  }

  /**
   * Notify: Ticket escalated (to character)
   */
  static async notifyTicketEscalated(ticket: any, newLevel: number): Promise<void> {
    await NotificationService.send({
      recipientType: 'character',
      recipientId: characterIdOf(ticket),
      namespace: 'ticket',
      type: 'ticket:escalated',
      title: `Ticket #${ticketNumberOf(ticket)} Escalato`,
      message: `Il tuo ticket è stato escalato al livello ${newLevel} per una risoluzione più rapida`,
      data: {
        ticketId: ticket._id,
        ticketNumber: ticketNumberOf(ticket),
        ticketPriority: ticket.priority,
        escalationLevel: newLevel
      },
      channels: ['in_app', 'websocket'],
      priority: newLevel >= 5 ? 'high' : 'normal',
      actionUrl: `/game/tickets/${ticket._id}`
    });
  }

  /**
   * Notify: Ticket closed (to character)
   */
  static async notifyTicketClosed(ticket: any): Promise<void> {
    await NotificationService.send({
      recipientType: 'character',
      recipientId: characterIdOf(ticket),
      namespace: 'ticket',
      type: 'ticket:closed',
      title: `Ticket #${ticketNumberOf(ticket)} Chiuso`,
      message: 'Il tuo ticket è stato risolto e chiuso',
      data: {
        ticketId: ticket._id,
        ticketNumber: ticketNumberOf(ticket),
        ticketPriority: ticket.priority
      },
      channels: ['in_app', 'websocket'],
      priority: 'low',
      actionUrl: `/game/tickets/${ticket._id}`
    });
  }

  /**
   * Notify: Ticket reopened (to staff)
   */
  static async notifyTicketReopened(ticket: any): Promise<void> {
    // Notify assigned staff (se esiste) o broadcast a department
    if (ticket.assignedTo) {
      await NotificationService.send({
        recipientType: 'staff',
        recipientId: ticket.assignedTo,
        namespace: 'ticket',
        type: 'ticket:reopened',
        title: `Ticket #${ticketNumberOf(ticket)} Riaperto`,
        message: `Il personaggio ha riaperto il proprio ticket`,
        data: {
          ticketId: ticket._id,
          ticketNumber: ticketNumberOf(ticket),
          ticketPriority: ticket.priority
        },
        channels: ['in_app', 'websocket'],
        priority: 'normal',
        actionUrl: `/admin/tickets/${ticket._id}`
      });
    } else {
      // Broadcast a staff role (department-specific in future)
      await NotificationService.send({
        recipientType: 'role',
        recipientRole: 'amministratore',
        namespace: 'ticket',
        type: 'ticket:reopened',
        title: `Ticket #${ticketNumberOf(ticket)} Riaperto`,
        message: `Un ticket chiuso è stato riaperto`,
        data: {
          ticketId: ticket._id,
          ticketNumber: ticketNumberOf(ticket),
          ticketPriority: ticket.priority
        },
        channels: ['in_app', 'websocket'],
        priority: 'normal',
        actionUrl: `/admin/tickets/${ticket._id}`
      });
    }
  }
}
