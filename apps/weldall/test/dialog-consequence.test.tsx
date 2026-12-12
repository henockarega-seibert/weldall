import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const dialogs = vi.hoisted(() => vi.fn());
// A dialog's body is what the reader decides on, so the test reads the props it is handed.
vi.mock("@astryxdesign/core/AlertDialog", () => ({
  AlertDialog: (props: {
    actionLabel: string;
    cancelLabel?: string;
    description: string;
    isOpen: boolean;
    title: string;
  }) => {
    dialogs(props);
    return <section aria-label={props.title}>{props.description}</section>;
  },
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: undefined, error: null, isPending: false }),
  useMutation: () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn(), reset: vi.fn() }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      managed: { deleteConnector: { mutationOptions: () => ({}) } },
      scopes: { delete: { mutationOptions: () => ({}) } },
    },
  }),
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

import {
  DeleteConnectorDialog,
  deleteConnectorDescription,
} from "../src/app/admin/connectors/configuration-page";
import { groupProviderDeleteDescription } from "../src/app/admin/group-providers/providers-page";
import { DeleteScopeDialog, deleteScopeDescription } from "../src/app/admin/scopes/scopes-table";

beforeEach(() => {
  dialogs.mockClear();
});

const connector = { config: { name: "Atlassian Cloud" } };
const scope = {
  assignmentCount: 3,
  createdAt: "2026-02-01T10:00:00.000Z",
  description: "Read expenses.",
  id: "scope-1",
  isSystem: false,
  key: "expenses:read",
  management: { type: "manual" as const },
  updatedAt: "2026-02-01T10:00:00.000Z",
  version: 1,
};
const provider = { assignmentCount: 1, name: "Company directory" };
const closer = "This cannot be undone.";

describe("delete dialog consequences", () => {
  it("names the object and states the consequence for the connector, scope and group provider", () => {
    const bodies = [
      {
        consequence: "does not revoke provider access",
        description: deleteConnectorDescription(connector.config.name),
        object: connector.config.name,
      },
      {
        consequence: "removes it from 3 assignments",
        description: deleteScopeDescription(scope),
        object: scope.key,
      },
      {
        consequence: "has to be added again with a new token",
        description: groupProviderDeleteDescription(provider),
        object: provider.name,
      },
    ];

    for (const { consequence, description, object } of bodies) {
      // The resource dialog's shape: "Delete <object>?", then what the delete takes away.
      expect(description.startsWith(`Delete ${object}? `)).toBe(true);
      expect(description).toContain(consequence);
      expect(description).toContain(closer);
    }
  });

  it("keeps the object in the confirm button and Cancel as the safe default", () => {
    renderToStaticMarkup(
      <DeleteConnectorDialog
        connector={connector}
        isPending={false}
        onCancel={() => {}}
        onConfirm={() => {}}
      />,
    );

    let props = dialogs.mock.calls.at(-1)?.[0];
    expect(props.actionLabel).toBe("Delete connector");
    // No override: AlertDialog renders "Cancel", focuses it first and closes on Escape.
    expect(props.cancelLabel).toBeUndefined();
    expect(props.description).toBe(deleteConnectorDescription(connector.config.name));

    renderToStaticMarkup(
      <DeleteScopeDialog scope={scope} onClose={() => {}} onDeleted={async () => {}} />,
    );

    props = dialogs.mock.calls.at(-1)?.[0];
    expect(props.actionLabel).toBe("Delete scope");
    expect(props.cancelLabel).toBeUndefined();
    expect(props.description).toBe(deleteScopeDescription(scope));
  });

  it("prints the provider body and its object-naming confirm label from the page", () => {
    // The provider dialog opens from a row action inside the page, which a static render cannot
    // click, so the page source is the contract: it prints the asserted body under that label.
    const source = readFileSync(
      new URL("../src/app/admin/group-providers/providers-page.tsx", import.meta.url),
      "utf8",
    );

    expect(source).toContain("groupProviderDeleteDescription(deletingProvider)");
    expect(source).toContain('actionLabel="Delete provider"');
    expect(source).not.toContain("cancelLabel");
  });

  it("carries no consequence until a connector is chosen", () => {
    const html = renderToStaticMarkup(
      <DeleteConnectorDialog
        connector={null}
        isPending={false}
        onCancel={() => {}}
        onConfirm={() => {}}
      />,
    );

    expect(html).not.toContain(closer);
    expect(html).not.toContain(connector.config.name);
    expect(dialogs.mock.calls.at(-1)?.[0].isOpen).toBe(false);
  });
});
