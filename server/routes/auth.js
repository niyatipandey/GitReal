const express = require('express');
const axios = require('axios');
const router = express.Router();
const crypto = require('crypto');
const languageAnalyse = require('../services/analytics/languageAnalysis')
const {getLanguageFromFile,getLanguagesFromFiles} = require('../services/analytics/fileLanguage');
const languageRecency = require('../services/analytics/languageRecency');
const decodePackageJson = require('../services/analytics/packageAnalysis');
const detectTechnologies = require('../services/analytics/technologyDetection');
const detectSourceTechnologies = require('../services/analytics/sourceAnalysis');
const {isEligibleSourceFile,getFilePriority} = require('../services/analytics/sourceFileSelection');
const findSkillsToInvestigate = require('../services/analytics/skillMatching');


const REPOSITORY_LIMIT = 20;
const REPOSITORY_PAGE_SIZE = 10;
const REPOSITORY_BATCH_SIZE = 5;
const REPOSITORY_CONCURRENCY = 2;
const FILE_CONCURRENCY = 2;
const SOURCE_FILE_BATCH_SIZE = 10;

async function mapWithConcurrency(items, concurrency, worker) {
    const results = new Array(items.length);
    let nextIndex = 0;

    async function runWorker() {
        while (true) {
            const index = nextIndex++;

            if (index >= items.length) return;

            results[index] = await worker(items[index], index);
        }
    }

    const workerCount = Math.min(concurrency, items.length);

    await Promise.all(
        Array.from({ length: workerCount }, () => runWorker())
    );

    return results;
}

async function fetchOwnedRepositories(token) {
    const repositories = [];

    for (
        let page = 1;
        repositories.length < REPOSITORY_LIMIT;
        page++
    ) {
        const response = await axios.get(
            'https://api.github.com/user/repos',
            {
                headers: {
                    Authorization: `Bearer ${token}`
                },
                params: {
                    per_page: REPOSITORY_PAGE_SIZE,
                    page,
                    sort: 'updated',
                    type: 'owner'
                }
            }
        );

        repositories.push(...response.data);

        if (response.data.length < REPOSITORY_PAGE_SIZE) {
            break;
        }
    }

    return repositories.slice(0, REPOSITORY_LIMIT);
}


