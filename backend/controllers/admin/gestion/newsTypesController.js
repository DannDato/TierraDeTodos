import { UniqueConstraintError } from 'sequelize';
import { db, models } from '../../../models/index.js';
import handleError from '../../../handlers/handleError.js';

const normalizeText = (value) => typeof value === 'string' ? value.trim() : '';
const validColor = value => /^#[0-9a-f]{6}$/i.test(value);
const invalidFields = 'Usa un nombre de hasta 100 caracteres, una descripción de hasta 255 y un color hexadecimal válido.';

class NewsTypesController {
  getAll = async (req, res) => {
    try {
      const types = await models.catalog.findAll({
        where: { category: 'news_type' },
        order: [['sortOrder', 'ASC'], ['name', 'ASC']]
      });

      await req.logAction({
        accion: 'Tipos de noticias de gestion consultados',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `types=${types.length}`,
        type: 'info'
      });

      return res.status(200).json({ types });
    } catch (error) {
      return handleError(res, req, error, 'Error al cargar tipos de noticias');
    }
  };

  create = async (req, res) => {
    try {
      const name = normalizeText(req.body?.name).toUpperCase();
      const description = normalizeText(req.body?.description) || null;
      const color = normalizeText(req.body?.color) || '#f59e0b';

      if (!name || name.length > 100 || (description?.length ?? 0) > 255 || !validColor(color)) {
        return res.status(400).json({ message: invalidFields });
      }

      const exists = await models.catalog.findOne({ where: { category: 'news_type', key: name } });
      if (exists) {
        return res.status(409).json({ message: 'Ya existe un tipo con ese nombre.' });
      }

      const created = await models.catalog.create({ category: 'news_type', key: name, name, detail: description, color });
      await req.logAction({
        accion: 'Tipo de noticia creado correctamente',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `typeId=${created.id}; name=${name}`,
        type: 'info'
      });
      return res.status(201).json({ type: created });
    } catch (error) {
      if (error instanceof UniqueConstraintError) return res.status(409).json({ message: 'Ya existe un tipo con ese nombre.' });
      return handleError(res, req, error, 'Error al crear tipo de noticia');
    }
  };

  update = async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!id) return res.status(400).json({ message: 'ID inválido' });

      const current = await models.catalog.findOne({ where: { id, category: 'news_type' } });
      if (!current) return res.status(404).json({ message: 'Tipo no encontrado' });

      const name = normalizeText(req.body?.name ?? current.name).toUpperCase();
      const description = normalizeText(req.body?.description ?? current.detail) || null;
      const color = normalizeText(req.body?.color ?? current.color) || '#f59e0b';

      if (!name || name.length > 100 || (description?.length ?? 0) > 255 || !validColor(color)) {
        return res.status(400).json({ message: invalidFields });
      }

      const duplicate = await models.catalog.findOne({ where: { category: 'news_type', name } });
      if (duplicate && duplicate.id !== current.id) {
        return res.status(409).json({ message: 'Ya existe un tipo con ese nombre.' });
      }

      current.name = name;
      current.detail = description;
      current.color = color;
      await current.save();

      await req.logAction({
        accion: 'Tipo de noticia actualizado correctamente',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `typeId=${current.id}; name=${name}`,
        type: 'info'
      });

      return res.status(200).json({ type: current });
    } catch (error) {
      return handleError(res, req, error, 'Error al actualizar tipo de noticia');
    }
  };

  remove = async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!id) return res.status(400).json({ message: 'ID inválido' });

      const result = await db.transaction(async transaction => {
        const current = await models.catalog.findOne({ where: { id, category: 'news_type' }, transaction, lock: true });
        if (!current) return 404;
        if (current.immutable || await models.news.findOne({ where: { type: current.key }, transaction })) return 409;
        await current.destroy({ transaction });
        return 200;
      });
      if (result === 404) return res.status(404).json({ message: 'Tipo no encontrado.' });
      if (result === 409) return res.status(409).json({ message: 'No se puede eliminar un tipo del sistema o en uso.' });
      await req.logAction({
        accion: 'Tipo de noticia eliminado correctamente',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `typeId=${current.id}; name=${current.name}`,
        type: 'info'
      });
      return res.status(200).json({ message: 'Tipo eliminado correctamente' });
    } catch (error) {
      return handleError(res, req, error, 'Error al eliminar tipo de noticia');
    }
  };
}

const ctrlNewsTypes = new NewsTypesController();
export { ctrlNewsTypes };

