import { createContext, useContext, useEffect, useState } from "react";

/**
 * Turns a stored image `src` into one the browser can load. Content keeps a
 * stable reference (e.g. a private storage URL); the resolver swaps in a
 * short-lived URL at render time.
 */
export type ImageSourceResolver = {
    /** The loadable URL when it is known without waiting, else `undefined`. */
    peek: (source: string) => string | undefined;
    resolve: (source: string) => Promise<string>;
};

const ImageSourceResolverContext = createContext<ImageSourceResolver | null>(
    null
);

export const ImageSourceResolverProvider = ImageSourceResolverContext.Provider;

/** A loadable URL for `source`, fetched fresh (e.g. for a clipboard copy). */
export async function loadableImageSource(
    resolver: ImageSourceResolver | null,
    source: string
): Promise<string> {
    if (!resolver) return source;
    try {
        return await resolver.resolve(source);
    } catch {
        return source;
    }
}

export function useImageSourceResolver(): ImageSourceResolver | null {
    return useContext(ImageSourceResolverContext);
}

/**
 * The URL to put on `<img src>` for a stored source: the source itself when no
 * resolver applies, `undefined` while a resolver is still working.
 */
export function useResolvedImageSource(source: string): string | undefined {
    const resolver = useImageSourceResolver();
    const immediate = resolver ? resolver.peek(source) : source;
    const [resolved, setResolved] = useState<null | {
        source: string;
        url: string;
    }>(null);

    useEffect(() => {
        if (!resolver || immediate !== undefined) return;
        let cancelled = false;
        resolver.resolve(source).then(
            (url) => {
                if (!cancelled) setResolved({ source, url });
            },
            () => {
                // Not signable (no access, deleted): show it as stored, broken.
                if (!cancelled) setResolved({ source, url: source });
            }
        );
        return () => {
            cancelled = true;
        };
    }, [immediate, resolver, source]);

    if (immediate !== undefined) return immediate;
    return resolved?.source === source ? resolved.url : undefined;
}
