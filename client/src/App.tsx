import { useState, useEffect } from 'react'
import AnalysisDashboard from './pages/AnalysisDashboard'
import type { AnalysisResult } from './types/analysis'
import OnboardingPage from './pages/OnboardingPage'
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";

// Locally this falls back to the backend on port 5000.
// In production we set VITE_API_URL=/api, so requests go through the Vercel rewrite.
const API_URL = (
  import.meta.env.VITE_API_URL ?? 'http://localhost:5000'
).replace(/\/+$/, '')

function App() {
  
  const [resume, setResume] = useState<File | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [skills, setSkills] = useState<Record<string, string[]> | null>(null)
  const [githubUser, setGithubUser] = useState<any>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [analysisData, setAnalysisData] = useState<AnalysisResult | null>(null)

  function handleConnectGitHub() {
    window.location.href = `${API_URL}/auth/github`
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]

    if (file) {
      setResume(file)
    }
  }

  async function handleUpload() {
    if (!resume) {
      setError('Please select a resume PDF first.')
      return
    }

    const formData = new FormData()
    formData.append('resume', resume)

    try {
      setLoading(true)
      setError('')

      const response = await fetch(`${API_URL}/resume/upload`, {
        method: 'POST',
        body: formData,
        credentials: 'include'
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Resume upload failed.')
      }

      setSkills(data.skills)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong.'
      )
    } finally {
      setLoading(false)
    }
  }

  async function handleLogout() {
    try {
      const response = await fetch(`${API_URL}/auth/github/logout`, {
        method: 'POST',
        credentials: 'include',
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Logout failed.')
      }

      // Clear frontend state after successful backend logout
      setGithubUser(null)
      setAnalysisData(null)
      setSkills(null)
      setResume(null)
      setError('')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong.'
      )
    }
  }

  async function checkGitHubConnection() {
    try {
      const response = await fetch(`${API_URL}/auth/github/user`, {
        credentials: 'include'
      })

      if (!response.ok) {
        setGithubUser(null)
        return
      }

      const data = await response.json()
      setGithubUser(data)
    } catch (err) {
      console.error('GitHub connection check failed:', err)
      setGithubUser(null)
    }
  }

  useEffect(() => {
    checkGitHubConnection()
  }, [])

  async function handleGitHubAnalysis() {
    if (!skills) return

    try {
      setAnalyzing(true)
      setError('')

      const response = await fetch(`${API_URL}/auth/github/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          resumeSkills: skills
        })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Repository analysis failed.')
      }

      setAnalysisData(data)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong.'
      )
    } finally {
      setAnalyzing(false)
    }
  }

  if (analysisData) {
    
    return (
      <>
        {analysisData ? (
          <AnalysisDashboard
            data={analysisData}
            githubUser={githubUser}
            skills={skills}
            onLogout={handleLogout}
          />
        ) : (
          <OnboardingPage
            resume={resume}
            loading={loading}
            error={error}
            skills={skills}
            githubUser={githubUser}
            analyzing={analyzing}
            onFileChange={handleFileChange}
            onUpload={handleUpload}
            onAnalyze={handleGitHubAnalysis}
            onConnectGitHub={handleConnectGitHub}
          />
        )}

        <Analytics />
        <SpeedInsights />
      </>
    )
  }
}

export default App