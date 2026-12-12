"use client";

import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { Pagination } from "@astryxdesign/core/Pagination";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { parseAsInteger, parseAsString, parseAsStringEnum, useQueryStates } from "nuqs";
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
import { resolveSkillRetrievalTier } from "./skill-retrieval-flame";

type DirectorySkill = VisibleSkill & {
  appearanceIconNode?: SkillAppearanceIconNode;
  appearanceBrand?: SkillTileBrand;
};

/**
 * The grid pages instead of rendering the whole registry: one page of cards is one page of tab
 * stops, and the pager states the rest. 24 fills the three-column grid without a partial row on a
 * desktop.
 */
export const SKILL_DIRECTORY_PAGE_SIZE = 24;

/** What a missing scope allows, and the resource that publishes it, so a card explains the key. */
export type SkillScopeMeaning = { allows: string; resource?: string };

export type SkillScopeMeanings = Record<string, SkillScopeMeaning>;

/** Mirrors DEFAULT_SKILL_RETRIEVAL_WINDOW_DAYS on the server, which clients must not import. */
const SKILL_RETRIEVAL_WINDOW_DAYS = 7;

/**
 * The rail prints the day a skill last changed. A fixed locale and UTC keep the served HTML and the
 * hydrated client printing the same string, which a reader's own locale would not.
 */
const recentDateFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});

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
    typeof value === "string" && SKILL_AVAILABILITY_OPTIONS.some((option) => option.value === value)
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
    // The field sits in a search landmark so a reader moving by landmark reaches it, and the
    // hidden label names the field itself, so the clear control reads "Clear Search" rather than
    // repeating the placeholder.
    <search aria-label="Search skills">
      <TextInput
        hasClear
        isLabelHidden
        label="Search"
        onChange={(value) => void setDirectoryQuery({ q: value || null })}
        placeholder="Search skills"
        size="lg"
        startIcon="search"
        value={query}
        width="100%"
      />
    </search>
  );
}

/** The band's rail names three skills, not the whole registry. */
const RECENT_SKILL_LIMIT = 3;

/** The fields the directory's search reads, so the rail can run the grid's own predicate. */
type SearchableSkill = Pick<
  VisibleSkill,
  "slug" | "title" | "preview" | "requiredScopes" | "meta" | "source"
>;

/** What the rail needs from a skill: the searchable fields plus the state it shows. */
export type RecentSkill = SearchableSkill &
  Pick<VisibleSkill, "available" | "missingScopes" | "updatedAt">;

/**
 * The "Recently updated" rail in the band above the grid. It reads the same directory query the
 * grid reads and applies the same filter in the same order, so a search that narrows the grid can
 * never leave three unrelated skills above it. No match means no rail, not an unrelated one.
 */
