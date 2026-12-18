import { normalizeSocialLinks, validSystemValue } from '../../utils/systemSettingValue.js';
import os from 'os';
import { Op, QueryTypes } from 'sequelize';
import { db, models } from '../../models/index.js';
import handleError from '../../handlers/handleError.js';

class SystemController {
	getPublicStreamers = async (req, res) => {
		try {
			const rows = await db.query(`
				SELECT
					u.id,
					u.username,
					u.displayName,
					u.role,
					sp.platform,
					sp.username AS channelUsername,
					COALESCE(NULLIF(sp.link, ''), CASE
						WHEN UPPER(u.role) IN ('SUPER-ADMIN', 'ADMIN', 'MOD', 'MODERATOR') THEN NULLIF(ui.value, '')
						ELSE NULL
					END) AS link,
					sp.image AS streamerImage,
					upi.img AS profileImage,
					c.id AS communityId,
					c.name AS communityName,
					c.logo_url AS communityLogo
				FROM Users u
				LEFT JOIN streamer sp ON sp.userID = u.id
				LEFT JOIN community c ON c.lider = u.id
				LEFT JOIN information_fields inf ON inf.key = 'website' AND inf.enabled = 1
				LEFT JOIN user_information ui ON ui.userId = u.id AND ui.fieldId = inf.id
				LEFT JOIN user_profile_images upi ON upi.userId = u.id
				WHERE u.account = 'ACTIVE'
				  AND UPPER(u.role) IN ('SUPER-ADMIN', 'ADMIN', 'MOD', 'MODERATOR', 'STREAMER')
				  AND (UPPER(u.role) <> 'STREAMER' OR c.id IS NOT NULL)
				ORDER BY
					CASE WHEN LOWER(u.username) = 'danndato' THEN 0
						 WHEN UPPER(u.role) IN ('SUPER-ADMIN', 'ADMIN') THEN 1
						 WHEN UPPER(u.role) IN ('MOD', 'MODERATOR') THEN 2
						 ELSE 3 END,
					LOWER(COALESCE(u.displayName, u.username)) ASC,
					u.id ASC
			`, { type: QueryTypes.SELECT });

			const participants = rows.reduce((result, row) => {
				if (result.some((item) => item.id === row.id)) return result;
				const role = String(row.role || '').toUpperCase();
				const category = row.username?.toLowerCase() === 'danndato'
					? 'DANNDATO'
					: ['SUPER-ADMIN', 'ADMIN'].includes(role) ? 'ADMINS'
						: ['MOD', 'MODERATOR'].includes(role) ? 'MOD' : 'STREAMER';
				result.push({
					id: row.id,
					username: row.username,
					displayName: row.displayName || row.username,
					role: row.role,
					category,
					platform: row.platform || null,
					channelUsername: row.channelUsername || row.username,
					link: row.link || null,
					image: row.streamerImage || row.profileImage || row.communityLogo || null,
					community: row.communityId ? { id: row.communityId, name: row.communityName } : null,
				});
				return result;
			}, []);

			return res.status(200).json({ participants });
		} catch (error) {
			return handleError(res, req, error, 'Error al obtener participantes públicos');
		}
	};

	getPublicSettings = async (req, res) => {
		try {
			const input = req.query?.keys;
			if (input !== undefined && (typeof input !== 'string' || input.length > 1024 || !/^[a-zA-Z0-9._,\s-]+$/.test(input) || !input.trim())) {
				return res.status(400).json({ message: 'Claves de configuración inválidas.' });
			}
			const queryKeys = String(input || '')
				.split(',')
				.map((key) => key.trim().toLowerCase())
				.filter((key) => key.length > 0 && /^[a-z0-9._-]+$/.test(key));

			const where = {
				active: true,
				visibility: 'public',
				key: { [Op.ne]: 'features.auth' }
			};

			if (input !== undefined) {
				where.key = { [Op.in]: queryKeys.filter(key => key !== 'features.auth') };
			}

			const settings = await models.system.findAll({
				where,
				attributes: ['key', 'name', 'category', 'valueType', 'value'],
				order: [['category', 'ASC'], ['key', 'ASC']]
			});

			const config = settings.reduce((acc, item) => {
				let value = item.value;
				if (['json', 'array'].includes(item.valueType) && typeof value === 'string') {
					try { value = JSON.parse(value); } catch { /* conserva el valor original */ }
				}
				acc[item.key] = item.key === 'links.social' ? normalizeSocialLinks(value, false) : value;
				return acc;
			}, Object.create(null));

			const normalizedSettings = settings.map((item) => ({
				...item.toJSON(),
				value: config[item.key],
			}));

			await req.logAction({
				accion: 'Configuracion publica consultada',
				apartado: 'System',
				userId: req.user?.id,
				username: req.user?.username,
				valor: `keys=${queryKeys.length || settings.length}`,
				type: 'info'
			});

			return res.status(200).json({ settings: normalizedSettings, config });
		} catch (_error) {
			return res.status(500).json({ message: 'Error interno del servidor' });
		}
	};

