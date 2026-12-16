import { requestExpandedMode } from '@devvit/web/client';

// Expansion must use the original tap. The full game owns the intro and age check.
const play = document.querySelector<HTMLButtonElement>('#play-button')!;
const error = document.querySelector<HTMLElement>('#open-error')!;
play.addEventListener('click', (event) => {
  error.hidden = true;
  try {
    requestExpandedMode(event, 'game', { title: 'Poker Lounge · 18+' });
  } catch (cause) {
    error.hidden = false;
    console.error('Could not open Poker Lounge', cause);
  }
});
