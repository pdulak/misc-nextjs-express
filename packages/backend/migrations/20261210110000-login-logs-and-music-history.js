'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // createTable is CREATE TABLE IF NOT EXISTS, so this is safe to re-run
    await queryInterface.createTable('LoginLogs', {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      // Matched account (null when no account matched)
      userId: { type: Sequelize.INTEGER, allowNull: true },
      // Email as entered / returned by Google (lowercased)
      email: { type: Sequelize.STRING, allowNull: true },
      method: { type: Sequelize.STRING(16), allowNull: false }, // 'password' | 'google'
      success: { type: Sequelize.BOOLEAN, allowNull: false },
      reason: { type: Sequelize.STRING, allowNull: true }, // failure reason
      ipAddress: { type: Sequelize.STRING, allowNull: true },
      userAgent: { type: Sequelize.STRING(512), allowNull: true },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });

    // Snapshot of a sheet taken before each update and on delete. No FK to Music on purpose:
    // rows must survive the sheet's deletion so it can be restored (same id and uuid).
    await queryInterface.createTable('MusicHistories', {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      musicId: { type: Sequelize.INTEGER, allowNull: false },
      uuid: { type: Sequelize.STRING(16), allowNull: true },
      userId: { type: Sequelize.INTEGER, allowNull: true }, // owner at that time
      title: { type: Sequelize.STRING, allowNull: true },
      contents: { type: Sequelize.TEXT, allowNull: true },
      // The snapshotted version's own timestamps
      versionCreatedAt: { type: Sequelize.DATE, allowNull: true },
      versionUpdatedAt: { type: Sequelize.DATE, allowNull: true },
      action: { type: Sequelize.STRING(16), allowNull: false }, // 'update' | 'delete'
      changedByUserId: { type: Sequelize.INTEGER, allowNull: true },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });

    const addIndexOnce = async (table, fields, name) => {
      const indexes = await queryInterface.showIndex(table);
      if (!indexes.some((index) => index.name === name)) {
        await queryInterface.addIndex(table, fields, { name });
      }
    };
    await addIndexOnce('LoginLogs', ['userId'], 'login_logs_user_id');
    await addIndexOnce('LoginLogs', ['createdAt'], 'login_logs_created_at');
    await addIndexOnce('MusicHistories', ['musicId'], 'music_histories_music_id');
  },

  async down(queryInterface) {
    await queryInterface.dropTable('MusicHistories');
    await queryInterface.dropTable('LoginLogs');
  },
};
