// Every word the player sees, in English and French.
// The French follows Canadian usage: RCR, 911, no space before ! and ?.
// \u00a0 is a space that never breaks across two lines.

const NEWS_EN = 'https://www.heartandstroke.ca/what-we-do/media-centre/news-releases/more-cardiac-arrests-are-occurring-and-few-survive';
const DOUBLE_EN = 'https://www.heartandstroke.ca/how-you-can-help/advocate/restart-a-heart';
const COURSE_EN = 'https://www.heartandstroke.ca/how-you-can-help/learn-cpr';
const NEWS_FR = 'https://www.coeuretavc.ca/ce-que-nous-faisons/centre-des-medias/communiques-de-presse/les-arrets-cardiaques-sont-plus-frequents-et-peu-y-survivent';
const DOUBLE_FR = 'https://www.coeuretavc.ca/comment-vous-pouvez-aider/militez-pour-la-sante/r%C3%A9animer-un-c%C5%93ur-';
const COURSE_FR = 'https://www.coeuretavc.ca/comment-vous-pouvez-aider/apprenez-la-rcr';

const link = (href, words) => `<a href="${href}" target="_blank" rel="noopener">${words}</a>`;
const credit = (from, modified) =>
  `${from[0]} ${link('https://github.com/MervinR07/open-anatomy-3d', 'open-anatomy-3d')}, ${from[1]} BodyParts3D © The Database Center for Life Science, ${link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')}, ${modified}`;

