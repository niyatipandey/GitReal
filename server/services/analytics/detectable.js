const { normalizeTechnologyName } = require('./technologyRegistry');
const { SOURCE_TECHNOLOGIES } = require('./sourceAnalysis');
const { DEPENDENCY_TECHNOLOGIES } = require('./technologyDetection');

// Skills the scanner has some way of finding. Anything else is "not checkable".
const normalize = name =>
  normalizeTechnologyName(name).toLowerCase().replace(/[._-]/g, ' ').replace(/\s+/g, ' ');

module.exports = new Set(
  [...SOURCE_TECHNOLOGIES, ...DEPENDENCY_TECHNOLOGIES].map(normalize)
);
