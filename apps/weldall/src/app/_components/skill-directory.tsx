"use client";

import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { parseAsString, parseAsStringEnum, useQueryStates } from "nuqs";
import { useEffect, useMemo, useState, type CSSProperties, type SVGProps } from "react";
import { authClient } from "@/lib/auth-client";
import type { SkillCounts, VisibleSkill } from "@/server/skills/service";
import {
  GrantScopeLink,
  grantScopeHref,
  RequestAccess,
  COPY_REQUEST_LABEL,
  RequestedAccess,
  requestAccessSentence,
  useRequestedRoutes,
} from "./request-access";
import type { SkillAppearanceIconNode } from "./skill-appearance";
import { SkillIconTile, type SkillTileBrand } from "./skill-icon-tile";
import { formatTagLabel, normalizeTag, uniqueTags } from "./format-tag";
import {
  DEFAULT_SKILL_DIRECTORY_SORT,
  isSkillDirectorySort,
  SKILL_DIRECTORY_SORT_OPTIONS,
  SKILL_DIRECTORY_SORTS,
  sortSkillsForDirectory,
  type SkillDirectorySort,
} from "./skill-directory-sorting";
import { SkillRetrievalFlame } from "./skill-retrieval-flame";

type DirectorySkill = VisibleSkill & {
  appearanceIconNode?: SkillAppearanceIconNode;
  appearanceBrand?: SkillTileBrand;
};

const skillSortOptions = [...SKILL_DIRECTORY_SORT_OPTIONS];

/**
 * The availability filter's choices. "all" is the default, so the control always has a value
 * and the reader can come back from a filtered view without clearing anything.
 */
export const SKILL_AVAILABILITY_OPTIONS = [
  { value: "all", label: "All" },
  { value: "available", label: "Available" },
  { value: "locked", label: "Locked" },
] as const satisfies ReadonlyArray<{ value: string; label: string }>;

export type SkillAvailability = (typeof SKILL_AVAILABILITY_OPTIONS)[number]["value"];

const skillAvailabilityOptions = [...SKILL_AVAILABILITY_OPTIONS];

export function isSkillAvailability(value: unknown): value is SkillAvailability {
  return (
    typeof value === "string" &&
    SKILL_AVAILABILITY_OPTIONS.some((option) => option.value === value)
  );
}

/** The route a skill card opens. The request is remembered against the same key. */
export function skillRoute(slug: string): string {
  return `/skill/${encodeURIComponent(slug)}`;
}

/**
 * The directory's search box. It lives in the orientation band, above the grid, and reads and
 * writes the same `q` query parameter the grid filters on.
 */
export function SkillDirectorySearch() {
  const [{ q: query }, setDirectoryQuery] = useQueryStates(
    { q: parseAsString.withDefault("") },
    { history: "replace", shallow: true },
  );

  return (
    <TextInput
      hasClear
      isLabelHidden
      label="Search skills"
      onChange={(value) => void setDirectoryQuery({ q: value || null })}
      placeholder="Search skills"
      size="lg"
      startIcon="search"
      value={query}
      width="100%"
    />
  );
}

