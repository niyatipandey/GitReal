
import { useState, Fragment } from "react";
import type { SkillMatch, EvidenceItem } from "../types/analysis";
import { Search, ChevronDown } from "lucide-react";

interface SkillsAnalysisProps {
  skillMatches: SkillMatch[];
  scanComplete: boolean;
  repoOwners?: Record<string, string>;
}

const PREVIEW_COUNT = 3;

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function getStatusLabel(
  status: SkillMatch["status"],
  scanComplete: boolean
) {
  switch (status) {
    case "source_verified":
      return "Source verified";
    case "dependency_only":
      return "Dependency only";
    case "not_verified":
      return scanComplete
        ? "Not found in scanned files"
        : "Not fully checked";
    case "not_checkable":
      return "Can't check from code";
  }
}

function getStatusStyle(status: SkillMatch["status"]) {
  switch (status) {
    case "source_verified":
      return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
    case "dependency_only":
      return "bg-amber-500/10 text-amber-400 border-amber-500/20";
    case "not_verified":
      return "bg-gray-500/10 text-gray-400 border-gray-500/20";
    case "not_checkable":
      return "bg-slate-500/10 text-slate-400 border-slate-500/20";
  }
}

function EvidenceFileLink({
  owner,
  repo,
  path,
}: {
  owner?: string;
  repo: string;
  path: string;
}) {
  const className =
    "break-all font-mono text-xs text-blue-400";

  if (!owner) {
    return <span className={className}>{path}</span>;
  }

  const encodedPath = path
    .split("/")
    .map(encodeURIComponent)
    .join("/");

  const url = `https://github.com/${owner}/${repo}/blob/HEAD/${encodedPath}`;

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`${className} hover:underline`}
    >
      {path}
    </a>
  );
}

const isConfigFile = (path: string) =>
  /(^|\/)[^/]*\.config\.[cm]?[jt]s$|(^|\/)\.[\w-]*rc\.[cm]?js$/.test(
    path
  );

