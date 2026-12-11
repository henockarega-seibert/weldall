/**
 * The two words differ by one letter, so one pair defines both and every page prints from here.
 * No "use client": the public connectors page is a server component and cannot import copy from
 * the admin tables' client module.
 */
export const connectorAndConnection =
  "A connector is one provider integration: one service an administrator has added to this installation, together with the permissions Weldall may use there; a connection is one stored credential for one account at the provider that connector reaches.";

/** The public page's definition list: the same pair, split for its two terms. */
export const connectorDefinitions = [
  {
    term: "Connector",
    definition:
      "A connector is one provider integration: one service an administrator has added to this installation, together with the permissions Weldall may use there.",
  },
  {
    term: "Connection",
    definition:
      "A connection is one stored credential for one account at the provider that connector reaches.",
  },
] as const;
