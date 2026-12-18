import { createHash, randomBytes } from 'node:crypto';
import { Op } from 'sequelize';
import bcrypt from 'bcrypt';
import { db, models } from '../../models/index.js';
import { notifyRevokedSessions } from '../../helpers/launcherSessions.js';
import { sendPasswordRecoveryEmail } from '../../helpers/emailTemplates.js';

const tokenType = 'password_recovery';
const lifetime = 30 * 60_000;
const cooldown = 60_000;
const requestWindow = 15 * 60_000;
const requestsByIp = new Map();
const acceptedMessage = 'Si el correo está registrado, recibirás un enlace de recuperación.';
const invalidToken = 'El enlace es inválido, expiró o ya se utilizó.';

function allowRequest(ip, now) {
  if (requestsByIp.size >= 10_000) {
    for (const [key, entry] of requestsByIp) if (entry.until <= now) requestsByIp.delete(key);
    if (requestsByIp.size >= 10_000 && !requestsByIp.has(ip)) return false;
  }
  let entry = requestsByIp.get(ip);
  if (!entry || entry.until <= now) {
    entry = { until: now + requestWindow, count: 0 };
    requestsByIp.set(ip, entry);
  }
  if (entry.count >= 10) return false;
  entry.count++;
  return true;
}

const digest = token => createHash('sha256').update(token).digest('hex');
const tokenFilter = token => ({
  token: token.includes('.') ? token : digest(token), type: tokenType, used: false, expiresAt: { [Op.gt]: new Date() },
});

class PasswordRecoveryController {
  static async requestPasswordRecovery(req, res) {
    res.set('Cache-Control', 'no-store');
    const input = req.body?.email;
    const email = typeof input === 'string' ? input.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(400).json({ message: 'Ingresa un correo válido.' });
    }
    if (!allowRequest(req.ip || 'unknown', Date.now())) {
      return res.status(429).json({ message: 'Demasiadas solicitudes. Intenta más tarde.' });
    }

    try {
      const issuance = await db.transaction(async transaction => {
        const user = await models.Users.findOne({ where: { email }, transaction, lock: true });
        if (!user) return null;
        const now = Date.now();
        const count = await models.UserTokens.count({
          where: { userId: user.id, type: tokenType, createdAt: { [Op.gt]: new Date(now - lifetime) } }, transaction,
        });
        const recent = await models.UserTokens.findOne({
          where: { userId: user.id, type: tokenType, createdAt: { [Op.gt]: new Date(now - cooldown) } }, transaction,
        });
        if (recent || count >= 3) return null;

        const token = randomBytes(32).toString('base64url');
        const issued = await models.UserTokens.create({
          userId: user.id, token: digest(token), type: tokenType, used: false, expiresAt: new Date(now + lifetime),
        }, { transaction });
        return { user, token, issued };
      });

      if (issuance) {
        const { user, token, issued } = issuance;
        void sendPasswordRecoveryEmail({ user, token, req }).then(async sent => {
          if (!sent) await issued.update({ used: true });
        }).catch(error => console.warn('No se pudo procesar el correo de recuperación:', error.message));
      }
      return res.status(200).json({ message: acceptedMessage });
    } catch (error) {
      console.error('Error al iniciar recuperación de contraseña:', error.name);
      return res.status(500).json({ message: 'No se pudo procesar la solicitud. Intenta más tarde.' });
    }
  }

  static async resetPassword(req, res) {
    res.set('Cache-Control', 'no-store');
    const { token, password, check } = req.body ?? {};
    if (typeof token !== 'string' || token.length > 512 || !/^(?:[\w-]{43}|[\w-]+\.[\w-]+\.[\w-]+)$/.test(token)) return res.status(400).json({ message: invalidToken });
    if (check !== true && (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72)) {
      return res.status(400).json({ message: 'La contraseña debe tener al menos 8 caracteres y ocupar hasta 72 bytes.' });
    }

    try {
      const existing = await models.UserTokens.findOne({ where: tokenFilter(token), attributes: ['userId'] });
      if (!existing) return res.status(400).json({ message: invalidToken });
      if (check === true) return res.json({ message: 'Enlace válido.' });

      const result = await db.transaction(async transaction => {
        const user = await models.Users.findByPk(existing.userId, { transaction, lock: true });
        const pending = await models.UserTokens.findOne({ where: { ...tokenFilter(token), userId: existing.userId }, transaction, lock: true });
        if (!user || !pending) return invalidToken;

        const previous = await models.UserPasswords.findAll({ where: { userId: user.id }, order: [['changedAt', 'DESC']], limit: 10, transaction });
        for (const hash of [user.password, ...previous.map(row => row.password)].filter(Boolean)) {
          if (await bcrypt.compare(password, hash)) return 'Elige una contraseña que no hayas usado antes.';
        }
        if (user.password) await models.UserPasswords.create({ userId: user.id, password: user.password, changedAt: new Date() }, { transaction });
        await user.update({ password: await bcrypt.hash(password, 10) }, { transaction });
        await models.UserTokens.update({ used: true }, { where: { userId: user.id, type: tokenType, used: false }, transaction });
        await models.AccessCodes.update({ is_used: 'USED' }, { where: { user: user.id, is_used: 'UNUSED' }, transaction });
        await models.OAuthStates.update({ used: true }, { where: { userId: user.id, provider: 'tdt-launcher', used: false }, transaction });
        await models.Sessions.update({ revoked: true }, { where: { userId: user.id, revoked: false }, transaction });
        return null;
      });
      if (result) return res.status(400).json({ message: result });
      notifyRevokedSessions(existing.userId);
      try {
        await req.logAction?.({ accion: 'Contraseña restablecida', apartado: 'PasswordRecovery', userId: existing.userId, type: 'info' });
      } catch { /* la contraseña ya quedó restablecida */ }
      return res.json({ message: 'Contraseña actualizada. Se cerraron todas las sesiones.' });
    } catch (error) {
      console.error('Error al restablecer contraseña:', error.name);
      return res.status(500).json({ message: 'No se pudo actualizar la contraseña. Intenta más tarde.' });
    }
  }
}

export default PasswordRecoveryController;
