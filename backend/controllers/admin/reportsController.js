import { Op, literal } from 'sequelize';
import { QueryTypes } from 'sequelize';

import { db, models } from '../../models/index.js';
import handleError from '../../handlers/handleError.js';
import { notifyTicketChanged, notifyTicketReply } from '../../helpers/launcherSessions.js';
import { NotifyUser } from '../../helpers/notifications.js';

const normalizeText = (value) => String(value || '').trim();
const parseBool = (value) => String(value).toLowerCase() === 'true';
const POLICE_TICKET_TYPE_KEYS = ['REPORTE', 'REPORTE_ROBO'];

class AdminReportsController {
  getTicketPermissions = async (userId) => {
    const permissionRows = await db.query(
      `
        SELECT s.key
        FROM user_permissions up
        INNER JOIN Permissions s ON s.key = up.permission
        WHERE up.userId = :userId
        AND s.active = 1
        AND s.key IN ('tickets.view', 'tickets.manage', 'tickets.police', 'tickets.close')
      `,
      {
        replacements: { userId },
        type: QueryTypes.SELECT
      }
    );

    return new Set(permissionRows.map((row) => row.key));
  };

  getTicketAccessScope = (permissionKeys) => {
    const canManageTickets = permissionKeys.has('tickets.manage');
    const canViewAllTickets = canManageTickets || permissionKeys.has('tickets.view');
    const canViewPoliceTickets = permissionKeys.has('tickets.police');
    const canCloseTickets = permissionKeys.has('tickets.close');

    return {
      canManageTickets,
      canViewAllTickets,
      canViewPoliceTickets,
      canCloseTickets
    };
  };

  canAccessTicketType = (ticketTypeKey, accessScope) => {
    if (accessScope.canViewAllTickets) return true;
    if (!accessScope.canViewPoliceTickets) return false;
    return POLICE_TICKET_TYPE_KEYS.includes(String(ticketTypeKey || '').trim().toUpperCase());
  };

  // GET /admin/reports/tickets
  // Default: solo ABIERTO. Con switches se complementa CERRADO/RECHAZADO.
  getTickets = async (req, res) => {
    try {
      const permissionKeys = await this.getTicketPermissions(req.user.id);
      const accessScope = this.getTicketAccessScope(permissionKeys);

      if (!accessScope.canViewAllTickets && !accessScope.canViewPoliceTickets) {
        return res.status(403).json({ message: 'No autorizado para este apartado' });
      }

      const q = normalizeText(req.query?.q).slice(0, 200);
      const includeClosed = parseBool(req.query?.includeClosed);
      const includeRejected = parseBool(req.query?.includeRejected);

      const statuses = ['ABIERTO'];
      if (includeClosed) statuses.push('CERRADO');
      if (includeRejected) statuses.push('RECHAZADO');

      const where = {
        statusKey: { [Op.in]: statuses }
      };

      if (!accessScope.canViewAllTickets && accessScope.canViewPoliceTickets) {
        where.typeKey = { [Op.in]: POLICE_TICKET_TYPE_KEYS };
      }

      if (q) {
        const maybeId = Number(q);
        const escapedQ = q.replace(/[%_\\]/g, '\\$&');
        where[Op.or] = [
          { subject: { [Op.like]: `%${escapedQ}%` } },
          { '$author.username$': { [Op.like]: `%${escapedQ}%` } }
        ];

        if (Number.isInteger(maybeId) && maybeId > 0) {
          where[Op.or].push({ id: maybeId });
        }
      }

      const tickets = await models.tickets.findAll({
        where,
        include: [
          {
            model: models.Users,
            as: 'author',
            attributes: ['id', 'username'],
            required: false
          }
        ],
        // Prioriza urgencia y dentro de cada prioridad atiende mÃ¡s viejo primero.
        order: [
          [literal("CASE `tickets`.`priority_key` WHEN 'URGENTE' THEN 1 WHEN 'ALTA' THEN 2 WHEN 'MEDIA' THEN 3 WHEN 'BAJA' THEN 4 ELSE 5 END"), 'ASC'],
          ['createdAt', 'ASC']
        ]
      });

      const ticketIds = tickets.map((ticket) => Number(ticket.id)).filter((id) => Number.isInteger(id) && id > 0);

      let unreadByTicketId = new Map();
      if (ticketIds.length > 0) {
        const unreadRows = await db.query(
          `
            SELECT ticket_id AS ticketId, COUNT(*) AS unreadCount
            FROM tickets_messages
            WHERE ticket_id IN (:ticketIds)
            AND seen_by_admin = 0
            AND source_screen = 'TICKETS'
            GROUP BY ticket_id
          `,
          {
            replacements: { ticketIds },
            type: db.QueryTypes.SELECT
          }
        );

        unreadByTicketId = new Map(
          unreadRows.map((row) => [Number(row.ticketId), Number(row.unreadCount) || 0])
        );
      }

      const ticketsWithUnread = tickets.map((ticket) => ({
        ...ticket.toJSON(),
        unreadCount: unreadByTicketId.get(Number(ticket.id)) || 0
      }));

      const canCloseTicket = accessScope.canCloseTickets;

      await req.logAction({
        accion: 'Bandeja de reportes consultada',
        apartado: 'Reports',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `tickets=${ticketsWithUnread.length}; includeClosed=${includeClosed}; includeRejected=${includeRejected}; q=${q || ''}`,
        type: 'info'
      });

      return res.status(200).json({ tickets: ticketsWithUnread, canCloseTicket });
    } catch (error) {
      handleError(res, req, error, 'Error al obtener reportes de tickets');
    }
  };

