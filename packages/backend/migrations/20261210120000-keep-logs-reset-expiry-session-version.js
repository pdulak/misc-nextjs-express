'use strict';

// Logs must outlive the things they refer to: drop the ON DELETE CASCADE foreign keys
// (SQLite cannot alter a constraint, so the tables are rebuilt).
const LOG_TABLES = ['MusicViews', 'B2FileDownloads'];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const sequelize = queryInterface.sequelize;
    const tables = await queryInterface.showAllTables();

    for (const table of LOG_TABLES) {
      if (!tables.includes(table)) continue;
      const [[{ sql }]] = await sequelize.query(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?",
        { replacements: [table] }
      );
      const withoutFk = sql.replace(/\s+REFERENCES\s+`[^`]+`\s*\(`[^`]+`\)(\s+ON\s+(DELETE|UPDATE)\s+(CASCADE|SET NULL|RESTRICT|NO ACTION))*/gi, '');
      if (withoutFk === sql) continue; // already without foreign keys

      const [indexRows] = await sequelize.query(
        "SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL",
        { replacements: [table] }
      );
      const tmp = `${table}_rebuild`;
      const createTmp = withoutFk.replace(new RegExp('^CREATE TABLE `' + table + '`'), 'CREATE TABLE `' + tmp + '`');

      await sequelize.transaction(async (transaction) => {
        await sequelize.query(`DROP TABLE IF EXISTS \`${tmp}\``, { transaction });
        await sequelize.query(createTmp, { transaction });
        await sequelize.query(`INSERT INTO \`${tmp}\` SELECT * FROM \`${table}\``, { transaction });
        await sequelize.query(`DROP TABLE \`${table}\``, { transaction });
        await sequelize.query(`ALTER TABLE \`${tmp}\` RENAME TO \`${table}\``, { transaction });
        for (const { sql: indexSql } of indexRows) {
          await sequelize.query(indexSql, { transaction });
        }
      });
    }

    if (!tables.includes('Users')) return; // fresh database: sync() creates the columns
    const columns = await queryInterface.describeTable('Users');
    // Password reset links expire (5 minutes)
    if (!columns.reset_expires_at) {
      await queryInterface.addColumn('Users', 'reset_expires_at', { type: Sequelize.DATE, allowNull: true });
    }
    // Bumped on password reset; sessions carrying an older value are rejected
    if (!columns.session_version) {
      await queryInterface.addColumn('Users', 'session_version', {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      });
    }
    // Outstanding reset links had no expiry - invalidate them
    await sequelize.query('UPDATE `Users` SET `reset_hash` = NULL WHERE `reset_hash` IS NOT NULL');
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('Users', 'session_version').catch(() => {});
    await queryInterface.removeColumn('Users', 'reset_expires_at').catch(() => {});
  },
};
