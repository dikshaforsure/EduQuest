import { useTranslation } from "react-i18next";
import type { OutcomeTag } from "../types";

/** "CBSE: Indicators (Cl. 7)   TN: Acids and bases (Cl. 8)" with the full outcome on hover. */
export function OutcomeTags({ tags }: { tags?: OutcomeTag[] }) {
  const { t } = useTranslation();
  if (!tags?.length) return null;
  return (
    <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted">
      {tags.map((tag) => (
        <li key={tag.outcomeId} title={`${tag.outcomeId}: ${tag.descriptor}`}>
          <span className="font-semibold text-ink">{tag.board === "TN" ? "TN" : "CBSE"}:</span> {tag.topic} ({t("common.classShort", { grade: tag.grade })})
        </li>
      ))}
    </ul>
  );
}
