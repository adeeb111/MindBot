# Third-party notices

## Word tables for reading how people type

`src/plain-words.json`:
- Word tables (chat words, contractions, common misspellings, common words and names) from PyBot,
  https://github.com/huggingface/pybot, `bot/understanding/lexicon.py`, Copyright Hugging Face, Apache License 2.0
  (https://www.apache.org/licenses/LICENSE-2.0). Changed: read out of the Python source into JSON; no code was copied.
- The order of the 30,000 most frequent English words from SymSpell's `frequency_dictionary_en_82_765.txt`,
  https://github.com/wolfgarbe/SymSpell, Copyright (c) 2018 Wolf Garbe, MIT licence. Changed: words only, counts removed.
- `src/moves.ts` follows ideas from PyBot's `bot/compose` and `bot/memory` modules (reactions to an answer,
  news and setbacks said back, "just let me vent", hand-offs, people named in chat); its word lists are adapted from
  them and its replies are new. Apache License 2.0.

## The Stoics (Ask's built-in pack)

`src/stoic.json`: public-domain texts from Project Gutenberg (through the GITenberg mirror), the words only,
without Project Gutenberg's header, footer or licence, which do not apply once they are removed:
- Marcus Aurelius, *Meditations*, translated by Meric Casaubon (Project Gutenberg #2680);
- Epictetus, *The Enchiridion*, translated by Thomas Wentworth Higginson, 1865 (Project Gutenberg #45109);
- *A Selection from the Discourses of Epictetus*, translated by George Long (Project Gutenberg #10661).

