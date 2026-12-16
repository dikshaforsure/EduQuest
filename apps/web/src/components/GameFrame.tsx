import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Game } from "../types";
import { Icon } from "./icons";
import { Spinner } from "./ui";

/** Fixed iframe markup; the URL was validated server-side as a Wordwall embed. */
export function GameFrame({ game }: { game: Game }) {
  const { t } = useTranslation();
  // Wordwall can take a few seconds on a school connection; say so instead of showing a blank box.
  const [loaded, setLoaded] = useState(false);
  return (
    <div className="space-y-2">
      <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-seam bg-sunk" aria-busy={!loaded}>
        {!loaded && (
          <p role="status" className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-ink-muted">
            <Spinner className="text-action" />
            {t("common.loading")}
          </p>
        )}
        <iframe
          src={game.embedUrl}
          title={game.title}
          className="relative h-full w-full"
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-popups"
          allowFullScreen
          onLoad={() => setLoaded(true)}
        />
      </div>
      <a
        href={game.embedUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-action underline-offset-4 hover:text-action-hover hover:underline"
      >
        {t("games.openWordwall")}
        <Icon name="external" size={16} />
      </a>
    </div>
  );
}
