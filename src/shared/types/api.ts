export type Hall = {
  leaders: { name: string; score: number; rank: number; me: boolean }[];
  tables: { id: string; name: string }[];
  me: { name: string | null; beaten: string[]; listed: boolean } | null;
};

export type InitResponse = {
  type: 'init';
  postId: string;
  count: number;
};

export type IncrementResponse = {
  type: 'increment';
  postId: string;
  count: number;
};

export type DecrementResponse = {
  type: 'decrement';
  postId: string;
  count: number;
};
