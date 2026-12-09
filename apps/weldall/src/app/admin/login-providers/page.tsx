import type { Metadata } from "next";
import { LoginProvidersPage } from "./providers-page";

export const metadata: Metadata = { title: "Login providers" };

export default function Page() {
  return <LoginProvidersPage />;
}
