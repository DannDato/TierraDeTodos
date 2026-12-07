export async function up(queryInterface, Sequelize) {
  await queryInterface.createTable('game_versions', {
    id: { type: Sequelize.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    profile: { type: Sequelize.ENUM('calidad', 'equilibrado', 'rendimiento'), allowNull: false },
    version: { type: Sequelize.STRING(32), allowNull: false },
    game_version: { type: Sequelize.STRING(32), allowNull: false },
    game_url: { type: Sequelize.STRING(2048), allowNull: false },
    game_sha256: { type: Sequelize.CHAR(64), allowNull: false },
    game_size_bytes: { type: Sequelize.BIGINT.UNSIGNED, allowNull: false },
    modpack_object_key: { type: Sequelize.STRING(1024), allowNull: false },
    modpack_sha256: { type: Sequelize.CHAR(64), allowNull: false },
    modpack_size_bytes: { type: Sequelize.BIGINT.UNSIGNED, allowNull: false },
    loader: { type: Sequelize.STRING(24), allowNull: true },
    loader_version: { type: Sequelize.STRING(48), allowNull: true },
    java_major: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: false },
    published_at: { type: Sequelize.DATE, allowNull: true },
    createdAt: { type: Sequelize.DATE, allowNull: false },
    updatedAt: { type: Sequelize.DATE, allowNull: false },
  }, {
    uniqueKeys: {
      game_versions_profile_version_unique: { fields: ['profile', 'version'] },
    },
  });
  await queryInterface.addIndex('game_versions', ['profile', 'published_at', 'id'], {
    name: 'game_versions_publication_idx',
  });
}

export async function down(queryInterface) {
  await queryInterface.dropTable('game_versions');
}
