'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // createTable is CREATE TABLE IF NOT EXISTS, so this is safe to re-run
    await queryInterface.createTable('MusicViews', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      musicId: {
        allowNull: false,
        type: Sequelize.INTEGER,
        references: { model: 'Music', key: 'id' },
        onDelete: 'CASCADE',
      },
      ipAddress: {
        type: Sequelize.STRING,
      },
      // 'app' = recorded by the backend, 'caddy' = imported from proxy access logs
      source: {
        allowNull: false,
        defaultValue: 'app',
        type: Sequelize.STRING(16),
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });

    const indexes = await queryInterface.showIndex('MusicViews');
    if (!indexes.some((index) => index.name === 'music_views_music_id_created_at')) {
      await queryInterface.addIndex('MusicViews', ['musicId', 'createdAt'], {
        name: 'music_views_music_id_created_at',
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('MusicViews');
  },
};
