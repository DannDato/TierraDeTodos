export default (sequelize, DataTypes) => sequelize.define('GamePublications', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  version: { type: DataTypes.STRING(32), allowNull: false, unique: true },
  profiles: { type: DataTypes.JSON, allowNull: false },
  common_mods: { type: DataTypes.JSON, allowNull: false },
  season: { type: DataTypes.JSON, allowNull: true },
  settings: { type: DataTypes.JSON, allowNull: true },
}, {
  tableName: 'game_publications',
  timestamps: true,
  updatedAt: false,
  indexes: [{ name: 'game_publications_latest_idx', fields: ['createdAt', 'id'] }],
});
