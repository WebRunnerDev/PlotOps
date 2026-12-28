import type { RefObject } from "react";

import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/shadcn/ui/button";
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyTitle,
} from "@/shared/shadcn/ui/empty";
import { Input } from "@/shared/shadcn/ui/input";

/** Search over the Teams or Projects already on the page. */
export function HomeSearchField({
    className,
    inputReference,
    label,
    onChange,
    value,
}: {
    className?: string;
    inputReference: RefObject<HTMLInputElement | null>;
    label: string;
    onChange: (value: string) => void;
    value: string;
}) {
    return (
        <div className={cn("relative min-w-0", className)}>
            <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
                aria-label={label}
                className="rounded-none pl-8"
                data-testid="home-search"
                onChange={(event) => {
                    onChange(event.target.value);
                }}
                placeholder={label}
                ref={inputReference}
                type="search"
                value={value}
            />
        </div>
    );
}

/** Shown when nothing matches; clearing gives the focus back to the field. */
export function HomeSearchNoMatches({
    inputReference,
    onClear,
    query,
}: {
    inputReference: RefObject<HTMLInputElement | null>;
    onClear: () => void;
    query: string;
}) {
    const { t } = useTranslation("home");
    return (
        <Empty className="border border-dashed">
            <EmptyHeader className="min-w-0">
                <EmptyTitle>{t("searchNoMatchesTitle")}</EmptyTitle>
                <EmptyDescription className="wrap-anywhere">
                    {t("searchNoMatchesDescription", { query })}
                </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
                <Button
                    onClick={() => {
                        onClear();
                        inputReference.current?.focus();
                    }}
                    type="button"
                    variant="outline"
                >
                    {t("searchClear")}
                </Button>
            </EmptyContent>
        </Empty>
    );
}
