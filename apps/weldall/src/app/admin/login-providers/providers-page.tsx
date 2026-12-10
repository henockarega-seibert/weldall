"use client";

import { useMemo, useState } from "react";
import { ManagementBadge } from "@/components/admin/management-badge";
import { useRouter } from "next/navigation";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@astryxdesign/core/Card";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { TableBody, TableCell, TableContext, TableRow } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import type { LoginProviderDto } from "@/server/admin/login-providers";
import { buttonForeground } from "@/server/auth/oidc-config";
import { HerocrumbsActions } from "../../_components/herocrumbs";
import { isDevelopmentFixture } from "../../_components/status-badge-state";
import { FIXTURE_DEFINITION, FixtureBadge } from "../fixture-badge";
import { StatusBadge } from "../status-badge";
import { tableResultCountText } from "../table-count";
import {
  isInteractiveTableTarget,
  OverflowFade,
  ResizableTableHeader,
  TableRowAction,
} from "../resizable-table";
import { api } from "./oidc-admin-api";

const emptyLoginProviders: LoginProviderDto[] = [];

/** The three provider settings the table shows, each defined once for every row that shows it. */
const columnLegend: readonly { term: string; meaning: string }[] = [
  {
    term: "Issuer",
    meaning:
      "The provider's base URL. Weldall reads the endpoints from its discovery document, so this address is the whole configuration.",
  },
  {
    term: "Bindings",
    meaning:
      "The email domains this provider may assert. An address outside them is refused after sign-in; empty trusts every verified address.",
  },
  {
    term: "Method",
    meaning:
      "How Weldall authenticates to the provider's token endpoint: client_secret_basic sends the secret in a header, client_secret_post in the body.",
  },
];

