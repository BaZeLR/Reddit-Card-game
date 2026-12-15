import { reddit } from '@devvit/web/server';

export const createPost = async () => {
  return await reddit.submitCustomPost({
    title: 'Poker Lounge · Strip Poker (18+)',
    nsfw: true,
  });
};
