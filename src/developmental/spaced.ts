/* Spaced review and levels for the Academy.
   Each item has a review card. A correct answer pushes the next review further out; a wrong one brings it back to a
   day. Retention is measured on reviews that were actually due, so it says how much MindBot keeps over time. */

export type Card = { item: string; domain: string; interval: number; ease: number; due: number; reviews: number; lapses: number; streak: number };
export type ReviewLog = { item: string; domain: string; at: number; elapsedDays: number; correct: boolean };

const DAY = 86_400_000;

export function newCard(item: string, domain: string, now: number): Card {
  if (!item || !domain || !Number.isFinite(now)) throw new Error("Invalid card");
  return { item, domain, interval: 0, ease: 2.5, due: now, reviews: 0, lapses: 0, streak: 0 };
}

/** Grades one answer. quality: 0 forgot, 1 hard, 2 good, 3 easy. Returns the next card and the review log entry. */
export function review(card: Card, quality: 0 | 1 | 2 | 3, now: number): { card: Card; log: ReviewLog } {
  if (![0, 1, 2, 3].includes(quality) || !Number.isFinite(now)) throw new Error("Invalid review");
  const elapsedDays = card.reviews ? Math.max(0, (now - (card.due - card.interval * DAY)) / DAY) : 0;
  const correct = quality > 0;
  const next = { ...card, reviews: card.reviews + 1 };
  if (!correct) {
    next.lapses++; next.streak = 0; next.interval = 1; next.ease = Math.max(1.3, card.ease - 0.2);
  } else {
    next.streak++;
    next.ease = Math.min(3, Math.max(1.3, card.ease + [0, -0.15, 0, 0.1][quality]));
    next.interval = next.streak === 1 ? 1 : next.streak === 2 ? 3 : Math.round(card.interval * next.ease * (quality === 1 ? 0.8 : 1));
  }
  next.interval = Math.min(next.interval, 3650);
  next.due = now + next.interval * DAY;
  return { card: next, log: { item: card.item, domain: card.domain, at: now, elapsedDays, correct } };
}

export function due(cards: readonly Card[], now: number, limit = 50): Card[] {
  return cards.filter(c => c.due <= now).sort((a, b) => a.due - b.due || a.item.localeCompare(b.item)).slice(0, limit);
}

/** Share of answers kept after at least `minDays` since the last review, per domain. null when there is no such review yet. */
export function retention(logs: readonly ReviewLog[], minDays = 1): Record<string, { kept: number; asked: number; share: number | null }> {
  const out: Record<string, { kept: number; asked: number; share: number | null }> = {};
  for (const l of logs) {
    if (l.elapsedDays < minDays) continue;
    const row = out[l.domain] ??= { kept: 0, asked: 0, share: null };
    row.asked++; if (l.correct) row.kept++;
    row.share = row.kept / row.asked;
  }
  return out;
}

/** L1 to L7 for one domain.
    L1 started, L2 a fifth mastered, L3 two fifths, L4 three fifths, L5 four fifths,
    L6 nine tenths mastered and at least 90% kept after a week, L7 everything mastered, 95% kept after a month and the
    held-out exam passed at 95% or more. Mastered means three right in a row. */
export function level(cards: readonly Card[], logs: readonly ReviewLog[], domain: string, exam?: { right: number; asked: number }) {
  const mine = cards.filter(c => c.domain === domain);
  if (!mine.some(c => c.reviews > 0)) return { level: 0, mastered: 0, total: mine.length };
  const mastered = mine.filter(c => c.streak >= 3).length, share = mastered / mine.length;
  const week = retention(logs.filter(l => l.domain === domain), 7)[domain]?.share ?? 0;
  const month = retention(logs.filter(l => l.domain === domain), 30)[domain]?.share ?? 0;
  let value = 1;
  for (const [l, need] of [[2, 0.2], [3, 0.4], [4, 0.6], [5, 0.8]] as const) if (share >= need) value = l;
  if (value === 5 && share >= 0.9 && week >= 0.9) value = 6;
  if (value === 6 && share === 1 && month >= 0.95 && exam && exam.asked > 0 && exam.right / exam.asked >= 0.95) value = 7;
  return { level: value, mastered, total: mine.length };
}
