import {
  Model,
  DataTypes,
  type InferAttributes,
  type InferCreationAttributes,
  type CreationOptional,
} from "sequelize";
import sequelize from "../config/database";

/** One view of a music sheet page; createdAt is the view time. */
class MusicView extends Model<InferAttributes<MusicView>, InferCreationAttributes<MusicView>> {
  declare id: CreationOptional<number>;
  /** Logged-in viewer, null for anonymous */
  declare userId: CreationOptional<number | null>;
  declare musicId: number;
  declare ipAddress: string;
  // 'app' = recorded by the backend, 'caddy' = imported from proxy access logs
  declare source: CreationOptional<string>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

MusicView.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    musicId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    ipAddress: DataTypes.STRING,
    source: {
      type: DataTypes.STRING(16),
      allowNull: false,
      defaultValue: "app",
    },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  {
    sequelize,
    modelName: "MusicView",
    indexes: [
      { name: "musicviews_user_id", fields: ["userId"] },
      { name: "music_views_music_id_created_at", fields: ["musicId", "createdAt"] },
    ],
  }
);

export default MusicView;
