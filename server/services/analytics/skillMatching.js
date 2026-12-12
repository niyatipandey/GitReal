const { normalizeTechnologyName, isKnownTechnology, IMPLIED_BY: IMPLIED_BY_RAW } = require('./technologyRegistry');
const DETECTABLE = require('./detectable');

// Names that contain a separator but mean one thing.
const KEEP_WHOLE = new Set(['pl/sql', 'ci/cd']);

const isKnown = name =>
  isKnownTechnology(name) || DETECTABLE.has(normalizeForMatching(name));

// "React/Node.js" or "Data Visualization (Recharts)" becomes separate skills,
// but only when at least one part is a technology we recognise.
function splitSkill(skill) {
  const whole = skill.trim();
  if (isKnown(whole) || KEEP_WHOLE.has(whole.toLowerCase())) return [whole];

  const parts = whole
    .split(/\/|,|&|\||\(|\)|\band\b/i)
    .map(part => part.trim())
    .filter(Boolean);

  return parts.some(isKnown) ? parts : [whole];
}

function normalizeForMatching(name) {
  if (typeof name !== 'string' || !name.trim()) return null;

  const canonical = normalizeTechnologyName(name);

  return canonical
    .toLowerCase()
    .trim()
    .replace(/[._-]/g, ' ')
    .replace(/\s+/g, ' ');
}

// A resume skill that can be reasonably inferred from another detected technology.
const IMPLIED_BY = Object.fromEntries(
  Object.entries(IMPLIED_BY_RAW).map(([skill, sources]) => [
    normalizeForMatching(skill),
    sources
  ])
);

function findSkillsToInvestigate(resumeSkills, technologyEvidence = {}) {
  const skillResults = [];
  const technologyEntries = Object.entries(technologyEvidence);

  const entriesFor = name => {
    const target = normalizeForMatching(name);

    return technologyEntries.filter(
      ([technology]) => normalizeForMatching(technology) === target
    );
  };

  const toEvidence = (repositories, impliedBy) =>
    repositories.flatMap(repository =>
      (repository.evidence || []).map(item => ({
        ...item,
        repository: item.repository || repository.name || repository.full_name,
        ...(impliedBy && {
            implied: true,
            details: `Implied by ${impliedBy}: ${item.details}`
          })
      }))
    );

  for (const [category, skills] of Object.entries(resumeSkills || {})) {
    const seen = new Set();

    for (const skill of (skills || []).flatMap(splitSkill)) {
      const normalizedSkill = normalizeForMatching(skill);
      if (seen.has(normalizedSkill)) continue;
      seen.add(normalizedSkill);

      let repositories = entriesFor(skill).flatMap(
        ([, technology]) => technology.repositories || []
      );
      let evidence = toEvidence(repositories);

      // Use related technologies only when nothing was found directly.
      if (evidence.length === 0) {
        for (const impliedBy of IMPLIED_BY[normalizedSkill] || []) {
          const impliedRepositories = entriesFor(impliedBy).flatMap(
            ([, technology]) => technology.repositories || []
          );

          repositories = repositories.concat(impliedRepositories);
          evidence = evidence.concat(toEvidence(impliedRepositories, impliedBy));
        }
      }

      const hasSourceEvidence = evidence.some(
        item => item.type === 'source_code'
      );

      const hasDependencyEvidence = evidence.some(
        item => item.type === 'dependency'
      );

      let status = DETECTABLE.has(normalizedSkill)
        ? 'not_verified'
        : 'not_checkable';

      if (hasSourceEvidence) {
        status = 'source_verified';
      } else if (hasDependencyEvidence) {
        status = 'dependency_only';
      }

      skillResults.push({
        category,
        skill,
        status,
        repositories,
        evidence
      });
    }
  }

  return skillResults;
}

module.exports = findSkillsToInvestigate;