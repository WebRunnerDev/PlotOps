import { useRouter } from "@tanstack/react-router";
import {
    ArrowLeft,
    ExternalLink,
    type LucideIcon,
    Sparkles,
    TrendingUp,
    Wrench,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { PLOTOPS_VERSION } from "@/shared/config/app-version";
import { PLOTOPS_GITHUB_URL } from "@/shared/config/open-source";
import { appLocale } from "@/shared/lib/app-locale";
import { buildWhatsNewPageSeo } from "@/shared/lib/page-seo-config";
import { usePageSeo } from "@/shared/lib/use-page-seo";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/shadcn/ui/badge";
import { Button } from "@/shared/shadcn/ui/button";

import {
    formatEntryDate,
    shortEntryLabel,
    versionLabel,
} from "../lib/entry-labels";
import { groupChanges } from "../lib/group-changes";
import {
    latestPublishedVersion,
    selectPublishedEntries,
    selectUnseenReleases,
} from "../lib/published-entries";
import {
    WHATS_NEW_ENTRIES,
    type WhatsNewChangeKind,
    type WhatsNewEntry,
    type WhatsNewLocale,
} from "../model/releases";
import { useSeenReleaseStore } from "../model/seen-release-store";
import { useCurrentEntryId } from "../model/use-current-entry-id";
import { jumpInPlace, VersionBar, VersionRail } from "./version-nav";

const KIND_ICONS: Record<WhatsNewChangeKind, LucideIcon> = {
    fixed: Wrench,
    improved: TrendingUp,
    new: Sparkles,
};

export function WhatsNewPage() {
    const { t } = useTranslation(["whatsNew", "common"]);
    const router = useRouter();
    const locale = appLocale();
    const entries = selectPublishedEntries(WHATS_NEW_ENTRIES, PLOTOPS_VERSION);
    // Read once, before the effect below records this visit.
    const [lastSeenVersion] = useState(
        () => useSeenReleaseStore.getState().lastSeenVersion
    );
    const unseen = selectUnseenReleases(entries, lastSeenVersion);
    const currentId = useCurrentEntryId(entries.map((entry) => entry.id));
    const items = entries.map((entry) => ({
        entry,
        id: entry.id,
        isUnseen: unseen.includes(entry),
        label: shortEntryLabel(entry, locale),
    }));
    const markSeen = useSeenReleaseStore((state) => state.markSeen);

    usePageSeo(buildWhatsNewPageSeo(t));

    useEffect(() => {
        const latest = latestPublishedVersion(
            WHATS_NEW_ENTRIES,
            PLOTOPS_VERSION
        );
        if (latest) {
            markSeen(latest);
        }
    }, [markSeen]);

    const handleBack = () => {
        if (globalThis.history.length > 1) {
            router.history.back();
            return;
        }
        void router.navigate({ to: "/" });
    };

    return (
        <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-8 px-4 py-8 wrap-break-word sm:gap-10 sm:py-12 lg:max-w-5xl [view-transition-name:main-content]">
            <Button
                className="w-fit min-w-0 self-start"
                onClick={handleBack}
                size="sm"
                type="button"
                variant="ghost"
            >
                <ArrowLeft data-icon="inline-start" />
                {t("common:back")}
            </Button>

            <header className="flex min-w-0 flex-col gap-4 motion-reveal">
                <p className="font-mono text-meta text-primary uppercase tracking-[0.14em]">
                    {t("eyebrow")}
                </p>
                <h1 className="text-h1 text-foreground">{t("title")}</h1>
                <div aria-hidden className="h-px w-14 bg-primary/70" />
                <p className="max-w-xl text-body text-foreground/75">
                    {t("intro")}
                </p>
                {unseen.length > 0 ? (
                    <p className="flex min-w-0 items-baseline gap-2 text-ui text-foreground">
                        <span
                            aria-hidden
                            className="size-2 shrink-0 rounded-full bg-primary"
                        />
                        {t("newSinceLastVisit", { total: unseen.length })}
                    </p>
                ) : null}
                <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                    <span className="font-mono text-meta text-foreground tabular-nums">
                        {t("currentVersion", {
                            version: versionLabel(PLOTOPS_VERSION),
                        })}
                    </span>
                    <a
                        className="inline-flex min-h-8 items-center gap-1 text-meta text-foreground/75 underline underline-offset-2 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                        href={`${PLOTOPS_GITHUB_URL}/blob/main/CHANGELOG.md`}
                        rel="noreferrer"
                        target="_blank"
                    >
                        {t("fullChangelog")}
                        <ExternalLink aria-hidden className="size-3" />
                    </a>
                </div>
            </header>

            <div className="flex min-w-0 flex-col gap-8 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-14">
                <VersionBar currentId={currentId} items={items} />
                <VersionRail currentId={currentId} items={items} />
                <ol
                    aria-label={t("timelineLabel")}
                    className="relative flex min-w-0 flex-col border-l border-border"
                >
                    {items.map(({ entry, id, isUnseen }) => (
                        <WhatsNewEntryItem
                            entry={entry}
                            isUnseen={isUnseen}
                            key={id}
                            locale={locale}
                        />
                    ))}
                </ol>
            </div>
        </div>
    );
}

function WhatsNewEntryItem({
    entry,
    isUnseen,
    locale,
}: {
    entry: WhatsNewEntry;
    isUnseen: boolean;
    locale: WhatsNewLocale;
}) {
    const { t } = useTranslation("whatsNew");
    const title = entry.title?.[locale];

    return (
        // The last entry fills the window, so a jump to any of the last ones
        // can bring it to the top like the rest.
        <li
            className="relative flex min-w-0 scroll-mt-20 flex-col gap-5 pb-14 pl-6 last:min-h-[calc(100dvh-5rem)] last:pb-0 sm:pl-8 lg:scroll-mt-12"
            id={entry.id}
        >
            <span
                aria-hidden
                className={cn(
                    "absolute top-2.5 -left-[5px] size-2.5 rotate-45 border",
                    entry.version === null
                        ? "border-border bg-background"
                        : "border-primary bg-primary"
                )}
            />
            <div className="flex min-w-0 flex-col gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                    <h2 className="min-w-0 text-h2 text-foreground">
                        <a
                            className="hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                            href={`#${entry.id}`}
                            onClick={(event) => {
                                jumpInPlace(event, entry.id);
                            }}
                        >
                            {title ??
                                t("releaseTitle", { version: entry.version })}
                        </a>
                    </h2>
                    {isUnseen ? (
                        <Badge className="h-5" variant="outline">
                            <span
                                aria-hidden
                                className="size-1.5 shrink-0 rounded-full bg-primary"
                            />
                            {t("newBadge")}
                        </Badge>
                    ) : null}
                </div>
                <p className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-meta text-foreground/75 tabular-nums">
                    {/* An untitled release already has its version above. */}
                    {title ? (
                        <span className="text-foreground">
                            {entry.version === null
                                ? t("period")
                                : versionLabel(entry.version)}
                        </span>
                    ) : null}
                    <time dateTime={entry.date}>
                        {formatEntryDate(entry, locale)}
                    </time>
                </p>
                {entry.summary ? (
                    <p className="max-w-2xl text-body text-foreground/75">
                        {entry.summary[locale]}
                    </p>
                ) : null}
            </div>
            {groupChanges(entry.changes).map(({ changes, kind }) => {
                const Icon = KIND_ICONS[kind];
                return (
                    <section
                        className="grid min-w-0 gap-3 border-t border-border pt-4 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-6"
                        key={kind}
                    >
                        <h3 className="flex items-center gap-2 self-start text-ui text-foreground sm:min-h-6">
                            <Icon
                                aria-hidden
                                className={cn(
                                    "size-4 shrink-0",
                                    kind === "new"
                                        ? "text-primary"
                                        : "text-muted-foreground"
                                )}
                            />
                            {t(`kind.${kind}`)}
                            <span className="text-foreground/75 tabular-nums">
                                {changes.length}
                            </span>
                        </h3>
                        <ul className="flex min-w-0 list-disc flex-col gap-2.5 pl-4 text-sm leading-relaxed text-foreground/85 marker:text-muted-foreground">
                            {changes.map((change) => (
                                <li key={change.en}>{change[locale]}</li>
                            ))}
                        </ul>
                    </section>
                );
            })}
        </li>
    );
}
