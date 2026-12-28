import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { RequireAuth } from './components/RequireAuth'
import { ToastHost } from './components/toast'
import { LoadingBlock } from './components/ui'

// The website and the app load separately. Someone reading about the app shouldn't download
// the editor, and a homeowner opening a quote shouldn't download either.
const Site = lazy(() => import('./site/Site'))
const QuoteList = lazy(() => import('./screens/QuoteList'))
const QuoteEditor = lazy(() => import('./screens/QuoteEditor'))
const PublicQuoteView = lazy(() => import('./screens/PublicQuoteView'))
const Settings = lazy(() => import('./screens/Settings'))
const SignIn = lazy(() => import('./screens/SignIn'))

/**
 * Opened from the home screen, the front door is the painter's quotes, not the website.
 * Apps installed before the website existed still start at "/".
 */
function FrontDoor({ children }: { children: ReactNode }) {
  const installed =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true
  return installed ? <Navigate to="/quotes" replace /> : children
}

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingBlock label="Loading" />}>
        <Routes>
          <Route path="/" element={<FrontDoor><Site /></FrontDoor>} />
          <Route path="/signin" element={<SignIn />} />

          {/* Short public path: this is what gets pasted into a text message. It sits
              outside RequireAuth because a homeowner must never hit a sign-in wall. */}
          <Route path="/q/:token" element={<PublicQuoteView />} />

          <Route
            path="/quotes"
            element={
              <RequireAuth>
                <QuoteList />
              </RequireAuth>
            }
          />
          <Route
            path="/quote/:id"
            element={
              <RequireAuth>
                <QuoteEditor />
              </RequireAuth>
            }
          />
          <Route
            path="/settings"
            element={
              <RequireAuth>
                <Settings />
              </RequireAuth>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <ToastHost />
    </BrowserRouter>
  )
}
