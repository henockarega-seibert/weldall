import type { Metadata } from "next";
import { CliSettings } from "./cli-settings";

export const metadata: Metadata = { title: "CLI branding" };

export default function CliPage() {
  return <CliSettings />;
}
