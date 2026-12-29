/** The variables the app reads (`.env.example`): Vite types the rest as `any`. */
interface ImportMetaEnv {
    readonly VITE_DEPLOY_BRANCH?: string;
    readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
    readonly VITE_SUPABASE_URL?: string;
    readonly VITE_TURNSTILE_SITE_KEY?: string;
}
