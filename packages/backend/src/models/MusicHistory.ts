import {
  Model,
  DataTypes,
  type InferAttributes,
  type InferCreationAttributes,
  type CreationOptional,
} from "sequelize";
import sequelize from "../config/database";

/**
 * Previous version of a music sheet, written before every update and on delete.
 * Kept without a foreign key so a deleted sheet can be restored (same id and uuid).
 */
class MusicHistory extends Model<InferAttributes<MusicHistory>, InferCreationAttributes<MusicHistory>> {
  declare id: CreationOptional<number>;
  declare musicId: number;
  declare uuid: string | null;
  declare userId: number | null;
  declare title: string | null;
  declare contents: string | null;
  declare versionCreatedAt: Date | null;
  declare versionUpdatedAt: Date | null;
  declare action: "update" | "delete";
  declare changedByUserId: number | null;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

MusicHistory.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    musicId: { type: DataTypes.INTEGER, allowNull: false },
    uuid: { type: DataTypes.STRING(16), allowNull: true },
    userId: { type: DataTypes.INTEGER, allowNull: true },
    title: { type: DataTypes.STRING, allowNull: true },
    contents: { type: DataTypes.TEXT, allowNull: true },
    versionCreatedAt: { type: DataTypes.DATE, allowNull: true },
    versionUpdatedAt: { type: DataTypes.DATE, allowNull: true },
    action: { type: DataTypes.STRING(16), allowNull: false },
    changedByUserId: { type: DataTypes.INTEGER, allowNull: true },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  {
    sequelize,
    modelName: "MusicHistory",
    indexes: [{ name: "music_histories_music_id", fields: ["musicId"] }],
  }
);

export default MusicHistory;
