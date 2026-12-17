import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Op } from 'sequelize';
import { db, models } from '../models/index.js';

export const issueSessionToken = userId => jwt.sign({ userId }, process.env.JWT_SECRET, {
  expiresIn: '1d', jwtid: randomUUID(),
});

export const CreateSession = async ({ token, userId, expectedPassword, sourceSessionId, req }) => {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  if (decoded.userId !== userId) throw new Error('Token inválido para el usuario actual');
  const device = req.headers['user-agent'] || 'unknown-device';

  return db.transaction(async transaction => {
    const user = await models.Users.findByPk(userId, { attributes: ['id', 'password'], transaction, lock: true });
    if (!user || user.password !== expectedPassword) throw Object.assign(new Error('La cuenta cambió durante el inicio de sesión.'), { status: 401 });
    if (sourceSessionId) {
      const source = await models.Sessions.findOne({
        where: { id: sourceSessionId, userId, revoked: false, expiresAt: { [Op.gt]: new Date() } }, transaction, lock: true,
      });
      if (!source) throw Object.assign(new Error('La sesión web ya se cerró.'), { status: 401 });
    }
    const where = { userId, device, ip: req.ip, revoked: false };
    const previous = await models.Sessions.findAll({ where, attributes: ['id'], transaction });
    if (previous.length) {
      await models.Sessions.update({ revoked: true }, { where: { ...where, id: previous.map(row => row.id) }, transaction });
    }
    return models.Sessions.create({
      userId, jwt: token, ip: req.ip, device, expiresAt: new Date(decoded.exp * 1000), revoked: false,
    }, { transaction });
  });
};
