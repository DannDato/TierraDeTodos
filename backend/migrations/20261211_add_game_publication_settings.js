export async function up(queryInterface, DataTypes) {
  const table = 'game_publications';
  if (!(await queryInterface.describeTable(table)).settings) {
    await queryInterface.addColumn(table, 'settings', { type: DataTypes.JSON, allowNull: true });
  }
}

export async function down(queryInterface) {
  await queryInterface.removeColumn('game_publications', 'settings');
}
