export async function up(queryInterface, DataTypes) {
  const { jwt } = await queryInterface.describeTable('Sessions');
  const length = Number(/VARCHAR\((\d+)\)/i.exec(jwt.type)?.[1] ?? 0);
  if (length && length < 512) {
    await queryInterface.changeColumn('Sessions', 'jwt', {
      type: DataTypes.STRING(512).BINARY,
      allowNull: false,
    });
  }
}
