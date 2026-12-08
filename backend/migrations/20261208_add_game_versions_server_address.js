const table = 'game_versions';

export async function up(queryInterface, Sequelize) {
  const columns = await queryInterface.describeTable(table);
  if (!columns.server_address) {
    await queryInterface.addColumn(table, 'server_address', { type: Sequelize.STRING(255), allowNull: true });
  }
}

export async function down(queryInterface) {
  await queryInterface.removeColumn(table, 'server_address');
}
