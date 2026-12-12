// Proofreading: spelling, grammar, punctuation and flow in English, by rules, with no model and nothing to download.
// It serves two readers. People ask it ("check my grammar: …", "proofread: …", "make this read better: …", "is it
// 'a university' or 'an university'?"), and MindBot checks its own wording with it: tidy() makes the safe fixes to
// sentences MindBot composes, and tests/takeover-own-wording.test.ts fails when a reply of MindBot's has a mistake.
//
// Every issue says where it is, what to write instead (when there is one clear fix) and why, in plain words. `sure`
// marks the fixes that are right whatever the sentence means; the others ("better then" may be "better, then") are
// offered, not forced. Code, links, file names and paths are never checked, and in MindBot's own text neither is
// what it quotes from your files.
//
// Loaded only when asked (chat.ts imports it on first use), so it costs nothing while idle.

import { article, mask } from './tidy';

export type Kind = 'spelling' | 'grammar' | 'punctuation' | 'flow';
export interface Issue {
  /** where it starts in the text, and how long the part with the mistake is */
  at: number; len: number;
  kind: Kind;
  /** the words as written */
  said: string;
  /** what to write instead; none when there is no single fix (a long sentence) */
  fix?: string;
  /** why, in a few plain words */
  why: string;
  /** right whatever the sentence means: safe to fix without asking */
  sure: boolean;
  /** found only once another fix was made: its place is in the fixed text, not the text as written */
  later?: boolean;
}
export interface Proofread { issues: Issue[]; fixed: string; words: number; sentences: number }

/* ---------- what is never checked ---------- */

/* ---------- helpers ---------- */

/** The replacement written the way the original was: CAPS stays caps, a capital first letter stays capital. */
function cased(orig: string, rep: string): string {
  if (orig.length > 1 && orig === orig.toUpperCase() && /[A-Z]/.test(orig)) return rep.toUpperCase();
  if (/^[A-Z]/.test(orig)) return rep.charAt(0).toUpperCase() + rep.slice(1);
  return rep;
}
const word = (s: string) => s.toLowerCase().replace(/[\u2019]/g, "'");

