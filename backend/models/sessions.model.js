import { notifyLauncherSession } from '../helpers/launcherSessions.js';

export default (sequelize, DataTypes) => {

  const Sessions = sequelize.define('Sessions', {

    id:{
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true
    },

    userId:{
      type: DataTypes.INTEGER,
      allowNull: false
    },

    jwt:{
      type: DataTypes.STRING,
      allowNull: false
    },

    ip:{
      type: DataTypes.STRING
    },

    device:{
      type: DataTypes.STRING
    },

    expiresAt:{
      type: DataTypes.DATE,
      allowNull: false
    },

    revoked:{
      type: DataTypes.BOOLEAN,
      defaultValue: false
    }

  },{
    tableName: 'Sessions',
    timestamps: true,
    indexes: [
      {
        name: 'sessions_jti_unique',
        unique: true,
        fields: ['jwt']
      },
      {
        name: 'sessions_userId_index',
        fields: ['userId']
      }
    ]
  });

  Sessions.addHook('afterBulkUpdate', ({ attributes, where, transaction }) => {
    if (attributes.revoked !== true || !Number.isInteger(Number(where?.userId))) return;
    const notify = () => notifyLauncherSession(where.userId);
    if (transaction) transaction.afterCommit(notify);
    else notify();
  });

  Sessions.associate = (models) => {

    Sessions.belongsTo(models.Users,{
      foreignKey:'userId',
      as:'user',
      onDelete:'CASCADE',
      constraints: false
    });

  };

  return Sessions;

};
