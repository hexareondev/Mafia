import type { GameWinner, Role } from "@mafia/shared";
export declare function createRoleDeck(playerCount: number): Role[];
export declare function getWinner(aliveRoles: Role[]): GameWinner | null;
/** Returns the sole leading target, or null for no votes / a tie. */
export declare function getUniqueVoteLeader(votes: Iterable<string>): string | null;
