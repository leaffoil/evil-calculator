/**
 * Evil Mode taunts — short, snarky messages that react to what just happened.
 *
 * DOM-free. The random function is injectable so the picker can be unit tested
 * with a seeded RNG. The picker owns the message pools, the no-immediate-repeat
 * rule and the once-per-session chaos milestones.
 */

/** Chaos totals that trigger a one-off milestone taunt. */
export const MILESTONES = [10, 25, 50];

/** Default chance that a plain dodge or a fake wiggle produces a taunt. */
export const DEFAULT_TAUNT_CHANCE = { dodge: 0.5, fake: 0.5 };

/**
 * Message pools. Keep every line short enough for the small display pill.
 * Pools are exported so tests can assert which category a line came from.
 */
export const TAUNT_POOLS = {
  welcome: [
    "Oh good. You found me. Try to keep up.",
    "Welcome to my playground. Mind the buttons.",
    "I was hoping you'd visit. I've been practicing.",
    "Let's play a game. I'll hide, you seek.",
    "New mode, same calculator. Worse attitude.",
    "You came back. I'm touched. Suspiciously touched.",
    "Ready? Your fingers are already wrong.",
    "I've rearranged a few things. For fun.",
    "Welcome. Your patience is about to be tested.",
    "I see you like a challenge. Adorable.",
    "Let's see how long you last this time.",
    "No rules changed. Just the buttons' loyalties.",
    "You bring the math. I'll bring the chaos.",
    "Everything is fine. Nothing is where you left it.",
    "Step right up. The keys are feeling shy.",
  ],
  teleport: [
    "Nice try. It moved.",
    "That button was never there.",
    "You missed. I moved it. Obviously.",
    "Teleportation is a valid calculator feature now.",
    "It was right there a second ago.",
    "Wrong spot. Try the other wrong spot.",
    "Your finger is fast. The button is faster.",
    "Poof. Try again.",
    "That press went nowhere. Literally.",
    "I relocated your click. You're welcome.",
    "The button has places to be.",
    "You're chasing ghosts now.",
    "It moved. You didn't. That's the game.",
    "Swing and a miss.",
    "That key just learned to vanish.",
  ],
  swap: [
    "Swapped. You'll figure it out.",
    "That's not the button you wanted.",
    "Two keys traded places. Guess which.",
    "The keypad is doing its own thing.",
    "I shuffled the deck. You're still losing.",
    "Wrong key. Right chaos.",
    "They swapped. You blinked.",
    "That press belongs to someone else now.",
    "Musical chairs, but for buttons.",
    "I moved two. You found neither.",
    "The layout is a suggestion.",
    "That key is not where it used to be.",
    "Swap! Your muscle memory is useless.",
    "The buttons are unionizing.",
    "Everything is in its wrong place.",
  ],
  dodgeSeq: [
    "It ran. Then it ran again.",
    "You can't catch what won't sit still.",
    "That key is doing cardio.",
    "It dodged, then doubled down.",
    "You're not chasing a button. You're chasing a rumor.",
    "It moved twice. You missed twice.",
    "The key is gone. The key is back. The key is gone.",
    "That was a whole escape sequence.",
    "Your click is playing tag with the layout.",
    "It zigged. Then it zagged. You stood there.",
    "The button is faster than your ambition.",
    "A little dance, just for you.",
    "It left. Then it left again.",
    "You're not even close. It's cute.",
    "That key has commitment issues.",
  ],
  fake: [
    "Just kidding. It stayed.",
    "Psych. That one counts.",
    "Did it move? No. Did you flinch? Yes.",
    "The wiggle was free. The press is yours.",
    "I thought about moving it. I changed my mind.",
    "Fake-out. You fell for it.",
    "It twitched. You hesitated. I win.",
    "Nothing moved. Your confidence did.",
    "That was a warning wiggle.",
    "You got the press. Don't get used to it.",
    "It stayed put. How disappointing for you.",
    "A little shimmy, then mercy.",
    "That key is a tease.",
    "You pressed it. I allowed it. Remember that.",
    "Wiggle, wiggle. Still there. Somehow.",
  ],
  pity: [
    "Fine. Have this one.",
    "You've suffered enough. Here.",
    "I'm bored of winning. Take the press.",
    "Consider this a participation trophy.",
    "The calculator pities you. Use it wisely.",
    "One free pass. Don't make it weird.",
    "Even I have limits. Apparently.",
    "You earned it. Barely.",
    "I'll allow it. This once.",
    "That one's on the house.",
    "Your persistence is almost impressive. Almost.",
    "A charitable press. Savor it.",
    "I'm letting you win. Don't tell anyone.",
    "Mercy, delivered lukewarm.",
    "There. Happy? Don't answer that.",
  ],
  milestone10: [
    "Ten dodges. You're officially committed.",
    "Double digits. I'm almost impressed.",
    "Ten misses. That's a lifestyle now.",
    "You've reached ten. There's no prize.",
    "Ten. The chaos is settling in.",
    "A perfect ten. Of dodges. Not accuracy.",
    "Ten buttons dodged. Your finger is tired.",
    "Ten. I could do this all day.",
    "Double digits of defiance. Cute.",
    "Ten dodges. The keypad sends its regards.",
    "Ten. You're getting predictable.",
    "Ten misses and counting. Keep going.",
  ],
  milestone25: [
    "Twenty-five. This is a relationship now.",
    "A quarter century of dodges. Congratulations?",
    "Twenty-five misses. I'm flattered.",
    "You've hit twenty-five. Still no refund.",
    "Twenty-five. Your patience is legendary.",
    "A silver anniversary of wrong buttons.",
    "Twenty-five dodges. The layout barely knows you.",
    "You're really committed to this losing strategy.",
    "Twenty-five. I should start charging rent.",
    "Quarter-century chaos. Not bad.",
    "Twenty-five. The buttons are thriving.",
    "At twenty-five, it's no longer an accident.",
  ],
  milestone50: [
    "Fifty. You've made this personal.",
    "Half a hundred dodges. That's dedication.",
    "Fifty misses. I'm running out of insults.",
    "You've reached fifty. The keypad fears nothing.",
    "Fifty. This is your life now.",
    "A golden jubilee of wrong presses.",
    "Fifty dodges. Your finger deserves a medal.",
    "You've hit fifty. There's no exit.",
    "Fifty. I'd say I'm sorry, but I'm not.",
    "Half a century of chaos. Impressive.",
    "Fifty misses. The buttons are winning.",
    "Fifty. At this point, just enjoy the ride.",
  ],
};

