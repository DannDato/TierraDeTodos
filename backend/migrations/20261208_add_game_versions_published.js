const table = 'game_versions';

export async function up(queryInterface, Sequelize) {
  const columns = await queryInterface.describeTable(table);
  if (!columns.published) {
    await queryInterface.addColumn(table, 'published', { type: Sequelize.BOOLEAN, allowNull: true });
  } else if (!columns.published.allowNull) {
    return;
  }

  await queryInterface.sequelize.query(`
    UPDATE game_versions
    SET published = (published_at IS NOT NULL AND published_at <= UTC_TIMESTAMP())
    WHERE published IS NULL
  `);
  await queryInterface.changeColumn(table, 'published', {
    type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false,
  });
}

export async function down(queryInterface) {
  await queryInterface.removeColumn(table, 'published');
}
