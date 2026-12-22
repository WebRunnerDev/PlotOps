import { useTranslation } from "react-i18next";

import { APP_LOCALES, appLocale } from "@/shared/lib/app-locale";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/shadcn/ui/button";

export function AuthLanguageSwitcher({ className }: { className?: string }) {
    const { i18n, t } = useTranslation("common");
    const currentLocale = appLocale();

    return (
        <div
            aria-label={t("switcher")}
            className={cn(
                "inline-flex rounded-lg border border-border p-0.5",
                className
            )}
            role="group"
        >
            {APP_LOCALES.map((locale) => (
                <Button
                    aria-pressed={currentLocale === locale}
                    className={cn(
                        "min-w-9 px-2 uppercase",
                        currentLocale === locale && "pointer-events-none"
                    )}
                    key={locale}
                    onClick={() => void i18n.changeLanguage(locale)}
                    size="xs"
                    type="button"
                    variant={currentLocale === locale ? "secondary" : "ghost"}
                >
                    {locale}
                </Button>
            ))}
        </div>
    );
}