export function LoginProvidersPage() {
  const router = useRouter();
  const [sorting, setSorting] = useState<SortingState>([{ id: "name", desc: false }]);
  const providersQuery = useQuery({
    queryKey: ["admin", "login-providers"],
    queryFn: async () => (await api("admin-providers")).providers as LoginProviderDto[],
  });
  const providers = providersQuery.data ?? emptyLoginProviders;

  const columns = useMemo<ColumnDef<LoginProviderDto>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Provider",
        size: 320,
        minSize: 200,
        maxSize: 480,
        cell: ({ row, getValue }) => {
          const name = getValue<string>();
          return (
            <OverflowFade title={name}>
              <div className="flex w-max flex-nowrap items-center gap-2 whitespace-nowrap">
                <span>{name}</span>
                <ManagementBadge management={row.original.management} />
                {/* The fixture marker belongs beside the provider's identity, as on /admin/users, so
                    the Status column stays the on/off answer it is named for. */}
                {isDevelopmentFixture(row.original) ? <FixtureBadge /> : null}
                <span
                  className="rounded px-2 py-1"
                  style={{
                    background: row.original.buttonColor,
                    color: buttonForeground(row.original.buttonColor),
                  }}
                >
                  {row.original.buttonLabel}
                </span>
              </div>
            </OverflowFade>
          );
        },
      },
      {
        accessorKey: "issuer",
        header: "Issuer",
        size: 400,
        minSize: 220,
        maxSize: 640,
        cell: ({ getValue }) => {
          const issuer = getValue<string>();
          return (
            <OverflowFade title={issuer}>
              <code className="whitespace-nowrap text-sm">{issuer}</code>
            </OverflowFade>
          );
        },
      },
      {
        accessorKey: "enabled",
        header: "Status",
        size: 140,
        minSize: 110,
        maxSize: 200,
        cell: ({ row }) => {
          if (!row.original.enabled)
            return (
              <StatusBadge
                cause={row.original.hasClientSecret ? "switched-off" : "missing-secret"}
                state="disabled"
              />
            );
          return <StatusBadge state="enabled" />;
        },
      },
      {
        accessorKey: "sortOrder",
        header: "Order",
        size: 110,
        minSize: 80,
        maxSize: 160,
        cell: ({ getValue }) => <span className="whitespace-nowrap">{getValue<number>()}</span>,
      },
      {
        accessorKey: "hasClientSecret",
        header: "Credential",
        size: 160,
        minSize: 130,
        maxSize: 220,
        cell: ({ getValue }) => (
          <StatusBadge state={getValue<boolean>() ? "configured" : "missing"} />
        ),
      },
      {
        accessorKey: "tokenEndpointAuthMethod",
        header: "Method",
        size: 220,
        minSize: 170,
        maxSize: 320,
        enableSorting: false,
        cell: ({ getValue }) => (
          <code className="whitespace-nowrap text-sm">{getValue<string>()}</code>
        ),
      },
      {
        accessorKey: "allowedEmailDomains",
        header: "Bindings",
        size: 220,
        minSize: 170,
        maxSize: 320,
        enableSorting: false,
        cell: ({ getValue }) => {
          const domains = getValue<string[]>();
          return (
            <span className="whitespace-nowrap">
              {domains.length > 0 ? domains.join(", ") : "Any verified address"}
            </span>
          );
        },
      },
    ],
    [],
  );
  const table = useReactTable({
    data: providers,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    columnResizeMode: "onChange",
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const count = providersQuery.isPending
    ? "Loading login providers…"
    : providersQuery.error
      ? "Login providers could not be loaded."
      : tableResultCountText(providers.length, false, {
          one: "login provider",
          many: "login providers",
        });

  return (
    <>
      <HerocrumbsActions>
        <Button
          href="/admin/login-providers/new"
          isDisabled={providers.length >= 100 || Boolean(providersQuery.error)}
          label="Add login provider"
          variant="primary"
        />
      </HerocrumbsActions>
      {/* Disabling is one click from these rows, so the fact that it revokes nothing travels as an
          alert beside the table instead of as body text a reader skips. */}
      <Banner
        container="card"
        description="OIDC providers assert identity, not Weldall permissions. Disabling or editing revokes neither existing sessions nor downstream tokens. Disable to remove a login option; identity bindings and audit are retained."
        status="warning"
        title="Disabling a login provider does not revoke existing sessions"
      />
      {providersQuery.error ? (
        <Banner
          container="card"
          description={providersQuery.error.message}
          status="error"
          title="Could not load login providers"
        />
      ) : null}
      {/* The total comes before the rows, where every other admin list prints it. */}
      <div aria-live="polite" className="min-h-[1.25rem]" role="status">
        <Text color="secondary" type="supporting">
          {count}
        </Text>
      </div>
      <TableContext.Provider
        value={{
          density: "balanced",
          dividers: "grid",
          hasHover: false,
          isStriped: false,
          textOverflow: "wrap",
          verticalAlign: "middle",
        }}
      >
        <Card>
          <div className="w-full overflow-x-auto" role="group" aria-label="Login providers table">
            <table
              className="admin-resizable-table table-fixed border-collapse text-left"
              style={{ minWidth: "100%", width: table.getTotalSize() }}
            >
              <ResizableTableHeader table={table} />
              <TableBody>
                {table.getRowModel().rows.map((row) => {
                  const href = `/admin/login-providers/${row.original.id}`;
                  return (
                    <TableRow
                      key={row.id}
                      aria-label={`Edit ${row.original.name}`}
                      data-clickable="true"
                      onClick={(event) => {
                        if (isInteractiveTableTarget(event.target, event.currentTarget)) return;
                        router.push(href);
                      }}
                    >
                      {row.getVisibleCells().map((cell, index) => (
                        <TableCell key={cell.id} style={{ width: cell.column.getSize() }}>
                          {index === 0 ? (
                            <TableRowAction href={href} label={`Edit ${row.original.name}`}>
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </TableRowAction>
                          ) : (
                            flexRender(cell.column.columnDef.cell, cell.getContext())
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
                {!providersQuery.isPending &&
                !providersQuery.error &&
                table.getRowModel().rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">No login providers have been configured.</Text>
                    </TableCell>
                  </TableRow>
                ) : null}
                {providersQuery.isPending ? (
                  <TableRow>
                    <TableCell colSpan={columns.length}>
                      <Text color="secondary">Loading login providers…</Text>
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </table>
          </div>
        </Card>
      </TableContext.Provider>
      <Text color="secondary">
        OIDC is OpenID Connect, the protocol a login provider uses to assert who a person is. Each
        row is one provider; these are the settings its columns show.
      </Text>
      <dl aria-label="Login provider column legend" className="m-0 grid gap-2 sm:grid-cols-3">
        {columnLegend.map(({ term, meaning }) => (
          <div key={term}>
            <dt className="font-semibold">{term}</dt>
            <dd className="m-0">
              <Text color="secondary" type="supporting">
                {meaning}
              </Text>
            </dd>
          </div>
        ))}
      </dl>
      <Text color="secondary" type="supporting">
        {FIXTURE_DEFINITION}
      </Text>
    </>
  );
}
