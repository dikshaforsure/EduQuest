import type { OutcomeTag } from "../types";

/** "CBSE: Indicators (Cl. 7) · TN: Acids and bases (Cl. 8)" with the full outcome on hover. */
export function OutcomeTags({ tags }: { tags?: OutcomeTag[] }) {
  if (!tags?.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
      {tags.map((t) => (
        <span key={t.outcomeId} title={`${t.outcomeId}: ${t.descriptor}`}>
          <b className="font-semibold text-slate-600">{t.board === "TN" ? "TN" : "CBSE"}:</b> {t.topic} (Cl. {t.grade})
        </span>
      ))}
    </div>
  );
}
