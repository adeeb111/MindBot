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

## Parts of speech and word senses (WordNet)

`src/lexicon.json` (built by `scripts/build-lexicon.mjs`): which of the 30,000 most frequent words can be verbs,
adjectives or adverbs, and words sharing one of a verb's or adjective's two most common senses, from WordNet 3.0
(https://wordnet.princeton.edu/), via the npm package wordnet-db. Changed: only those words and fields kept.

WordNet Release 3.0. This software and database is being provided to you, the LICENSEE, by Princeton University under
the following license. By obtaining, using and/or copying this software and database, you agree that you have read,
understood, and will comply with these terms and conditions.: Permission to use, copy, modify and distribute this
software and database and its documentation for any purpose and without fee or royalty is hereby granted, provided that
you agree to comply with the following copyright notice and statements, including the disclaimer, and that the same
appear on ALL copies of the software, database and documentation, including modifications that you make for internal
use or for distribution. WordNet 3.0 Copyright 2006 by Princeton University. All rights reserved. THIS SOFTWARE AND
DATABASE IS PROVIDED "AS IS" AND PRINCETON UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES, EXPRESS OR IMPLIED. BY WAY
OF EXAMPLE, BUT NOT LIMITATION, PRINCETON UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES OF MERCHANT- ABILITY OR
FITNESS FOR ANY PARTICULAR PURPOSE OR THAT THE USE OF THE LICENSED SOFTWARE, DATABASE OR DOCUMENTATION WILL NOT INFRINGE
ANY THIRD PARTY PATENTS, COPYRIGHTS, TRADEMARKS OR OTHER RIGHTS. The name of Princeton University or Princeton may not be
used in advertising or publicity pertaining to distribution of the software and/or database. Title to copyright in this
software, database and any associated documentation shall at all times remain with Princeton University and LICENSEE
agrees to preserve same.

## The Stoics (Ask's built-in pack)

`src/stoic.json`: public-domain texts from Project Gutenberg (through the GITenberg mirror), the words only,
without Project Gutenberg's header, footer or licence, which do not apply once they are removed:
- Marcus Aurelius, *Meditations*, translated by Meric Casaubon (Project Gutenberg #2680);
- Epictetus, *The Enchiridion*, translated by Thomas Wentworth Higginson, 1865 (Project Gutenberg #45109);
- *A Selection from the Discourses of Epictetus*, translated by George Long (Project Gutenberg #10661).

