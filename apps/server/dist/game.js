import { randomInt } from "node:crypto";
export function createRoleDeck(playerCount) {
    const mafiaCount = Math.max(1, Math.floor(playerCount / 5));
    const roles = [
        ...Array.from({ length: mafiaCount }, () => "mafia"),
        "doctor",
        "detective",
    ];
    while (roles.length < playerCount)
        roles.push("citizen");
    for (let i = roles.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [roles[i], roles[j]] = [roles[j], roles[i]];
    }
    return roles;
}
export function getWinner(aliveRoles) {
    const mafia = aliveRoles.filter((role) => role === "mafia").length;
    const town = aliveRoles.length - mafia;
    if (mafia === 0)
        return "town";
    if (mafia >= town)
        return "mafia";
    return null;
}
/** Returns the sole leading target, or null for no votes / a tie. */
export function getUniqueVoteLeader(votes) {
    const counts = new Map();
    for (const targetId of votes)
        counts.set(targetId, (counts.get(targetId) ?? 0) + 1);
    if (counts.size === 0)
        return null;
    const highest = Math.max(...counts.values());
    const leaders = [...counts.entries()].filter(([, count]) => count === highest);
    return leaders.length === 1 ? leaders[0][0] : null;
}
