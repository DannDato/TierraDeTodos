import bcrypt from "bcrypt";
import { Op } from 'sequelize';
import {models} from "../models/index.js";

export const verifyAccessCode = async (user, deviceHash, codigo, req, res) => {
    try {
        const accessCode = await models.AccessCodes.findOne({
            where: {
                user: user.id,
                device_hash: deviceHash,
                is_used: 'UNUSED',
                expires_at: { [Op.gt]: new Date() }
            }
        });

        const isCodeValid = accessCode ? await bcrypt.compare(codigo, accessCode.code) : false;

        if (!isCodeValid) {
            await req.logAction({
                accion: "Verificación de dispositivo fallida - código incorrecto o expirado",
                apartado: "VerifyAccess",
                userId: user.id,
                username: user.username
            });         
            await models.Attempts.create({
                user: user.id,
                action_type: 'VERIFY-DEVICE',
                status: 'FAILED',
                reason: 'Código incorrecto o expirado',
                ip_address: req.ip,
                user_agent: req.headers['user-agent']
            });
            return {type: "error", message: "Código incorrecto o expirado"};
        }
        const [consumed] = await models.AccessCodes.update(
            { is_used: 'USED', codigo: 0, verified_at: new Date(), ip_address: req.ip },
            { where: {
                id: accessCode.id,
                code: accessCode.code,
                is_used: 'UNUSED',
                expires_at: { [Op.gt]: new Date() }
            } }
        );
        if (consumed !== 1) return { type: "error", message: "Código incorrecto o expirado" };

        const [authorized] = await models.UserDevices.update(
            { authorized: 'AUTHORIZED' },
            { where: { user: user.id, device_hash: deviceHash, authorized: 'PENDING' } }
        );
        if (authorized !== 1) return { type: "error", message: "El dispositivo ya no está pendiente de autorización." };
        await req.logAction({
            accion: "Verificación de dispositivo exitosa",
            apartado: "VerifyAccess",
            userId: user.id,
            username: user.username
        });

        return {type: "success", message: "Dispositivo verificado correctamente"};
        
    } catch (error) {
        await req.logAction({
            accion: error.message,
            apartado: "VerifyAccess",
            type: 'error'
        });
        return {type: "error", message: "Error al verificar el código de acceso"};
    }

}
