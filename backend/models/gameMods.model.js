import { officialModDownload } from '../utils/officialModDownload.js';

export const gameModsPrefix = 'tdt-system/gameVersions/mods/';

export default (sequelize, DataTypes) => sequelize.define('GameMods', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  name: { type: DataTypes.STRING(150), allowNull: false, validate: { notEmpty: true } },
  description: { type: DataTypes.STRING(500), allowNull: true, validate: { len: [0, 500] } },
  file_name: {
    type: DataTypes.STRING(255),
    allowNull: false,
    validate: { is: /^[^\\/:*?"<>|\u0000-\u001f]+\.jar$/i },
  },
  source_url: {
    type: DataTypes.STRING(2048),
    allowNull: true,
    validate: {
      isOfficialDownload(value) {
        if (value == null) return;
        if (!officialModDownload(value)) throw new Error('La descarga externa debe provenir del CDN oficial de Modrinth.');
      },
    },
  },
  object_key: {
    type: DataTypes.STRING(255),
    allowNull: true,
    validate: {
      isModObjectKey(value) {
        if (value == null) return;
        const filename = value.startsWith(gameModsPrefix) ? value.slice(gameModsPrefix.length) : '';
        if (!/^[a-f0-9-]{36}\.jar$/i.test(filename)) {
          throw new Error('La clave de R2 debe apuntar a un JAR con UUID dentro del catálogo de mods.');
        }
      },
    },
  },
  forge_metadata: { type: DataTypes.JSON, allowNull: true },
  size_bytes: {
    type: DataTypes.BIGINT.UNSIGNED,
    allowNull: false,
    validate: { isInt: true, min: 1 },
  },
}, {
  tableName: 'game_mods',
  timestamps: true,
  paranoid: true,
  hooks: {
    beforeCreate(mod) {
      if (Boolean(mod.object_key) === Boolean(mod.source_url)) {
        throw new Error('Cada mod debe tener una sola fuente de descarga.');
      }
    },
  },
  indexes: [{ name: 'game_mods_object_key_unique', unique: true, fields: ['object_key'] }],
});
