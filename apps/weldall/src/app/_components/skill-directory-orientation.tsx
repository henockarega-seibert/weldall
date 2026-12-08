import type { VisibleSkill } from "@/server/skills/service";

const RECENT_SKILL_LIMIT = 5;

/**
 * Orientation band above the skill directory: what the directory holds, how much of it the
 * signed-in person can open, and the most recently updated skills they can open.
 */
export function SkillDirectoryOrientation({ skills }: { skills: readonly VisibleSkill[] }) {
  const available = skills.filter((skill) => skill.available);
  const recent = [...available]
    .sort(
      (left, right) =>
        Date.parse(right.updatedAt) - Date.parse(left.updatedAt) ||
        left.slug.localeCompare(right.slug),
    )
    .slice(0, RECENT_SKILL_LIMIT);

  return (
    <section className="skill-directory-intro" aria-label="About the skill directory">
      <div>
        <p>
          This directory lists the agent skills this deployment publishes, with a lock on the ones
          your scopes do not unlock yet.
        </p>
        <p>
          {available.length} of {skills.length} skills available to you
        </p>
        {available.length === 0 ? (
          <p>
            No skill is available to you yet: an administrator grants the scopes a skill requires.
            See{" "}
            <a className="underline" href="/scopes">
              your scopes
            </a>{" "}
            for what you hold.
          </p>
        ) : null}
        {recent.length ? (
          <div>
            <h2>Recently updated</h2>
            <ul className="skill-retriever-list">
              {recent.map((skill) => (
                <li key={skill.slug}>
                  <a
                    className="skill-retriever-name underline"
                    href={`/skill/${encodeURIComponent(skill.slug)}`}
                  >
                    {skill.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
