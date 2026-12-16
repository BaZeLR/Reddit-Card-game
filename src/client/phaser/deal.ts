import { CANVAS, Game, Scene } from 'phaser';

declare global {
  interface Window {
    animateCardBack?: (card: HTMLElement, interval: number) => void;
  }
}

// The shared client owns timing, card selection and reveals. This scene only sees a card back.
class Deal extends Scene {
  preload() {
    this.load.image('back', '/cards/backred.png');
  }

  create() {
    const canvas = this.game.canvas;
    const table = canvas.parentElement!;
    canvas.setAttribute('aria-hidden', 'true');
    Object.assign(canvas.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: 4 });
    const back = this.add.image(0, 0, 'back');
    canvas.hidden = true;
    this.game.loop.sleep();

    window.animateCardBack = (card, interval) => {
      if (!card.isConnected || !table.clientWidth || document.hidden) return;
      const target = card.getBoundingClientRect();
      const bounds = table.getBoundingClientRect();
      const width = table.clientWidth;
      const height = table.clientHeight;
      if (canvas.width !== width || canvas.height !== height) this.scale.resize(width, height);
      this.tweens.killTweensOf(back);
      back.setDisplaySize(target.width, target.height).setPosition(width / 2, height * 0.23);
      back.setAngle(target.left < bounds.left + width / 2 ? 18 : -18);
      card.style.visibility = 'hidden';
      canvas.hidden = false;
      this.game.loop.wake();
      this.tweens.add({
        targets: back,
        x: target.left - bounds.left - table.clientLeft + target.width / 2,
        y: target.top - bounds.top - table.clientTop + target.height / 2,
        angle: 0,
        duration: interval * 0.8,
        ease: 'Quad.easeOut',
        onComplete: () => {
          card.style.visibility = '';
          canvas.hidden = true;
          this.game.loop.sleep();
        },
      });
    };
  }
}

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  new Game({
    type: CANVAS,
    parent: 'table',
    transparent: true,
    banner: false,
    autoFocus: false,
    audio: { noAudio: true },
    input: false,
    scene: Deal,
  });
}
