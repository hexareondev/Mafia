type PersistableRoom = {
    code: string;
    dayVotes: Map<string, string>;
    roles: Map<string, string>;
    mafiaVotes: Map<string, string>;
    bots?: Map<string, unknown>;
    players: Array<{
        socketId: string;
    }>;
};
export declare function initializeRoomStorage<T extends PersistableRoom>(): Promise<T[]>;
export declare function saveStoredRoom(room: PersistableRoom): Promise<void>;
export declare function deleteStoredRoom(code: string): Promise<void>;
export declare function getRoomStorageMode(): "redis" | "memory";
export {};