/** Words before a pronoun that make it the object, not the subject ("what matters to you is…"). */
const OBJ_BEFORE = new Set(['in', 'inside', 'within', 'through', 'and', 'or', 'nor', 'to', 'for', 'with', 'from', 'about', 'of', 'by', 'at', 'on', 'thank', 'than', 'like', 'as', 'tell', 'told', 'give', 'gave', 'see', 'saw', 'let', 'help', 'love', 'want', 'need', 'know', 'call', 'ask', 'asked', 'show', 'showed', 'without', 'between', 'into', 'onto', 'upon', 'behind', 'beside', 'near', 'after', 'before', 'against', 'among', 'around', 'under', 'over']);
/** Words before he/she/it that take the plain verb ("does he have", "let it go"). */
const AUX_BEFORE = new Set(['do', 'does', 'did', 'doesn\'t', 'didn\'t', 'don\'t', 'can', 'could', 'will', 'would', 'should', 'shall', 'may', 'might', 'must', 'let', 'make', 'made', 'help', 'helped', 'to', 'see', 'saw', 'watch', 'watched', 'hear', 'heard', 'have', 'had', 'cannot', 'can\'t', 'won\'t', 'wouldn\'t', 'couldn\'t', 'shouldn\'t', 'mustn\'t', 'that', 'if', 'lest', 'whether', 'not', 'why', 'is', 'was', 'are', 'were', 'what\'s', 'whats', 'how\'s', 'where\'s', 'who\'s']);
function before(t: string, at: number): string {
  const m = /([\p{L}']+)[^\p{L}'\n]*$/u.exec(t.slice(Math.max(0, at - 40), at));
  return m ? word(m[1]) : '';
}
/** The word just before, as written (for "Part I is", where a capital before means a numeral). */
function beforeRaw(t: string, at: number): string {
  const m = /([\p{L}']+)\s*$/u.exec(t.slice(Math.max(0, at - 40), at));
  return m ? m[1] : '';
}

/* ---------- spelling: words misspelled so often that the right one is certain ---------- */

const MISSPELT: Record<string, string> = Object.fromEntries(`teh the|adn and|taht that|thta that|wiht with|woudl would|becuase because|becasue because|beacuse because|recieve receive|recieved received|recieving receiving|reciept receipt|wich which|whcih which|thier their|untill until|definately definitely|definatly definitely|defiantly definitely|seperate separate|seperately separately|occured occurred|occuring occurring|occurence occurrence|occassion occasion|occassionally occasionally|acheive achieve|acheived achieved|beleive believe|beleived believed|belive believe|goverment government|enviroment environment|neccessary necessary|necessery necessary|neccessarily necessarily|tommorow tomorrow|tommorrow tomorrow|tomorow tomorrow|wierd weird|accomodate accommodate|accomodation accommodation|adress address|existance existence|independant independent|independance independence|publically publicly|refered referred|prefered preferred|sucess success|succes success|sucessful successful|succesful successful|successfull successful|truely truly|truley truly|writting writing|writen written|begining beginning|beggining beginning|buisness business|bussiness business|concious conscious|embarass embarrass|embarassed embarrassed|embarassing embarrassing|freind friend|freinds friends|grammer grammar|harrass harass|harrassment harassment|immediatly immediately|imediately immediately|knowlege knowledge|knowlegde knowledge|libary library|mispell misspell|noticable noticeable|persistant persistent|posession possession|recomend recommend|reccomend recommend|reccommend recommend|recomendation recommendation|rythm rhythm|suprise surprise|suprised surprised|tounge tongue|arguement argument|basicly basically|beautifull beautiful|comming coming|commited committed|completly completely|dissapear disappear|disapear disappear|dissapoint disappoint|dissapointed disappointed|excercise exercise|familar familiar|finaly finally|foriegn foreign|fourty forty|happend happened|heigth height|hieght height|intresting interesting|interupt interrupt|lenght length|liason liaison|maintainance maintenance|mantain maintain|millenium millennium|neice niece|oppurtunity opportunity|oportunity opportunity|paralel parallel|paralell parallel|parliment parliament|peice piece|percieve perceive|perfomance performance|posible possible|privelege privilege|priviledge privilege|probaly probably|probly probably|proffesional professional|profesional professional|pronounciation pronunciation|questionaire questionnaire|realy really|relevent relevant|remeber remember|rember remember|resturant restaurant|scedule schedule|shedule schedule|similiar similar|sincerly sincerely|speach speech|strenght strength|stregth strength|studing studying|supercede supersede|supose suppose|temperture temperature|threshhold threshold|tomatos tomatoes|potatos potatoes|twelth twelfth|unfortunatly unfortunately|unfortunatley unfortunately|vaccum vacuum|vacum vacuum|vegtable vegetable|visable visible|whereever wherever|yeild yield|accross across|agressive aggressive|apparantly apparently|appearence appearance|athiest atheist|awfull awful|bizzare bizarre|cemetary cemetery|changable changeable|collegue colleague|concensus consensus|curiousity curiosity|decieve deceive|dilemna dilemma|equiptment equipment|exagerate exaggerate|existant existent|experiance experience|facinating fascinating|flourescent fluorescent|foward forward|fullfil fulfil|gratefull grateful|greatful grateful|guage gauge|hygene hygiene|immitate imitate|incidently incidentally|inteligent intelligent|lazyness laziness|liesure leisure|medecine medicine|noone no one|officaly officially|persue pursue|plagerize plagiarize|preceed precede|presance presence|propoganda propaganda|refrence reference|religous religious|repitition repetition|rediculous ridiculous|seige siege|sentance sentence|sieze seize|succeded succeeded|supposably supposedly|tatoo tattoo|tendancy tendency|unforseen unforeseen|usefull useful|wellcome welcome|wheather whether|writeing writing|alot a lot|irregardless regardless|ect etc|thru through|alright all right|im I'm|ive I've|youre you're|dont don't|doesnt doesn't|didnt didn't|isnt isn't|arent aren't|wasnt wasn't|werent weren't|havent haven't|hasnt hasn't|couldnt couldn't|shouldnt shouldn't|wouldnt wouldn't|thats that's|whats what's|theres there's|wouldve would've|couldve could've|shouldve should've|mustve must've|calender calendar|occurance occurrence|untill until|wether whether|accidently accidentally|acommodate accommodate|acquaintence acquaintance|aquire acquire|basicaly basically|catagory category|comittee committee|commitee committee|commitment commitment|concience conscience|definitly definitely|desicion decision|discription description|enviromental environmental|explaination explanation|febuary February|finacial financial|goint going|gonig going|guarentee guarantee|helpfull helpful|hopefuly hopefully|ignorence ignorance|immediatley immediately|independantly independently|lisence licence|managment management|mesage message|messege message|mistakelly mistakenly|neccesary necessary|nessecary necessary|occure occur|ofcourse of course|offical official|oppinion opinion|particulary particularly|personaly personally|plesant pleasant|possibilty possibility|realise realise|recieves receives|recognise recognise|responsability responsibility|sence sense|shoud should|sould should|stoped stopped|stoping stopping|suggesstion suggestion|thankyou thank you|togather together|tommorrow tomorrow|transfered transferred|truthfull truthful|unneccessary unnecessary|vehical vehicle|wanna want to|whould would|wierdly weirdly|writter writer`.split('|').map(p => p.split(' ')).map(([k, ...v]) => [k, v.join(' ')]).filter(([k, v]) => k !== v.toLowerCase()));
/* real words of their own, so a fix is offered but not forced: "alright" is fine in a chat, "wanna" in speech,
   "thru" in a sign, "wether" is a sheep */
const MISSPELT_UNSURE = new Set(['alright', 'wanna', 'thru', 'wether', 'calender', 'ect', 'thankyou', 'ofcourse', 'lisence']);

/* ---------- grammar ---------- */

const PAST_TO_PARTICIPLE: Record<string, string> = { went: 'gone', came: 'come', did: 'done', saw: 'seen', ate: 'eaten', wrote: 'written', ran: 'run', gave: 'given', took: 'taken', broke: 'broken', spoke: 'spoken', drove: 'driven', rode: 'ridden', began: 'begun', drank: 'drunk', swam: 'swum', sang: 'sung', rang: 'rung', flew: 'flown', grew: 'grown', knew: 'known', threw: 'thrown', wore: 'worn', chose: 'chosen', forgot: 'forgotten', froze: 'frozen', stole: 'stolen', fell: 'fallen', hid: 'hidden', shook: 'shaken', woke: 'woken' };
const PAST_TO_BASE: Record<string, string> = { went: 'go', came: 'come', took: 'take', gave: 'give', ate: 'eat', wrote: 'write', knew: 'know', thought: 'think', bought: 'buy', brought: 'bring', told: 'tell', said: 'say', made: 'make', got: 'get', ran: 'run', did: 'do', felt: 'feel', heard: 'hear', kept: 'keep', lost: 'lose', paid: 'pay', sent: 'send', understood: 'understand', won: 'win', broke: 'break', chose: 'choose', spoke: 'speak', drove: 'drive', forgot: 'forget', began: 'begin', taught: 'teach', caught: 'catch', sold: 'sell', spent: 'spend', built: 'build', meant: 'mean', slept: 'sleep' };
/** Past forms that are also other words ("can saw wood", "will found a company"): only after did/does/do. */
const AFTER_MODAL_OK = new Set(['went', 'came', 'took', 'gave', 'ate', 'wrote', 'knew', 'bought', 'brought', 'told', 'said', 'got', 'ran', 'did', 'thought', 'taught', 'caught', 'chose', 'spoke', 'drove', 'forgot', 'began']);
const VERB_S: Record<string, string> = { goes: 'go', has: 'have', does: 'do', wants: 'want', needs: 'need', likes: 'like', knows: 'know', works: 'work', says: 'say', makes: 'make', takes: 'take', gets: 'get', comes: 'come', lives: 'live', uses: 'use', thinks: 'think', looks: 'look', feels: 'feel', seems: 'seem', tries: 'try', plays: 'play', runs: 'run', eats: 'eat', loves: 'love', hates: 'hate', sees: 'see', gives: 'give', tells: 'tell', calls: 'call', pays: 'pay', sends: 'send' };
const THIRD: Record<string, string> = Object.fromEntries(Object.entries(VERB_S).map(([s, b]) => [b, s]));
const COMPARATIVE = 'more|less|better|worse|rather|fewer|greater|larger|smaller|bigger|higher|lower|older|younger|longer|shorter|faster|slower|easier|harder|cheaper|stronger|weaker|richer|poorer|heavier|lighter|happier|safer|nicer|smarter|quicker|warmer|colder|hotter|cooler|wider|deeper|further|farther';
const COUNTABLE = 'people|things|items|files|words|pages|errors|mistakes|days|hours|minutes|times|cars|calories|options|choices|steps|users|questions|problems|issues|bugs|messages|emails|customers|students|employees|members|cases|points|lines|rows|apps|tabs|windows|processes';

interface Rule { re: RegExp; kind: Kind; why: string; fix?: (m: RegExpExecArray, t: string) => string | null | undefined; sure?: boolean | ((m: RegExpExecArray, t: string) => boolean); when?: (m: RegExpExecArray, t: string) => boolean }

const RULES: Rule[] = [
  /* the same word twice: "the the" (but "had had" and "that that" are English) */
  { re: /\b([\p{L}']+)\s+\1\b/giu, kind: 'grammar', why: 'The same word twice.', fix: m => m[1], when: m => !/^(?:had|that|is|do|ha|bye|no|yes|very|so|bla|blah|knock|ta|tut|chop|dum|la|night|bora|walla|now|there|well|really|far|more|again|round|on|over|out|by|go|come|hip|tick|tom|yada|ho|hey|meow|woof|beep|ding|pom|xo|choo|aye|cha|tsk|wait|please|sorry|thanks|why|what|where|okay|ok|oh|ah|ha|hush|hmm|uh|um)$/i.test(m[1]) && !(m[0].split(/\s+/)[1] === m[1].toUpperCase() && m[0].split(/\s+/)[0] !== m[1].toUpperCase()), sure: m => m[1].length > 1 && !/^(?:it|you|her|him|them|this|one|in|to)$/i.test(m[1]) },
  /* "a apple", "an car" */
  { re: /(?<![\p{L}'\u2019-])(a|an|A|An)\s+([A-Za-z][\w'\u2019-]*)/gu, kind: 'grammar', why: '"An" goes before a vowel sound, "a" before any other.', when: (m, t) => { const want = article(m[2]); if (!want || want === m[1].toLowerCase()) return false; /* "A" only as a word at the start of a sentence, not "plan A is" */ if (m[1] === 'A' || m[1] === 'An') { const p = t.slice(0, m.index).trimEnd(); if (p && !/[.!?:\n]$/.test(p)) return false; } return true; }, fix: m => `${cased(m[1], article(m[2])!)} ${m[2]}`, sure: m => !/^h/i.test(m[2]) },
  /* "could of" */
  { re: /\b(could|should|would|must|might)\s+of\b/gi, kind: 'grammar', why: 'After could, should, would, must or might: "have", not "of".', fix: m => `${m[1]} have`, sure: true },
  /* "its a", "it's own" */
  { re: /\bits\s+(?=(?:a|an|the|not|been|going|gonna|getting|okay|ok|time\s+to)\b)/gi, kind: 'grammar', why: '"It\'s" is "it is"; "its" means "belonging to it".', fix: m => cased(m[0].trim(), "it's") + ' ', sure: m => !/time/i.test(m[0]) },
  { re: /\bit['\u2019]s\s+(own|self)\b/gi, kind: 'grammar', why: '"Its" (no apostrophe) means "belonging to it".', fix: m => m[1].toLowerCase() === 'self' ? cased(m[0], 'itself') : cased(m[0], 'its own'), sure: true },
  /* "your welcome", "your going to" */
  { re: /\byour\s+(?:welcome(?=\s*(?:[.!,]|$))|not\b|going\s+to\b|being\b|gonna\b|(?:a|an)\s(?=\w))/gim, kind: 'grammar', why: '"You\'re" is "you are"; "your" means "belonging to you".', fix: m => m[0].replace(/^your/i, w => cased(w, "you're")), sure: true },
  { re: /\byour\s+(talking|going|doing|coming|saying|trying|telling|asking|joking|kidding|lying|leaving|wrong|right)\b(?!\s+(?:hand|arm|leg|side|eye|ear|foot|answer|choice|points?|skills?|to\s+\w+))/gi, kind: 'grammar', why: '"You\'re" is "you are"; "your" means "belonging to you".', fix: m => `${cased(m[0], "you're")} ${m[1]}`, when: (m, t) => !/^(?:of|in|on|at|for|with|by|from|about|to|is|was|all)$/.test(before(t, m.index)), sure: m => /^(?:joking|kidding|talking|going|doing|saying)$/i.test(m[1]) },
  /* "their is" */
  { re: /\btheir\s+(is|are|was|were|isn['\u2019]t|aren['\u2019]t|wasn['\u2019]t|weren['\u2019]t)\b/gi, kind: 'grammar', why: '"There is" says something exists; "their" means "belonging to them".', fix: m => `${cased(m[0], 'there')} ${m[1]}`, sure: true },
  { re: /\bthere\s+(going\s+to|gonna)\b/gi, kind: 'grammar', why: '"They\'re" is "they are".', fix: m => `${cased(m[0], "they're")} ${m[1]}`, when: (m, t) => !/^(?:is|are|was|were|be|been)$/.test(before(t, m.index)), sure: false },
  /* "better then" */
  { re: new RegExp(`\\b(${COMPARATIVE}|other)\\s+then\\b(?=\\s+[\\p{L}\\d"'])`, 'giu'), kind: 'grammar', why: 'Comparing takes "than"; "then" is about time.', fix: m => `${m[1]} than`, sure: m => /^(?:more|less|rather|other|fewer)$/i.test(m[1]) },
  /* "to loose" */
  { re: /\b(to|will|won['\u2019]t|don['\u2019]t|didn['\u2019]t|not|never|can|can['\u2019]t|could|might|would|should|gonna)\s+loose\b/gi, kind: 'grammar', why: '"Lose" is to stop having; "loose" means not tight.', fix: m => `${m[1]} lose`, sure: true },
  /* "I run everyday." */
  { re: /\b(everyday)(?=\s*(?:[.!?,;]|$))/gim, kind: 'grammar', why: '"Every day" is how often; "everyday" means ordinary.', fix: m => cased(m[1], 'every day'), sure: true },
  /* "less people" */
  { re: new RegExp(`\\bless\\s+(${COUNTABLE})\\b`, 'gi'), kind: 'grammar', why: 'Things you can count take "fewer".', fix: m => cased(m[0], 'fewer') + ' ' + m[1], sure: false },
  /* "more better" */
  { re: /\b(more|most)\s+(better|worse|easier|harder|bigger|smaller|faster|slower|best|worst|easiest|hardest|biggest|smallest|fastest)\b/gi, kind: 'grammar', why: 'The word already compares; "more" is extra.', fix: m => cased(m[0], m[2].toLowerCase()), sure: true },
  /* "have went" */
  { re: new RegExp(`\\b(have|has|had|having|['’]ve|['’]d)\\s+(${Object.keys(PAST_TO_PARTICIPLE).join('|')})\\b`, 'gi'), kind: 'grammar', why: 'After have, has or had: the -en form ("have gone", not "have went").', fix: m => `${m[1]} ${cased(m[2], PAST_TO_PARTICIPLE[m[2].toLowerCase()])}`, sure: m => !/^(?:saw|ran|fell|did)$/i.test(m[2]) },
  /* "didn't went", "will went" */
  { re: new RegExp(`\\b(did|didn['’]t|did\\s+not|does|doesn['’]t|does\\s+not|don['’]t|do\\s+not)\\s+(${Object.keys(PAST_TO_BASE).join('|')})\\b`, 'gi'), kind: 'grammar', why: 'After do, does or did: the plain verb ("didn\'t go").', when: m => !(m[2].toLowerCase() === 'did' && /^do/i.test(m[1])), fix: m => `${m[1]} ${cased(m[2], PAST_TO_BASE[m[2].toLowerCase()])}`, sure: m => !/^(?:does|did|do)$/i.test(m[1]) || !/^(?:lost|felt|kept|sent|paid|won|meant|built|spent|sold)$/i.test(m[2]) },
  { re: new RegExp(`\\b(will|would|can|could|should|must|might|won['’]t|can['’]t|couldn['’]t|shouldn['’]t|wouldn['’]t|cannot)\\s+(${[...AFTER_MODAL_OK].join('|')})\\b`, 'gi'), kind: 'grammar', why: 'After will, can, could or should: the plain verb ("can go").', fix: m => `${m[1]} ${cased(m[2], PAST_TO_BASE[m[2].toLowerCase()])}`, sure: true },
  /* "does he goes" */
  { re: new RegExp(`\\b(does|did|doesn['’]t|didn['’]t)\\s+(he|she|it|this|that)\\s+(${Object.keys(VERB_S).join('|')})\\b`, 'gi'), kind: 'grammar', why: 'After does or did, the verb has no -s ("does he go").', fix: m => `${m[1]} ${m[2]} ${VERB_S[m[3].toLowerCase()]}`, sure: true },
  /* "he don't", "she have", "it are" */
  { re: /\b(he|she|it)\s+(don['\u2019]t|do\s+not)\b/gi, kind: 'grammar', why: 'He, she and it take "doesn\'t".', when: (m, t) => !AUX_BEFORE.has(before(t, m.index)) || /^(?:that|if|why|not)$/.test(before(t, m.index)), fix: m => `${m[1]} ${/not/i.test(m[2]) ? 'does not' : "doesn't"}`, sure: true },
  { re: /\b(he|she|it)\s+(have|are)\b/gi, kind: 'grammar', why: 'He, she and it take "has" and "is".', when: (m, t) => !AUX_BEFORE.has(before(t, m.index)) && !OBJ_BEFORE.has(before(t, m.index)), fix: m => `${m[1]} ${m[2].toLowerCase() === 'have' ? 'has' : 'is'}`, sure: true },
  { re: new RegExp(`\\b(he|she|it)\\s+(${Object.keys(THIRD).join('|')})\\b(?!['’])`, 'gi'), kind: 'grammar', why: 'He, she and it take a verb with -s ("she wants").', when: (m, t) => { const b = before(t, m.index); return !AUX_BEFORE.has(b) && !OBJ_BEFORE.has(b); }, fix: m => `${m[1]} ${THIRD[m[2].toLowerCase()]}`, sure: false },
  /* "I is", "I has" (not "Part I is") */
  { re: /\bI\s+(is|are|has|does|doesn['\u2019]t)\b/g, kind: 'grammar', why: '"I" takes am, have and do.', when: (m, t) => !/^(?:part|chapter|phase|section|book|act|volume|vol|type|class|level|step|stage|grade|war|tier|round|season|episode|article|appendix|schedule|henry|louis|charles|george|james|edward|elizabeth|richard|william|john|mark|paul|pius|leo|rocky|annex|exhibit|figure|table|unit|module|lesson|form)$/i.test(beforeRaw(t, m.index)) /* "Part I is": a numeral */, fix: m => `I ${({ is: 'am', are: 'am', has: 'have', does: 'do' } as Record<string, string>)[m[1].toLowerCase()] ?? "don't"}`, sure: true },
  /* "they was", "you is", "we has" */
  { re: /\b(you|we|they)\s+(was|is|has|doesn['\u2019]t|isn['\u2019]t|wasn['\u2019]t)\b/gi, kind: 'grammar', why: 'You, we and they take were, are, have and don\'t.', when: (m, t) => !OBJ_BEFORE.has(before(t, m.index)), fix: m => `${m[1]} ${({ was: 'were', is: 'are', has: 'have', "doesn't": "don't", "isn't": "aren't", "wasn't": "weren't" } as Record<string, string>)[word(m[2])]}`, sure: true },
  /* "there is many" */
  { re: /\bthere\s+(is|was|['\u2019]s)\s+(many|several|two|three|four|five|six|seven|eight|nine|ten|numerous|multiple|a\s+few|few|(?:a\s+lot|lots|plenty)\s+of\s+(?:people|\p{L}+[^s\W]s))\b/giu, kind: 'grammar', why: 'More than one takes "there are" or "there were".', fix: m => `${m[0].slice(0, 5)} ${/was/i.test(m[1]) ? 'were' : 'are'} ${m[2]}`, sure: m => !/a\s+few|lot|plenty/i.test(m[2]) && !/['\u2019]s/.test(m[1]) },
  /* "between you and I" */
  { re: /\b(between|for|to|with|from|about)\s+(you|him|her|them|us)\s+and\s+I\b/gi, kind: 'grammar', why: 'After a word like "between", say "me".', fix: m => `${m[1]} ${m[2]} and me`, sure: true },
  /* "didn't do nothing" */
  { re: /\b(don['\u2019]t|doesn['\u2019]t|didn['\u2019]t|can['\u2019]t|won['\u2019]t|never|couldn['\u2019]t|wouldn['\u2019]t|haven['\u2019]t|hasn['\u2019]t)\s+(?:[\p{L}]+\s+)?(nothing|nobody|nowhere|no\s*one)\b/giu, kind: 'grammar', why: 'Two negatives cancel each other.', fix: m => m[0].replace(/(nothing|nobody|nowhere|no\s*one)$/i, w => ({ nothing: 'anything', nobody: 'anybody', nowhere: 'anywhere' } as Record<string, string>)[w.toLowerCase()] ?? 'anyone'), sure: false },
  /* "an affect on" */
  { re: /\b(an|the)\s+affect\s+(of|on)\b/gi, kind: 'grammar', why: 'The noun is "effect"; "affect" is the verb.', fix: m => `${m[1]} effect ${m[2]}`, sure: false },

  /* ---------- punctuation and spacing ---------- */
  { re: /(?<=\S) {2,}(?=\S)/g, kind: 'punctuation', why: 'One space between words.', fix: () => ' ', sure: true },
  { re: /(?<=[\p{L}\d)"'\u2019]) +([,;!?]|\.(?![.\d\w]))(?=\s|$)/gmu, kind: 'punctuation', why: 'No space before punctuation.', fix: m => m[1], sure: true },
  { re: /(?<=\p{Ll}{2}),(?=\p{Ll})/gu, kind: 'punctuation', why: 'A space after a comma.', fix: () => ', ', sure: true },
  { re: /(?<=\p{Ll}{2})([.!?])(?=\p{Lu}\p{Ll}+)/gu, kind: 'punctuation', why: 'A space after the end of a sentence.', fix: m => `${m[1]} `, sure: false },
  { re: /([,;])\1+/g, kind: 'punctuation', why: 'One is enough.', fix: m => m[1], sure: true },
  { re: /(?<![.\u00a7])\.\.(?![.\u00a7/])/g, kind: 'punctuation', why: 'One full stop (three make "…").', fix: () => '.', sure: true },
  { re: /([!?]){2,}/g, kind: 'flow', why: 'One is enough; more reads as shouting.', fix: m => m[0].includes('?') ? '?' : '!', sure: false },
  /* "i think", "i'm" */
  { re: /(?<![\p{L}\d'\u2019.\u00a7-])i(?=$|[\s,;:!?)]|['\u2019](?:m|ve|ll|d)\b)/gmu, kind: 'grammar', why: '"I" is always a capital.', fix: () => 'I', sure: true },

  /* ---------- flow: what reads better, never forced ---------- */
  ...([['in order to', 'to'], ['due to the fact that', 'because'], ['owing to the fact that', 'because'], ['at this point in time', 'now'], ['at the present time', 'now'], ['in the event that', 'if'], ['a large number of', 'many'], ['a great number of', 'many'], ['the majority of', 'most'], ['prior to', 'before'], ['subsequent to', 'after'], ['in spite of the fact that', 'although'], ['despite the fact that', 'although'], ['for the purpose of', 'for'], ['with regard to', 'about'], ['with regards to', 'about'], ['in regard to', 'about'], ['in relation to', 'about'], ['is able to', 'can'], ['are able to', 'can'], ['has the ability to', 'can'], ['have the ability to', 'can'], ['in close proximity to', 'near'], ['make a decision', 'decide'], ['made a decision', 'decided'], ['come to a conclusion', 'conclude'], ['give consideration to', 'consider'], ['take into consideration', 'consider'], ['very unique', 'unique'], ['completely unique', 'unique'], ['each and every', 'every'], ['first and foremost', 'first'], ['in the near future', 'soon'], ['at all times', 'always'], ['on a daily basis', 'daily'], ['on a regular basis', 'regularly'], ['until such time as', 'until'], ['in a timely manner', 'promptly'], ['it is important to note that', ''], ['it should be noted that', ''], ['needless to say', ''], ['the fact that', 'that'], ['free gift', 'gift'], ['past history', 'history'], ['end result', 'result'], ['final outcome', 'outcome'], ['added bonus', 'bonus'], ['advance planning', 'planning'], ['close proximity', 'near'], ['revert back', 'revert'], ['return back', 'return'], ['repeat again', 'repeat'], ['join together', 'join'], ['combine together', 'combine']] as [string, string][]).map(([long, short]): Rule => ({
    re: new RegExp(`\\b${long.replace(/ /g, '\\s+')}\\b,?\\s*`, 'gi'), kind: 'flow',
    why: short ? `Shorter: "${short}".` : 'Says nothing; leave it out.',
    fix: m => { const end = /\s$/.test(m[0]) ? ' ' : ''; if (!short) return ''; return cased(m[0], short) + (m[0].trimEnd().endsWith(',') ? ',' : '') + end; }, sure: false,
  })),
  { re: /\b(?:is|are|was|were|been|being|be)\s+(?:\p{L}+ly\s+)?(\p{L}+ed|written|done|made|given|taken|seen|known|shown|sent|built|found|held|told|paid|sold|kept|left|brought|bought|caught|taught|chosen|spoken|broken|driven|eaten|forgotten|stolen)\s+by\b/giu, kind: 'flow', why: 'Passive: it reads easier with who did it first.', sure: false },
];

/* ---------- sentences ---------- */

interface Sentence { at: number; text: string; words: string[] }
function sentences(t: string): Sentence[] {
  const out: Sentence[] = [];
  /* a full stop inside a word (".docx", "3.5", "v2.1") does not end the sentence */
  const re = /(?:[^.!?\n]|[.!?](?![\s.!?]|$))+(?:[.!?]+(?=\s|$)|(?=\n)|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    if (!m[0].trim()) { if (re.lastIndex === m.index) re.lastIndex++; continue; }
    const lead = m[0].length - m[0].trimStart().length;
    const s = m[0].trim();
    out.push({ at: m.index + lead, text: s, words: s.split(/\s+/).filter(w => /\p{L}/u.test(w) && !w.includes('§')) });
  }
  return out;
}
/* abbreviations that end in a full stop without ending the sentence */
const ABBR = /(?:^|[^\p{L}])\p{L}\.$|\b(?:e\.g|i\.e|etc|vs|approx|incl|fig|cf|ca|al|mr|mrs|ms|dr|st|no|nos|vol|p|pp|jr|sr|inc|ltd|co|dept|est|min|max|avg|misc)\.$/iu;

const FILLER = /\b(very|really|actually|basically|literally|just|quite|totally|definitely|simply|honestly|seriously)\b/gi;
const STOP = new Set('the a an and or but if then so of to in on at by for with from as is are was were be been it its this that these those i you he she we they me him her us them my your his our their not no yes do does did have has had will would can could should may might must shall there here what which who whom whose when where why how all any each every some more most other such only own same than too very just also'.split(' '));

/** Checks one text. `own`: it is MindBot's own text, so what it quotes from your files is not checked. */
export function proofread(text: string, own = false): Proofread {
  /* a fix can show another mistake ("He dont" → "He don't" → "He doesn't"): read the fixed text once more */
  const one = once(text, own);
  if (one.fixed === text) return one;
  const two = once(one.fixed, own);
  const more = two.issues.filter(i => i.kind !== 'flow' && !one.issues.some(x => x.said === i.said && x.fix === i.fix));
  return { ...one, issues: [...one.issues, ...more.map(i => ({ ...i, later: true }))], fixed: two.fixed };
}
function once(text: string, own: boolean): Proofread {
  const t = mask(text, own);
  const issues: Issue[] = [];
  const add = (i: Issue) => { if (!issues.some(x => x.at < i.at + i.len && i.at < x.at + x.len && x.kind !== 'flow' && i.kind !== 'flow')) issues.push(i); };

  /* spelling first, so a misspelled word is not also read as a grammar mistake */
  for (const m of t.matchAll(/(?<![\p{L}'\u2019])[\p{L}]+(?![\p{L}'\u2019])/gu)) {
    const fix = MISSPELT[m[0].toLowerCase()];
    if (!fix) continue;
    /* "Im" as a name, "IM" as a message, "Dont" in a heading made of capitals: left alone */
    if (m[0] === m[0].toUpperCase() && m[0].length > 1) continue;
    const rep = /^[A-Z]/.test(fix) ? fix : /^i'/i.test(fix) ? fix : cased(m[0], fix);
    add({ at: m.index!, len: m[0].length, kind: 'spelling', said: m[0], fix: rep, why: `Spelled "${rep}".`, sure: !MISSPELT_UNSURE.has(m[0].toLowerCase()) });
  }
  for (const r of RULES) {
    r.re.lastIndex = 0;
    for (const m of t.matchAll(r.re)) {
      if (m[0].includes('§')) continue;
      if (r.when && !r.when(m as RegExpExecArray, t)) continue;
      const fix = r.fix ? r.fix(m as RegExpExecArray, t) : undefined;
      if (fix === null) continue;
      const sure = typeof r.sure === 'function' ? r.sure(m as RegExpExecArray, t) : !!r.sure;
      add({ at: m.index!, len: m[0].length, kind: r.kind, said: text.slice(m.index!, m.index! + m[0].length), ...(fix !== undefined ? { fix } : {}), why: r.why, sure: r.kind === 'flow' ? false : sure });
    }
  }

  const ss = sentences(t);
  /* a capital at the start of each sentence */
  for (let k = 0; k < ss.length; k++) {
    const s = ss[k], c = /\p{L}/u.exec(s.text);
    /* only a letter that opens the sentence (after a quote mark at most): not "3 apples", not "(yes or no)" */
    if (!c || !/\p{Ll}/u.test(c[0]) || !/^["\u201c'\u2018]*$/.test(s.text.slice(0, c.index))) continue;
    const first = /^[\p{L}'\u2019]+/u.exec(s.text.slice(c.index))?.[0] ?? '';
    /* "iPhone", "eBay", "macOS": a brand written that way */
    if (/\p{Lu}/u.test(first.slice(1))) continue;
    if (/^(?:e\.g|i\.e|etc|vs|cf)\.|^\p{L}\.$/iu.test(s.text.slice(c.index))) continue;
    const prev = t.slice(0, s.at).trimEnd();
    if (prev && (ABBR.test(prev) || /\.\.$|\u2026$|[,;:]$/.test(prev))) continue;
    /* a line in a list or a reply that runs on from the line before is not a new sentence */
    if (prev && !/[.!?]$/.test(prev) && t.slice(prev.length, s.at).includes('\n')) continue;
    const at = s.at + c.index;
    add({ at, len: 1, kind: 'grammar', said: text[at], fix: text[at].toUpperCase(), why: 'A sentence starts with a capital.', sure: !first.startsWith('i') || first.length > 1 });
  }
  /* long sentences, the same opening three times, a word worn out, filler */
  for (const s of ss) {
    if (s.words.length > 30) add({ at: s.at, len: s.text.length, kind: 'flow', said: s.text, why: `Long sentence (${s.words.length} words): two shorter ones read easier.`, sure: false });
    const seen: Record<string, number> = {};
    for (const w of s.words) { const k = w.toLowerCase().replace(/[^\p{L}']/gu, ''); if (k.length >= 5 && !STOP.has(k)) seen[k] = (seen[k] ?? 0) + 1; }
    for (const [w, n] of Object.entries(seen)) if (n >= 3) add({ at: s.at, len: s.text.length, kind: 'flow', said: s.text, why: `"${w}" ${n} times in one sentence: say it once, or use another word.`, sure: false });
  }
  for (let k = 0; k + 2 < ss.length; k++) {
    const w = ss.slice(k, k + 3).map(s => (s.words[0] ?? '').toLowerCase().replace(/[^\p{L}']/gu, ''));
    if (w[0] && w[0] === w[1] && w[1] === w[2]) { add({ at: ss[k + 2].at, len: ss[k + 2].text.length, kind: 'flow', said: ss[k + 2].text, why: `Three sentences in a row start with "${ss[k].words[0]}".`, sure: false }); k += 2; }
  }
  const fill = [...t.matchAll(FILLER)];
  if (fill.length >= 3) {
    const n: Record<string, number> = {};
    for (const m of fill) n[m[1].toLowerCase()] = (n[m[1].toLowerCase()] ?? 0) + 1;
    add({ at: fill[0].index!, len: fill[0][0].length, kind: 'flow', said: fill[0][0], why: `Filler words (${Object.entries(n).map(([w, c]) => c > 1 ? `${w} ×${c}` : w).join(', ')}): most can go.`, sure: false });
  }
  /* a full stop at the end, when the text is sentences (not a one-line note or a list) */
  if (!own && ss.length >= 2) {
    const last = ss[ss.length - 1];
    if (/\p{L}$/u.test(last.text) && last.words.length >= 4) add({ at: last.at + last.text.length, len: 0, kind: 'punctuation', said: '', fix: '.', why: 'A full stop at the end.', sure: false });
  }

  issues.sort((a, b) => a.at - b.at || a.len - b.len);
  return { issues, fixed: apply(text, issues.filter(i => i.kind !== 'flow')), words: ss.reduce((n, s) => n + s.words.length, 0), sentences: ss.length };
}

/** The text with the given fixes made, the earlier one winning where two overlap. */
export function apply(text: string, issues: Issue[]): string {
  let out = '', at = 0;
  for (const i of [...issues].sort((a, b) => a.at - b.at)) {
    if (i.fix === undefined || i.at < at) continue;
    out += text.slice(at, i.at) + i.fix;
    at = i.at + i.len;
  }
  return (out + text.slice(at)).replace(/ {2,}/g, m => (text.includes(m) ? m : ' '));
}

/** MindBot's own sentence with the sure fixes made (a/an, a doubled word, spacing, a capital to start). Quotes from
 *  your files are left exactly as they are. */
export function tidy(text: string): string {
  if (!text) return text;
  const p = proofread(text, true);
  const sure = p.issues.filter(i => i.sure && !i.later && i.kind !== 'flow' && i.fix !== undefined);
  return sure.length ? apply(text, sure) : text;
}

/** A sentence split in two at the "and", "but" or "so" nearest its middle, for "make this read better". */
function split(s: string): string | null {
  const mid = s.length / 2;
  let best: RegExpExecArray | null = null;
  for (const m of s.matchAll(/,?\s+(and|but|so|because|which)\s+(?=\p{L})|;\s+/giu)) {
    if (m.index! < 25 || s.length - m.index! < 25) continue;
    if (!best || Math.abs(m.index! - mid) < Math.abs(best.index - mid)) best = m as RegExpExecArray;
  }
  if (!best) return null;
  const rest = s.slice(best.index + best[0].length);
  const join = best[1] && /^(?:but|so)$/i.test(best[1]) ? `${best[1].charAt(0).toUpperCase()}${best[1].slice(1).toLowerCase()} ` : best[1] && /^which$/i.test(best[1]) ? 'It ' : '';
  return `${s.slice(0, best.index).replace(/,$/, '')}. ${join}${join ? rest : rest.charAt(0).toUpperCase() + rest.slice(1)}`;
}

/* ---------- what MindBot says when asked ---------- */

const KINDS_SAID: Record<Kind, string> = { spelling: 'spelling', grammar: 'grammar', punctuation: 'punctuation', flow: 'flow' };
const show = (s: string) => `"${s.trim().replace(/\s+/g, ' ').slice(0, 60)}${s.trim().length > 60 ? '…' : ''}"`;
function line(i: Issue): string {
  if (i.fix === undefined) return `· ${i.why}`;
  if (!i.said) return `· ${i.why}`;
  return `· ${show(i.said)} → ${i.fix.trim() ? show(i.fix) : 'leave out'}: ${i.why.replace(/\.$/, '')}${i.sure ? '' : ' (check it fits)'}.`;
}

/** The reply to "check my grammar: …" ('check') or "make this read better: …" ('better'). */
export function proofreadReply(text: string, mode: 'check' | 'better'): string {
  const body = text.trim();
  if (!body) return 'Send the text after it, like: check my grammar: I could of gone yesterday.';
  const p = proofread(body);
  const mistakes = p.issues.filter(i => i.kind !== 'flow');
  const flow = p.issues.filter(i => i.kind === 'flow');
  if (mode === 'check') {
    if (!mistakes.length) {
      if (!flow.length) return `No mistakes found in ${p.words === 1 ? 'that word' : `those ${p.words} words`}.`;
      return [`No mistakes found. ${flow.length === 1 ? 'One thing' : `${flow.length} things`} could read better:`, ...flow.slice(0, 6).map(line)].join('\n');
    }
    const counts = (['spelling', 'grammar', 'punctuation'] as Kind[]).map(k => [k, mistakes.filter(i => i.kind === k).length] as const).filter(([, n]) => n);
    const head = `${mistakes.length === 1 ? 'One fix' : `${mistakes.length} fixes`} (${counts.map(([k, n]) => `${n} ${KINDS_SAID[k]}`).join(', ')}):`;
    const out = [head, p.fixed, '', ...mistakes.slice(0, 8).map(line)];
    if (mistakes.length > 8) out.push(`· and ${mistakes.length - 8} more of the same kind.`);
    if (flow.length) out.push('', `Could read better: ${flow.slice(0, 3).map(i => i.why.replace(/\.$/, '').replace(/^Shorter: /, `${show(i.said)} → `)).join('; ')}.`);
    return out.join('\n');
  }
  /* better: the mistakes fixed, then the shorter phrases, then long sentences split where they have a joint */
  let out = apply(p.fixed, once(p.fixed, false).issues.filter(i => i.kind === 'flow' && i.fix !== undefined && /^Shorter|Says nothing|One is enough/.test(i.why)));
  const changes: string[] = [];
  const fixedCount = p.issues.filter(i => i.fix !== undefined).length;
  if (fixedCount) changes.push(`${fixedCount} ${fixedCount === 1 ? 'change' : 'changes'} of wording, spelling or grammar`);
  let splits = 0;
  out = out.replace(/[^.!?\n]+[.!?]?/g, s => { if (s.trim().split(/\s+/).length <= 30) return s; const r = split(s.trim()); if (!r) return s; splits++; return (s.match(/^\s*/)?.[0] ?? '') + r; });
  if (splits) changes.push(`${splits === 1 ? 'a long sentence' : `${splits} long sentences`} split in two`);
  out = out.replace(/(^|[.!?]\s+)(\p{Ll})/gu, (_, a: string, b: string) => a + b.toUpperCase()).replace(/ {2,}/g, ' ').replace(/ +([,.])/g, '$1');
  if (out === body) {
    const left = p.issues.filter(i => i.fix === undefined);
    return left.length ? ['It reads well already. Worth a look:', ...left.slice(0, 5).map(line)].join('\n') : 'It reads well already. Nothing to change.';
  }
  const left = p.issues.filter(i => i.fix === undefined && !/^Long sentence/.test(i.why));
  return [`${out}`, '', `Changed: ${changes.join('; ')}.`, ...(left.length ? [`Worth a look: ${left.slice(0, 3).map(i => i.why.replace(/\.$/, '')).join('; ')}.`] : [])].join('\n');
}

/** "Is it 'a university' or 'an university'?": the one written right, and why. Null when it can't tell them apart
 *  (both right, both wrong, or not a question about writing). */
export function whichIsRight(a: string, b: string): string | null {
  const pa = proofread(a.trim()), pb = proofread(b.trim());
  /* two bits of a sentence, not sentences: a small letter to start or no full stop is not what is asked */
  const asked = (i: Issue) => i.kind !== 'flow' && i.kind !== 'punctuation' && !/starts with a capital/.test(i.why);
  const ma = pa.issues.filter(asked), mb = pb.issues.filter(asked);
  if (!!ma.length === !!mb.length) return null;
  const [right, wrong] = ma.length ? [b.trim(), ma[0]] : [a.trim(), mb[0]];
  return `"${right}". ${wrong.why}`;
}
