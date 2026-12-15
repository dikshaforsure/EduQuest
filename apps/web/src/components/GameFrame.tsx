import { useTranslation } from "react-i18next";
import type { Game } from "../types";

/** Fixed iframe markup; the URL was validated server-side as a Wordwall embed. */
export function GameFrame({ game }: { game: Game }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <div className="aspect-video w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
        <iframe
          src={game.embedUrl}
          title={game.title}
          className="h-full w-full"
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-popups"
          allowFullScreen
        />
      </div>
      <a href={game.embedUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-600 hover:underline">
        {t("games.openWordwall")}
      </a>
    </div>
  );
}
