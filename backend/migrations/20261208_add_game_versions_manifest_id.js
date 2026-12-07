const table = 'game_versions';
const index = 'game_versions_manifest_id_unique';

export async function up(queryInterface, Sequelize) {
  const columns = await queryInterface.describeTable(table);
  if (!columns.manifest_id) {
    await queryInterface.addColumn(table, 'manifest_id', { type: Sequelize.UUID, allowNull: true });
  }
  await queryInterface.sequelize.query('UPDATE game_versions SET manifest_id = UUID() WHERE manifest_id IS NULL');
  await queryInterface.changeColumn(table, 'manifest_id', { type: Sequelize.UUID, allowNull: false });
  if (!(await queryInterface.showIndex(table)).some(entry => entry.name === index)) {
    await queryInterface.addIndex(table, ['manifest_id'], { name: index, unique: true });
  }

  for (const column of ['game_sha256', 'modpack_sha256']) {
    if (!columns[column].allowNull) {
      await queryInterface.changeColumn(table, column, { type: Sequelize.CHAR(64), allowNull: true });
    }
  }
}

export async function down(queryInterface, Sequelize) {
  const [[row]] = await queryInterface.sequelize.query(
    'SELECT COUNT(*) AS missing FROM game_versions WHERE game_sha256 IS NULL OR modpack_sha256 IS NULL',
  );
  if (Number(row.missing) > 0) throw new Error('No se puede revertir: hay versiones sin SHA-256.');
  for (const column of ['game_sha256', 'modpack_sha256']) {
    await queryInterface.changeColumn(table, column, { type: Sequelize.CHAR(64), allowNull: false });
  }
  await queryInterface.removeIndex(table, index);
  await queryInterface.removeColumn(table, 'manifest_id');
}
