export async function up(queryInterface, DataTypes) {
  const columns = await queryInterface.describeTable('news');
  if (!columns.reporter_id) {
    await queryInterface.addColumn('news', 'reporter_id', { type: DataTypes.INTEGER, allowNull: true });
    await queryInterface.sequelize.query(`
      UPDATE news AS n
      JOIN Users AS u ON BINARY u.username = BINARY n.reporter AND u.createdAt <= n.createdAt
      SET n.reporter_id = u.id
      WHERE n.reporter_id IS NULL AND NOT EXISTS (
        SELECT 1 FROM user_usernames AS names
        WHERE names.userId = u.id AND names.verified = 1
          AND BINARY names.newUsername = BINARY u.username AND names.createdAt > n.createdAt
      )
    `);
  }
}
