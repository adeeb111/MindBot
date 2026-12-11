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
