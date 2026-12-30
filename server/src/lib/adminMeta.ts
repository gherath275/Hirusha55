import type { NextFunction, Request, Response } from 'express';
import { HttpError } from './http.js';
import type { Permission } from '../db/schema.js';

/** Maps an activity-log section to the sub-admin permission that may view/manage it. */
export const SECTION_PERMISSION: Record<string, Permission> = {
  PLAYER: 'player_management',
  SOLO: 'solo_management',
  DUO: 'duo_management',
  SQUAD: 'squad_management',
  GUILD: 'guild_management',
  TEAM: 'team_management',
  SCHEDULE: 'schedule_management',
  REGISTRATION: 'registration_lock',
  VISIBILITY: 'player_list_visibility',
  EVENT: 'event_management',
  POST: 'post_management',
  COMMENT: 'comment_management',
  NOTIFICATION: 'notification_management',
};

export function teamPermission(kind: string): Permission {
  if (kind === 'DUO') return 'duo_management';
  if (kind === 'SQUAD') return 'squad_management';
  return 'guild_management';
}

export function canManageSection(req: Request, section: string, kinds: Permission[] = []): boolean {
  const admin = req.admin;
  if (!admin) return false;
  if (admin.role === 'MASTER') return true;
  const allowed = new Set<Permission>([...kinds]);
  const mapped = SECTION_PERMISSION[section];
  if (mapped) allowed.add(mapped);
  return admin.permissions.some((p) => allowed.has(p));
}

/** Middleware: master admin or a sub admin holding ANY of the listed permissions. */
export function requireAnyPermission(...perms: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.admin) {
      next(new HttpError(401, 'Administrator login required.', 'not_authenticated'));
      return;
    }
    if (req.admin.role === 'MASTER' || perms.some((p) => req.admin!.permissions.includes(p))) {
      next();
      return;
    }
    next(
      new HttpError(
        403,
        'Your administrator account does not have permission for this action.',
        'missing_permission',
      ),
    );
  };
}
