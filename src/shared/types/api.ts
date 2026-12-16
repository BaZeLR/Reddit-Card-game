export type Hall = {
  canViewStats?: true;
  leaders: { name: string; score: number; rank: number; me: boolean }[];
  tables: { id: string; name: string }[];
  me: { name: string | null; beaten: string[]; listed: boolean } | null;
};

export type Statistics = {
  community: string;
  players: number;
  today: number;
  week: number;
  returning: number;
  started: number;
  completed: number;
  wins: number;
  losses: number;
  averageSeconds: number | null;
  popular: { name: string; starts: number }[];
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
