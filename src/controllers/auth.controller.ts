import type { Request, Response } from 'express';
import type { LoginInput, RefreshTokenInput, RegisterInput } from '../schemas/auth.schema';
import * as authService from '../services/auth.service';
import { AppError } from '../utils/AppError';

// Bodies are already validated & normalized by the Zod `validate` middleware.
type BodyRequest<T> = Request<Record<string, string>, unknown, T>;

export async function register(req: BodyRequest<RegisterInput>, res: Response): Promise<void> {
  const result = await authService.register(req.body);
  res.status(201).json(result);
}

export async function login(req: BodyRequest<LoginInput>, res: Response): Promise<void> {
  const result = await authService.login(req.body);
  res.status(200).json(result);
}

export async function refresh(req: BodyRequest<RefreshTokenInput>, res: Response): Promise<void> {
  const tokens = await authService.refresh(req.body.refreshToken);
  res.status(200).json(tokens);
}

export async function logout(req: BodyRequest<RefreshTokenInput>, res: Response): Promise<void> {
  await authService.logout(req.body.refreshToken);
  res.status(200).json({ message: 'Logged out successfully' });
}

export async function me(req: Request, res: Response): Promise<void> {
  if (!req.user) throw AppError.unauthorized();
  const user = await authService.getUserById(req.user.userId);
  res.status(200).json({ user });
}
