import fs from "fs";
import path from "path";
import { QueryTypes, Sequelize } from "sequelize";

// <package root>/migrations - same relative location from src/lib and dist/lib
const MIGRATIONS_DIR = path.resolve(__dirname, "..", "..", "migrations");

/**
 * Runs pending migrations from the migrations directory, tracking them in the
 * SequelizeMeta table (same format as sequelize-cli, so both stay compatible).
 * Called on every backend start, so a deploy applies new migrations automatically.
 */
export async function runMigrations(sequelize: Sequelize): Promise<void> {
  await sequelize.query(
    "CREATE TABLE IF NOT EXISTS `SequelizeMeta` (`name` VARCHAR(255) NOT NULL UNIQUE PRIMARY KEY)"
  );

  const applied = new Set(
    (
      await sequelize.query<{ name: string }>("SELECT `name` FROM `SequelizeMeta`", {
        type: QueryTypes.SELECT,
      })
    ).map((row) => row.name)
  );

  const pending = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".js") && !applied.has(file))
    .sort();

  const queryInterface = sequelize.getQueryInterface();
  for (const file of pending) {
    console.log(`Running migration ${file}`);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const migration = require(path.join(MIGRATIONS_DIR, file));
    await migration.up(queryInterface, Sequelize);
    await sequelize.query("INSERT INTO `SequelizeMeta` (`name`) VALUES (?)", {
      replacements: [file],
    });
  }
}