export function SkillDirectoryRecent({ skills }: { skills: readonly RecentSkill[] }) {
  const [{ availability, q: query, resource: resourceFilter, tag: tagFilter }] = useQueryStates(
    {
      availability: parseAsStringEnum<SkillAvailability>([
        "all",
        "available",
        "locked",
      ]).withDefault("all"),
      q: parseAsString.withDefault(""),
      resource: parseAsString.withDefault(""),
      tag: parseAsString.withDefault(""),
    },
    { history: "replace", shallow: true },
  );
  const searchTerms = useMemo(
    () => query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean),
    [query],
  );
  const recent = useMemo(() => {
    const resourceKey = skills.some(
      (skill) => skill.source.type === "resource" && skill.source.key === resourceFilter,
    )
      ? resourceFilter
      : "";
    const searchMatched = skills.filter(
      (skill) =>
        skillMatchesSearch(skill, searchTerms) &&
        (!resourceKey || (skill.source.type === "resource" && skill.source.key === resourceKey)),
    );
    const tagKey = searchMatched.some((skill) =>
      (skill.meta?.tags ?? []).some((tag) => normalizeTag(tag) === tagFilter),
    )
      ? tagFilter
      : "";
    return searchMatched
      .filter(
        (skill) =>
          (tagKey ? (skill.meta?.tags ?? []).some((tag) => normalizeTag(tag) === tagKey) : true) &&
          (availability === "all" || skill.available === (availability === "available")),
      )
      .sort(
        (left, right) =>
          Number(right.available) - Number(left.available) ||
          Date.parse(right.updatedAt) - Date.parse(left.updatedAt) ||
          left.slug.localeCompare(right.slug),
      )
      .slice(0, RECENT_SKILL_LIMIT);
  }, [availability, resourceFilter, searchTerms, skills, tagFilter]);

  if (recent.length === 0) {
    return null;
  }

  return (
    <div>
      <h2 className="astryx-heading level-2">Recently updated</h2>
      {/* The rail is the grid's shortlist, so it carries what a card carries: the identifier the
          CLI addresses, the lock state, and the day of the last change. Naming the order tells the
          reader what "recently" measures, which a bare list of three titles never did. */}
      <p className="mt-0 mb-0 max-w-prose text-sm text-[var(--color-text-secondary)]">
        The three skills updated most recently, newest first, with the day of each change.
      </p>
      <ul className="skill-retriever-list">
        {recent.map((skill) => (
          <li key={skill.slug}>
            <a
              aria-label={formatRecentLinkLabel(skill)}
              className="skill-retriever-name underline"
              href={skillRoute(skill.slug)}
            >
              {skill.title}
            </a>
            <code className="text-xs text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
              {skill.slug}
            </code>
            {skill.available ? null : (
              <span className="skill-card-lock">{formatRecentLockState(skill)}</span>
            )}
            <span className="text-xs text-[var(--color-text-secondary)]">
              {`Updated ${formatRecentDate(skill.updatedAt)}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The rail's date, or the raw value when the record carries something unparseable. */
function formatRecentDate(updatedAt: string): string {
  const date = new Date(updatedAt);
  return Number.isNaN(date.getTime()) ? updatedAt : recentDateFormatter.format(date);
}

/** The rail's link name: the title, and why a locked skill stays closed. */
function formatRecentLinkLabel(skill: RecentSkill): string {
  const missing = skill.missingScopes.length;
  if (skill.available) {
    return skill.title;
  }
  return missing === 0
    ? `${skill.title}, locked`
    : `${skill.title}, locked, missing ${missing} ${missing === 1 ? "scope" : "scopes"}`;
}

function formatRecentLockState(skill: RecentSkill): string {
  const missing = skill.missingScopes.length;
  return missing === 0
    ? "Locked"
    : `Locked · missing ${missing} ${missing === 1 ? "scope" : "scopes"}`;
}

export function SkillDirectory({
  canGrant = false,
  counts,
  retrievalCounts,
  scopeMeanings,
  skills,
}: {
  /**
   * The reader holds `weldall:administer`, so the page offers the union above the grid and each
   * locked card offers the grant for its own keys.
   */
  canGrant?: boolean;
  /** The deployment inventory, so the count's denominator matches /admin/skills. */
  counts?: SkillCounts;
  retrievalCounts: Record<string, number>;
  /** Scope descriptions and their resources, so a locked card explains the keys it names. */
  scopeMeanings?: SkillScopeMeanings | undefined;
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
    { availability, page, q: query, resource: resourceFilter, sort, tag: tagFilter },
    setDirectoryQuery,
  ] = useQueryStates(
    {
      availability: parseAsStringEnum<SkillAvailability>([
        "all",
        "available",
        "locked",
      ]).withDefault("all"),
      page: parseAsInteger.withDefault(1),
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
  // The page is clamped rather than reset: a filter that shortens the list must not leave the
  // reader on a page that no longer exists, and the URL stays the only place the page lives.
  const pageCount = Math.max(1, Math.ceil(sortedSkills.length / SKILL_DIRECTORY_PAGE_SIZE));
  const currentPage = Math.min(Math.max(page ?? 1, 1), pageCount);
  const pageSkills = sortedSkills.slice(
    (currentPage - 1) * SKILL_DIRECTORY_PAGE_SIZE,
    currentPage * SKILL_DIRECTORY_PAGE_SIZE,
  );
  // One count object for the whole page: the sentence and the toggle both read these numbers,
  // so the two strings cannot print totals that disagree. They count the visible page, which is
  // what the reader can check against the cards below them.
  const shownCount = pageSkills.length;
  const availableCount = pageSkills.filter((skill) => skill.available).length;
  const lockedCount = shownCount - availableCount;
  // The inventory total, so an unfiltered page still says what the whole deployment holds.
  const totalCount = counts?.total ?? skills.length;
  // The pager divides the filtered population, so wherever both numbers are on screen they count
  // the same set: a query or a second page narrows the denominator to the list the pager pages,
  // and a single-page list keeps the inventory it was narrowed from.
  const isNarrowed = searchTerms.length > 0 || pageCount > 1;
  const populationCount = isNarrowed && sortedSkills.length > 0 ? sortedSkills.length : totalCount;
  // The registry counts skills the service cannot list: their connector is out of reach for this
  // account, so they are withheld rather than shown as locked.
  const withheldCount = Math.max(0, totalCount - skills.length);
  const countSentence = `${shownCount} of ${populationCount} skills shown, ${availableCount} available, ${lockedCount} locked`;
  // Every scope the locked skills are missing, taken from the whole list rather than the page so a
  // filter cannot change what the grant control means.
  const grantableScopes = [
    ...new Set(skills.filter((skill) => !skill.available).flatMap((skill) => skill.missingScopes)),
  ];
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
            {/* The flame on every card is the directory's usage number, and its compact label
                has no room for the sentence, so the count's meaning is stated once here. */}
            <p className="mt-1 mb-0 max-w-prose text-sm leading-relaxed">
              The flame counts the people who retrieved a skill in the last 7 days.
            </p>
            {withheldCount > 0 ? (
              <p className="mt-1 mb-0 max-w-prose text-sm leading-relaxed">
                {withheldCount === 1
                  ? "1 skill is withheld from this directory because it needs a connector this account cannot reach."
                  : `${withheldCount} skills are withheld from this directory because they need a connector this account cannot reach.`}{" "}
                {isNarrowed
                  ? `This Weldall installation publishes ${totalCount} in total.`
                  : `The total above still counts ${withheldCount === 1 ? "it" : "them"}.`}
              </p>
            ) : null}
            {/* The bulk grant is the secondary path, beside the count it acts on: its name states
                how many keys the union carries and where the grant happens, while every card below
                names its own keys. A reader can therefore read a key list and grant it without
                taking the fifteen-key union as the only way in. */}
            {lockedCount > 0 && canGrant ? (
              <div className="mt-1">
                <p className="m-0 max-w-prose text-sm leading-relaxed">
                  You hold the administrator scope, so you can grant the missing scopes yourself.
                </p>
                <p className="m-0 max-w-prose text-sm leading-relaxed">
                  <a className="underline" href={grantScopeHref(grantableScopes)}>
                    {grantableScopes.length === 0
                      ? "Open scope assignments"
                      : `Grant ${grantableScopes.length} missing ${
                          grantableScopes.length === 1 ? "scope" : "scopes"
                        } in scope assignments`}
                  </a>
                </p>
              </div>
            ) : null}
          </div>
          <div className="directory-heading-actions">
            {/* Both counts are the same kind of control, so neither reads as plain text beside a
                button: each names the view it opens, and its own number stays the visible label.
                The pickers beside them do the same job for a reader who wants every choice. */}
            {lockedCount ? (
              <>
                <Button
                  aria-label={`Show only locked skills (${lockedCount})`}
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
                <Button
                  aria-label={`Show only available skills (${availableCount})`}
                  aria-pressed={availability === "available"}
                  label={`${availableCount} available`}
                  onClick={() =>
                    void setDirectoryQuery({
                      availability: availability === "available" ? null : "available",
                    })
                  }
                  size="sm"
                  type="button"
                  variant="ghost"
                />
              </>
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
        {lockedCount > 0 && !canGrant ? (
          <p className="m-0 max-w-prose text-sm leading-relaxed">
            A locked card offers a sentence you copy and send to an administrator yourself. Weldall
            keeps no request queue.
          </p>
        ) : null}
        {sortedSkills.length ? (
          <>
            <div className="skill-directory-list">
              {pageSkills.map((skill, index) => {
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
                    scopeMeanings={scopeMeanings}
                    searchTerms={searchTerms}
                    skill={skill}
                  />
                );
              })}
            </div>
            {pageCount > 1 ? (
              <div className="mt-6 flex justify-center">
                <Pagination
                  label="Skill pages"
                  onChange={(nextPage) => void setDirectoryQuery({ page: nextPage })}
                  page={currentPage}
                  pageSize={SKILL_DIRECTORY_PAGE_SIZE}
                  totalItems={sortedSkills.length}
                  variant="count"
                />
              </div>
            ) : null}
          </>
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
  scopeMeanings,
  searchTerms,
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
  /** What the missing scopes allow, keyed by scope key; a card explains only the keys it lists. */
  scopeMeanings?: SkillScopeMeanings | undefined;
  /** The directory's search terms, so a filtered card says which of its own fields matched. */
  searchTerms?: readonly string[];
  skill: DirectorySkill;
}) {
  const resourceName = skill.source.type === "resource" ? skill.source.name.trim() : "";
  const preview = formatCardPreview(skill);
  // A card the search returned states why, so a match through a scope key is not a mystery.
  const matchReasons = searchTerms?.length ? formatMatchReasons(skill, searchTerms) : [];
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
                heading names the article it titles. The link wraps the heading so the title is
                inside the control the reader follows, and the heading keeps its plain text. */}
            <a
              aria-label={formatCardLinkLabel(skill)}
              className="skill-card-link static"
              href={skillRoute(skill.slug)}
            >
              <h3
                className="astryx-heading level-3 m-0 min-w-0 flex-none [overflow-wrap:anywhere]"
                id={titleId}
              >
                {skill.title}
              </h3>
              {/* The link stays in the flow; this stretch keeps the whole tile clickable
                  without a second tab stop. */}
              <span aria-hidden="true" className="skill-card-link" />
            </a>
            {/* The identifier the CLI and the API address the skill by, so a reader who found the
                skill here can copy the value the command needs. */}
            <code className="text-xs text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
              {skill.slug}
            </code>
          </div>
          <div className="skill-card-status">
            {!skill.available ? (
              <Tooltip content={formatLockBadge(skill.missingScopes)} hasHoverIndication={false}>
                {/* Not a tab stop: the card link already carries the lock in its name. */}
                <span className="skill-card-lock" aria-label={formatLockBadge(skill.missingScopes)}>
                  <Icon icon={LockIcon} color="inherit" size="sm" />
                </span>
              </Tooltip>
            ) : null}
            <SkillCardUsage count={retrievalCount} />
          </div>
        </div>
        {preview ? <p className="skill-card-preview">{preview}</p> : null}
        {matchReasons.length ? (
          <p className="skill-card-match">{`Matched ${joinReasons(matchReasons)}.`}</p>
        ) : null}
        {!skill.available && skill.missingScopes.length ? (
          <>
            <p className="skill-card-missing-scopes">
              {formatMissingScopes(skill.missingScopes, canGrant)}
            </p>
            <SkillScopeMeaningList meanings={scopeMeanings} missingScopes={skill.missingScopes} />
            {/* The card link covers the tile at z-index 2, so the request controls sit above it. */}
            <div className="relative z-30 flex flex-col items-start gap-2">
              {canGrant ? (
                /* This card's own keys, not the page's union: the grant a reader takes here covers
                   the skill in front of them, so the link says which keys it carries. */
                <a
                  aria-label={`Grant ${skill.missingScopes.join(
                    ", ",
                  )} in scope assignments for ${skill.title}`}
                  className="underline"
                  href={grantScopeHref(skill.missingScopes)}
                >
                  {`Grant ${skill.missingScopes.join(", ")} in scope assignments`}
                </a>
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
          <ul className="skill-card-tags">
            {resourceName ? (
              <li>
                <span className="skill-card-resource-tag">{resourceName}</span>
              </li>
            ) : null}
            {uniqueTags(skill.meta?.tags ?? []).map((tag) => (
              <li key={tag}>
                <span>{formatTagLabel(tag)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  );
}

/**
 * The card's usage flame. The shared flame is a tab stop, and a card is one link, so this renders
 * the same tier, label and tooltip without stopping the reader twice.
 * shortcut: label format and icon duplicated from skill-retrieval-flame.tsx, which the card cannot
 * edit; export its label helper and drop the flame's tabIndex to delete this copy.
 */
function SkillCardUsage({
  count,
  days = SKILL_RETRIEVAL_WINDOW_DAYS,
}: {
  count: number;
  days?: number;
}) {
  const tier = resolveSkillRetrievalTier(count);
  const style = tier ? ({ "--skill-flame-icon": tier.icon } as CSSProperties) : undefined;
  const label = skillCardUsageLabel(count, days);

  return (
    <Tooltip content={label} hasHoverIndication={false}>
      <span
        aria-label={label}
        className="skill-retrieval-flame"
        data-tier={tier?.key ?? "none"}
        role="img"
        style={style}
      >
        <FlameIcon aria-hidden="true" />
        {/* People, not events: the flame counts the people who retrieved the skill, and the
            visible noun and the accessible name are the same sentence's words. */}
        <span>{`${count} ${count === 1 ? "person" : "people"} · ${days} ${days === 1 ? "day" : "days"}`}</span>
      </span>
    </Tooltip>
  );
}

/**
 * The flame's accessible name. It names the same people the visible label does, so a reader who
 * hears the card and a reader who sees it are told the same thing; skill-retrieval-flame.tsx says
 * "users" and is shared with pages the card does not own.
 */
function skillCardUsageLabel(count: number, days: number): string {
  const noun = count === 1 ? "person" : "people";
  return `${count} ${noun} retrieved this skill in the last ${days} ${days === 1 ? "day" : "days"}`;
}

function FlameIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" {...props}>
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 1.6 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </svg>
  );
}

/**
 * Plain language for the scope keys a locked card names, and the resource each key belongs to, so
 * a reader who does not speak scope keys knows what they are missing. A key with no description is
 * left to the missing-scope line that already lists it.
 */
function SkillScopeMeaningList({
  meanings,
  missingScopes,
}: {
  meanings?: SkillScopeMeanings | undefined;
  missingScopes: readonly string[];
}) {
  const described = missingScopes.flatMap((key) => {
    const meaning = meanings?.[key];
    const allows = meaning?.allows.trim() ?? "";
    return allows ? [{ key, allows, resource: meaning?.resource?.trim() }] : [];
  });
  if (described.length === 0) return null;

  return (
    <ul className="skill-card-scope-meanings mt-0 mb-0 list-none pl-0 text-sm leading-relaxed">
      {described.map(({ key, allows, resource }) => (
        <li key={key}>
          <code>{key}</code>: {/[.!?]$/u.test(allows) ? allows : `${allows}.`}
          {resource ? ` In ${resource}.` : ""}
        </li>
      ))}
    </ul>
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

/**
 * Why a filtered card is in the list: each of its own searchable fields the query reached, named
 * with the value that matched, so "contract" resolving to a scope key is visible on the card. An
 * empty list means the card is not a match, so the grid's filter and the card's sentence agree.
 */
function formatMatchReasons(skill: SearchableSkill, terms: readonly string[]): string[] {
  if (terms.length === 0) return [];
  const matches = (text: string) => {
    const haystack = text.toLocaleLowerCase();
    return haystack.length > 0 && terms.some((term) => haystack.includes(term));
  };
  const resource = getSkillSourceLabel(skill);
  const resourceSlug = getResourceSearchSlug(skill);
  const owner = skill.meta?.owner?.trim() ?? "";
  // The same fields the sentence can name; a term that reaches none of them is not a match.
  const searchable = [
    skill.title,
    skill.slug,
    skill.preview,
    resource,
    resourceSlug,
    owner,
    ...(skill.meta?.tags ?? []),
    ...skill.requiredScopes,
  ]
    .join(" ")
    .toLocaleLowerCase();
  if (!terms.every((term) => searchable.includes(term))) return [];

  const reasons: string[] = [];
  if (matches(skill.title)) reasons.push("the title");
  if (matches(skill.slug)) reasons.push("the identifier");
  if (matches(skill.preview)) reasons.push("the description");
  if (matches(resource) || matches(resourceSlug)) reasons.push(`the resource ${resource}`);
  if (matches(owner)) reasons.push(`the owner ${owner}`);
  const tags = uniqueTags(skill.meta?.tags ?? []).filter(matches);
  if (tags.length) reasons.push(`the ${tags.length === 1 ? "tag" : "tags"} ${tags.join(", ")}`);
  const scopes = skill.requiredScopes.filter(matches);
  if (scopes.length) {
    reasons.push(`the ${scopes.length === 1 ? "scope" : "scopes"} ${scopes.join(", ")}`);
  }
  return reasons;
}

function joinReasons(reasons: readonly string[]): string {
  if (reasons.length <= 1) return reasons[0] ?? "";
  return `${reasons.slice(0, -1).join(", ")} and ${reasons[reasons.length - 1]}`;
}

function skillMatchesSearch(skill: SearchableSkill, terms: readonly string[]): boolean {
  return terms.length === 0 || formatMatchReasons(skill, terms).length > 0;
}

/** The resource name as a slug, so a search for "contract-service" still matches. */
function getResourceSearchSlug(skill: Pick<VisibleSkill, "source">): string {
  return getSkillSourceLabel(skill)
    .trim()
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
}

function getSkillSourceLabel(skill: Pick<VisibleSkill, "source">): string {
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
