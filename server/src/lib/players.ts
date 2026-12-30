import type { Row } from '../db/store.js';

/** Public player identity: ONLY player number + gaming name (privacy rule). */
export interface PublicPlayer {
  playerNumber: string;
  gamingName: string;
}

export function publicPlayer(profile: Row | undefined | null): PublicPlayer | null {
  if (!profile) return null;
  return { playerNumber: profile.playerNumber, gamingName: profile.gamingName };
}

export function profileView(profile: Row, priv?: Row | null) {
  return {
    playerNumber: profile.playerNumber,
    gamingName: profile.gamingName,
    region: profile.region,
    status: profile.status,
    registrationDate: profile.createdAt,
    updatedAt: profile.updatedAt || profile.createdAt,
    ...(priv
      ? {
          email: priv.email,
          freeFireId: priv.freeFireId,
          lastLoginAt: priv.lastLoginAt || '',
        }
      : {}),
  };
}

export function displayNameFor(store: { getById: (c: string, id: string) => any }, playerNumber: string): string {
  const profile = store.getById('PROFILES', playerNumber);
  return profile?.gamingName || playerNumber;
}
