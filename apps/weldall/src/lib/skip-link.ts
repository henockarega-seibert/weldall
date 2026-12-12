/**
 * The skip link's target, owned outside the client module so a server component can render the
 * same main element without importing a plain export from a "use client" module.
 */
export const MAIN_CONTENT_ID = "main-content";

export const mainContentProps = { id: MAIN_CONTENT_ID, tabIndex: -1 } as const;
