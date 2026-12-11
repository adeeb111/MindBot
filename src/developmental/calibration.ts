import type { Atom } from "./mir.ts";
import { fields, identifier, list, validateAtom } from "./mir.ts";

type Case = { id:string; query:Atom; expected:"positive"|"negative" };
type Prediction = "positive-support" | "negative-support" | "conflicting" | "unknown";
export function assessCalibration(cases: Case[], estimate: (query:Atom) => {state:string; confidence:number|null}) {
  if (!list(cases,512) || !cases.length) throw Error("Invalid calibration set");
  const seen = new Set<string>();
  const bins = Array.from({length:10}, (_,index) => ({ lower:index/10, count:0, correct:0, confidenceSum:0 }));
  let abstained = 0, brierSum = 0;
  for (const row of cases) {
    if (!fields(row,"id","query","expected") || !identifier(row.id) || seen.has(row.id) ||
        !["positive","negative"].includes(row.expected)) throw Error("Invalid calibration case");
    validateAtom(row.query);
    seen.add(row.id);
    const {state,confidence} = estimate(row.query);
    if (!(["positive-support","negative-support"] as Prediction[]).includes(state as Prediction) || confidence === null) { abstained++; continue; }
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) throw Error("Invalid confidence");
    const correct = Number(state === row.expected + "-support");
    const bin = bins[Math.min(9,Math.floor(confidence*10))];
    bin.count++; bin.correct += correct; bin.confidenceSum += confidence;
    brierSum += (confidence-correct)**2;
  }
  const scored = cases.length-abstained;
  return { total:cases.length, abstained, coverage:scored/cases.length, brier:scored ? brierSum/scored : null,
    reliability:bins.filter(bin=>bin.count).map(bin=>({lower:bin.lower,count:bin.count,
      accuracy:bin.correct/bin.count,meanConfidence:bin.confidenceSum/bin.count})) };
}
