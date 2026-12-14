export async function up(queryInterface, DataTypes) {
  const table = 'game_mods';
  if (!(await queryInterface.describeTable(table)).forge_metadata) {
    await queryInterface.addColumn(table, 'forge_metadata', { type: DataTypes.JSON, allowNull: true });
  }
}

export async function down(queryInterface) {
  await queryInterface.removeColumn('game_mods', 'forge_metadata');
}
