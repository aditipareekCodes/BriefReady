/**
 * Centralized frontend feature flags.
 *
 * ENABLE_AGREEMENTS temporarily hides the "Agreement & Tests" (Digital Fingerprint + acceptance tests)
 * workspace page: its sidebar entry is removed and /app/agreements redirects to the workspace overview.
 * Nothing is deleted: the page, components, API client, backend routes, database models, digital
 * fingerprint and acceptance-test logic stay intact, and Scope Creep Radar still uses approved agreements.
 *
 * To restore the feature, set ENABLE_AGREEMENTS to true and rebuild/restart the frontend.
 */
export const ENABLE_AGREEMENTS = false;
