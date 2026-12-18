import jwt from "jsonwebtoken";
import { db, models } from "../models/index.js";
import { Op } from "sequelize";

export const verifyToken = async (req, res, next) => {

  res.set?.('Cache-Control', 'private, no-store');
  const authHeader = req.headers["authorization"];
  if (typeof authHeader !== 'string' || !authHeader) {
    return res.status(401).json({ message: "JWT no autorizado" });
  }

  const [scheme, token, extra] = authHeader.split(" ");
  if (scheme !== "Bearer" || !token || extra !== undefined) {
    return res.status(401).json({ message: "Formato de autorización inválido" });
  }

  try {

    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (!Number.isSafeInteger(decoded?.userId) || decoded.userId < 1 || decoded.purpose) {
      return res.status(401).json({ message: 'Sesión inválida o fallida' });
    }
    const user = await models.Users.findByPk(decoded.userId);
    if (!user) {
      return res.status(401).json({ message: "Usuario no encontrado" });
    }

    const session = await models.Sessions.findOne({
      where: {
        jwt: token,
        userId: decoded.userId,
        revoked: false,
        expiresAt: {
          [Op.gt]: new Date()
        }
      }
    });

    if (!session) {
      req.logAction({
        accion: `Sesión inválida o revocada`,
        apartado: 'AuthMiddleware',
        userId: req.user?.id,
        username: req.user?.username,
        type: 'error'
      });
      return res.status(401).json({ message: "Sesión inválida o revocada" });
    }
    const permissions = await db.models.UserPermissions.findAll({
      attributes: ['permission'],
      where: { userId: user.id },
      include: [{
        model: models.Permissions,
        as: 'permissionRef',
        attributes: [],
        required: true,
        where: { active: true },
      }],
    });

    req.user = user;
    req.session = session;
    req.user.permissions = permissions.map(p => p.permission);

    next();

  } catch {
    req.logAction({
      accion: 'Error al verificar la sesión',
      apartado: 'AuthMiddleware',
      userId: req.user?.id,
      username: req.user?.username,
      type: 'error'
    });
    return res.status(401).json({ message: "Sesión inválida o fallida" });

  }

};
