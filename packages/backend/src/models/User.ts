import {
  Model,
  DataTypes,
  type InferAttributes,
  type InferCreationAttributes,
  type CreationOptional,
} from "sequelize";
import sequelize from "../config/database";

class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
  declare id: CreationOptional<number>;
  declare uuid: string | null;
  declare name: string | null;
  declare email: string | null;
  declare password: string | null;
  declare is_active: boolean | null;
  declare activation_hash: string | null;
  declare reset_hash: string | null;
  declare reset_expires_at: Date | null;
  /** Bumped on password reset; sessions with an older value are rejected */
  declare session_version: CreationOptional<number>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

User.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    uuid: DataTypes.STRING,
    name: DataTypes.STRING,
    email: DataTypes.STRING,
    password: DataTypes.STRING,
    is_active: DataTypes.BOOLEAN,
    activation_hash: DataTypes.STRING,
    reset_hash: DataTypes.STRING,
    reset_expires_at: { type: DataTypes.DATE, allowNull: true },
    session_version: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  {
    sequelize,
    modelName: "User",
  }
);

export default User;
