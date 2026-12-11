import type { Metadata } from "next";
import { SkillsTable } from "./skills-table";

export const metadata: Metadata = { title: "Skill registry" };

export default function SkillsPage() {
  return <SkillsTable />;
}
