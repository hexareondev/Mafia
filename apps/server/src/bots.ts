import { randomInt, randomUUID } from "node:crypto";
import type { Role } from "@mafia/shared";

export const BOT_NAMES = [
  "Алиса", "Борис", "Вера", "Глеб", "Даша", "Егор", "Женя", "Зоя",
  "Илья", "Кира", "Лев", "Марта", "Никита", "Оля", "Пётр", "Рита",
];

export const BOT_LINES = [
  "По-моему, в прошлую ночь было слишком тихо...",
  "Я мирный, мне нечего скрывать. Но и молчать не буду.",
  "Кто первым заговорил — тот и нервничает?",
  "Давайте по фактам: кто кого видел и когда?",
  "Мне кажется, стоит присмотреться к тем, кто молчит.",
  "Голосовать вслепую — плохая идея. Обсудим сначала.",
  "У меня подозрения, но пока оставлю их при себе.",
  "Если ошибёмся голосом, город точно потеряет хорошего игрока.",
  "Со мной ночью никто не разговаривал, так что я чист.",
  "Кажется, мафия прячется среди самых спокойных.",
];

type BotPlayer = { id: string; name: string; alive: boolean; isBot?: boolean };
type BotRoom = {
  code: string;
  players: BotPlayer[];
  roles: Map<string, Role>;
  dayVotes: Map<string, string>;
};

const botTimers = new Map<string, ReturnType<typeof setTimeout>>();

function pickRandom<T>(items: T[]): T | undefined {
  if (items.length === 0) return undefined;
  return items[randomInt(items.length)];
}

function uniqueBotName(existingNames: Set<string>): string | null {
  const free = BOT_NAMES.filter((name) => !existingNames.has(name.toLocaleLowerCase()));
  const base = pickRandom(free);
  if (!base) return null;
  existingNames.add(base.toLocaleLowerCase());
  return base;
}

export function createBotPlayers(count: number, existingNames: Set<string>): Array<{ id: string; name: string }> {
  const created: Array<{ id: string; name: string }> = [];
  for (let i = 0; i < count; i++) {
    const name = uniqueBotName(existingNames);
    if (!name) break;
    created.push({ id: randomUUID(), name });
  }
  return created;
}

function clearBotTimer(roomCode: string): void {
  const timer = botTimers.get(roomCode);
  if (timer) clearTimeout(timer);
  botTimers.delete(roomCode);
}

/** Schedules a one-shot delayed batch of bot actions for the current phase. */
export function scheduleBotActions(
  room: BotRoom,
  hooks: {
    onNightAction: (botId: string, targetId: string) => void;
    onDayVote: (botId: string, targetId: string) => void;
    onChat: (botId: string, text: string) => void;
  },
): void {
  clearBotTimer(room.code);
  const livingBots = () => room.players.filter((player) => player.alive && player.isBot);
  const livingOthers = (selfId: string) => room.players.filter((player) => player.alive && player.id !== selfId);

  const act = () => {
    // A room may have ended or changed phase while the timer was pending.
    if (livingBots().length === 0) return;

    for (const bot of livingBots()) {
      const targets = livingOthers(bot.id);
      if (targets.length === 0) continue;
      const role = room.roles.get(bot.id);

      if (role === "mafia") {
        const nonMafia = targets.filter((target) => room.roles.get(target.id) !== "mafia");
        const victim = pickRandom(nonMafia) ?? pickRandom(targets);
        if (victim) queue(() => hooks.onNightAction(bot.id, victim.id));
      } else if (role === "doctor") {
        queue(() => hooks.onNightAction(bot.id, bot.id));
      } else if (role === "detective") {
        const suspect = pickRandom(targets);
        if (suspect) queue(() => hooks.onNightAction(bot.id, suspect.id));
      }
    }
  };

  const vote = () => {
    for (const bot of livingBots()) {
      if (room.dayVotes.has(bot.id)) continue;
      const suspects = livingOthers(bot.id).filter((target) => room.roles.get(target.id) === "mafia");
      const target = Math.random() < 0.45 ? pickRandom(suspects) : undefined;
      const chosen = target ?? pickRandom(livingOthers(bot.id));
      if (chosen) queue(() => hooks.onDayVote(bot.id, chosen.id));
    }
  };

  const chat = () => {
    for (const bot of livingBots()) {
      if (Math.random() < 0.6) queue(() => hooks.onChat(bot.id, pickRandom(BOT_LINES)!));
    }
  };

  const queue = (action: () => void): void => {
    const delay = randomInt(1500, 6000);
    const timer = setTimeout(action, delay);
    // Keep a reference so timers can be cancelled when the room dies.
    const previous = botTimers.get(`${room.code}:pending`);
    if (previous) clearTimeout(previous);
    botTimers.set(`${room.code}:pending`, timer);
  };

  // Night: bots act shortly after the phase starts. Day: bots chat, then vote.
  const nightTimer = setTimeout(act, randomInt(2000, 5000));
  botTimers.set(room.code, nightTimer);
  const dayChatTimer = setTimeout(chat, randomInt(3000, 7000));
  botTimers.set(`${room.code}:chat`, dayChatTimer);
  const dayVoteTimer = setTimeout(vote, randomInt(8000, 15000));
  botTimers.set(`${room.code}:vote`, dayVoteTimer);
}

export function stopBotActivity(roomCode: string): void {
  for (const key of [roomCode, `${roomCode}:chat`, `${roomCode}:vote`, `${roomCode}:pending`]) {
    const timer = botTimers.get(key);
    if (timer) clearTimeout(timer);
    botTimers.delete(key);
  }
}
