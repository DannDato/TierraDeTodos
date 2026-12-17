export default (sequelize, DataTypes) => sequelize.define('UserGameUuids', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  userId: { type: DataTypes.INTEGER, allowNull: false },
  uuid: { type: DataTypes.UUID, allowNull: false },
  playerName: { type: DataTypes.STRING(16), allowNull: false },
  source: { type: DataTypes.STRING(24), allowNull: false },
  active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  assignedAt: { type: DataTypes.DATE, allowNull: false },
  deactivatedAt: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: 'user_game_uuids',
  timestamps: true,
  indexes: [
    { name: 'user_game_uuids_uuid_unique', unique: true, fields: ['uuid'] },
    { name: 'user_game_uuids_user_active', fields: ['userId', 'active'] },
  ],
});
