import type { SkillCounts, VisibleSkill } from "@/server/skills/service";
import { SkillDirectorySearch } from "./skill-directory";

const RECENT_SKILL_LIMIT = 3;

/** The page's own heading names the region, so the name does not move when the list is filtered. */
export const SKILLS_TITLE_ID = "skills-title";

/**
 * Orientation band above the skill directory: the page title, what the directory holds, how much
 * of it the signed-in person can open, the search box, and the three most recently updated
 * skills with the lock state of the ones their scopes do not unlock.
 */
export function SkillDirectoryOrientation({
  counts,
  skills,
}: {
  /** The deployment inventory, so the denominator matches /admin/skills instead of the visible list. */
  counts?: SkillCounts;
  skills: readonly VisibleSkill[];
}) {
  const available = skills.filter((skill) => skill.available);
  // Without the inventory count the band can only report what it was handed.
  const band = counts ?? {
    total: skills.length,
    available: available.length,
    locked: skills.length - available.length,
  };
  // One expression for the sentence and for its live region, so a screen reader and a sighted
  // reader cannot be told two counts.
  const availability = `${band.available} of ${band.total} skills available to you, ${band.locked} locked`;
  // Available first, so the band leads with skills the reader can open and a locked skill only
  // appears when fewer than three available ones exist.
  const recent = [...skills]
    .sort(
      (left, right) =>
        Number(right.available) - Number(left.available) ||
        Date.parse(right.updatedAt) - Date.parse(left.updatedAt) ||
        left.slug.localeCompare(right.slug),
    )
    .slice(0, RECENT_SKILL_LIMIT);

  return (
    <section className="skill-directory-intro">
      <div>
        <div aria-labelledby={SKILLS_TITLE_ID} role="region">
          <h1 id={SKILLS_TITLE_ID}>Skills</h1>
          <p>
            This directory lists the agent skills this deployment publishes, with a lock on the ones
            your scopes do not unlock yet.
          </p>
          {/* The count is a status, not the region's name: filtering or a new grant changes it,
              and a landmark whose name moves is a landmark a screen reader cannot return to. */}
          <p role="status">{availability}</p>
        </div>
        <SkillDirectorySearch />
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
            <h2 className="astryx-heading level-2">Recently updated</h2>
            <ul className="skill-retriever-list">
              {recent.map((skill) => (
                <li key={skill.slug}>
                  <a
                    aria-label={formatLinkLabel(skill)}
                    className="skill-retriever-name underline"
                    href={`/skill/${encodeURIComponent(skill.slug)}`}
                  >
                    {skill.title}
                  </a>
                  {skill.available ? null : (
                    <span className="skill-card-lock">{formatLockState(skill)}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** The lock state belongs in the link's accessible name, so it is read before the link is followed. */
function formatLinkLabel(skill: VisibleSkill): string {
  if (skill.available) return skill.title;
  const missing = skill.missingScopes.length;
  if (missing === 0) return `${skill.title}, locked`;
  return `${skill.title}, locked, missing ${missing} ${missing === 1 ? "scope" : "scopes"}`;
}

function formatLockState(skill: VisibleSkill): string {
  const missing = skill.missingScopes.length;
  if (missing === 0) return "Locked";
  return `Locked · missing ${missing} ${missing === 1 ? "scope" : "scopes"}`;
}
