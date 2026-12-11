import { meaningKey } from "./evidence.ts";
import { validateMeaning, type Meaning, type Proposition, type Value } from "./mir.ts";

const quote = (value:string) => JSON.stringify(value);
function name(value: Value | undefined) { return value?.kind === "entity" ? quote(value.id) : null; }
const noun = '"(?:[^"\\\\]|\\\\.)*"';
const transfer = new RegExp("^("+noun+") gives ([-+0-9.eE]+) ("+noun+") of ("+noun+") to ("+noun+")$");
const use = new RegExp("^("+noun+") uses ("+noun+")$");
const causes = new RegExp("^("+noun+") causes ("+noun+")$");

function readContent(text:string): Proposition | null {
  const give = transfer.exec(text);
  const entity = (encoded:string) => ({kind:"entity" as const,id:JSON.parse(encoded) as string});
  if (give) return {kind:"event",name:"give",roles:[
    {name:"agent",value:entity(give[1])},{name:"recipient",value:entity(give[5])},
    {name:"item",value:entity(give[4])},{name:"amount",value:{kind:"quantity",value:Number(give[2]),unit:JSON.parse(give[3])}}
  ]};
  const pair = use.exec(text) ?? causes.exec(text);
  if (!pair) return null;
  const causal = causes.test(text);
  return {kind:"relation",name:causal ? "cause" : "use", roles:[
    {name:causal ? "cause" : "agent",value:entity(pair[1])},
    {name:causal ? "effect" : "instrument",value:entity(pair[2])}
  ]};
}

const introductions = { reported:"The source reports", asserted:"The source asserts", possible:"The source considers possible",
  hypothetical:"The source hypothesizes", unknown:"The source leaves unresolved" } as const;

export function realizeMeaning(meaning:Meaning): string | null {
  if (!validateMeaning(meaning) || meaning.proposition.kind !== "statement") return null;
  const statement = meaning.proposition, p = statement.content;
  if (p.kind !== "event" && p.kind !== "relation") return null;
  const roles = new Map(p.roles.map(r => [r.name,r.value]));
  let body: string;
  if (p.kind === "event" && p.name === "give") {
    const agent = name(roles.get("agent")), recipient = name(roles.get("recipient")), item = name(roles.get("item"));
    const amount = roles.get("amount");
    if (!agent || !recipient || !item || amount?.kind !== "quantity") return null;
    body = agent + " gives " + amount.value + " " + quote(amount.unit) + " of " + item + " to " + recipient;
  } else if (p.kind === "relation" && (p.name === "cause" || p.name === "use")) {
    const causal = p.name === "cause";
    const left = name(roles.get(causal ? "cause" : "agent")), right = name(roles.get(causal ? "effect" : "instrument"));
    if (!left || !right) return null;
    body = left + (causal ? " causes " : " uses ") + right;
  } else return null;
  const text = introductions[statement.modality] + " in " + quote(statement.scope) +
    (statement.polarity === "negative" ? " that it is false that " : " that ") + body + ".";
  return preservesMeaning(text,meaning) ? text : null;
}

export function preservesMeaning(text:string, expected:Meaning): boolean {
  if (typeof text !== "string" || text.length > 4096 || !validateMeaning(expected)) return false;
  try {
    const prefix = new RegExp("^(.+?) in ("+noun+") that (it is false that )?(.+)\\.$");
    const match = prefix.exec(text);
    if (!match) return false;
    const modality = (Object.keys(introductions) as (keyof typeof introductions)[]).find(k=>introductions[k]===match[1]);
    const content = readContent(match[4]);
    if (!modality || !content) return false;
    const candidate: Meaning = {version:1,proposition:{kind:"statement",scope:JSON.parse(match[2]),modality,
      polarity:match[3] ? "negative" : "positive",content}};
    return validateMeaning(candidate) && meaningKey(candidate.proposition) === meaningKey(expected.proposition);
  } catch { return false; }
}
