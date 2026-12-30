// The guest house has 16 rooms, numbered 1 to 16.
export const ROOM_COUNT = 16;

export const isRoomNumber = (value: string) => /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= ROOM_COUNT;
