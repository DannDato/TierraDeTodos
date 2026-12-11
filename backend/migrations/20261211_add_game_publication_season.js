export async function up(queryInterface, DataTypes) {
  const table = 'game_publications';
  if (!(await queryInterface.describeTable(table)).season) {
    await queryInterface.addColumn(table, 'season', { type: DataTypes.JSON, allowNull: true });
  }
}

export async function down(queryInterface) {
  await queryInterface.removeColumn('game_publications', 'season');
}
