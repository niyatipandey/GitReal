# GitReal

**See where your resume skills show up in your own GitHub code.**

GitReal is a tool for developers. You connect your GitHub account, upload your resume, and GitReal maps each skill on the resume to the files in your public repositories where that technology actually appears. Every result links to the exact file on GitHub, so you can see the evidence and click through to it.

**Live demo:** [https://git-real-blond.vercel.app/]

> **Status: v1.** GitReal detects technologies from dependencies, imports and common code patterns. It does not measure how good you are at them. See [What GitReal is not](#what-gitreal-is-not).

---

## Why this exists

A resume says "Express.js, JWT, Tailwind CSS". Your repositories already hold the proof, but nobody, including you, has the time to go through twenty repos and find which file shows which skill. GitReal does that lookup for you and shows the results grouped by repository.

It is also useful for you before an interview. If a skill is on your resume, you should know which of your own files demonstrates it.

## How it works

1. **Connect GitHub** (OAuth, `read:user` scope only).
2. **Upload your resume** (PDF). Skills are extracted with an AI model and checked against a fixed structure.
3. **Analyze.** GitReal scans up to your 20 most recently updated public repositories you own.
4. **Review.** Each resume skill gets one of four statuses, with the evidence behind it.

| Status | Meaning |
| --- | --- |
| **Source verified** | The technology was detected in the repository's source files. Links go to those files. |
| **Dependency only** | The technology appears in a dependency list (such as `package.json`) but was not found in source files. |
| **Not found in scanned files** | No matching evidence in the files that were inspected. **This does not mean you lack the skill** (see below). |
| **Can't check from code** | GitReal has no detector for this skill yet. |

If the scan was incomplete, for example because you have more than 20 repositories or GitHub failed on some files, the dashboard says so, and unverified skills are labelled **Not fully checked** instead.

## What works in v1

- GitHub login with OAuth state checking
- Resume PDF upload and skill extraction
- Scanning of up to 20 repositories: dependency files and source files
- Detection of JavaScript/TypeScript ecosystem technologies (React, Express, Mongoose, Tailwind and others) from imports and code patterns, plus languages by file extension
- Evidence grouped by repository, with links to the exact files on GitHub
- Honest handling of incomplete scans

## Planned next

These are ideas, not promises, and I'll build them in roughly this order:

- **Line-level evidence:** show the matching line, not just the file.
- **Skills that can't be seen in code:** a clear "can't be checked from code" label for things like system design or Atlas, instead of "Unverified".
- **More detectors:** config-file evidence for Docker, CI and deployment; REST API heuristics; more languages beyond JavaScript and TypeScript.
- **Better rate-limit handling:** stop early and say exactly which repositories were not scanned.
- **Practice questions from your own code:** pick a file from your evidence and get asked questions about it, so you can rehearse explaining your own work.

## What GitReal is not

- **Not a scorecard.** It doesn't rank, score or grade anyone.
- **Not a judgement.** A missing signal is never treated as a negative. Private repositories, work done at a company, and skills like debugging or design never show up in public code.
- **Not proof of ability.** Finding a technology in a file shows it is used there, not how well. GitReal also can't tell whether you wrote the code.
- **Not a hiring tool.** It is built for developers to look at their own work.

## Limitations

- Only **public repositories you own** are scanned, and only the **20 most recently updated**.
- Detection is pattern-based and currently strongest for JavaScript and TypeScript projects. Other languages are mostly detected by file extension only.
- Very large repositories can hit GitHub's file-listing limits, in which case the scan is marked incomplete.
- Pattern matching can be wrong in both directions. If something looks off, the link to the file lets you check it.
- The free hosting tier sleeps when idle, so the first request after a pause can take up to a minute.

## Privacy

- GitReal requests the minimal GitHub scope, `read:user`. It cannot write to your repositories.
- Your GitHub access token is kept **server-side in your session** (stored in MongoDB, expires after one day, removed on logout). It is never sent to the browser.
- Source code is read on the server to detect technologies. **Only file paths and detected technology names are returned to the browser, not code.**
- Your resume is processed in memory. **The PDF and its extracted skills are not saved.** The resume text is sent to an AI model provider (via OpenRouter) to extract skills.
- Don't upload anything you wouldn't want processed by a third-party AI provider.

## Tech stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** Node.js, Express
- **Data:** MongoDB (session storage)
- **Integrations:** GitHub OAuth and REST API; OpenRouter for resume skill extraction
- **Hosting:** Vercel (frontend), Render (backend), MongoDB Atlas

## Run it locally

You need Node.js 18 or newer, a MongoDB database (a free Atlas cluster works), a GitHub OAuth app and an OpenRouter API key.

### 1. Create a GitHub OAuth app

GitHub → Settings → Developer settings → OAuth Apps → New OAuth App

- Homepage URL: `http://localhost:5173`
- Authorization callback URL: `http://localhost:5000/auth/github/callback`

### 2. Configure the server

Create `server/.env`:

```
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
SESSION_SECRET=a-long-random-string
OPEN_ROUTER_KEY=
OPENROUTER_MODEL=
MONGODB_URI=
FRONTEND_URL=http://localhost:5173
NODE_ENV=development
PORT=5000
```

The model you choose must support JSON output (`response_format: json_object`). Never commit `.env`.

### 3. Start both apps

```bash
# terminal 1
cd server
npm install
node index.js

# terminal 2
cd client
npm install
npm run dev
```

Open `http://localhost:5173`.

### Deploying

In production the frontend calls `/api/...`, and Vercel forwards that to the backend, so the session cookie stays first-party. Set `VITE_API_URL=/api` on the frontend, and use `https://<your-frontend>/api/auth/github/callback` as the OAuth callback URL.

## Feedback

If GitReal marks something wrongly, or misses a skill that is clearly in your code, please open an issue with the technology name and the file where it should have been found. That kind of report is the most useful thing for improving the detectors.