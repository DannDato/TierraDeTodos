import { Op } from 'sequelize';
import { models } from '../models/index.js';
import generateDeviceHash from '../utils/generateDeviceHash.js';

export async function revokeDeviceSessions(userId, device, transaction) {
  const sessions = await models.Sessions.findAll({
    where: { userId, device: device.user_agent, revoked: false }, attributes: ['id', 'ip', 'device'], transaction,
  });
  const ids = sessions
    .filter(session => generateDeviceHash({ ip: session.ip, headers: { 'user-agent': session.device } }) === device.device_hash)
    .map(session => session.id);
  if (!ids.length) return [];
  await models.Sessions.update({ revoked: true }, { where: { userId, id: { [Op.in]: ids }, revoked: false }, transaction });
  return ids;
}
