import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export const MIN_RATING = 1;
export const MAX_RATING = 5;

export interface IReview {
  movieId: Types.ObjectId;
  /** The review's author; only they may update/delete it. */
  userId: Types.ObjectId;
  rating: number;
  comment: string;
  createdAt: Date;
  updatedAt: Date;
}

export type ReviewDocument = HydratedDocument<IReview>;

const reviewSchema = new Schema<IReview>(
  {
    movieId: { type: Schema.Types.ObjectId, ref: 'Movie', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    rating: {
      type: Number,
      required: true,
      min: MIN_RATING,
      max: MAX_RATING,
      validate: { validator: Number.isInteger, message: 'rating must be an integer' },
    },
    comment: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

// One review per user per movie (backs up the service-level check against races).
reviewSchema.index({ movieId: 1, userId: 1 }, { unique: true });

export const Review = model<IReview>('Review', reviewSchema);
