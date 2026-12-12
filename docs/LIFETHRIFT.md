# LifeThrift's part

What LifeThrift gives MindBot, and what stays in LifeThrift.

```
 question ──► MindBot reads it (src/money.ts)           LifeThrift works it out (Host.money)
              kind · amount · period · about ─────────► its own records, whole cents
              words the reply  ◄──────────────────────── { answer, why[], check }
```

## In MindBot

| Part | Where | What it does |
| --- | --- | --- |
| Money words | `education/foundations-money.json` | Compounding, ACB, contribution room, lakh and crore, tax slips, registered accounts, currencies, kinds of shop |
| Amounts | `amountsIn`, `amountOf` | `$1,250.50`, `Tk 10k`, `৳1,50,000`, `1.5 lakh`, `₹2 crore`, `CAD 40`, in hundredths |
| Periods | `periodOf` | today, yesterday, this/last week, month, year, since January, in March, past 30 days |
| Kinds | `moneyQuestion` | spend, afford, due, refund, goal, sent home; only with "I", "my", "we" |
| Reply shape | `moneyWords` | Answer first, at most three reasons, then one line to check |
| Yearly limits | `ruleAnswer`, `src/money-rules.json` | TFSA, RRSP, FHSA: only listed years, each with source and checked date |

## Kept out of MindBot

- **The money maths.** Tax estimates, payoff, budgets, goals, remittance totals. These stay in LifeThrift, in whole cents and tested there. MindBot never estimates someone's money; with no `Host.money`, the question is not taken.
- **Shop names.** No package carries product or company names. LifeThrift's merchant table (about 270 shops in Canada, the US, the UK, Europe, Bangladesh and India) matches `about` to its own categories.
- **Tax tables.** Brackets and credits change every year and depend on the province. LifeThrift has them with sources; MindBot asks.

## The adapter (in LifeThrift, when MindBot goes in)

```ts
createMindBot({ space: 'lifethrift', host: {
  about: 'LifeThrift: your money and daily life, offline.',
  money: async q => {
    /* q.kind, q.from, q.to, q.about, q.amount: call the app's own commands (spending, afford, upcoming, refunds,
       goals, remit) and return null when the answer isn't known */
    return { answer: '$84.20 on coffee last month.', why: ['12 visits', 'up $10 on October'] };
  },
} });
```

Rules for the adapter:
- Return `null` rather than a guess.
- `answer` is one short sentence with the number in it.
- `why` lines are short and plain. No account numbers; at most the last 4 card digits.
- `check` is for what the person should look at, such as payments not sorted yet.

## Visible learning

When MindBot learns from the person (a word, a shortcut, a correction), it follows the same pattern as LifeThrift's category rules:

1. **Listed.** Everything learned has one place where it can be seen.
2. **Previewed.** Before a change applies to past items, it shows what would change.
3. **Undoable.** Each change can be undone on its own, and nothing is learned silently.

## Keep in step

`src/money-rules.json` is copied from LifeThrift's `modules/tax/src/limits.rs`. When a new year's limit is published, update both, with the new checked date.
