const table = 'game_versions';
export async function up(queryInterface, Sequelize) {
  if (!(await queryInterface.describeTable(table)).background_object_key) {
    await queryInterface.addColumn(table, 'background_object_key', { type: Sequelize.STRING(1024), allowNull: true });
  }
}
export async function down(queryInterface) {
  await queryInterface.removeColumn(table, 'background_object_key');
}
