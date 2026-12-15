import { Character } from '../../StandardCharacter';

export class Opponent extends Character {
  override name = 'Becky';
  override brashness = 2;
  override images = 'B.dat';
  override portrait = 'becky_portrate.png';
  override media = [
    'B_images/becky.mp4',
    'B_images/becky_01.mp4',
    'B_images/becky_02.mp4',
    'B_images/becky_03.mp4',
    'B_images/becky_04.mp4',
  ];
  override wardrobeItems = ['heels', 'skirt', 'blouse', 'bra'];
  override betMessages = [
    '${0}.',
    "Mmm, I'll tease the pot with ${0}.",
    '${0}. You gonna chase me, or just stare?',
    '${0}. Wink if you think I\'m bluffing.',
    '${0}.',
  ];
  override callMessages = [
    'Call.',
    'Call. I want the reveal.',
    'Calling. Don\'t keep me waiting.',
    'Call.',
  ];
  override cardMessages = [
    'Dealer, swap me {0}.',
    'New card, please: {0}.',
    'I want {0}. Don\'t judge my taste.',
    'Dealer, trade me for {0}.',
  ];
  override foldMessages = ['Fine. I fold. Don\'t look so smug.'];
  override gameOverMessages = ["That’s it, I’m out. Keep the memories."];
  override imageMessages = [
    "Ugh. Blouse off. That buys me one more hand.",
    "Skirt goes. The pot better be worth it.",
    "Bra too? You better not blink.",
    "Heels off. Don’t act like you weren’t hoping.",
  ];
  override outMessages = [
    "No more. I’m out of clothes and patience.",
  ];
  override loseMessages = [
    "Don’t gloat. I was *definitely* bluffing.",
    "Okay, you got me. Next hand’s mine.",
    "I wanted to see if you'd bite. And you did.",
    "Ugh. The cards hate me, but you don't have to.",
  ];
  override noCardsMessages = ["I'm good. I like this hand and the view."];
  override oppFoldMessages = [
    'Nice fold. I was totally bluffing. Maybe.',
    'Smart. I was pushing it.',
    'You read me? Rude.',
  ];
  override oppLoseMessages = [
    'Buy back in. I\'m not done watching.',
    'Don\'t stop now. Keep it interesting.',
  ];
  override potMessages = [
    'Pot is getting spicy.',
    'Keep it growing. I like the suspense.',
  ];
  override raiseMessages = [
    '${0}.',
    "Raise ${0}. Let’s see if you flinch.",
    '${0}. I dare you to call.',
    '${0}.',
  ];
  override revealMessages = [
    "I've got {0}. Show me yours.",
    "I've got {0}.",
    "Your turn. I've got {0}.",
  ];
  override shuffleMessages = ['Shuffle up. I like the drama.'];
  override stayMessages = ['Check.', 'Stay.', 'Check it.'];
  override winMessages = [
    'Told you. I was bluffing. Or was I?',
    'Easy money.',
    'I knew you would call. You always do.',
  ];
  override tipsyMessages = [
    "You're making me bolder than usual.",
    "Careful... I bluff better when I'm buzzed.",
  ];
}
