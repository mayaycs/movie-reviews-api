import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface IMovie {
  title: string;
  releaseYear: number;
  genre: string[];
  director: string;
  /** Main cast members (actors), in billing order. Empty when unknown. */
  cast: string[];
  description?: string;
  /** Kept in sync by the reviews service; 0 when there are no reviews. */
  averageRating: number;
  reviewsCount: number;
  /** The user who created the movie; only they may update/delete it. */
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type MovieDocument = HydratedDocument<IMovie>;

const movieSchema = new Schema<IMovie>(
  {
    title: { type: String, required: true, trim: true, index: true },
    releaseYear: { type: Number, required: true, index: true },
    genre: {
      type: [String],
      required: true,
      index: true,
      validate: {
        validator: (v: string[]) => v.length > 0,
        message: 'At least one genre is required',
      },
    },
    director: { type: String, required: true, trim: true },
    cast: { type: [String], default: [] },
    description: { type: String, trim: true },
    averageRating: { type: Number, default: 0, min: 0, max: 5 },
    reviewsCount: { type: Number, default: 0, min: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  { timestamps: true },
);

export const Movie = model<IMovie>('Movie', movieSchema);