async function scanRepository(repo, token) {
    const owner = repo.owner.login;

    const result = {
        repoName: repo.name,
        owner,
        sourceFiles: [],
        technologies: [],
        sourceTechnologies: [],
        scanStatus: 'complete',
        scanStats: {
            sourceFilesSelected: 0,
            sourceFilesFetched: 0,
            sourceFilesFailed: 0,
            dependencyFilesSelected: 0,
            dependencyFilesFetched: 0,
            dependencyFilesFailed: 0,
            treeTruncated: false
        }
    };

    try {
        const treeResponse = await axios.get(
            `https://api.github.com/repos/${owner}/${repo.name}/git/trees/${repo.default_branch}?recursive=1`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        const tree = treeResponse.data.tree || [];

        result.scanStats.treeTruncated =
            treeResponse.data.truncated === true;

        const excludedDirs = new Set([
            'node_modules', 'dist', 'build', 'coverage',
            '.git', '.next', '.vite', '.turbo', '.cache',
            'vendor', 'venv', '.venv', '__pycache__',
            'target', 'out'
        ]);

        const packageFiles = tree.filter(file => {
            const pathParts = file.path.split('/');

            return (
                file.type === 'blob' &&
                !pathParts.some(part => excludedDirs.has(part)) &&
                (
                    file.path === 'package.json' ||
                    file.path.endsWith('/package.json')
                )
            );
        });

        const sourceFiles = tree
            .filter(file =>
                file.type === 'blob' &&
                isEligibleSourceFile(file.path)
            )
            .sort(
                (a, b) =>
                    getFilePriority(a.path) -
                    getFilePriority(b.path)
            );

        result.scanStats.sourceFilesSelected = sourceFiles.length;
        result.scanStats.dependencyFilesSelected = packageFiles.length;

        // Fetch dependency manifests with bounded concurrency.
        const dependencyResults = await mapWithConcurrency(
            packageFiles,
            FILE_CONCURRENCY,
            async file => {
                try {
                    const response = await axios.get(
                        `https://api.github.com/repos/${owner}/${repo.name}/git/blobs/${file.sha}`,
                        {
                            headers: {
                                Authorization: `Bearer ${token}`
                            }
                        }
                    );

                    const packageJson = decodePackageJson(
                        response.data.content
                    );

                    const technologies = detectTechnologies(packageJson);

                    return {
                        success: true,
                        file,
                        technologies: technologies.map(name => ({
                            name,
                            evidence: {
                                type: 'dependency',
                                source: file.path,
                                details: `${name} is declared in ${file.path}`
                            }
                        }))
                    };
                } catch (error) {
                    console.error(
                        `Dependency file failed: ${file.path}`,
                        error.message
                    );

                    return { success: false };
                }
            }
        );

        dependencyResults.forEach(item => {
            if (!item.success) {
                result.scanStats.dependencyFilesFailed++;
                return;
            }

            result.scanStats.dependencyFilesFetched++;
            result.technologies.push(...item.technologies);
        });

        // Fetch source files in batches, with a strict concurrency limit.
        for (
            let i = 0;
            i < sourceFiles.length;
            i += SOURCE_FILE_BATCH_SIZE
        ) {
            const batch = sourceFiles.slice(
                i,
                i + SOURCE_FILE_BATCH_SIZE
            );

            const fileResults = await mapWithConcurrency(
                batch,
                FILE_CONCURRENCY,
                async file => {
                    try {
                        const response = await axios.get(
                            `https://api.github.com/repos/${owner}/${repo.name}/git/blobs/${file.sha}`,
                            {
                                headers: {
                                    Authorization: `Bearer ${token}`
                                }
                            }
                        );

                        const content = Buffer.from(
                            response.data.content,
                            'base64'
                        ).toString('utf-8');

                        return {
                            success: true,
                            file,
                            content
                        };
                    } catch (error) {
                        console.error(
                            `Source file failed: ${file.path}`,
                            error.message
                        );

                        return { success: false };
                    }
                }
            );

            fileResults.forEach(item => {
                if (!item.success) {
                    result.scanStats.sourceFilesFailed++;
                    return;
                }

                result.scanStats.sourceFilesFetched++;

                // Keep metadata only; do not return source code to the frontend.
                result.sourceFiles.push(item.file);

                const detected = detectSourceTechnologies(
                    item.content,
                    item.file.path
                );

                detected.forEach(name => {
                    result.sourceTechnologies.push({
                        name,
                        evidence: {
                            type: 'source_code',
                            source: item.file.path,
                            details: `${name} is referenced in ${item.file.path}`
                        }
                    });
                });
            });
        }

        const hasFailures =
            result.scanStats.sourceFilesFailed > 0 ||
            result.scanStats.dependencyFilesFailed > 0 ||
            result.scanStats.treeTruncated;

        if (hasFailures) {
            result.scanStatus = 'partial';
        }

    } catch (error) {
        console.error(
            `Repository scan failed: ${repo.name}`,
            error.response?.data?.message || error.message
        );

        result.scanStatus = 'failed';
        result.scanError = 'Repository could not be fully inspected';
    }

    return result;
}

router.get('/github', (req, res) => {
  const state = crypto.randomBytes(16).toString('hex');
  req.session.oauthState = state;

  req.session.save((err) => {
    if (err) {
      console.error('Session save failed:', err);
      return res.status(500).json({ error: 'Failed to start login' });
    }

    const params = new URLSearchParams({
      client_id: process.env.GITHUB_CLIENT_ID,
      scope: 'read:user,public_repo',
      state
    });

    res.redirect(`https://github.com/login/oauth/authorize?${params}`);
  });
});



router.get('/github/callback', async (req, res) => {
  const { code, state } = req.query;

    const expected = req.session.oauthState;
    delete req.session.oauthState; // single use, even if the check fails

    if (!state || !expected || state !== expected) {
    return res.status(403).json({ error: 'Invalid OAuth state' });
    }
  try{

  const response = await axios.post('https://github.com/login/oauth/access_token', {
    client_id: process.env.GITHUB_CLIENT_ID,
    client_secret: process.env.GITHUB_CLIENT_SECRET,
    code
  }, {
    headers: { Accept: 'application/json' }
  });

  const accessToken = response.data.access_token;

    if (!accessToken) {
      return res.status(401).json({
        error: 'GitHub authentication failed'
      });
    }

    // Store the token in the user's server-side session
    req.session.githubAccessToken = accessToken;

    // Save the session before redirecting
    req.session.save((err) => {
      if (err) {
        console.error('Session save failed:', err);
        return res.status(500).json({
          error: 'Failed to save session'
        });
      }

      res.redirect('http://localhost:5173');
    });

  } catch (error) {
    console.error('GitHub OAuth error:', error.response?.data || error.message);

    res.status(500).json({
      error: 'GitHub authentication failed'
    });
  }
});

router.get('/github/user', async (req, res) => {
  const token = req.session.githubAccessToken;

  if (!token) {
    return res.status(401).json({
      error: 'GitHub not connected'
    });
  }

  try {
    const response = await axios.get(
      'https://api.github.com/user',
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    res.json(response.data);

  } catch (error) {
    console.error('GitHub user request failed:', error.message);

    res.status(500).json({
      error: 'Failed to fetch GitHub user'
    });
  }
});

router.get('/github/repos', async (req, res) => {
  const token = req.session.githubAccessToken;

  if (!token) {
    return res.status(401).json({
      error: 'GitHub not connected'
    });
  }

  try {
    const response = await axios.get(
      'https://api.github.com/user/repos',
      {
        headers: {
          Authorization: `Bearer ${token}`
        },
        params: {
          per_page: 100,
          sort: 'updated',
          type: 'public'
        }
      }
    );

    const repos = response.data.map((repo) => ({
      name: repo.name,
      language: repo.language,
      updated_at: repo.updated_at,
      html_url: repo.html_url,
      description: repo.description,
      fork: repo.fork
    }));

    const languageCount = languageAnalyse(repos);

    res.json({ repos, languageCount });

  } catch (error) {
    console.error('GitHub repositories request failed:', error.message);

    res.status(500).json({
      error: 'Failed to fetch GitHub repositories'
    });
  }
});

router.get('/github/repo/tree', async (req, res) => {
  const token = req.session.githubAccessToken;

  if (!token) {
    return res.status(401).json({
      error: 'GitHub not connected'
    });
  }

  const { owner, repo } = req.query;

  if (!owner || !repo) {
    return res.status(400).json({
      error: 'owner and repo are required'
    });
  }

  try {
    const treeResponse = await axios.get(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/main?recursive=1`,
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    const packageFile = treeResponse.data.tree.filter(
      file =>
        file.path === 'package.json' ||
        file.path.endsWith('/package.json')
    );

    if (packageFile.length === 0) {
      return res.json({
        message: 'No package.json found'
      });
    }

    const allTechnologies = await Promise.all(
      packageFile.map(async (file) => {
        const blobResponse = await axios.get(
          `https://api.github.com/repos/${owner}/${repo}/git/blobs/${file.sha}`,
          {
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        const packageJson = decodePackageJson(
          blobResponse.data.content
        );

        return detectTechnologies(packageJson,sourceFiles);
      })
    );

    const technologies = [...new Set(allTechnologies.flat())];

    return res.json({ technologies });

  } catch (error) {
    console.error(
      'Repository tree analysis failed:',
      error.response?.data || error.message
    );

    return res.status(error.response?.status || 500).json({
      error: 'Failed to analyze repository tree'
    });
  }
});


router.post('/github/analyze', async (req, res) => {
    const token = req.session.githubAccessToken;
    const resumeSkills = req.body.resumeSkills;

    const hasResumeSkills =
        resumeSkills &&
        Object.values(resumeSkills).some(
            skills => Array.isArray(skills) && skills.length > 0
        );

    if (!hasResumeSkills) {
        return res.status(400).json({
            error: 'Resume skills are required for repository analysis.'
        });
    }

    if (!token) {
        return res.status(401).json({
            error: 'GitHub not connected'
        });
    }

    try {
        const repos = await fetchOwnedRepositories(token);
        const repoResults = [];

        // Process repositories in groups of five.
        // At most two repositories run concurrently.
        for (
            let i = 0;
            i < repos.length;
            i += REPOSITORY_BATCH_SIZE
        ) {
            const batch = repos.slice(
                i,
                i + REPOSITORY_BATCH_SIZE
            );

            console.log(
                `Processing repository batch ${Math.floor(i / REPOSITORY_BATCH_SIZE) + 1}`
            );

            const batchResults = await mapWithConcurrency(
                batch,
                REPOSITORY_CONCURRENCY,
                repo => scanRepository(repo, token)
            );

            repoResults.push(...batchResults);
        }

        // Aggregate evidence after repository scans finish.
        const combinedTech = {};

        repoResults.forEach(repo => {
            const allEvidence = [
                ...repo.technologies,
                ...repo.sourceTechnologies
            ];

            allEvidence.forEach(({ name, evidence }) => {
                if (!combinedTech[name]) {
                    combinedTech[name] = {
                        repositories: []
                    };
                }

                let repository = combinedTech[name].repositories.find(
                    item =>
                        item.name === repo.repoName &&
                        item.owner === repo.owner
                );

                if (!repository) {
                    repository = {
                        name: repo.repoName,
                        owner: repo.owner,
                        evidence: []
                    };

                    combinedTech[name].repositories.push(repository);
                }

                repository.evidence.push(evidence);
            });
        });

        const skillMatches = findSkillsToInvestigate(
            resumeSkills,
            combinedTech
        );

        const repositoriesSucceeded = repoResults.filter(
            repo => repo.scanStatus === 'complete'
        ).length;

        const repositoriesPartial = repoResults.filter(
            repo => repo.scanStatus === 'partial'
        ).length;

        const repositoriesFailed = repoResults.filter(
            repo => repo.scanStatus === 'failed'
        ).length;

        const totals = repoResults.reduce(
            (summary, repo) => {
                Object.keys(summary).forEach(key => {
                    summary[key] += repo.scanStats[key];
                });

                return summary;
            },
            {
                sourceFilesSelected: 0,
                sourceFilesFetched: 0,
                sourceFilesFailed: 0,
                dependencyFilesSelected: 0,
                dependencyFilesFetched: 0,
                dependencyFilesFailed: 0
            }
        );

        const repositoryLimitReached =
            repos.length >= REPOSITORY_LIMIT;

        const scanComplete =
            !repositoryLimitReached &&
            repositoriesPartial === 0 &&
            repositoriesFailed === 0;

        return res.json({
            // Existing response fields retained.
            repositoriesAnalyzed: repoResults.length,
            repositories: repoResults,
            technologyEvidence: combinedTech,
            skillMatches,

            // New scan accounting.
            scanSummary: {
                repositoriesSelected: repos.length,
                repositoriesSucceeded,
                repositoriesPartial,
                repositoriesFailed,
                repositoryLimit: REPOSITORY_LIMIT,
                repositoryLimitReached,
                scanComplete,
                ...totals
            }
        });

    } catch (error) {
        console.error(
            'Repository analysis failed:',
            error.response?.data || error.message
        );

        const statusCode = error.response?.status === 401
            ? 401
            : error.response?.status === 403
                ? 403
                : 500;

        return res.status(statusCode).json({
            error: statusCode === 403
                ? 'GitHub API access limit or permissions prevented repository analysis'
                : 'Failed to analyze repositories'
        });
    }
});

router.post('/github/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('Logout failed:', err);

      return res.status(500).json({
        error: 'Failed to log out'
      });
    }

    res.clearCookie('connect.sid', {
      path: '/'
    });

    return res.json({
      message: 'Logged out successfully'
    });
  });
});
module.exports = router;
