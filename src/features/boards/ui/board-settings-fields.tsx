import type { ReactNode } from "react";

import { useId } from "react";

import { cn } from "@/shared/lib/utils";
import { Checkbox } from "@/shared/shadcn/ui/checkbox";
import { Label } from "@/shared/shadcn/ui/label";

/** A titled group of Board settings; a screen reader reads it as a region. */
export function BoardSettingsSection({
    children,
    title,
}: {
    children: ReactNode;
    title: string;
}) {
    const headingId = useId();
    return (
        <section
            aria-labelledby={headingId}
            className="flex min-w-0 flex-col gap-4 border-t border-border px-3.5 py-5"
        >
            <h3
                className="font-heading text-base leading-snug font-semibold text-foreground"
                id={headingId}
            >
                {title}
            </h3>
            {children}
        </section>
    );
}

/** A checkbox with its label and hint. */
export function CheckboxField({
    checked,
    hint,
    id,
    label,
    onCheckedChange,
}: {
    checked: boolean;
    hint: string;
    id: string;
    label: string;
    onCheckedChange: (checked: boolean) => void;
}) {
    const hintId = `${id}-hint`;
    return (
        <div className="flex items-start gap-3">
            <Checkbox
                aria-describedby={hintId}
                checked={checked}
                className="mt-0.5"
                id={id}
                onCheckedChange={onCheckedChange}
            />
            <div className="flex min-w-0 flex-col gap-1.5">
                <FieldLabel className="cursor-pointer" htmlFor={id}>
                    {label}
                </FieldLabel>
                <FieldHint id={hintId}>{hint}</FieldHint>
            </div>
        </div>
    );
}

/** Plain text, weaker than the field's label. */
export function FieldHint({
    children,
    id,
}: {
    children: ReactNode;
    id?: string;
}) {
    return (
        <p
            className="max-w-prose text-xs leading-normal text-muted-foreground"
            id={id}
        >
            {children}
        </p>
    );
}

export function FieldLabel({
    children,
    className,
    htmlFor,
}: {
    children: ReactNode;
    className?: string;
    htmlFor: string;
}) {
    return (
        <Label
            className={cn("leading-snug text-foreground", className)}
            htmlFor={htmlFor}
        >
            {children}
        </Label>
    );
}
