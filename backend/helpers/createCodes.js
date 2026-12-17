import { randomInt } from 'node:crypto';
import bcrypt from "bcrypt";
import nodemailer from "nodemailer";
import {models} from "../models/index.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const sendAccessCodeEmail = async ({ user, code, req, apartado = "VerifyAccess" }) => {
    try {
        if (process.env.NODE_ENV === 'development' && process.env.SEND_MAIL !== 'true' && process.env.TDT_DEBUG_AUTH_CODES === 'true') {
            console.log("======================================");
            console.log(`Usuario: ${user.email}`);
            console.log(`Nuevo dispositivo detectado`);
            console.log(`Codigo de verificacion: ${code}`);
            console.log("Este codigo expira en 10 minutos");
            console.log("======================================");
        }

        if(process.env.SEND_MAIL === 'true'){
            const templatePath = path.join(__dirname, '../emails/nuevo-dispositivo.html');
            const htmlContent = fs.readFileSync(templatePath, 'utf-8').replace('{{CODE}}', code);
            let transporter = nodemailer.createTransport({
                service: 'gmail',
                auth: {
                    type: 'login',
                    user: process.env.DANNBOT_MAIL_USER,
                    pass: process.env.DANNBOT_MAIL_PASS
                }
            });
            const mailOptions = {
                from: "Tierra de Todos <" + process.env.DANNBOT_MAIL_USER + ">",
                to: user.email,
                subject: 'Nuevo dispositivo detectado - Código de verificación',
                text: `Tu código de verificación es: ${code}`,
                html: htmlContent

            };
            if(await transporter.sendMail(mailOptions)){
                await req.logAction({
                    accion: "Código de verificación enviado por email",
                    apartado,
                    userId: user.id,
                    username: user.username,
                    type:"info"
                });
                return true;
            }

            await req.logAction({
                accion: "Error al enviar el email con el código de verificación",
                apartado,
                userId: user.id,
                username: user.username,
                type:"error"
            });
            return false;
        }

        return true;
    } catch (error) {
        await req.logAction({
            accion: error.message,
            apartado,
            userId: user?.id,
            username: user?.username,
            type: 'error'
        });
        return false;
    }
};


export async function generateAccessCode() {
    const code = String(randomInt(100000, 1000000));
    return { code, hash: await bcrypt.hash(code, 10) };
}

export const createAccessCode = async (user, deviceHash, req, res, transaction = null) => {
    try {
        const { code, hash: codeCrypted } = await generateAccessCode();
        const expiration = new Date();
        expiration.setMinutes(expiration.getMinutes() + 10); // expira en 10 minutos

        const checkExistingCodes = await models.AccessCodes.findOne({
            where: {
                user: user.id,
                device_hash: deviceHash,
                // expires_at: { [Op.gt]: new Date() }
            },
            transaction
        });
        if (checkExistingCodes) {await checkExistingCodes.destroy({ transaction });}

        await models.AccessCodes.create({
            codigo: 0, // Columna heredada obligatoria. El código real solo se guarda como hash.
            user: user.id,
            device_hash: deviceHash,
            code: codeCrypted,
            ip_address: req.ip,
            expires_at: expiration
        }, { transaction });
        const emailSent = await sendAccessCodeEmail({ user, code, req, apartado: 'VerifyAccess' });
        if (!emailSent) {return false;}

        await req.logAction({
            accion: "Login desde dispositivo nuevo",
            apartado: "Login",
            userId: user.id,
            username: user.username
        });

        return true;
    } catch (error) {
        if (transaction) throw error;
        await req.logAction({
            accion: error.message,
            apartado: "Register",
            type: 'error'
        });
        return false;
    }

}
