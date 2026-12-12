export interface EvidenceItem {
  type: 'source_code' | 'dependency'
  source: string
  details: string
  repository: string
  implied?: boolean
}

export interface SkillRepository {
  name: string
  owner: string
  evidence: Omit<EvidenceItem, 'repository'>[]
}

export interface SkillMatch {
  category: string
  skill: string
  status: 'source_verified' | 'dependency_only' | 'not_verified' | 'not_checkable'
  repositories: SkillRepository[]
  evidence: EvidenceItem[]
}

export interface SourceFile {
  path: string
  mode: string
  type: string
  sha: string
  size: number
  url: string
}

export interface Repository {
  repoName: string
  owner: string
  sourceFiles: SourceFile[]
  technologies: string[]
  sourceTechnologies: unknown[]
}

export interface AnalysisResult {
  repositoriesAnalyzed: number
  repositories: Repository[]
  technologyEvidence: Record<string, unknown>
  skillMatches: SkillMatch[]
  scanSummary?: ScanSummary
}

export interface ScanSummary {
  repositoriesSelected: number;
  repositoriesSucceeded: number;
  repositoriesPartial: number;
  repositoriesFailed: number;
  repositoryLimit: number;
  repositoryLimitReached: boolean;
  scanComplete: boolean;
}