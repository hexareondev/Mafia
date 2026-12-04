import type { Role } from "@mafia/shared";
export declare const BOT_NAMES: string[];
export declare const BOT_LINES: string[];
type BotPlayer = {
    id: string;
    name: string;
    alive: boolean;
    isBot?: boolean;
};
type BotRoom = {
    code: string;
    players: BotPlayer[];
    roles: Map<string, Role>;
    dayVotes: Map<string, string>;
};
export declare function createBotPlayers(count: number, existingNames: Set<string>): Array<{
    id: string;
    name: string;
}>;
/** Schedules a one-shot delayed batch of bot actions for the current phase. */
export declare function scheduleBotActions(room: BotRoom, hooks: {
    onNightAction: (botId: string, targetId: string) => void;
    onDayVote: (botId: string, targetId: string) => void;
    onChat: (botId: string, text: string) => void;
}): void;
export declare function stopBotActivity(roomCode: string): void;
export {};