  // GET /admin/reports/tickets/:id/messages
  getMessages = async (req, res) => {
    try {
      const permissionKeys = await this.getTicketPermissions(req.user.id);
      const accessScope = this.getTicketAccessScope(permissionKeys);

      if (!accessScope.canViewAllTickets && !accessScope.canViewPoliceTickets) {
        return res.status(403).json({ message: 'No autorizado para este apartado' });
      }

      const ticketId = Number(req.params.id);
      if (!Number.isSafeInteger(ticketId) || ticketId < 1) return res.status(400).json({ message: 'ID invÃ¡lido' });

      const ticket = await models.tickets.findOne({
        where: { id: ticketId },
        include: [
          {
            model: models.Users,
            as: 'author',
            attributes: ['id', 'username'],
            required: false
          }
        ]
      });

      if (!ticket) return res.status(404).json({ message: 'Ticket no encontrado' });

      if (!this.canAccessTicketType(ticket.typeKey, accessScope)) {
        return res.status(403).json({ message: 'No autorizado para ver este ticket' });
      }

      await models.tickets_messages.update(
        { seenByAdmin: true },
        {
          where: {
            ticketId,
            seenByAdmin: false
          }
        }
      );

      const messages = await models.tickets_messages.findAll({
        where: { ticketId },
        order: [['createdAt', 'ASC'], ['id', 'ASC']]
      });

      await req.logAction({
        accion: 'Mensajes de reporte consultados',
        apartado: 'Reports',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `ticketId=${ticketId}; messages=${messages.length}`,
        type: 'info'
      });

      return res.status(200).json({
        ticket, messages,
        canReply: accessScope.canManageTickets || accessScope.canViewPoliceTickets && POLICE_TICKET_TYPE_KEYS.includes(ticket.typeKey),
      });
    } catch (error) {
      handleError(res, req, error, 'Error al obtener mensajes del ticket');
    }
  };

