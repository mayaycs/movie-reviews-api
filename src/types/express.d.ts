export interface AuthUser {
  userId: string;
}

declare global {
  namespace Express {
    interface Request {
      /** Set by the verifyAccessToken middleware on authenticated routes. */
      user?: AuthUser;
    }
  }
}
