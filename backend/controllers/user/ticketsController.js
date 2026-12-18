import { QueryTypes } from 'sequelize';
import { NotifyUsers } from '../../helpers/notifications.js';
import { notifyInboxChanged, notifyTicketChanged, notifyTicketRead } from '../../helpers/launcherSessions.js';
import { db, models } from '../../models/index.js';
import handleError from '../../handlers/handleError.js';

const MAX_OPEN_TICKETS = 2;
const MAX_SUBJECT = 200;
const MAX_DESCRIPTION = 5000;
const MAX_EVIDENCE = 500;
const MAX_MESSAGE = 5000;

const normalizeText = (value) => String(value || '').trim();
const parseOptionalNumber = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};

class TicketsController {
  getUnreadCount = async (req, res) => {
    try {
      const count = await models.tickets_messages.count({
        where: { seenByUser: false, sourceScreen: 'REPORTS' },
        include: [{ model: models.tickets, as: 'ticket', where: { userId: req.user.id } }],
      });
      res.set('Cache-Control', 'private, no-store');
      return res.json({ count });
    } catch (error) {
      return handleError(res, req, error, 'Error al consultar respuestas sin leer');
    }
  };

  // GET /user/tickets â€” lista los tickets del usuario autenticado
  getMyTickets = async (req, res) => {
    try {
      const userId = req.user.id;

      const tickets = await models.tickets.findAll({
        where: { userId },
        order: [['createdAt', 'DESC']]
      });

      const ticketIds = tickets.map((ticket) => Number(ticket.id)).filter((id) => Number.isInteger(id) && id > 0);

      let unreadByTicketId = new Map();
      if (ticketIds.length > 0) {
        const unreadRows = await db.query(
          `
            SELECT ticket_id AS ticketId, COUNT(*) AS unreadCount
            FROM tickets_messages
            WHERE ticket_id IN (:ticketIds)
            AND seen_by_user = 0
            AND source_screen = 'REPORTS'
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

      await req.logAction({
        accion: 'Tickets del usuario consultados',
        apartado: 'Tickets',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `tickets=${ticketsWithUnread.length}`,
        type: 'info'
      });

      return res.status(200).json({ tickets: ticketsWithUnread });
    } catch (error) {
      handleError(res, req, error, 'Error al obtener tickets');
    }
  };

  // POST /user/tickets â€” crea un ticket nuevo
  createTicket = async (req, res) => {
    try {
      const userId = req.user.id;

      // Verificar lÃ­mite de tickets abiertos
      const openCount = await models.tickets.count({
        where: { userId, statusKey: 'ABIERTO' }
      });

      if (openCount >= MAX_OPEN_TICKETS) {
        return res.status(409).json({
          message: `Ya tienes ${MAX_OPEN_TICKETS} tickets abiertos. Cierra uno antes de crear otro.`
        });
      }

      const typeKey    = normalizeText(req.body?.typeKey);
      const priorityKey = normalizeText(req.body?.priorityKey);
      const subject    = normalizeText(req.body?.subject);
      const description = normalizeText(req.body?.description);
      const evidence   = normalizeText(req.body?.evidence) || null;
      const coordX     = parseOptionalNumber(req.body?.coordX);
      const coordY     = parseOptionalNumber(req.body?.coordY);
      const coordZ     = parseOptionalNumber(req.body?.coordZ);

      if (!typeKey || !priorityKey || !subject || !description) {
        return res.status(400).json({ message: 'Faltan campos obligatorios' });
      }

      if (subject.length > MAX_SUBJECT) {
        return res.status(400).json({ message: `El asunto no puede superar ${MAX_SUBJECT} caracteres` });
      }
      if (description.length > MAX_DESCRIPTION) {
        return res.status(400).json({ message: `La descripciÃ³n no puede superar ${MAX_DESCRIPTION} caracteres` });
      }
      if (evidence && evidence.length > MAX_EVIDENCE) {
        return res.status(400).json({ message: `La evidencia no puede superar ${MAX_EVIDENCE} caracteres` });
      }

      const hasAnyCoord = [coordX, coordY, coordZ].some((v) => v !== null);
      if (hasAnyCoord && ![coordX, coordY, coordZ].every((v) => Number.isFinite(v))) {
        return res.status(400).json({ message: 'Si envÃ­as coordenadas, X, Y y Z deben ser numÃ©ricas' });
      }

      // Validar que type y priority existan y estÃ©n activos
      const [type, priority] = await Promise.all([
        models.catalog.findOne({ where: { category: 'ticket_type', key: typeKey, active: 'YES' } }),
        models.catalog.findOne({ where: { category: 'ticket_priority', key: priorityKey, active: 'YES' } })
      ]);

      if (!type)     return res.status(400).json({ message: 'Tipo de ticket invÃ¡lido' });
      if (!priority) return res.status(400).json({ message: 'Prioridad de ticket invÃ¡lida' });

      const { ticket, recipients } = await db.transaction(async (transaction) => {
        const createdTicket = await models.tickets.create({
          userId,
          typeKey,
          priorityKey,
          statusKey: 'ABIERTO',
          subject,
          coordX,
          coordY,
          coordZ,
          description,
          evidence
        }, { transaction });

        // Primer mensaje de conversaciÃ³n: la descripciÃ³n inicial del usuario
        await models.tickets_messages.create({
          ticketId: createdTicket.id,
          userId,
          authorUsername: req.user.username,
          authorRole: 'USER',
          sourceScreen: 'TICKETS',
          seenByUser: true,
          seenByAdmin: false,
          message: description
        }, { transaction });

        const managers = await db.query(
          `SELECT DISTINCT up.userId
           FROM user_permissions up
           INNER JOIN Permissions p ON p.key = up.permission AND p.active = 1
           INNER JOIN Users u ON u.id = up.userId AND u.account = 'ACTIVE'
           WHERE up.permission = :permission
           AND EXISTS (
             SELECT 1 FROM user_permissions menu
             INNER JOIN Permissions mp ON mp.key = menu.permission AND mp.active = 1
             WHERE menu.userId = up.userId AND menu.permission = 'menu.reports'
           )`,
          { replacements: { permission: 'tickets.manage' }, type: QueryTypes.SELECT, transaction }
        );

        const userIds = managers.map(manager => manager.userId);
        const { recipients } = userIds.length ? await NotifyUsers(userIds, {
          key: 'TICKET_CREATED:' + createdTicket.id,
          type: 'TICKET',
          category: 'tickets',
          title: 'Nuevo reporte',
          message: createdTicket.subject,
          priority: 'NORMAL',
          entityType: 'TICKET',
          entityId: createdTicket.id,
          actionTarget: '/reports?ticket=' + createdTicket.id,
          icon: 'MessageSquareWarning',
        }, req, transaction) : { recipients: [] };

        return { ticket: createdTicket, recipients };
      });

      notifyTicketChanged(ticket);
      notifyInboxChanged(recipients);
      await req.logAction({
        accion: 'Ticket creado correctamente',
        apartado: 'Tickets',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `ticketId=${ticket.id}; typeKey=${typeKey}; priorityKey=${priorityKey}`,
        type: 'info'
      });

      return res.status(201).json({ ticket: { ...ticket.toJSON(), unreadCount: 0 } });
    } catch (error) {
      handleError(res, req, error, 'Error al crear ticket');
    }
  };

  // GET /user/tickets/:id/messages â€” mensajes de un ticket (solo el dueÃ±o)
  getMessages = async (req, res) => {
    try {
      const userId   = req.user.id;
      const ticketId = Number(req.params.id);

      if (!Number.isSafeInteger(ticketId) || ticketId < 1) return res.status(400).json({ message: 'ID invÃ¡lido' });

      const ticket = await models.tickets.findOne({
        where: { id: ticketId, userId }
      });

      if (!ticket) return res.status(404).json({ message: 'Ticket no encontrado' });

      const [markedRead] = await models.tickets_messages.update(
        { seenByUser: true },
        {
          where: {
            ticketId,
            seenByUser: false
          }
        }
      );

      if (markedRead) notifyTicketRead(userId);

      const messages = await models.tickets_messages.findAll({
        where: { ticketId },
        order: [['createdAt', 'ASC'], ['id', 'ASC']]
      });

      await req.logAction({
        accion: 'Mensajes de ticket consultados',
        apartado: 'Tickets',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `ticketId=${ticketId}; messages=${messages.length}`,
        type: 'info'
      });

      return res.status(200).json({ ticket, messages });
    } catch (error) {
      handleError(res, req, error, 'Error al obtener mensajes del ticket');
    }
  };

  // POST /user/tickets/:id/messages â€” agrega mensaje (solo si ABIERTO y es el dueÃ±o)
  addMessage = async (req, res) => {
    try {
      const userId   = req.user.id;
      const ticketId = Number(req.params.id);

      if (!Number.isSafeInteger(ticketId) || ticketId < 1) return res.status(400).json({ message: 'ID invÃ¡lido' });

      const message = normalizeText(req.body?.message);
      if (!message) return res.status(400).json({ message: 'El mensaje no puede estar vacÃ­o' });
      if (message.length > MAX_MESSAGE) return res.status(400).json({ message: `El mensaje no puede superar ${MAX_MESSAGE} caracteres` });

      const outcome = await db.transaction(async transaction => {
        const ticket = await models.tickets.findOne({ where: { id: ticketId, userId }, transaction, lock: true });
        if (!ticket) return { status: 404, message: 'Ticket no encontrado.' };
        if (ticket.statusKey !== 'ABIERTO') return { status: 409, message: 'El ticket debe estar abierto.' };
        const created = await models.tickets_messages.create({
          ticketId, userId, authorUsername: req.user.username, authorRole: 'USER',
          sourceScreen: 'TICKETS', seenByUser: true, seenByAdmin: false, message,
        }, { transaction });
        return { ticket, created };
      });
      if (!outcome.ticket) return res.status(outcome.status).json({ message: outcome.message });
      const { ticket, created } = outcome;

      notifyTicketChanged(ticket);
      await req.logAction({
        accion: 'Mensaje agregado a ticket',
        apartado: 'Tickets',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `ticketId=${ticketId}; messageId=${created.id}`,
        type: 'info'
      });

      return res.status(201).json({ message: created });
    } catch (error) {
      handleError(res, req, error, 'Error al enviar mensaje');
    }
  };
}

const ctrlTickets = new TicketsController();
export { ctrlTickets };