  async withOpenTicket(req, action, update) {
    const ticketId = Number(req.params.id);
    if (!Number.isSafeInteger(ticketId) || ticketId < 1) return { status: 400, message: 'ID de ticket inválido.' };

    const access = this.getTicketAccessScope(await this.getTicketPermissions(req.user.id));
    return db.transaction(async (transaction) => {
      const ticket = await models.tickets.findByPk(ticketId, { transaction, lock: true });
      if (!ticket) return { status: 404, message: 'Ticket no encontrado.' };

      const authorized = action === 'reply'
        ? access.canManageTickets || access.canViewPoliceTickets && POLICE_TICKET_TYPE_KEYS.includes(ticket.typeKey)
        : access.canCloseTickets && this.canAccessTicketType(ticket.typeKey, access);
      if (!authorized) return { status: 403, message: 'No tienes permiso para realizar esta acción en el ticket.' };
      if (ticket.statusKey !== 'ABIERTO') return { status: 409, message: 'El ticket debe estar abierto.' };

      const result = await update(ticket, transaction);
      return { ticket, result };
    });
  }

  addMessageAsSystem = async (req, res) => {
    try {
      const message = normalizeText(req.body?.message);
      if (!message || message.length > 5000) return res.status(400).json({ message: 'Escribe un mensaje de hasta 5000 caracteres.' });

      const outcome = await this.withOpenTicket(req, 'reply', async (ticket, transaction) => {
        const reply = await models.tickets_messages.create({
          ticketId: ticket.id, userId: req.user.id, authorUsername: 'Sistema', authorRole: 'SYSTEM',
          sourceScreen: 'REPORTS', seenByUser: false, seenByAdmin: true, message,
        }, { transaction });
        await NotifyUser(ticket.userId, {
          key: 'TICKET_REPLY:' + reply.id, type: 'TICKET', category: 'tickets', title: 'Respondieron a tu ticket',
          message: ticket.subject, priority: 'NORMAL', entityType: 'TICKET', entityId: ticket.id,
          actionTarget: '/tickets?ticket=' + ticket.id, icon: 'MessageSquare',
        }, req, transaction);
        return reply;
      });
      if (!outcome.ticket) return res.status(outcome.status).json({ message: outcome.message });

      const { ticket, result: reply } = outcome;
      notifyTicketChanged(ticket);
      notifyTicketReply(ticket.userId, ticket.id);
      await req.logAction({
        accion: 'Respuesta administrativa enviada a ticket', apartado: 'Reports', userId: req.user.id,
        username: req.user.username, valor: `ticketId=${ticket.id}; messageId=${reply.id}`, type: 'info',
      });
      return res.status(201).json({ message: reply });
    } catch (error) {
      return handleError(res, req, error, 'Error al responder ticket como sistema');
    }
  };

  async changeTicketStatus(req, res, { statusKey, event, title, priority, icon }) {
    try {
      const outcome = await this.withOpenTicket(req, 'resolve', async (ticket, transaction) => {
        await ticket.update({ statusKey }, { transaction });
        await NotifyUser(ticket.userId, {
          key: event + ':' + ticket.id, type: 'TICKET', category: 'tickets', title,
          message: ticket.subject, priority, entityType: 'TICKET', entityId: ticket.id,
          actionTarget: '/tickets?ticket=' + ticket.id, icon,
        }, req, transaction);
      });
      if (!outcome.ticket) return res.status(outcome.status).json({ message: outcome.message });

      const { ticket } = outcome;
      notifyTicketChanged(ticket);
      await req.logAction({
        accion: title + ' por administrador', apartado: 'Reports', userId: req.user.id,
        username: req.user.username, valor: `ticketId=${ticket.id}; targetUserId=${ticket.userId}`, type: 'info',
      });
      return res.status(200).json({ message: title + ' correctamente.', ticket });
    } catch (error) {
      return handleError(res, req, error, 'Error al cambiar el estado del ticket');
    }
  }

  closeTicket = (req, res) => this.changeTicketStatus(req, res, {
    statusKey: 'CERRADO', event: 'TICKET_CLOSED', title: 'Ticket cerrado', priority: 'NORMAL', icon: 'MessageSquareWarning',
  });

  rejectTicket = (req, res) => this.changeTicketStatus(req, res, {
    statusKey: 'RECHAZADO', event: 'TICKET_REJECTED', title: 'Ticket rechazado', priority: 'HIGH', icon: 'ShieldAlert',
  });
}

const ctrlAdminReports = new AdminReportsController();
export { ctrlAdminReports };

