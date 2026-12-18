import { normalizeSocialLinks, validSystemValue } from '../../../utils/systemSettingValue.js';
import { isSuperAdmin } from '../../../helpers/adminPermissionScope.js';
import { models } from '../../../models/index.js';

const ALLOWED_TYPES = new Set(['json', 'string', 'number', 'boolean', 'array']);

const normalizeKey = (value) => String(value || '').trim().toLowerCase();

class SystemAdminController {
  getSettings = async (req, res) => {
    try {
      const settings = await models.system.findAll({
        order: [['category', 'ASC'], ['key', 'ASC']]
      });

      await req.logAction({
        accion: 'Configuraciones administrativas consultadas',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `settings=${settings.length}`,
        type: 'info'
      });

      return res.status(200).json({ settings });
    } catch (error) {
      return req.logAction({
        accion: 'Error al cargar configuraciones administrativas',
        apartado: 'Gestion',
        valor: error.message,
        type: 'error'
      }).finally(() => res.status(500).json({ message: 'Error interno del servidor' }));
    }
  };

  getLinks = async (req, res) => {
    try {
      const row = await models.system.findOne({ where: { key: 'links.social' } });
      const fallback = normalizeSocialLinks({}, false);
      const links = normalizeSocialLinks(row?.value || fallback, false);

      await req.logAction({
        accion: 'Links administrativos consultados',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        type: 'info'
      });

      return res.status(200).json({
        key: row?.key || 'links.social',
        links,
      });
    } catch (error) {
      return req.logAction({
        accion: 'Error al cargar links administrativos',
        apartado: 'Gestion',
        valor: error.message,
        type: 'error'
      }).finally(() => res.status(500).json({ message: 'Error interno del servidor' }));
    }
  };

  updateLinks = async (req, res) => {
    try {
      const payload = req.body?.links;
      const links = normalizeSocialLinks(payload);
      if (!links) return res.status(400).json({ message: 'Los enlaces deben ser URL HTTP o HTTPS válidas.' });

      const [row] = await models.system.findOrCreate({
        where: { key: 'links.social' },
        defaults: {
          key: 'links.social',
          name: 'Links Sociales',
          description: 'Enlaces globales de redes y canales oficiales.',
          category: 'links',
          valueType: 'json',
          value: links,
          visibility: 'public',
          editable: true,
          active: true,
        }
      });

      if (row.editable === false) return res.status(403).json({ message: 'Esta configuración está protegida.' });
      row.value = links;
      row.visibility = 'public';
      row.valueType = 'json';
      row.active = true;
      await row.save();

      await req.logAction({
        accion: 'Links del sistema actualizados',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        type: 'info'
      });

      return res.status(200).json({
        message: 'Links del sistema actualizados correctamente.',
        links,
      });
    } catch (error) {
      return req.logAction({
        accion: 'Error al actualizar links del sistema',
        apartado: 'Gestion',
        valor: error.message,
        type: 'error'
      }).finally(() => res.status(500).json({ message: 'Error interno del servidor' }));
    }
  };

  upsertSetting = async (req, res) => {
    try {
      const key = normalizeKey(req.params.key);
      if (!key || key.length > 120 || ['__proto__', 'constructor', 'prototype'].includes(key) || !/^[a-z0-9._-]+$/.test(key)) {
        return res.status(400).json({ message: 'Clave de configuracion invalida.' });
      }

      const current = await models.system.findOne({ where: { key } });
      if (current?.editable === false) return res.status(403).json({ message: 'Esta configuración está protegida.' });
      const body = req.body ?? {};
      const name = String(body.name ?? current?.name ?? key).trim();
      const description = String(body.description ?? current?.description ?? '').trim();
      const category = String(body.category ?? current?.category ?? 'general').trim().toLowerCase();
      const valueType = String(body.valueType ?? current?.valueType ?? 'json').trim().toLowerCase();
      const visibility = String(body.visibility ?? current?.visibility ?? 'private').trim().toLowerCase();
      const editable = body.editable ?? current?.editable ?? true;
      const active = body.active ?? current?.active ?? true;
      const value = body.value;
      if (!name || name.length > 120 || description.length > 255 || !category || category.length > 60 ||
          !ALLOWED_TYPES.has(valueType) || !['public', 'private'].includes(visibility) ||
          typeof editable !== 'boolean' || typeof active !== 'boolean' || !validSystemValue(key, valueType, value)) {
        return res.status(400).json({ message: 'La configuración contiene valores inválidos.' });
      }
      if ((key === 'features.auth' && visibility !== 'private') ||
          (current?.visibility === 'private' && visibility === 'public' && !isSuperAdmin(req.user))) {
        return res.status(403).json({ message: 'No tienes permiso para cambiar la visibilidad de esta configuración.' });
      }
      const storedValue = key === 'links.social' ? normalizeSocialLinks(value) : value;
      const [row, created] = await models.system.findOrCreate({
        where: { key },
        defaults: {
          key,
          name,
          description,
          category,
          valueType,
          value: storedValue,
          visibility,
          editable,
          active,
        }
      });

      if (!created && row.editable === false) return res.status(403).json({ message: 'Esta configuración está protegida.' });
      if (!created && row.visibility === 'private' && visibility === 'public' && !isSuperAdmin(req.user)) {
        return res.status(403).json({ message: 'No puedes hacer pública esta configuración.' });
      }
      row.name = name;
      row.description = description || null;
      row.category = category || 'general';
      row.valueType = valueType;
      row.value = storedValue;
      row.visibility = visibility;
      row.editable = editable;
      row.active = active;
      await row.save();

      await req.logAction({
        accion: 'Configuracion administrativa guardada',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `key=${key}; valueType=${valueType}; visibility=${visibility}`,
        type: 'info'
      });

      return res.status(200).json({
        message: 'Configuracion guardada correctamente.',
        setting: row,
      });
    } catch (error) {
      return req.logAction({
        accion: 'Error al guardar configuracion administrativa',
        apartado: 'Gestion',
        valor: error.message,
        type: 'error'
      }).finally(() => res.status(500).json({ message: 'Error interno del servidor' }));
    }
  };
}

const ctrlSystemAdmin = new SystemAdminController();
export { ctrlSystemAdmin };