export function SkillDirectory({
  canGrant = false,
  counts,
  retrievalCounts,
  skills,
}: {
  /** The reader holds `weldall:administer`, so a locked card links the grant instead. */
  canGrant?: boolean;
  /** The deployment inventory, so the count's denominator matches /admin/skills. */
  counts?: SkillCounts;
  retrievalCounts: Record<string, number>;
  skills: DirectorySkill[];
}) {
  // The request block names the reader's own address, so the card takes it from the session once.
  const session = authClient.useSession();
  const viewerEmail = session.data?.user.email ?? "";
  // The browser remembers which requests it already sent, so a card shows that instead of the button.
  const requestedRoutes = useRequestedRoutes();
  // One card's request block is open at a time: 73 locked cards never render 73 copy blocks.
  const [openRequestSlug, setOpenRequestSlug] = useState<string | null>(null);
  const [
    { availability, q: query, resource: resourceFilter, sort, tag: tagFilter },
    setDirectoryQuery,
  ] = useQueryStates(
    {
      availability: parseAsStringEnum<SkillAvailability>([
        "all",
        "available",
        "locked",
      ]).withDefault("all"),
      q: parseAsString.withDefault(""),
      resource: parseAsString.withDefault(""),
      sort: parseAsStringEnum<SkillDirectorySort>([...SKILL_DIRECTORY_SORTS]).withDefault(
        DEFAULT_SKILL_DIRECTORY_SORT,
      ),
      tag: parseAsString.withDefault(""),
    },
    { history: "replace", shallow: true },
  );
  const searchTerms = useMemo(
    () => query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean),
    [query],
  );
  const resourceOptions = useMemo(
    () =>
      Array.from(
        new Map(
          skills.flatMap((skill) =>
            skill.source.type === "resource" ? [[skill.source.key, skill.source.name]] : [],
          ),
        ),
      )
        .map(([value, label]) => ({ value, label }))
        .sort((left, right) => left.label.localeCompare(right.label)),
    [skills],
  );
  const activeResourceFilter = resourceOptions.some(({ value }) => value === resourceFilter)
    ? resourceFilter
    : "";
  const resourceMatchedSkills = useMemo(
    () =>
      activeResourceFilter
        ? skills.filter(
            (skill) =>
              skill.source.type === "resource" && skill.source.key === activeResourceFilter,
          )
        : skills,
    [activeResourceFilter, skills],
  );
  const searchMatchedSkills = useMemo(
    () => resourceMatchedSkills.filter((skill) => skillMatchesSearch(skill, searchTerms)),
    [resourceMatchedSkills, searchTerms],
  );
  const searchTagValues = useMemo(
    () =>
      new Set(
        uniqueTags(searchMatchedSkills.flatMap((skill) => skill.meta?.tags ?? [])).map(
          normalizeTag,
        ),
      ),
    [searchMatchedSkills],
  );
  const activeTagFilter = searchTagValues.has(tagFilter) ? tagFilter : "";
  const filteredSkills = useMemo(
    () =>
      activeTagFilter
        ? searchMatchedSkills.filter((skill) =>
            (skill.meta?.tags ?? []).some((tag) => normalizeTag(tag) === activeTagFilter),
          )
        : searchMatchedSkills,
    [activeTagFilter, searchMatchedSkills],
  );
  const availabilityFilteredSkills = useMemo(
    () =>
      availability === "all"
        ? filteredSkills
        : filteredSkills.filter((skill) => skill.available === (availability === "available")),
    [availability, filteredSkills],
  );
  const sortedSkills = useMemo(
    () => sortSkillsForDirectory(availabilityFilteredSkills, sort, retrievalCounts),
    [availabilityFilteredSkills, retrievalCounts, sort],
  );
  // One count object for the whole page: the sentence and the toggle both read these numbers,
  // so the two strings cannot print totals that disagree.
  const shownCount = sortedSkills.length;
  const availableCount = sortedSkills.filter((skill) => skill.available).length;
  const lockedCount = shownCount - availableCount;
  // The inventory total, so the denominator matches /admin/skills instead of the visible list.
  const totalCount = counts?.total ?? skills.length;
  const countSentence = `${shownCount} of ${totalCount} skills shown, ${availableCount} available, ${lockedCount} locked`;
  const tagOptions = useMemo(() => {
    const tagSourceSkills = searchTerms.length > 0 ? filteredSkills : resourceMatchedSkills;
    return uniqueTags(tagSourceSkills.flatMap((skill) => skill.meta?.tags ?? []))
      .sort()
      .map((tag) => ({ value: normalizeTag(tag), label: formatTagLabel(tag) }));
  }, [filteredSkills, resourceMatchedSkills, searchTerms.length]);
  useEffect(() => {
    if (resourceFilter && !activeResourceFilter) {
      void setDirectoryQuery({ resource: null });
    }
  }, [activeResourceFilter, resourceFilter, setDirectoryQuery]);

  useEffect(() => {
    if (tagFilter && !searchTagValues.has(tagFilter)) {
      void setDirectoryQuery({ tag: null });
    }
  }, [searchTagValues, setDirectoryQuery, tagFilter]);

  if (skills.length === 0) {
    return (
      <div className="skill-directory-empty">
        <p className="text-lg font-semibold">No skills available yet</p>
        <p>
          {canGrant
            ? "You hold the administrator scope, so you can grant access to the organization skills yourself."
            : "Your Weldall administrator can give you access to organization skills."}
        </p>
        {canGrant ? (
          <GrantScopeLink />
        ) : viewerEmail ? (
          <div className="text-left">
            <RequestAccess
              ask="give this account access to the organization skills in this directory so I can open /skills"
              email={viewerEmail}
              route="/skills"
            />
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <section className="skill-directory-layout" aria-label="Skill results">
      <div className="skill-directory-results">
        <div className="skill-directory-results-heading">
          <div>
            <h2 className="astryx-heading level-2 m-0">
              {activeTagFilter ? formatTagLabel(activeTagFilter) : "All skills"}
            </h2>
            {/* The page's only count: one sentence from one object, so no second region can
                print a total that disagrees with it, and it changes with every filter. */}
            <p className="m-0 text-sm text-[var(--color-text-secondary)]" role="status">
              {countSentence}
            </p>
          </div>
          <div className="directory-heading-actions">
            {/* The count is the shortcut into the view it counts; the picker beside it does the
                same job for a reader who wants the whole list of choices. */}
            {lockedCount ? (
              <Button
                aria-pressed={availability === "locked"}
                label={`${lockedCount} locked`}
                onClick={() =>
                  void setDirectoryQuery({
                    availability: availability === "locked" ? null : "locked",
                  })
                }
                size="sm"
                type="button"
                variant="ghost"
              />
            ) : null}
            <Selector
              changeAction={async (value) => {
                await setDirectoryQuery({
                  availability: isSkillAvailability(value) ? value : null,
                });
              }}
              isLabelHidden
              label="Filter by availability"
              options={skillAvailabilityOptions}
              size="lg"
              value={availability}
              width={150}
            />
            <Selector
              changeAction={async (value) => {
                await setDirectoryQuery({ sort: isSkillDirectorySort(value) ? value : sort });
              }}
              isLabelHidden
              label="Sort skills"
              options={skillSortOptions}
              size="lg"
              startIcon="arrowsUpDown"
              value={sort}
              width={168}
            />
            <Selector
              hasClear
              isLabelHidden
              changeAction={async (value) => {
                await setDirectoryQuery({ tag: value });
              }}
              label="Filter by tag"
              options={tagOptions}
              placeholder="All tags"
              size="lg"
              value={activeTagFilter || null}
              width={190}
            />
            <Selector
              hasClear
              isLabelHidden
              changeAction={async (value) => {
                await setDirectoryQuery({ resource: value });
              }}
              label="Filter by resource"
              options={resourceOptions}
              placeholder="All resources"
              size="lg"
              value={activeResourceFilter || null}
              width={190}
            />
          </div>
        </div>
        {lockedCount && !canGrant ? (
          <p className="m-0 max-w-prose text-sm leading-relaxed">
            A locked card offers a sentence you copy and send to an administrator yourself. Weldall
            keeps no request queue.
          </p>
        ) : null}
        {sortedSkills.length ? (
          <div className="skill-directory-list">
            {sortedSkills.map((skill, index) => {
              const route = skillRoute(skill.slug);
              return (
                <SkillCard
                  animationOrder={Math.min(index, 8)}
                  canGrant={canGrant}
                  email={viewerEmail}
                  isRequestOpen={openRequestSlug === skill.slug}
                  isRequested={requestedRoutes.includes(route)}
                  key={skill.slug}
                  onToggleRequest={() =>
                    setOpenRequestSlug((current) => (current === skill.slug ? null : skill.slug))
                  }
                  retrievalCount={retrievalCounts[skill.slug] ?? 0}
                  skill={skill}
                />
              );
            })}
          </div>
        ) : (
          <div className="skill-directory-empty">
            <p className="text-lg font-semibold">No matching skills</p>
            <p>Try another search, tag or availability filter.</p>
          </div>
        )}
      </div>
    </section>
  );
}

export function SkillCard({
  animationOrder,
  canGrant = false,
  email,
  isRequestOpen,
  isRequested,
  onToggleRequest,
  retrievalCount,
  skill,
}: {
  animationOrder: number;
  /** The reader holds `weldall:administer`, so the card links the grant instead of the request. */
  canGrant?: boolean;
  email: string;
  isRequestOpen: boolean;
  isRequested: boolean;
  onToggleRequest: () => void;
  retrievalCount: number;
  skill: DirectorySkill;
}) {
  const resourceName = skill.source.type === "resource" ? skill.source.name.trim() : "";
  const preview = formatCardPreview(skill);
  const titleId = `skill-${skill.slug}`;
  const style = {
    "--skill-card-animation-order": animationOrder,
  } as CSSProperties;

  return (
    <article
      aria-labelledby={titleId}
      className={`skill-card${skill.available ? "" : " skill-card-locked"}`}
      style={style}
    >
      <a
        aria-label={formatCardLinkLabel(skill)}
        className="skill-card-link"
        href={skillRoute(skill.slug)}
      />
      <div className="skill-card-heading">
        <div className="skill-card-title">
          <SkillIconTile
            appearance={skill.meta?.appearance}
            brand={skill.appearanceBrand}
            iconNode={skill.appearanceIconNode}
            seed={skill.slug}
          />
          <div className="skill-card-name">
            {/* Level 3: the card sits under the directory's level-2 section heading, and the
                heading names the article it titles. */}
            <h3
              className="astryx-heading level-3 m-0 min-w-0 flex-none [overflow-wrap:anywhere]"
              id={titleId}
            >
              {skill.title}
            </h3>
          </div>
          <div className="skill-card-status">
            {!skill.available ? (
              <Tooltip content={formatLockBadge(skill.missingScopes)} hasHoverIndication={false}>
                <span
                  className="skill-card-lock"
                  aria-label={formatLockBadge(skill.missingScopes)}
                  tabIndex={0}
                >
                  <Icon icon={LockIcon} color="inherit" size="sm" />
                </span>
              </Tooltip>
            ) : null}
            <SkillRetrievalFlame count={retrievalCount} />
          </div>
        </div>
        {preview ? <p className="skill-card-preview">{preview}</p> : null}
        {!skill.available && skill.missingScopes.length ? (
          <>
            <p className="skill-card-missing-scopes">
              {formatMissingScopes(skill.missingScopes, canGrant)}
            </p>
            {/* The card link covers the tile at z-index 2, so the request controls sit above it. */}
            <div className="relative z-30 flex flex-col items-start gap-2">
              {canGrant ? (
                <p className="m-0 max-w-prose text-sm leading-relaxed">
                  You hold the administrator scope, so you can grant the missing scopes yourself.{" "}
                  <a
                    aria-label={`Grant it for ${skill.title}`}
                    className="underline"
                    href={grantScopeHref(skill.missingScopes)}
                  >
                    Grant it
                  </a>
                </p>
              ) : isRequested ? (
                <RequestedAccess
                  sentence={requestAccessSentence({
                    email,
                    route: skillRoute(skill.slug),
                    scopes: skill.missingScopes,
                  })}
                />
              ) : (
                <>
                  <Button
                    aria-expanded={isRequestOpen}
                    aria-label={`Copy the access request for ${skill.title}`}
                    label={COPY_REQUEST_LABEL}
                    onClick={onToggleRequest}
                    size="sm"
                    type="button"
                    variant="ghost"
                  />
                  {isRequestOpen && email ? (
                    <RequestAccess
                      email={email}
                      route={skillRoute(skill.slug)}
                      scopes={skill.missingScopes}
                    />
                  ) : null}
                </>
              )}
            </div>
          </>
        ) : null}
        {resourceName || skill.meta?.tags?.length ? (
          <div className="skill-card-tags">
            {resourceName ? <span className="skill-card-resource-tag">{resourceName}</span> : null}
            {uniqueTags(skill.meta?.tags ?? []).map((tag) => (
              <span key={tag}>{formatTagLabel(tag)}</span>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}

/**
 * The card's description: the preview without the title the card already shows, and without the
 * "Expected result" tail every skill carries, which says the same thing on every card.
 */
function formatCardPreview(skill: DirectorySkill): string {
  const title = skill.title.trim();
  const body = skill.preview.trim();
  const rest = body.startsWith(title) ? body.slice(title.length).trim() : body;
  const tail = rest.search(/\bexpected result\b/iu);
  return tail === -1 ? rest : rest.slice(0, tail).trim();
}

function skillMatchesSearch(skill: VisibleSkill, terms: readonly string[]): boolean {
  if (terms.length === 0) return true;

  const searchableText = [
    skill.title,
    skill.slug,
    skill.preview,
    getSkillSourceLabel(skill),
    getResourceSearchSlug(skill),
    skill.meta?.owner ?? "",
    ...(skill.meta?.tags ?? []),
    ...skill.requiredScopes,
  ]
    .join(" ")
    .toLocaleLowerCase();
  return terms.every((term) => searchableText.includes(term));
}

/** The resource name as a slug, so a search for "contract-service" still matches. */
function getResourceSearchSlug(skill: VisibleSkill): string {
  return getSkillSourceLabel(skill)
    .trim()
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
}

function getSkillSourceLabel(skill: VisibleSkill): string {
  return skill.source.type === "resource" ? skill.source.name : "Weldall";
}

function LockIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" {...props}>
      <rect x="5" y="10" width="14" height="10" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

/** The card's link name: the action, the title, and why a locked card stays closed. */
function formatCardLinkLabel(skill: DirectorySkill): string {
  if (skill.available) return `View ${skill.title}`;
  const missing = skill.missingScopes.length;
  return missing === 0
    ? `View ${skill.title}, locked`
    : `View ${skill.title}, locked, missing ${missing} ${missing === 1 ? "scope" : "scopes"}`;
}

/** The lock badge's own count, read from the same array the missing-scope paragraph lists. */
function formatLockBadge(missingScopes: readonly string[]): string {
  const count = missingScopes.length;
  if (count === 0) return "Locked";
  return `Missing ${count} ${count === 1 ? "scope" : "scopes"}`;
}

/** The missing-scope line. A reader who can grant is not told to ask somebody else. */
function formatMissingScopes(missingScopes: readonly string[], canGrant = false): string {
  const isSingle = missingScopes.length === 1;
  const scopeList = missingScopes.join(", ");
  const missing = `Missing ${isSingle ? "scope" : "scopes"}: ${scopeList}.`;
  return canGrant ? missing : `${missing} An administrator must grant ${isSingle ? "it" : "them"}.`;
}