export const TEXT = {
  en: {
    description: 'Press one key to keep someone\u2019s brain alive. A two-minute lesson in why CPR must not stop.',
    stage: 'A see-through 3D body. Blood lights up the arteries and the brain each time you press.',
    loading: 'Preparing the body',
    noWebgl: 'This needs 3D graphics (WebGL), and your browser has it turned off. Try the latest Chrome, Edge or Firefox on a computer.',

    title: 'Be the Heart',
    intro: 'Someone is about to collapse. You get one key to keep their brain alive.',
    introTouch: 'Someone is about to collapse. You get one finger to keep their brain alive.',
    start: 'Press SPACE to begin',
    startTouch: 'Tap to begin',
    startNote: 'About two minutes, better with sound. This is a simplified lesson, not medical training.',
    soundOn: 'Sound on',
    soundOff: 'Sound off',
    language: 'Language',
    credit: credit(['Anatomy:', 'from'], 'modified'),

    rateUnit: 'presses a minute',
    clock: 'Help arrives in',
    flowUnit: 'blood to the brain',

    stopped: 'Their heart just stopped.',
    callMain: 'Call for help first.',
    callSmall: 'Dial 911, or your local emergency number.',
    nowPress: 'Now press SPACE.',
    nowTap: 'Now tap the screen.',
    youAre: 'You are the heart.',

    keepPressing: 'Press SPACE. Keep going.',
    keepTapping: 'Tap. Keep going.',
    followRing: 'Follow the ring on the chest.',
    firstMain: 'That push moved blood.',
    firstSmall: 'Watch it travel to the brain.',
    faster: 'Faster.',
    fasterSmall: 'Two presses every second, almost.',
    slower: 'A little slower.',
    slowerSmall: 'The heart needs time to refill.',
    rhythm: 'That is the rhythm.',
    rhythmSmall: 'Stay there. The brain is lighting up.',

    askMain: 'You are about to stop for five seconds.',
    askSmall: 'What will happen to the blood reaching the brain?',
    answers: ['Not much', 'It drops by half', 'It almost stops'],
    handsOff: 'Hands off. Don\u2019t press.',
    guessedRight: 'You guessed right. It almost stops.',
    almostStops: 'It almost stops.',
    fell: (from, to) => `In five seconds, blood flow fell from ${from}% to ${to}%.`,
    slipped: 'You pressed! That is a good instinct. Even so, watch what pauses do.',
    keptMoving: 'You kept pressing, so blood kept moving.',
    keptMovingSmall: 'Without you, it almost stops in five seconds.',

    dontStop: 'Don\u2019t stop.',
    dontStopSmall: 'Every pause starves the brain of blood.',
    gasp: 'They gasp. It is not breathing.',
    gaspSmall: 'Gasps can happen without a heartbeat. Keep pressing.',
    bringBack: 'Bring it back.',
    bringBackSmall: 'It takes several presses to rebuild the flow.',
    slowerKeep: 'Slower. Let it refill.',
    almost: 'Almost there.',
    almostSmall: 'You can hear the ambulance.',
    good: 'Good. Keep going.',

    endGood: 'Help is here.\nYou kept the blood moving.',
    endGoodSmall: 'For one minute, you did the work of a heart.',
    endFast: 'Help is here.\nYou were going too fast.',
    endFastSmall: 'Blood moved, but above 120 a minute the heart has less time to refill. Follow the ring.',
    endSlow: 'Help is here.\nYou were going too slowly.',
    endSlowSmall: 'Blood moved, but aim for 100 to 120 a minute. Follow the ring on the chest.',
    endBad: 'Help is here.\nThe blood kept stopping.',
    endBadSmall: 'It is harder than it looks. Find the beat, and try not to stop.',
    statRate: 'presses a minute<br>(aim for 100 to 120)',
    statRhythm: 'of presses<br>in rhythm',
    statPause: 'longest<br>pause',
    statGood: 'of the time,<br>good blood flow',
    chart: 'Blood reaching the brain during your minute. Every dip is a pause or a lost beat.',
    chartYou: 'you',
    chartNobody: 'if nobody had pressed',
    fact: `In Canada, about 60,000 cardiac arrests happen outside a hospital each year. That is one every nine minutes, and only one person in 10 survives. CPR and a defibrillator can double the chance. Source: Heart &amp; Stroke, ${link(NEWS_EN, 'numbers')} and ${link(DOUBLE_EN, 'survival')}.`,
    limits: 'You learned the beat and why pauses matter. A real course teaches the rest: pressing about 5 cm deep, in the centre of the chest. The numbers above come from a simplified model.',
    again: 'Try again',
    course: link(COURSE_EN, 'Learn CPR properly'),

    studyBefore: 'Before you play',
    studyAfter: 'Now that you have played',
    studyNote: 'Three quick questions. Nothing is saved or sent.',
    studyRate: 'During CPR, how many times a minute should you press?',
    studyStop: 'If you stop pressing for five seconds, what happens to the blood reaching the brain?',
    studySkip: 'Leave it empty if you don\u2019t know.',
    studyUnsure: 'I don\u2019t know',
    studySure: 'How sure are you that you would try CPR on a stranger?',
    studySureLow: 'not sure at all',
    studySureHigh: 'completely sure',
    studyGo: 'Continue',
    studyNext: 'Three last questions',
    studyDone: 'Finish',
    studyThanks: 'Thank you.',
    studyCopyNote: 'Copy this line and send it to the person running the test.',
    studyCopy: 'Copy',
    studyCopied: 'Copied',
  },

  fr: {
    description: 'Une seule touche pour garder un cerveau en vie. Une leçon de deux minutes pour comprendre pourquoi une RCR ne doit pas s\u2019arrêter.',
    stage: 'Un corps transparent en 3D. Le sang illumine les artères et le cerveau à chaque compression.',
    loading: 'Préparation du corps',
    noWebgl: 'Cette page a besoin du graphisme 3D (WebGL), qui est désactivé dans votre navigateur. Essayez la dernière version de Chrome, Edge ou Firefox sur un ordinateur.',

    title: 'Soyez le cœur',
    intro: 'Quelqu\u2019un va s\u2019effondrer. Vous avez une seule touche pour garder son cerveau en vie.',
    introTouch: 'Quelqu\u2019un va s\u2019effondrer. Vous avez un seul doigt pour garder son cerveau en vie.',
    start: 'Appuyez sur ESPACE',
    startTouch: 'Touchez pour commencer',
    startNote: 'Environ deux minutes, de préférence avec le son. C\u2019est une leçon simplifiée, pas une formation médicale.',
    soundOn: 'Son activé',
    soundOff: 'Son coupé',
    language: 'Langue',
    credit: credit(['Anatomie\u00a0:', 'd\u2019après'], 'modifié'),

    rateUnit: 'compressions par minute',
    clock: 'Les secours arrivent dans',
    flowUnit: 'de sang au cerveau',

    stopped: 'Son cœur vient de s\u2019arrêter.',
    callMain: 'D\u2019abord, appelez à l\u2019aide.',
    callSmall: 'Composez le 911, ou votre numéro d\u2019urgence local.',
    nowPress: 'Maintenant, appuyez sur ESPACE.',
    nowTap: 'Maintenant, touchez l\u2019écran.',
    youAre: 'Vous êtes le cœur.',

    keepPressing: 'Appuyez sur ESPACE. Continuez.',
    keepTapping: 'Touchez l\u2019écran. Continuez.',
    followRing: 'Suivez l\u2019anneau sur la poitrine.',
    firstMain: 'Vous avez fait circuler le sang.',
    firstSmall: 'Regardez-le monter jusqu\u2019au cerveau.',
    faster: 'Plus vite.',
    fasterSmall: 'Presque deux compressions par seconde.',
    slower: 'Un peu moins vite.',
    slowerSmall: 'Le cœur a besoin de temps pour se remplir.',
    rhythm: 'C\u2019est le bon rythme.',
    rhythmSmall: 'Gardez-le. Le cerveau s\u2019illumine.',

    askMain: 'Vous allez vous arrêter pendant cinq secondes.',
    askSmall: 'Qu\u2019arrivera-t-il au sang qui va au cerveau?',
    answers: ['Pas grand-chose', 'Il diminue de moitié', 'Il s\u2019arrête presque'],
    handsOff: 'On arrête. N\u2019appuyez plus.',
    guessedRight: 'Bien vu. Le sang s\u2019arrête presque.',
    almostStops: 'Le sang s\u2019arrête presque.',
    fell: (from, to) => `En cinq secondes, le débit est passé de ${from}\u00a0% à ${to}\u00a0%.`,
    slipped: 'Vous avez appuyé! C\u2019est un bon réflexe. Voyez quand même l\u2019effet d\u2019une pause.',
    keptMoving: 'Vous avez continué, donc le sang a circulé.',
    keptMovingSmall: 'Sans vous, il s\u2019arrête presque en cinq secondes.',

    dontStop: 'N\u2019arrêtez pas.',
    dontStopSmall: 'Chaque pause prive le cerveau de sang.',
    gasp: 'Un râle n\u2019est pas une respiration.',
    gaspSmall: 'On peut râler sans que le cœur batte. Continuez.',
    bringBack: 'Relancez le débit.',
    bringBackSmall: 'Il faut plusieurs compressions pour le rétablir.',
    slowerKeep: 'Moins vite. Laissez-le se remplir.',
    almost: 'On y est presque.',
    almostSmall: 'Vous entendez l\u2019ambulance.',
    good: 'Bien. Continuez.',

    endGood: 'Les secours sont là.\nLe sang a continué de circuler.',
    endGoodSmall: 'Pendant une minute, vous avez fait le travail d\u2019un cœur.',
    endFast: 'Les secours sont là.\nVous alliez trop vite.',
    endFastSmall: 'Le sang a circulé, mais au-delà de 120 par minute, le cœur a moins de temps pour se remplir. Suivez l\u2019anneau.',
    endSlow: 'Les secours sont là.\nVous alliez trop lentement.',
    endSlowSmall: 'Le sang a circulé, mais visez 100 à 120 par minute. Suivez l\u2019anneau sur la poitrine.',
    endBad: 'Les secours sont là.\nLe sang s\u2019est souvent arrêté.',
    endBadSmall: 'C\u2019est plus difficile qu\u2019il n\u2019y paraît. Trouvez le rythme et essayez de ne pas vous arrêter.',
    statRate: 'compressions par minute<br>(visez 100 à 120)',
    statRhythm: 'des compressions<br>en rythme',
    statPause: 'plus longue<br>pause',
    statGood: 'du temps,<br>bon débit sanguin',
    chart: 'Le sang qui atteint le cerveau pendant votre minute. Chaque creux est une pause ou un rythme perdu.',
    chartYou: 'vous',
    chartNobody: 'si personne n\u2019avait appuyé',
    fact: `Au Canada, environ 60\u00a0000 arrêts cardiaques surviennent hors de l\u2019hôpital chaque année. C\u2019est un toutes les neuf minutes, et une seule personne sur 10 survit. La RCR et un défibrillateur peuvent doubler les chances. Source\u00a0: Cœur + AVC, ${link(NEWS_FR, 'chiffres')} et ${link(DOUBLE_FR, 'survie')}.`,
    limits: 'Vous connaissez le rythme et l\u2019effet des pauses. Un vrai cours enseigne le reste\u00a0: appuyer d\u2019environ 5\u00a0cm, au centre de la poitrine. Les chiffres ci-dessus viennent d\u2019un modèle simplifié.',
    again: 'Recommencer',
    course: link(COURSE_FR, 'Suivre un vrai cours de RCR'),

    studyBefore: 'Avant de jouer',
    studyAfter: 'Maintenant que vous avez joué',
    studyNote: 'Trois questions rapides. Rien n\u2019est enregistré ni envoyé.',
    studyRate: 'Pendant une RCR, combien de fois par minute faut-il appuyer?',
    studyStop: 'Si vous arrêtez d\u2019appuyer pendant cinq secondes, quel est l\u2019effet sur le sang qui va au cerveau?',
    studySkip: 'Laissez vide si vous ne savez pas.',
    studyUnsure: 'Je ne sais pas',
    studySure: 'À quel point pensez-vous que vous tenteriez une RCR sur une personne inconnue?',
    studySureLow: 'pas du tout',
    studySureHigh: 'tout à fait',
    studyGo: 'Continuer',
    studyNext: 'Trois dernières questions',
    studyDone: 'Terminer',
    studyThanks: 'Merci.',
    studyCopyNote: 'Copiez cette ligne et envoyez-la à la personne qui mène le test.',
    studyCopy: 'Copier',
    studyCopied: 'Copié',
  },
};

export const LANGUAGES = Object.keys(TEXT);

// ?lang=fr wins, then the browser's language, then English.
export function pickLanguage(query, browser = []) {
  if (LANGUAGES.includes(query)) return query;
  for (const tag of browser) {
    const base = tag.toLowerCase().split('-')[0];
    if (LANGUAGES.includes(base)) return base;
  }
  return 'en';
}
