import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RevokeKeyDialog, revokeKeyDescription } from "../src/app/admin/machines/machine-detail";
import { deleteResourceDescription } from "../src/app/admin/resources/resource-detail";
import type { MachineClientDto } from "../src/server/machines/service";

const dialogs = vi.hoisted(() => vi.fn());
// A dialog's body is what the reader decides on, so the test reads the props it is handed.
vi.mock("@astryxdesign/core/AlertDialog", () => ({
  AlertDialog: (props: {
    actionLabel: string;
    description: string;
    isOpen: boolean;
    title: string;
  }) => {
    dialogs(props);
    return <section aria-label={props.title}>{props.description}</section>;
  },
}));

beforeEach(() => {
  dialogs.mockClear();
});

const laptopKey: MachineClientDto["keys"][number] = {
  id: "key-1",
  kid: "laptop-2026",
  publicJwk: { kty: "EC", crv: "P-256", x: "x", y: "y" },
  thumbprint: "9f2c41",
  revokedAt: null,
  createdAt: "2026-02-01T10:00:00.000Z",
};

const revoke = (key: MachineClientDto["keys"][number] | null, machineName?: string) =>
  renderToStaticMarkup(
    <RevokeKeyDialog
      clientKey={key}
      machineName={machineName}
      isPending={false}
      onCancel={() => {}}
      onConfirm={() => {}}
    />,
  );

describe("destructive dialogs", () => {
  it("names the key, the machine, what stops working, and that it cannot be undone", () => {
    const html = revoke(laptopKey, "Build runner 2");

    expect(html).toContain("Revoke public key?");
    expect(html).toContain("laptop-2026");
    expect(html).toContain("Build runner 2");
    expect(html).toContain(
      "stops every token the machine signed with that key from being accepted",
    );
    expect(html).toContain("until the machine registers a new key");
    expect(html).toContain("This cannot be undone.");

    const props = dialogs.mock.calls.at(-1)?.[0];
    expect(props.isOpen).toBe(true);
    expect(props.actionLabel).toBe("Revoke public key");
  });

  it("states the same three things in the resource delete dialog's shape", () => {
    const resource = deleteResourceDescription("GitHub Enterprise");
    const key = revokeKeyDescription("Build runner 2", "laptop-2026");
    const closer = "This cannot be undone.";

    expect(resource.endsWith(closer)).toBe(true);
    expect(key.endsWith(closer)).toBe(true);
    // Verb, named object, "?", then the consequence, as the resource dialog reads it.
    expect(key).toMatch(/^Revoke \S+ on \S+.*\? \S/);
  });

  it("carries no consequence until a key is chosen", () => {
    const html = revoke(null);

    expect(html).not.toContain("This cannot be undone.");
    expect(html).not.toContain("laptop-2026");
    expect(dialogs.mock.calls.at(-1)?.[0].isOpen).toBe(false);
  });
});
