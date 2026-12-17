import { createHash, randomBytes } from 'node:crypto';
import { Op } from 'sequelize';
import { models } from '../../models/index.js';
import { ctrlGoogleAuth } from './googleAuthController.js';

const provider = 'tdt-launcher';
const mode = 'login';
const lifetime = 60_000;
const isNonce = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value) &&
  Buffer.from(value, 'base64url').toString('base64url') === value;
const digest = (value, encoding) => createHash('sha256').update(value).digest(encoding);

async function authorize(req, res) {
  const { challenge } = req.body ?? {};
  if (!isNonce(challenge)) return res.status(400).json({ message: 'Solicitud del launcher inválida.' });

  const code = randomBytes(32).toString('base64url');
  await models.OAuthStates.destroy({ where: { provider, expiresAt: { [Op.lte]: new Date() } } });
  await models.OAuthStates.create({
    stateHash: digest(code, 'hex'),
    provider,
    mode,
    userId: req.user.id,
    result: JSON.stringify({ challenge: Buffer.from(challenge, 'base64url').toString('hex'), sessionId: req.session.id }),
    expiresAt: new Date(Date.now() + lifetime),
    used: false,
  });

  return res.set('Cache-Control', 'no-store').json({ code });
}

async function exchange(req, res) {
  res.set('Cache-Control', 'no-store');
  const { code, verifier } = req.body ?? {};
  if (!isNonce(code) || !isNonce(verifier)) return res.status(400).json({ message: 'Código de acceso inválido.' });

  const where = {
    stateHash: digest(code, 'hex'),
    provider,
    mode,
    used: false,
    expiresAt: { [Op.gt]: new Date() },
  };
  const record = await models.OAuthStates.findOne({ where });
  if (!record) return res.status(401).json({ message: 'El acceso web caducó o ya se utilizó.' });
  let authorization;
  try { authorization = JSON.parse(record.result); } catch { authorization = null; }
  if (!Number.isSafeInteger(authorization?.sessionId) || authorization.challenge !== digest(verifier, 'hex')) {
    return res.status(401).json({ message: 'La autorización web ya no está disponible.' });
  }
  const sourceSession = await models.Sessions.findOne({
    where: { id: authorization.sessionId, userId: record.userId, revoked: false, expiresAt: { [Op.gt]: new Date() } },
  });
  if (!sourceSession) return res.status(401).json({ message: 'La sesión web ya se cerró.' });

  const [consumed] = await models.OAuthStates.update({ used: true }, { where: { ...where, id: record.id, result: record.result, expiresAt: { [Op.gt]: new Date() } } });
  if (consumed !== 1) return res.status(401).json({ message: 'El acceso web ya se utilizó.' });

  const user = await models.Users.findByPk(record.userId);
  if (!user) return res.status(401).json({ message: 'La cuenta ya no está disponible.' });

  const device = await ctrlGoogleAuth.checkDevice({ user, req });
  if (device.type === 'pending') {
    return res.json({ type: 'new_device', usuario: user.email });
  }
  if (device.type !== 'authorized') return res.status(device.status).json(device.response);

  let token;
  try {
    token = await ctrlGoogleAuth.createTdtSession({ user, req, sourceSessionId: sourceSession.id });
  } catch (error) {
    if (error.status === 401) return res.status(401).json({ message: error.message });
    throw error;
  }
  return res.json({ token, user: { username: user.username } });
}

export const ctrlLauncherAuth = { authorize, exchange };
