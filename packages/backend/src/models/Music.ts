import {
  Model,
  DataTypes,
  type InferAttributes,
  type InferCreationAttributes,
  type CreationOptional,
} from "sequelize";
import sequelize from "../config/database";
import { generatePublicId } from "../lib/public-id";

class Music extends Model<InferAttributes<Music>, InferCreationAttributes<Music>> {
  declare id: CreationOptional<number>;
  declare uuid: CreationOptional<string>;
  declare title: string;
  declare contents: string;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

Music.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    // Public, non-guessable identifier used in URLs
    uuid: {
      type: DataTypes.STRING(16),
      allowNull: false,
      unique: true,
      defaultValue: () => generatePublicId(),
    },
    title: DataTypes.STRING,
    contents: DataTypes.TEXT,
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  {
    sequelize,
    modelName: "Music",
  }
);

export default Music;
