import { createHash } from 'node:crypto';
import { UniqueConstraintError } from 'sequelize';
import { db, models } from '../../models/index.js';

function offlineProfile(username) {
  const name = String(username ?? '').replace(/[^a-z0-9_]/gi, '').slice(0, 16) || 'TDTPlayer';
  const bytes = createHash('md5').update('OfflinePlayer:' + name).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x30;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  const uuid = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  return { name, uuid };
}

const collisionMessage = 'El nombre de Minecraft resultante ya está asociado a otra cuenta de TDT. Cambia tu nombre de usuario en la app web o contacta a soporte.';

export async function assignGameIdentity(req, res, next) {
  try {
    const result = await db.transaction(async transaction => {
      // Serialize assignments for the same account, including concurrent launches.
      const user = await models.Users.findByPk(req.user.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (user?.account !== 'ACTIVE') {
        return { status: 403, body: { message: 'Tu cuenta debe estar activa para iniciar Minecraft.' } };
      }
      const session = await models.Sessions.findByPk(req.session.id, { transaction });
      if (!session || Number(session.userId) !== Number(user.id) || session.revoked || session.expiresAt <= new Date()) {
        return { status: 401, body: { message: 'Sesión inválida o revocada.' } };
      }

      const profile = offlineProfile(user.username);
      const existing = await models.UserGameUuids.findOne({ where: { uuid: profile.uuid }, transaction });
      if (existing && existing.userId !== user.id) {
        return { status: 409, body: { message: collisionMessage } };
      }
      if (!existing?.active) {
        const assignedAt = new Date();
        await models.UserGameUuids.update({ active: false, deactivatedAt: assignedAt }, {
          where: { userId: user.id, active: true }, transaction,
        });
        if (existing) {
          await existing.update({ active: true, assignedAt, deactivatedAt: null }, { transaction });
        } else {
          await models.UserGameUuids.create({
            userId: user.id, uuid: profile.uuid, playerName: profile.name, source: 'TDT_OFFLINE', assignedAt,
          }, { transaction });
        }
      }
      return { status: 200, body: profile };
    });
    return res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
  } catch (error) {
    if (error instanceof UniqueConstraintError) return res.status(409).json({ message: collisionMessage });
    return next(error);
  }
}
