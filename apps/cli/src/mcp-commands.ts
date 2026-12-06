import { define } from "gunshi";
import { parseToolArguments, withAbortSignal } from "./command-execution.js";
import { nativeMcpCommand } from "./native-mcp-commands.js";
import { resolveWeldallConfig } from "./config.js";
import { terminalDocument, terminalText } from "./output.js";
import { requestMcp, type McpOperation } from "./services/mcp.js";

const json = { type: "boolean", description: "Print complete validated protocol JSON" } as const;
const selection = {
  connector: { type: "positional", required: true, description: "Configured MCP connector key" },
  connection: { type: "string", required: true, description: "Your connection name or ID" },
  json,
  "expected-issuer": { type: "string", description: "Require the activation session issuer" },
  "expected-subject": { type: "string", description: "Require the activation session subject" },
} as const;

async function execute(
  operation: McpOperation,
  input: Parameters<typeof requestMcp>[2],
  asJson: boolean | undefined,
) {
  const value = await withAbortSignal(async (signal) => {
    const config = await resolveWeldallConfig();
    return requestMcp(config, operation, input, signal);
  });
  if (asJson) {
    console.log(JSON.stringify(value, null, 2));
    return;
  }
  if (Array.isArray(value))
    for (const connector of value)
      console.log(`${terminalText(connector.key)}\t${terminalText(connector.name)}`);
  else if ("tools" in value)
    for (const tool of value.tools)
      console.log(
        `${terminalText(tool.name)}\t${terminalText(tool.title ?? tool.description ?? "")}`,
      );
  else if ("resources" in value)
    for (const resource of value.resources)
      console.log(`${terminalText(resource.uri)}\t${terminalText(resource.name)}`);
  else console.log(terminalDocument(JSON.stringify(value, null, 2)));
}
const list = define({
  name: "list",
  description: "List accessible configured MCP connectors",
  args: { json },
  run: (context) => execute("list", {}, context.values.json),
});
const tools = define({
  name: "tools",
  description: "Discover all live tools for a selected connection",
  args: selection,
  run: (context) =>
    execute(
      "tools",
      {
        connectorKey: context.values.connector,
        connection: context.values.connection,
        ...(context.values["expected-issuer"]
          ? { expectedIssuer: context.values["expected-issuer"] }
          : {}),
        ...(context.values["expected-subject"]
          ? { expectedSubject: context.values["expected-subject"] }
          : {}),
      },
      context.values.json,
    ),
});
const resources = define({
  name: "resources",
  description: "Discover standard MCP resources",
  args: selection,
  run: (context) =>
    execute(
      "resources",
      {
        connectorKey: context.values.connector,
        connection: context.values.connection,
        ...(context.values["expected-issuer"]
          ? { expectedIssuer: context.values["expected-issuer"] }
          : {}),
        ...(context.values["expected-subject"]
          ? { expectedSubject: context.values["expected-subject"] }
          : {}),
      },
      context.values.json,
    ),
});
const call = define({
  name: "call",
  description: "Invoke one upstream tool exactly once; never automatically retries",
  args: {
    ...selection,
    tool: { type: "positional", required: true },
    arguments: { type: "string", default: "{}", description: "JSON object of tool arguments" },
  },
  run: (context) =>
    execute(
      "call",
      {
        connectorKey: context.values.connector,
        connection: context.values.connection,
        name: context.values.tool,
        arguments: parseToolArguments(context.values.arguments),
        ...(context.values["expected-issuer"]
          ? { expectedIssuer: context.values["expected-issuer"] }
          : {}),
        ...(context.values["expected-subject"]
          ? { expectedSubject: context.values["expected-subject"] }
          : {}),
      },
      context.values.json,
    ),
});
const readResource = define({
  name: "read-resource",
  description: "Read bounded text/blob resource content without saving files",
  args: { ...selection, uri: { type: "string", required: true } },
  run: (context) =>
    execute(
      "read-resource",
      {
        connectorKey: context.values.connector,
        connection: context.values.connection,
        uri: context.values.uri,
        ...(context.values["expected-issuer"]
          ? { expectedIssuer: context.values["expected-issuer"] }
          : {}),
        ...(context.values["expected-subject"]
          ? { expectedSubject: context.values["expected-subject"] }
          : {}),
      },
      context.values.json,
    ),
});
export const mcpCommand = define({
  name: "mcp",
  description: "Discover and invoke governed remote MCP tools and resources",
  subCommands: {
    list,
    tools,
    resources,
    call,
    "read-resource": readResource,
    native: nativeMcpCommand,
  },
  run: () => {
    console.log("Use weldall mcp list, tools, resources, call, read-resource or native.");
  },
});