	getSettings = async (req, res) => {
		try {
			const settings = await models.system.findAll({
				order: [['category', 'ASC'], ['key', 'ASC']]
			});

			await req.logAction({
				accion: 'Configuracion del sistema consultada',
				apartado: 'System',
				userId: req.user?.id,
				username: req.user?.username,
				valor: `settings=${settings.length}`,
				type: 'info'
			});

			return res.status(200).json({ settings });
		} catch (error) {
			handleError(res, req, error, 'Error al cargar configuraciones del sistema');
		}
	};

	updateSettings = async (req, res) => {
		try {
			const updates = Array.isArray(req.body?.settings) ? req.body.settings : [];
			if (updates.length === 0) {
				return res.status(400).json({ message: 'No se recibieron configuraciones para actualizar.' });
			}

			const normalizedUpdates = new Map();
			for (const setting of updates) {
				const key = typeof setting?.key === 'string' ? setting.key.trim().toLowerCase() : '';
				if (!key || key.length > 120 || !/^[a-z0-9._-]+$/.test(key) ||
					('active' in setting && typeof setting.active !== 'boolean')) {
					return res.status(400).json({ message: 'Configuración inválida.' });
				}
				normalizedUpdates.set(key, setting);
			}
			const outcome = await db.transaction(async transaction => {
				const rows = await models.system.findAll({
					where: { key: { [Op.in]: [...normalizedUpdates.keys()] } }, transaction, lock: true,
				});
				if (rows.length !== normalizedUpdates.size || rows.some(row => !row.editable)) return 403;
				for (const row of rows) {
					const update = normalizedUpdates.get(row.key.toLowerCase());
					if ('value' in update && !validSystemValue(row.key, row.valueType, update.value)) return 400;
				}
				for (const row of rows) {
					const update = normalizedUpdates.get(row.key.toLowerCase());
					if ('value' in update) row.value = row.key === 'links.social' ? normalizeSocialLinks(update.value) : update.value;
					if ('active' in update) row.active = update.active;
					await row.save({ transaction });
				}
				return 200;
			});
			if (outcome === 403) return res.status(403).json({ message: 'Hay configuraciones protegidas o inexistentes.' });
			if (outcome === 400) return res.status(400).json({ message: 'Los valores de configuración son inválidos.' });

			await req.logAction({
				accion: 'Configuracion del sistema actualizada',
				apartado: 'System',
				userId: req.user?.id,
				username: req.user?.username,
				valor: `updates=${updates.length}`,
				type: 'info'
			});

			return res.status(200).json({ message: 'Configuraciones actualizadas correctamente.' });
		} catch (error) {
			handleError(res, req, error, 'Error al actualizar configuraciones del sistema');
		}
	};

	getHealth = async (req, res) => {
		try {
			await req.logAction({
				accion: 'Healthcheck consultado',
				apartado: 'System',
				userId: req.user?.id,
				username: req.user?.username,
				type: 'info'
			});
			return res.status(200).json({
				status: 'ok',
				service: 'system',
				timestamp: new Date().toISOString(),
				host: os.hostname(),
				uptime: process.uptime()
			});
		} catch (error) {
			handleError(res, req, error, 'Error al obtener health del sistema');
		}
	};

}

const ctrlSystem = new SystemController();
export { ctrlSystem };

