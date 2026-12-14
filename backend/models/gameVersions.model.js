export const gameProfiles = ['calidad', 'equilibrado', 'rendimiento'];
export const graphicsVariants = { amd: 'calidad_amd', nvidia: 'calidad_nvidia' };
export const gameVisualProfiles = [...gameProfiles, ...Object.values(graphicsVariants)];

function validateSize(value) {
  const size = Number(value);
  if (!Number.isSafeInteger(size) || size < 1) throw new Error('El tamaño debe ser un entero positivo en bytes.');
}

function validateHttps(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error('La descarga del juego requiere una URL HTTPS sin credenciales ni fragmento.');
  }
}

function validateModpackKey(value) {
  const parts = value.split('/');
  if (parts.some(part => !part || part === '.' || part === '..') ||
      /[\\\u0000-\u001f\u007f]/.test(value) || !/\.zip$/i.test(value)) {
    throw new Error('El modpack requiere la clave relativa de un archivo ZIP en R2.');
  }
}

export default (sequelize, DataTypes) => sequelize.define('GameVersions', {
  id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
  manifest_id: { type: DataTypes.UUID, allowNull: false, defaultValue: DataTypes.UUIDV4 },
  profile: { type: DataTypes.ENUM(...gameVisualProfiles), allowNull: false },
  version: {
    type: DataTypes.STRING(32),
    allowNull: false,
    validate: { is: /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/ },
  },
  game_version: { type: DataTypes.STRING(32), allowNull: false, validate: { notEmpty: true } },
  game_url: { type: DataTypes.STRING(2048), allowNull: false, validate: { validateHttps } },
  game_size_bytes: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false, validate: { validateSize } },
  modpack_object_key: { type: DataTypes.STRING(1024), allowNull: false, validate: { validateModpackKey } },
  modpack_size_bytes: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false, validate: { validateSize } },
  loader: { type: DataTypes.STRING(24), allowNull: true, validate: { notEmpty: true } },
  loader_version: { type: DataTypes.STRING(48), allowNull: true, validate: { notEmpty: true } },
  java_major: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false, validate: { isInt: true, min: 1 } },
  background_object_key: { type: DataTypes.STRING(1024), allowNull: true },
  server_address: { type: DataTypes.STRING(255), allowNull: true },
  published: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  published_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: 'game_versions',
  timestamps: true,
  validate: {
    loaderRequiresVersion() {
      if (Boolean(this.loader) !== Boolean(this.loader_version)) {
        throw new Error('Indica el cargador de mods y su versión juntos.');
      }
    },
  },
  indexes: [
    { name: 'game_versions_manifest_id_unique', unique: true, fields: ['manifest_id'] },
    { name: 'game_versions_profile_version_unique', unique: true, fields: ['profile', 'version'] },
    { name: 'game_versions_publication_idx', fields: ['profile', 'published_at', 'id'] },
  ],
});
