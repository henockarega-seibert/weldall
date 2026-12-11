import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginProviderDto } from "../src/server/admin/login-providers";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  email: "",
  providers: { data: undefined as unknown, error: null as unknown, isPending: false },
}));

vi.mock("@tanstack/react-query", () => ({
  useMutation: () => ({
    error: null,
    isPending: false,
    mutate: vi.fn(),
    mutateAsync: vi.fn(async () => undefined),
    reset: vi.fn(),
  }),
  useQuery: mocks.useQuery,
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
// Each surface asks for its own query; the mocked key is what tells the results apart. The sign-in
// provider query is the one that carries a `queryKey` rather than a trpc option key.
vi.mock("@/trpc/react", () => {
  const queryOptions = (key: string) => ({ key });
  const mutationOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        assignments: {
          delete: { mutationOptions },
          get: { queryOptions: () => queryOptions("assignment") },
          replace: { mutationOptions },
        },
        resources: { list: { queryOptions: () => queryOptions("resources") } },
        scopes: { options: { queryOptions: () => queryOptions("scopes") } },
      },
    }),
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/assignments",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
// The real action row portals into the page header, which no static render has; keep its children.
// Everything else in the module is the naming this file asserts against, so it stays real.
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/app/_components/herocrumbs")>()),
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
// The confirmation dialog opens nothing while closed, and its content is not what this file reads.
vi.mock("@astryxdesign/core/AlertDialog", () => ({ AlertDialog: () => null }));
// A static render never runs the form's effects or its validators, so the typed address is supplied
// here: the field is what carries the domain statement and the mark.
vi.mock("@tanstack/react-form", () => ({
  useForm: (options: { defaultValues: Record<string, unknown> }) => {
    const values = { ...options.defaultValues, email: mocks.email };
    const state = { canSubmit: true, values };
    return {
      Field: ({ children, name }: { children: (field: unknown) => ReactNode; name: string }) =>
        children({
          handleBlur: vi.fn(),
          handleChange: vi.fn(),
          name,
          state: { meta: { errors: [], isValid: true }, value: values[name] },
        }),
      Subscribe: ({
        children,
        selector,
      }: {
        children: (selected: unknown) => ReactNode;
        selector: (value: typeof state) => unknown;
      }) => children(selector(state)),
      handleSubmit: vi.fn(),
      reset: vi.fn(),
    };
  },
}));

import {
  AssignmentDetail,
  signInBinding,
  signInDomainNotice,
  signInMismatch,
} from "../src/app/admin/assignments/assignment-detail";
import { adminRouteTitle } from "../src/app/_components/herocrumbs";

/** One provider that can serve a sign-in, in the shape the admin endpoint answers with. */
function provider(overrides: Partial<LoginProviderDto> = {}): LoginProviderDto {
  return {
    allowedEmailDomains: ["example.com"],
    enabled: true,
    hasClientSecret: true,
    validatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  } as LoginProviderDto;
}

const noAssignment = { data: undefined, error: null, isPending: false };
const noResources = { data: { items: [], total: 0 }, error: null, isPending: false };
const noScopes = { data: [], error: null, isPending: false };

/** The assignment form as a reader sees it, with the typed address the form would hold. */
function renderForm(email: string, providers: LoginProviderDto[]): string {
  mocks.email = email;
  mocks.providers = { data: providers, error: null, isPending: false };
  return renderToStaticMarkup(<AssignmentDetail assignmentId={null} />);
}

/** Text as a reader sees it: tags removed, whitespace collapsed. */
function readableText(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** The messages the field reports as a status region, in document order. */
function fieldStatuses(html: string): string[] {
  return [...html.matchAll(/<div[^>]*role="status"[^>]*>([\s\S]*?)<\/div>/g)].map((match) =>
    readableText(match[1] ?? ""),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.email = "";
  mocks.providers = { data: [], error: null, isPending: false };
  mocks.useQuery.mockImplementation(
    (options: { key?: string; queryKey?: readonly unknown[] }) => {
      if (options.queryKey) return mocks.providers;
      if (options.key === "resources") return noResources;
      if (options.key === "scopes") return noScopes;
      return noAssignment;
    },
  );
});

describe("the email field states the provider binding", () => {
  it("names the domain a login provider may assert", () => {
    const text = readableText(renderForm("", [provider()]));

    expect(text).toContain("Sign-in accepts example.com");
  });

  it("names every domain the providers accept", () => {
    const text = readableText(
      renderForm("", [
        provider({ allowedEmailDomains: ["example.com"] }),
        provider({ allowedEmailDomains: ["example.org", "example.test"] }),
      ]),
    );

    expect(text).toContain("Sign-in accepts example.com, example.org and example.test");
  });

  it("says an open provider accepts every verified address", () => {
    const text = readableText(renderForm("", [provider({ allowedEmailDomains: [] })]));

    expect(text).toContain("Sign-in accepts every verified address");
  });

  it("says a deployment with no serving provider cannot resolve the grant", () => {
    const text = readableText(renderForm("", [provider({ enabled: false })]));

    expect(text).toContain("No login provider can serve a sign-in yet");
  });

  it("prints no binding claim before the providers have loaded", () => {
    mocks.providers = { data: undefined, error: null, isPending: true };
    const text = readableText(renderToStaticMarkup(<AssignmentDetail assignmentId={null} />));

    expect(text).not.toContain("Sign-in accepts");
    expect(text).not.toContain("No login provider can serve a sign-in yet");
  });
});

describe("an address outside the binding is marked", () => {
  it("marks the typed address the providers cannot assert", () => {
    const html = renderForm("person@example.org", [provider()]);

    expect(fieldStatuses(html)).toEqual([
      "example.org is outside the sign-in domain example.com, so this address cannot sign in.",
    ]);
  });

  it("names every accepted domain in the mark", () => {
    const html = renderForm("person@elsewhere.test", [
      provider({ allowedEmailDomains: ["example.com"] }),
      provider({ allowedEmailDomains: ["example.org"] }),
    ]);

    expect(fieldStatuses(html)).toEqual([
      "elsewhere.test is outside the sign-in domains example.com and example.org, so this address cannot sign in.",
    ]);
  });

  it("leaves an address inside the binding unmarked", () => {
    const html = renderForm("person@example.com", [provider()]);

    expect(fieldStatuses(html)).toEqual([]);
  });

  it("compares the domain without regard to case", () => {
    const html = renderForm("Person@Example.COM", [provider()]);

    expect(fieldStatuses(html)).toEqual([]);
  });

  it("marks nothing while the binding is open or absent", () => {
    expect(fieldStatuses(renderForm("person@elsewhere.test", []))).toEqual([]);
    expect(
      fieldStatuses(renderForm("person@elsewhere.test", [provider({ allowedEmailDomains: [] })])),
    ).toEqual([]);
  });
});

describe("the binding rule", () => {
  it("counts only a provider that can serve a sign-in", () => {
    expect(signInBinding([provider({ enabled: false })])).toEqual({ kind: "none" });
    expect(signInBinding([provider({ hasClientSecret: false })])).toEqual({ kind: "none" });
    expect(signInBinding([provider({ validatedAt: null })])).toEqual({ kind: "none" });
    expect(signInBinding([])).toEqual({ kind: "none" });
  });

  it("opens the deployment when one serving provider lists no domain", () => {
    expect(
      signInBinding([provider(), provider({ allowedEmailDomains: [] })]),
    ).toEqual({ kind: "open" });
  });

  it("lists each accepted domain once, in order", () => {
    expect(
      signInBinding([
        provider({ allowedEmailDomains: ["example.org"] }),
        provider({ allowedEmailDomains: ["example.com", "example.org"] }),
      ]),
    ).toEqual({ kind: "domains", domains: ["example.com", "example.org"] });
  });

  it("states the binding in one sentence per state", () => {
    expect(signInDomainNotice({ kind: "none" })).toContain("No login provider");
    expect(signInDomainNotice({ kind: "open" })).toContain("every verified address");
    expect(signInDomainNotice({ kind: "domains", domains: ["example.com"] })).toBe(
      "Sign-in accepts example.com, so an address outside that domain cannot sign in.",
    );
    expect(
      signInDomainNotice({ kind: "domains", domains: ["example.com", "example.org"] }),
    ).toBe(
      "Sign-in accepts example.com and example.org, so an address outside those domains cannot sign in.",
    );
  });

  it("marks only an address whose domain is missing from a bound deployment", () => {
    const bound = { kind: "domains" as const, domains: ["example.com"] };

    expect(signInMismatch("person@example.org", bound)).toContain("example.org is outside");
    expect(signInMismatch("person@example.com", bound)).toBeUndefined();
    expect(signInMismatch("", bound)).toBeUndefined();
    expect(signInMismatch("person@example.org", { kind: "open" })).toBeUndefined();
    expect(signInMismatch("person@example.org", { kind: "none" })).toBeUndefined();
  });
});

describe("the page names the object the sidebar and the title name", () => {
  it("names the sidebar entry and the page title Scope assignments", () => {
    expect(adminRouteTitle("/admin/assignments")).toBe("Scope assignments");
  });

  it("calls the object a scope assignment in its own prose", () => {
    const text = readableText(renderForm("", [provider()]));

    expect(text).toContain("A scope assignment may be created before the user signs in.");
    expect(text).toContain("Saving replaces this scope assignment");
    expect(text).toContain("complete scope set.");
  });

  it("prints no second name for the same object", () => {
    const text = readableText(renderForm("", [provider()])).toLowerCase();

    expect(text).not.toContain("email assignment");
  });
});
