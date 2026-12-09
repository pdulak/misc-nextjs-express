'use strict';

// Owned content: existing rows are assigned to user #1 (the original admin)
const OWNED_TABLES = ['B2Files', 'BloodPressures', 'Music'];
// View/download logs: logged-in viewer, nullable (anonymous views)
const LOG_TABLES = ['B2FileDownloads', 'MusicViews'];
const AREA_PERMISSIONS = [
  { code: 'files', name: 'Files' },
  { code: 'blood_pressure', name: 'Blood Pressure' },
  { code: 'music', name: 'Music' },
];
const OWNER_ID = 1;

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const now = new Date();

    async function addUserIdColumn(table) {
      // Fresh database: sequelize.sync() creates the table with the column
      if (!tables.includes(table)) return false;
      const columns = await queryInterface.describeTable(table);
      if (!columns.userId) {
        await queryInterface.addColumn(table, 'userId', { type: Sequelize.INTEGER, allowNull: true });
      }
      const indexName = `${table.toLowerCase()}_user_id`;
      const indexes = await queryInterface.showIndex(table);
      if (!indexes.some((index) => index.name === indexName)) {
        await queryInterface.addIndex(table, ['userId'], { name: indexName });
      }
      return true;
    }

    for (const table of OWNED_TABLES) {
      if (await addUserIdColumn(table)) {
        await queryInterface.sequelize.query(
          `UPDATE \`${table}\` SET \`userId\` = ? WHERE \`userId\` IS NULL`,
          { replacements: [OWNER_ID] }
        );
      }
    }
    for (const table of LOG_TABLES) {
      await addUserIdColumn(table);
    }

    if (!tables.includes('Permissions') || !tables.includes('UserPermissions')) return;

    // Area permissions exist; user #1 gets all of them, every existing account gets "user"
    for (const { code, name } of [...AREA_PERMISSIONS, { code: 'user', name: 'User' }]) {
      const [existing] = await queryInterface.sequelize.query(
        'SELECT `id` FROM `Permissions` WHERE `code` = ?',
        { replacements: [code], type: Sequelize.QueryTypes.SELECT }
      );
      if (!existing) {
        await queryInterface.bulkInsert('Permissions', [{ code, name, createdAt: now, updatedAt: now }]);
      }
    }

    const grant = async (userIdSql, codes) => {
      await queryInterface.sequelize.query(
        `INSERT INTO \`UserPermissions\` (\`userId\`, \`permissionId\`, \`createdAt\`, \`updatedAt\`)
         SELECT u.\`id\`, p.\`id\`, :now, :now
         FROM \`Users\` u, \`Permissions\` p
         WHERE ${userIdSql} AND p.\`code\` IN (:codes)
           AND NOT EXISTS (
             SELECT 1 FROM \`UserPermissions\` up
             WHERE up.\`userId\` = u.\`id\` AND up.\`permissionId\` = p.\`id\`
           )`,
        { replacements: { now, codes, ownerId: OWNER_ID } }
      );
    };
    await grant('u.`id` = :ownerId', AREA_PERMISSIONS.map((p) => p.code));
    await grant('1 = 1', ['user']);
  },

  async down(queryInterface) {
    for (const table of [...OWNED_TABLES, ...LOG_TABLES]) {
      await queryInterface.removeIndex(table, `${table.toLowerCase()}_user_id`).catch(() => {});
      await queryInterface.removeColumn(table, 'userId').catch(() => {});
    }
  },
};
