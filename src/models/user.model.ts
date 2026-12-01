import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface IUser {
  email: string;
  /** bcrypt hash — never the plain-text password. */
  password: string;
  /**
   * SHA-256 hashes of the refresh tokens currently valid for this user (one per
   * active session). Rotation removes the used hash and adds the new one.
   */
  refreshTokens: string[];
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<IUser>;

/** Shape of a user as returned by the API (no password / tokens). */
export interface PublicUser {
  _id: Types.ObjectId;
  email: string;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
    },
    refreshTokens: {
      type: [String],
      default: [],
    },
  },
  { timestamps: true },
);

export const User = model<IUser>('User', userSchema);