/**
 * Create a taunt picker.
 *
 * @param {object} [opts]
 * @param {function} [opts.random=Math.random] injectable RNG for tests
 * @param {{dodge?: number, fake?: number}} [opts.chance] override trigger odds
 * @returns {{pick: function, reset: function}}
 */
export function createTauntPicker({ random = Math.random, chance = {} } = {}) {
  const chances = { ...DEFAULT_TAUNT_CHANCE, ...chance };
  let lastLine = null;
  const firedMilestones = new Set();

  /** Choose a line from one pool, never the same line as the previous pick. */
  function pickLine(poolName) {
    const pool = TAUNT_POOLS[poolName];
    if (!pool || pool.length === 0) return null;

    let index = Math.floor(random() * pool.length);
    if (index >= pool.length) index = pool.length - 1; // guard a stray 1.0
    if (pool.length > 1 && pool[index] === lastLine) {
      index = (index + 1) % pool.length;
    }
    lastLine = pool[index];
    return lastLine;
  }

  /** The highest milestone reached but not yet fired, or null. */
  function pendingMilestone(chaosTotal) {
    if (typeof chaosTotal !== 'number' || !Number.isFinite(chaosTotal)) return null;
    let reached = null;
    for (const milestone of MILESTONES) {
      if (chaosTotal >= milestone && !firedMilestones.has(milestone)) {
        reached = milestone;
      }
    }
    return reached;
  }

  /**
   * Pick a taunt for one event.
   *
   * Priority: welcome -> chaos milestone -> pity -> fake -> dodge.
   * Plain dodges and fakes are chance-gated; pity, milestones and welcome
   * always produce a line. Anything that is not a real Evil Mode outcome
   * returns null.
   *
   * @param {object} [event]
   * @param {string} [event.move] roll() move type
   * @param {boolean} [event.pityTriggered]
   * @param {number} [event.chaosTotal]
   * @param {boolean} [event.welcome] entering Evil Mode
   * @returns {string|null}
   */
  function pick({ move, pityTriggered, chaosTotal, welcome = false } = {}) {
    if (welcome) return pickLine('welcome');

    const isDodge = move === 'teleport' || move === 'swap' || move === 'dodgeSeq';
    if (!isDodge && move !== 'fake' && move !== 'goThrough') return null;

    // A milestone beats the ordinary dodge line for that press.
    const milestone = pendingMilestone(chaosTotal);
    if (milestone !== null) {
      // If several thresholds were crossed at once, suppress the lower ones.
      for (const m of MILESTONES) if (m <= chaosTotal) firedMilestones.add(m);
      return pickLine(`milestone${milestone}`);
    }

    if (pityTriggered === true) return pickLine('pity');

    if (move === 'fake') {
      if (random() >= chances.fake) return null;
      return pickLine('fake');
    }

    if (random() >= chances.dodge) return null;
    return pickLine(move);
  }

  /** Forget the last line and the fired milestones (new Evil session). */
  function reset() {
    lastLine = null;
    firedMilestones.clear();
  }

  return { pick, reset };
}
