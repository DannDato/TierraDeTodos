export async function up(queryInterface, DataTypes) {
  const table = 'game_mods';
  if (!(await queryInterface.describeTable(table)).description) {
    await queryInterface.addColumn(table, 'description', { type: DataTypes.STRING(500), allowNull: true });
  }
}

export async function down(queryInterface) {
  await queryInterface.removeColumn('game_mods', 'description');
}
