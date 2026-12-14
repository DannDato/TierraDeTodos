import { gameVisualProfiles } from '../models/gameVersions.model.js';

export async function up(queryInterface, DataTypes) {
  const columns = await queryInterface.describeTable('game_versions');
  if (!columns.profile.type.includes("'calidad_amd'") || !columns.profile.type.includes("'calidad_nvidia'")) {
    await queryInterface.changeColumn('game_versions', 'profile', {
      type: DataTypes.ENUM(...gameVisualProfiles),
      allowNull: false,
    });
  }
}
