(() => {
  const one = (s) => document.querySelector(s);
  const intro = one('#prologue');
  const game = one('main');
  const replay = one('#replay-credits');
  const skip = one('#skip-credits');
  const curtain = one('#curtain');
  const room = one('#room');
  const less = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motion = [];
  const dust = one('.dust');
  let timeout, audio, volume, flipping;
  for (let i = 0; i < 62; i++) {
    const point = document.createElement('i');
    point.style.cssText =
      'left:' +
      Math.random() * 98 +
      '%;top:' +
      (Math.random() * 86 + 10) +
      '%;--s:' +
      (Math.random() * 2.4 + 0.8) +
      'px;--t:-' +
      Math.random() * 14 +
      's;--d:' +
      (5 + Math.random() * 9) +
      's;';
    dust.append(point);
  }

  // Short plucked-string phrase and the game's own card sound, played only on a gesture.
  function score() {
    if (!window.AudioContext) return;
    audio = new AudioContext();
    volume = audio.createGain();
    volume.gain.value = 0.28;
    volume.connect(audio.destination);
    const t = audio.currentTime;
    for (const [offset, hz, level] of [
      [0.04, 146.83, 0.32],
      [0.22, 220, 0.23],
      [0.44, 293.66, 0.18],
      [0.68, 349.23, 0.19],
      [1, 440, 0.16],
      [1.85, 329.63, 0.11],
      [2.28, 293.66, 0.13],
      [3.5, 196, 0.1],
      [3.85, 233.08, 0.13],
      [4.27, 277.18, 0.13],
      [4.55, 329.63, 0.15],
      [4.88, 146.83, 0.31],
      [4.99, 220, 0.19],
      [5.13, 293.66, 0.19],
      [5.21, 349.23, 0.14],
      [5.4, 440, 0.13],
      [5.88, 587.33, 0.08],
    ]) {
      const at = t + offset;
      for (const [factor, gain] of [
        [1, level],
        [2, 0.28 * level],
        [3, 0.12 * level],
        [4, 0.07 * level],
      ]) {
        const o = audio.createOscillator(),
          env = audio.createGain();
        o.frequency.value = hz * factor;
        env.gain.setValueAtTime(0.00001, at);
        env.gain.exponentialRampToValueAtTime(gain, at + 0.012);
        env.gain.exponentialRampToValueAtTime(0.00001, at + 2.7 / Math.sqrt(factor));
        o.connect(env);
        env.connect(volume);
        o.start(at);
        o.stop(at + 2.9);
      }
    }
    flipping = new Audio('/assets/SFX/shuffle/flipcard-91468.mp3');
    flipping.volume = 0.18;
    flipping.play().catch(() => {});
  }

  function stopScore() {
    flipping?.pause();
    const ctx = audio;
    if (ctx && ctx.state !== 'closed') {
      volume.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
      setTimeout(() => ctx.close(), 220);
    }
    audio = null;
  }
  function finish() {
    if (intro.hidden) return;
    clearTimeout(timeout);
    stopScore();
    intro.hidden = true;
    game.inert = false;
    document.body.classList.remove('before-gate');
    replay.hidden = false;
    for (const a of motion.splice(0)) a.cancel();
    document.removeEventListener('keydown', esc);
    if (!less) game.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 480 });
  }
  function esc(e) {
    if (e.key === 'Escape') finish();
  }
  function start(sound) {
    if (!intro.hidden) return;
    intro.hidden = false;
    replay.hidden = true;
    game.inert = true;
    document.body.classList.add('before-gate');
    const duration = less ? 4900 : 7600;
    // Always return to the age screen, even if audio or animations are unavailable.
    timeout = setTimeout(finish, duration + 30);
    document.addEventListener('keydown', esc);
    if (sound) score();
    const seq = (target, steps, span = duration, delay = 0, easing = 'linear') => {
      const item = typeof target === 'string' ? one(target) : target;
      motion.push(item.animate(steps, { duration: span, delay, easing, fill: 'both' }));
    };
    seq(curtain, [
      { opacity: 1 },
      { opacity: 0, offset: 0.12 },
      { opacity: 0, offset: 0.92 },
      { opacity: 1 },
    ]);
    seq('.billing', [
      { opacity: 0 },
      { opacity: 0, offset: 0.14 },
      { opacity: 1, offset: 0.25 },
      { opacity: 1, offset: 0.52 },
      { opacity: 0, offset: 0.61 },
      { opacity: 0 },
    ]);
    seq('.feature', [
      { opacity: 0 },
      { opacity: 0, offset: 0.57 },
      { opacity: 1, offset: 0.68 },
      { opacity: 1 },
    ]);
    seq('.suit-line', [
      { opacity: 0 },
      { opacity: 0, offset: 0.22 },
      { opacity: 1, offset: 0.31 },
      { opacity: 1 },
    ]);
    if (!less) {
      seq(
        room,
        [
          { transform: 'translate(-50%,-15%) scale(1.002)' },
          { transform: 'translate(-50%,-15%) scale(1.065)' },
        ],
        duration,
        0,
        'ease-in-out'
      );
      seq(
        '.token',
        [
          {
            opacity: 0,
            transform:
              'perspective(1100px) translateY(-24%) scale(.6) rotateY(-86deg) rotateZ(-14deg)',
          },
          { opacity: 1, offset: 0.37 },
          {
            transform: 'perspective(1100px) translateY(1%) scale(1.03) rotateY(9deg) rotateZ(2deg)',
            offset: 0.75,
          },
          {
            opacity: 1,
            transform: 'perspective(1100px) translateY(0) scale(1) rotateY(0) rotateZ(0)',
          },
        ],
        1330,
        220,
        'cubic-bezier(.19,.69,.3,1)'
      );
      seq(
        '.by',
        [{ transform: 'translateY(8px)' }, { transform: 'translateY(0)' }],
        850,
        1060,
        'ease-out'
      );
      seq(
        '.credit-stage h1',
        [{ transform: 'translateY(18px) scale(.94)' }, { transform: 'translateY(0) scale(1)' }],
        1050,
        1100,
        'cubic-bezier(.16,.72,.26,1)'
      );
      seq(
        '.feature',
        [{ transform: 'scale(.88)' }, { transform: 'scale(1.04)' }],
        3000,
        4500,
        'ease-out'
      );
      seq(
        '.glint',
        [{ transform: 'translateX(-84%)' }, { transform: 'translateX(81%)' }],
        1300,
        1210,
        'ease-in-out'
      );
      seq(
        '.matte.upper',
        [{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }],
        490,
        duration - 500
      );
      seq(
        '.matte.lower',
        [{ transform: 'translateY(0)' }, { transform: 'translateY(100%)' }],
        490,
        duration - 500
      );
    }
  }
  skip.addEventListener('click', finish);
  replay.addEventListener('click', () => start(true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopScore();
  });
  start(false);
  const voice = document.createElement('button');
  voice.type = 'button';
  voice.id = 'voice-sample';
  const choices = [
    ['Alegreya', 'alegreya'],
    ['Swash', 'swash'],
    ['Georgia', 'georgia'],
    ['Original', 'original'],
  ];
  let choice = 0;
  function select() {
    const [name, style] = choices[choice];
    voice.textContent = 'Aa  ·  ' + name;
    voice.title = 'Change dialogue font';
    one('#game-area').dataset.voice = style;
  }
  voice.addEventListener('click', () => {
    choice = (choice + 1) % choices.length;
    select();
  });
  const sidebar = matchMedia('(min-width:721px) and (min-height:540px)');
  const placeVoice = () => one(sidebar.matches ? '#controls' : '.wallet-actions').append(voice);
  sidebar.addEventListener('change', placeVoice);
  placeVoice();
  select();
})();
