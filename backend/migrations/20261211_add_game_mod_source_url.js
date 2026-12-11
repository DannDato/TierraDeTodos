export async function up(queryInterface, DataTypes) {
  const table = 'game_mods';
  const columns = await queryInterface.describeTable(table);
  if (!columns.source_url) {
    await queryInterface.addColumn(table, 'source_url', { type: DataTypes.STRING(2048), allowNull: true });
  }
  if (!columns.object_key.allowNull) {
    await queryInterface.changeColumn(table, 'object_key', { type: DataTypes.STRING(255), allowNull: true });
  }
}
