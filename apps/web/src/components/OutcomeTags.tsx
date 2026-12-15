import { useTranslation } from "react-i18next";
import type { OutcomeTag } from "../types";

/** "CBSE: Indicators (Cl. 7) · TN: Acids and bases (Cl. 8)" with the full outcome on hover. */
export function OutcomeTags({ tags }: { tags?: OutcomeTag[] }) {
  const { t } = useTranslation();
  if (!tags?.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
      {tags.map((tag) => (
        <span key={tag.outcomeId} title={`${tag.outcomeId}: ${tag.descriptor}`}>
          <b className="font-semibold text-slate-600">{tag.board === "TN" ? "TN" : "CBSE"}:</b> {tag.topic} ({t("common.classShort", { grade: tag.grade })})
        </span>
      ))}
    </div>
  );
}
