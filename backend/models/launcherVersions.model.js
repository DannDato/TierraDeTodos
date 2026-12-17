export default (sequelize, DataTypes) => sequelize.define('LauncherVersions', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  version: { type: DataTypes.STRING(32), allowNull: false, unique: true },
  objectKey: { type: DataTypes.STRING(255), allowNull: false },
  sizeBytes: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
}, {
  tableName: 'launcher_versions',
  updatedAt: false,
});
