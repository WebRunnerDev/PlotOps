import { useTranslation } from "react-i18next";

import type { LabelColor } from "@/features/labels/model/types";

import { normalizeHex } from "@/features/labels/lib/normalize-hex";
import {
    LABEL_COLORS,
    LABEL_DOT_CLASS,
} from "@/features/labels/model/constants";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/shadcn/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from "@/shared/shadcn/ui/dropdown-menu";
import { Input } from "@/shared/shadcn/ui/input";

type LabelColorPickerProperties = {
    allowCustom?: boolean;
    customDraft?: string;
    /** For a `<Label htmlFor>` outside the picker. */
    id?: string;
    label?: string;
    onCustomApply?: () => void;
    onCustomDraftChange?: (value: string) => void;
    onOpenChange: (open: boolean) => void;
    onSelectPreset: (color: LabelColor) => void;
    open: boolean;
    selectedColor?: LabelColor;
    selectedCustom?: string;
    swatchClassName?: string;
};

/** Swatch button opening the preset colours, and a hex field when `allowCustom`. */
export function LabelColorPicker({
    allowCustom = false,
    customDraft = "#6366f1",
    id,
    label,
    onCustomApply,
    onCustomDraftChange,
    onOpenChange,
    onSelectPreset,
    open,
    selectedColor,
    selectedCustom,
    swatchClassName = "size-8 rounded-sm",
}: LabelColorPickerProperties) {
    const { t } = useTranslation("board");
    const swatch = selectedCustom
        ? { style: { backgroundColor: selectedCustom } }
        : selectedColor
          ? { className: LABEL_DOT_CLASS[selectedColor] }
          : { className: LABEL_DOT_CLASS.blue };

    return (
        <DropdownMenu onOpenChange={onOpenChange} open={open}>
            <DropdownMenuTrigger
                aria-label={label ?? t("labelSettings.changeColor")}
                className={cn(
                    "shrink-0 cursor-pointer border border-border outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    swatchClassName
                )}
                id={id}
            >
                <span
                    aria-hidden
                    className={cn("block size-full", swatch.className)}
                    style={swatch.style}
                />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-auto min-w-0">
                <div className="flex flex-col gap-2 p-1">
                    <div className="grid grid-cols-5 gap-1">
                        {LABEL_COLORS.map((color) => (
                            <button
                                aria-label={color}
                                className={cn(
                                    "flex size-8 items-center justify-center rounded-md outline-none hover:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/50",
                                    !selectedCustom &&
                                        color === selectedColor &&
                                        "bg-foreground/10"
                                )}
                                key={color}
                                onClick={() => {
                                    onSelectPreset(color);
                                    onOpenChange(false);
                                }}
                                type="button"
                            >
                                <span
                                    className={cn(
                                        "size-3.5 rounded-full",
                                        LABEL_DOT_CLASS[color]
                                    )}
                                />
                            </button>
                        ))}
                    </div>

                    {allowCustom ? (
                        <>
                            <div className="h-px bg-foreground/10" />
                            <p className="px-0.5 text-meta text-muted-foreground">
                                {t("labelSettings.customColor")}
                            </p>
                            <div className="flex items-center gap-1.5">
                                <Input
                                    aria-label={t(
                                        "labelSettings.customColorHex"
                                    )}
                                    className="h-8 w-24 min-w-0 sm:w-28 font-mono text-sm"
                                    onChange={(event) =>
                                        onCustomDraftChange?.(
                                            event.target.value
                                        )
                                    }
                                    onKeyDown={(event) => {
                                        if (event.key === "Enter") {
                                            event.preventDefault();
                                            onCustomApply?.();
                                        }
                                    }}
                                    placeholder="#6366f1"
                                    value={customDraft}
                                />
                                <Button
                                    disabled={!normalizeHex(customDraft)}
                                    onClick={onCustomApply}
                                    type="button"
                                >
                                    {t("labelSettings.customColorApply")}
                                </Button>
                            </div>
                        </>
                    ) : undefined}
                </div>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
