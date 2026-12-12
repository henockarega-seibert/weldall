import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/cli",
  useRouter: () => ({ push: vi.fn() }),
}));
// The page sets its title through the admin chrome, whose override lands in an
// effect the static renderer never runs; the mock records what the page passes.
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/app/_components/herocrumbs")>()),
  HerocrumbsTitle: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
// The appearance form is a client component. Its query layer and its toasts are
// mocked so the real form renders its headings and fields into the static markup.
vi.mock("@/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      cli: {
        get: { queryOptions: () => ({ queryKey: ["cli"] }) },
        update: { mutationOptions: () => ({ mutationKey: ["cli-update"] }) },
      },
    },
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: { appendix: "", logoUrl: "", darkLogoUrl: "", version: 1 },
    error: null,
    isPending: false,
  }),
  useMutation: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
  queueOperationSuccess: vi.fn(),
}));

import CliPage from "../src/app/admin/cli/page";

/** The page as a reader sees it: tags and React's text-node comments removed. */
function pageText(): string {
  return renderToStaticMarkup(<CliPage />)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]*>/g, "");
}

describe("CLI page copy", () => {
  it("prints the install step as two sentences", () => {
    const text = pageText();
    expect(text).toContain(
      "To install the CLI, point it at this issuer and sign in. Then follow the CLI install guide.",
    );
    // The comma splice the cycle 12 critique found joined two instructions.
    expect(text).not.toContain("sign in, follow");
  });

  it("says where a logo shows, ahead of the appearance fields", () => {
    const text = pageText();
    const sentence =
      "The two logo URLs below replace the Weldall wordmark at the top left of the header on the public pages, and the dark-mode URL is used instead when dark mode is on.";
    expect(text).toContain(sentence);

    // It reads as the lead-in to the fields it describes: after the appendix note, before the
    // heading that introduces the two URL inputs.
    const sentenceAt = text.indexOf(sentence);
    expect(sentenceAt).toBeGreaterThan(
      text.indexOf("The 100,000-character limit covers the appendix alone."),
    );
    expect(sentenceAt).toBeLessThan(text.indexOf("Appearance"));
    expect(text.indexOf("Appearance")).toBeLessThan(text.indexOf("Logo URL (light mode)"));
  });
});
