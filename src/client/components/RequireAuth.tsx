import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { api, ApiError, type AuthState } from '../lib/api'
import { ErrorNote, LoadingBlock } from './ui'

/**
 * Gates the contractor-facing screens.
 *
 * While DEMO_MODE is on the server resolves a shared demo contractor, so this passes
 * without a sign-in and the validation demo stays frictionless. With DEMO_MODE off the
 * same check sends an unauthenticated painter to the sign-in screen.
 *
 * Losing signal is not the same as being signed out: a failed check offers a retry rather
 * than a sign-in form that could not work without a connection either.
 *
 * The customer-facing quote route is deliberately outside this: a homeowner opening a
 * link must never be asked to sign in.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState | null>(null)
  const [error, setError] = useState<string | null>(null)

  const check = useCallback(() => {
    setError(null)
    api
      .me()
      .then(setAuth)
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 401) setAuth({ signedIn: false })
        else setError(e instanceof ApiError ? e.message : 'The app could not start.')
      })
  }, [])

  useEffect(check, [check])

  if (error)
    return (
      <main className="pt-safe mx-auto max-w-xl">
        <ErrorNote message={error} onRetry={check} />
      </main>
    )
  if (!auth) return <LoadingBlock label="Loading" />
  if (!auth.signedIn) return <Navigate to="/signin" replace />

  return <>{children}</>
}
