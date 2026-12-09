'use strict';
const crypto = require('crypto');

// Kept self-contained (not imported from src) so the migration stays frozen in time.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function generatePublicId(length = 16) {
  let out = '';
  while (out.length < length) {
    for (const byte of crypto.randomBytes(length * 2)) {
      if (byte >= 248) continue;
      out += ALPHABET[byte % ALPHABET.length];
      if (out.length === length) break;
    }
  }
  return out;
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    // Fresh database: the table will be created by sequelize.sync() with the column already in place
    if (!tables.includes('Music')) return;

    const columns = await queryInterface.describeTable('Music');
    if (!columns.uuid) {
      // SQLite cannot add a NOT NULL column without a default; the model enforces non-null
      await queryInterface.addColumn('Music', 'uuid', {
        type: Sequelize.STRING(16),
        allowNull: true,
      });
    }

    const rows = await queryInterface.sequelize.query(
      'SELECT `id`, `uuid` FROM `Music`',
      { type: Sequelize.QueryTypes.SELECT }
    );
    const used = new Set(rows.map((row) => row.uuid).filter(Boolean));
    for (const row of rows.filter((r) => !r.uuid)) {
      let uuid;
      do {
        uuid = generatePublicId();
      } while (used.has(uuid));
      used.add(uuid);
      await queryInterface.sequelize.query('UPDATE `Music` SET `uuid` = ? WHERE `id` = ?', {
        replacements: [uuid, row.id],
      });
    }

    const indexes = await queryInterface.showIndex('Music');
    if (!indexes.some((index) => index.name === 'music_uuid_unique')) {
      await queryInterface.addIndex('Music', ['uuid'], {
        name: 'music_uuid_unique',
        unique: true,
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('Music', 'music_uuid_unique');
    await queryInterface.removeColumn('Music', 'uuid');
  },
};
