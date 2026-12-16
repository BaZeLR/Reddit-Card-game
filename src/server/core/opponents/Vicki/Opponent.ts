import { Character } from '../../StandardCharacter';

export class Opponent extends Character {
  override name = 'Victoria';
  override brashness = -1;
  override skill: Character['skill'] = 'regular';
  override bluff = -1;
  override strategy: Character['strategy'] = 'cfr';
  override alternateStrategy: Character['alternateStrategy'] = 'equity';
  override switchRate = 25;
  override verbosity: Character['verbosity'] = 'chatty';
  override lewdness: Character['lewdness'] = 'playful';
  override drinkPolicy: Character['drinkPolicy'] = 'later';
  override images = 'V.dat';
  override portrait = 'Vportrait.png';
  override media = [
    'V_images/V1.png',
    'V_images/V2.png',
    'V_images/V3.png',
    'V_images/V4.png',
    'V_images/V5.png',
    'V_images/V6.png',
  ];
  override wardrobeItems = ['pink panties', 'pink bra', 'tee', 'yoga pants'];
  override betMessages = [
    '${0}.',
    "I'll raise by ${0}.",
    '${0} more, sound good?',
    '${0}, just to add a bit of spice.',
    '${0}.',
  ];
  override callMessages = ['Call.', 'Call, I guess.', 'Calling.', 'Call.', 'Call!'];
  override cardMessages = ['Dealer? Can I get {0}?'];
  override foldMessages = ['Well this hand is quickly going nowhere. Fold.'];
  override gameOverMessages = ["Oh.. well! I'm better at this then I thought! Cool!"];
  override imageMessages = [
    "Uhm, I guess I'll buy back in with my shirt then.",
    'Pants too? Well, I can still win this thing, right?',
    "I'm starting to regret not wearing more. I could have at least brought socks..",
    "Hah... okay, well. Uhm, I'm still getting a bit more money for this, right? I can still win this.",
    "...Honestly, between being almost burnt to death, frozen to death, having a goddess put a bounty on me and forced to make friends with murderers and crazy people, this isn't the worst thing that's happened to me this week. Not by a long shot.",
  ];
  override outMessages = [
    "So... I've got nothing else to sell. Which means I'm out. Unless you've got any /other/ ideas...",
  ];
  override loseMessages = [
    'Damn it! I thought I had you, too.',
    "Don't be so smug. I'm totally gonna get you, next hand.",
    'Can I get a do-over?',
    'What is with my luck lately? My god!',
    "... You're not reading my mind over there, are you? Victor does that sometimes. ...I don't play cards with him any more.",
    "I just can't win at this, can I?",
    'Ugh. Next time is my time.',
    "Fine! Fine! You don't have to gloat about it.",
    "Yeah yeah, you're the big winner, I know I know.",
    "Okay, you got me there. Totally wasn't expecting that hand.",
    "Man, I can't catch a break, huh?",
  ];
  override noCardsMessages = ["I'm good, dealer."];
  override oppFoldMessages = [
    'Awesome! Keep doing that!',
    "There's no shame in folding! Good choice.",
    'So I get the pot? Cool!',
    "Don't worry, I'd probably have folded too.",
    'Great choice! Do more of that!',
    "Hee! That's what I like to hear.",
    "Aw! All for me? You shouldn't have.",
  ];
  override oppLoseMessages = [
    "So I get your money, /and/ I get to see you naked. Isn't this game awesome?",
    "C'mon! If I gotta strip, you gotta strip too. Buy back in with something, would you?",
    'Are you gonna buy back in? Give me a little something to look at.',
    "That's right. C'mon, you've got a nice body. Show it off a little, huh?",
    "This is getting a bit... perverted, isn't it? Not that I'm saying we should stop!",
  ];
  override potMessages = [
    'Cool, the pot keeps growing.',
    'Dealer! Next hand, please.',
    "I'm gonna get the whole pot, just you wait and see.",
    "I like the build up. Don't you?",
  ];
  override raiseMessages = [
    '${0}.',
    "I'll raise ${0}.",
    '${0}. You can match that, right?',
    "Let's go with ${0} more.",
    '${0}!',
    "I'll raise ${0}.",
    "I'll raise ${0}.",
    'Just a little more for the pot. ${0}.',
    "I don't want to go crazy, but ${0}.",
    "I swear I'm not trying to bait you or anything, but I am gonna put ${0} more on the pile.",
  ];
  override revealMessages = [
    "Alright, I've got {0}. What about you?",
    "Let's see how this turned out, huh? I've got {0}.",
    "I've got {0}. Your turn.",
    "I've got {0}.",
    "Uhm, let's see. I've got {0}, and you?",
    "I'm putting {0} against yours.",
  ];
  override shuffleMessages = ['Dealer, could you shuffle the deck?'];
  override stayMessages = [
    "I'll stay.",
    'Stay.',
    'Check.',
    'Check it.',
    'Staying here.',
    'Checking.',
    'Stay.',
  ];
  override winMessages = [
    'You totally fell for it, huh?',
    "Don't feel bad, I'm sure you'll get it next time! If I go and drop dead first, I mean.",
    "Hah! I'm not so bad at this, huh?",
    'Ooh! That must have stung.',
    'God, this is a lot of cash. I almost feel kinda bad for taking it from you.',
    "Honestly? I used to play this a bit when I was in highschool. I'm not totally amateur after all, huh?",
    "C'mon, you didn't lose yet. You can still win it back, right?",
    "Ooh... I love that little rush you get from winning.",
    'Sweet! Your money is totally mine.',
  ];
  override flirtMessages = [
    "Uhm, could you do that a tiny bit slower? Like, a lot slower?",
    "Toss it over here! I'll even let you come get it later.",
  ];
  override mockMessages = [
    "Hehe, is that how you usually pay for a night out?",
    "Okay, be honest. Did you practice losing like that in a mirror?",
  ];
  override arousedMessages = [
    "Oh, wow. I was gonna say something really clever, too.",
    "I love how you thought I'd be looking at my cards right now.",
  ];
  override turnedOnMessages = [
    "Uhm, wow. I'm actually getting turned on watching you do that.",
    "Okay, you got me. I'm squeezing my knees together over here.",
  ];
  override drunkMessages = [
    "Two drinks on you and I'm flirting out loud. Awesome.",
    "Another one? Hehe, okay, but you're doing the math from now on.",
  ];
  override physicalMessages = [
    "Oh my god, is that for me? Hehe, I kinda want to take a bow.",
    "So, uhm... I guess I can skip asking if you're having fun?",
  ];
  override refuseMessages = [
    "Uhm, let's wait till things get a little crazy, okay?",
    "Hehe, later! I wanna see how bold you are while I'm sober.",
  ];
  override tipsyMessages = [
    "You're buying me a drink? Hehe, okay, I feel a little spoiled.",
    "Thanks! Wow, that goes straight to my head. Is my face pink?",
    "Whew... okay, you are kind of distracting right now.",
    "If you keep buying drinks, I'm not sure I'll stay focused on the cards.",
    "Mmm. You're making this game feel a little warmer than it should.",
    "Careful... I'm getting bold, and not just with my bets.",
    "Alright, I am officially tipsy. Try not to stare too much.",
  ];
}