function EvidenceGroups({
  evidence,
  repoOwners,
}: {
  evidence: EvidenceItem[];
  repoOwners: Record<string, string>;
}) {
  const [expandedRepos, setExpandedRepos] = useState<
    Record<string, boolean>
  >({});

  const byRepository = new Map<string, EvidenceItem[]>();

  for (const item of evidence) {
    const items = byRepository.get(item.repository) ?? [];
    items.push(item);
    byRepository.set(item.repository, items);
  }

  const groups = [...byRepository.entries()].sort(
    (a, b) => b[1].length - a[1].length
  );

  return (
    <div className="space-y-3">
      {groups.map(([repository, items]) => {
        const sorted = [...items].sort(
          (a, b) =>
            Number(b.type === "source_code") -
              Number(a.type === "source_code") ||
            Number(isConfigFile(a.source)) -
              Number(isConfigFile(b.source))
        );

        const sourceCount = items.filter(
          item => item.type === "source_code"
        ).length;

        const dependencyCount = items.length - sourceCount;

        const isExpanded = expandedRepos[repository] === true;
        const visible = isExpanded
          ? sorted
          : sorted.slice(0, PREVIEW_COUNT);

        const hiddenCount = sorted.length - visible.length;

        return (
          <div
            key={repository}
            className="min-w-0 rounded-lg border border-white/10 bg-[#111820] p-3 sm:p-4"
          >
            <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <span className="break-all text-sm font-medium text-white">
                {repository}
              </span>

              <span className="text-xs text-gray-500">
                {[
                  sourceCount > 0
                    ? plural(sourceCount, "source file")
                    : null,
                  dependencyCount > 0
                    ? plural(dependencyCount, "dependency file")
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>

            <ul className="space-y-3">
              {visible.map((item, index) => (
                <li
                  key={`${item.source}-${index}`}
                  title={item.details}
                  className="flex min-w-0 flex-col items-start gap-2"
                >
                  <div className="flex flex-wrap gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${
                        item.type === "source_code"
                          ? "bg-emerald-500/10 text-emerald-400"
                          : "bg-amber-500/10 text-amber-400"
                      }`}
                    >
                      {item.type === "source_code"
                        ? "Source code"
                        : "Dependency"}
                    </span>

                    {item.implied && (
                      <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-xs text-blue-400">
                        Implied
                      </span>
                    )}
                  </div>

                  <EvidenceFileLink
                    owner={repoOwners[repository]}
                    repo={repository}
                    path={item.source}
                  />
                </li>
              ))}
            </ul>

            {sorted.length > PREVIEW_COUNT && (
              <button
                type="button"
                onClick={() =>
                  setExpandedRepos(current => ({
                    ...current,
                    [repository]: !isExpanded,
                  }))
                }
                className="mt-3 min-h-9 text-xs font-medium text-gray-400 transition hover:text-white"
              >
                {isExpanded
                  ? "Show fewer"
                  : `Show ${hiddenCount} more`}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function EvidenceDetails({
  skill,
  scanComplete,
  repoOwners,
}: {
  skill: SkillMatch;
  scanComplete: boolean;
  repoOwners: Record<string, string>;
}) {
  return (
    <div className="mt-3 rounded-lg border border-white/10 bg-[#0d131a] p-3 sm:p-5">
      <h3 className="mb-3 text-sm font-semibold text-gray-200">
        Evidence details ({skill.evidence.length})
      </h3>

      {skill.evidence.length > 0 ? (
        <EvidenceGroups
          evidence={skill.evidence}
          repoOwners={repoOwners}
        />
      ) : (
        <p className="text-sm leading-relaxed text-gray-400">
          {skill.status === "not_checkable"
            ? "GitReal has no way to detect this skill yet. This says nothing about whether you have it."
            : scanComplete
              ? "No matching evidence was found in the inspected repository files. This does not mean you lack this skill; it means the analysis could not verify it from the files inspected."
              : "The scan was incomplete, so this skill may exist in files or repositories that were not inspected. This does not mean you lack it."}
        </p>
      )}
    </div>
  );
}

export default function SkillsAnalysis({
  skillMatches,
  scanComplete,
  repoOwners = {},
}: SkillsAnalysisProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] =
    useState("All categories");
  const [expandedSkill, setExpandedSkill] = useState<string | null>(
    null
  );

  const categories = [
    "All categories",
    ...Array.from(
      new Set(skillMatches.map(skill => skill.category))
    ).sort(),
  ];

  const filteredSkills = skillMatches.filter(skill =>
    skill.skill.toLowerCase().includes(searchQuery.toLowerCase()) &&
    (selectedCategory === "All categories" ||
      skill.category === selectedCategory)
  );

  return (
    <section className="min-w-0 rounded-xl border border-white/10 bg-[#111820] p-3 sm:p-5">
      {/* Header and filters */}
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-white">
            Skills Analysis
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-gray-400">
            Evidence found for the skills listed on your resume.
          </p>
        </div>

        <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row lg:w-auto">
          <div className="relative min-w-0 flex-1 lg:flex-none">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500"
            />

            <input
              type="text"
              placeholder="Search skills..."
              value={searchQuery}
              onChange={event => setSearchQuery(event.target.value)}
              className="min-h-10 w-full rounded-lg border border-white/10 bg-[#0b0f14] py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-blue-500 sm:w-52"
            />
          </div>

          <select
            value={selectedCategory}
            onChange={event =>
              setSelectedCategory(event.target.value)
            }
            className="min-h-10 w-full min-w-0 rounded-lg border border-white/10 bg-[#0b0f14] px-3 py-2 text-sm text-gray-300 outline-none focus:border-blue-500 sm:w-auto sm:max-w-56"
          >
            {categories.map(category => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Mobile layout: skill cards */}
      <div className="space-y-3 md:hidden">
        {filteredSkills.map(skill => {
          const rowId = `${skill.category}-${skill.skill}`;
          const isExpanded = expandedSkill === rowId;

          return (
            <div
              key={rowId}
              className="min-w-0 rounded-lg border border-white/10 bg-[#0d131a] p-3"
            >
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="break-words text-sm font-semibold text-white">
                    {skill.skill}
                  </h3>
                  <p className="mt-1 break-words text-xs text-gray-500">
                    {skill.category}
                  </p>
                </div>

                <span className="shrink-0 rounded-md border border-blue-500/20 bg-blue-500/10 px-2 py-1 text-xs font-semibold tabular-nums text-blue-400">
                  {skill.evidence.length} files
                </span>
              </div>

              <div className="mt-3">
                <span
                  className={`inline-flex max-w-full rounded-full border px-2.5 py-1 text-xs leading-relaxed ${getStatusStyle(
                    skill.status
                  )}`}
                >
                  {getStatusLabel(skill.status, scanComplete)}
                </span>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/5 pt-3">
                <span className="text-xs text-gray-400">
                  {skill.repositories.length}{" "}
                  {skill.repositories.length === 1
                    ? "repository"
                    : "repositories"}
                </span>

                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() =>
                    setExpandedSkill(isExpanded ? null : rowId)
                  }
                  className="inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium text-gray-300 transition hover:bg-white/5 hover:text-white"
                >
                  {isExpanded ? "Hide details" : "View details"}

                  <ChevronDown
                    size={15}
                    className={`transition-transform duration-200 ${
                      isExpanded ? "rotate-180" : ""
                    }`}
                  />
                </button>
              </div>

              {isExpanded && (
                <EvidenceDetails
                  skill={skill}
                  scanComplete={scanComplete}
                  repoOwners={repoOwners}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Desktop layout: table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead>
            <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-gray-500">
              <th className="px-3 py-3 font-medium">Skill</th>
              <th className="px-3 py-3 font-medium">Category</th>
              <th className="px-3 py-3 font-medium">Status</th>
              <th className="px-3 py-3 font-medium">Repositories</th>
              <th className="px-3 py-3 font-medium">Files</th>
              <th className="px-3 py-3"></th>
            </tr>
          </thead>

          <tbody>
            {filteredSkills.map(skill => {
              const rowId = `${skill.category}-${skill.skill}`;
              const isExpanded = expandedSkill === rowId;

              return (
                <Fragment key={rowId}>
                  <tr className="border-b border-white/5 transition hover:bg-white/[0.02]">
                    <td className="break-words px-3 py-4 font-medium text-white">
                      {skill.skill}
                    </td>

                    <td className="px-3 py-4 text-gray-400">
                      {skill.category}
                    </td>

                    <td className="px-3 py-4">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-1 text-xs ${getStatusStyle(
                          skill.status
                        )}`}
                      >
                        {getStatusLabel(skill.status, scanComplete)}
                      </span>
                    </td>

                    <td className="px-3 py-4 text-gray-300">
                      {skill.repositories.length}
                    </td>

                    <td className="px-3 py-4">
                      <span className="inline-flex min-w-8 items-center justify-center rounded-md border border-blue-500/20 bg-blue-500/10 px-2 py-1 text-xs font-semibold tabular-nums text-blue-400">
                        {skill.evidence.length}
                      </span>
                    </td>

                    <td className="px-3 py-4 text-right">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedSkill(
                            isExpanded ? null : rowId
                          )
                        }
                        className="inline-flex min-h-9 items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-gray-400 transition hover:bg-white/5 hover:text-white"
                      >
                        {isExpanded ? "Hide" : "Details"}

                        <ChevronDown
                          size={15}
                          className={`transition-transform duration-200 ${
                            isExpanded ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                    </td>
                  </tr>

                  {isExpanded && (
                    <tr className="border-b border-white/5">
                      <td
                        colSpan={6}
                        className="bg-[#0d131a] px-4 py-4 sm:px-6 sm:py-5"
                      >
                        <EvidenceDetails
                          skill={skill}
                          scanComplete={scanComplete}
                          repoOwners={repoOwners}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Empty state */}
      {filteredSkills.length === 0 && (
        <p className="py-8 text-center text-sm text-gray-500">
          No skills match your search or selected category.
        </p>
      )}
    </section>
  );
}
