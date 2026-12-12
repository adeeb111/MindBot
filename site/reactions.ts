/* Reactions in the chat screen (site/chat-view.ts), kept apart from the screen so they can be tested on their own.
   - MindBot's mark under your message: 👀 as soon as it starts on it, then a small ✓ once it has answered. A turn
     that failed keeps no mark.
   - Your reaction on its reply: 👍 is a like, 👎 is feedback it learns from (both go through bot.feedback). The
     same reaction again changes nothing and sends nothing. */

export type Mark = 'seen' | 'done';
export type Reaction = 'up' | 'down';

export const MARKS: Record<Mark, { emoji: string; label: string }> = {
  seen: { emoji: '👀', label: 'MindBot is on it' },
  done: { emoji: '✓', label: 'Answered' },
};
export const REACTIONS: Record<Reaction, { emoji: string; label: string }> = {
  up: { emoji: '👍', label: 'Good reply' },
  down: { emoji: '👎', label: 'Not a good reply' },
};

/** MindBot's mark under a message of yours: null for no mark. */
export function markFor(turn: { me: string; reply?: unknown; failed?: boolean }, working: boolean): Mark | null {
  if (!turn.me || turn.failed) return null;
  if (working) return 'seen';
  return turn.reply ? 'done' : null;
}

/** Your reaction on a reply: what it becomes, and the feedback to send (null: nothing to send). */
export function react(current: Reaction | undefined, next: Reaction): { rated: Reaction; feedback: { up: boolean } | null } {
  if (current === next) return { rated: current, feedback: null };
  return { rated: next, feedback: { up: next === 'up' } };
}

/* Tapbacks: tap or click a message (yours or MindBot's) and it lifts a little with a small bar of reactions beside
   it. Tap one to put it on the message as a badge on its corner, tap it again to take it off. On MindBot's reply, ❤
   and 👍 are a like and 👎 is feedback it learns from (through bot.feedback); the others, and anything on your own
   message, are only kept with the chat. Taking a reaction off sends nothing. */
export type Tapback = 'love' | 'up' | 'down' | 'laugh' | 'ask';
export const TAPBACKS: { id: Tapback; emoji: string; label: string }[] = [
  { id: 'love', emoji: '❤️', label: 'Love' },
  { id: 'up', emoji: '👍', label: 'Like' },
  { id: 'down', emoji: '👎', label: 'Dislike' },
  { id: 'laugh', emoji: '😂', label: 'Funny' },
  { id: 'ask', emoji: '❓', label: 'Question' },
];
export const tapbackOf = (id: string | undefined) => TAPBACKS.find(x => x.id === id);

/** A tap on a reaction: what the message carries after it, and the feedback to send (null: nothing). */
export function tapback(current: Tapback | undefined, next: Tapback, onReply: boolean): { now: Tapback | undefined; feedback: { up: boolean } | null } {
  if (current === next) return { now: undefined, feedback: null };
  if (!onReply) return { now: next, feedback: null };
  return { now: next, feedback: next === 'down' ? { up: false } : next === 'up' || next === 'love' ? { up: true } : null };
}
