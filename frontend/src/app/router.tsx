import { useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import { PixoLogo } from '@/components/brand/PixoLogo'
import { refreshAccessToken } from '@/lib/api'
import { LoginPage } from '@/modules/auth/LoginPage'
import { RegisterPage } from '@/modules/auth/RegisterPage'
import { useAuthStore } from '@/modules/auth/authStore'
import { DashboardPage } from '@/modules/space/DashboardPage'
import { SpacePage } from '@/modules/world/SpacePage'

function AuthBootstrapLoader({ children }: { children: ReactNode }) {
  const bootstrapped = useAuthStore((s) => s.bootstrapped)
  const accessToken = useAuthStore((s) => s.accessToken)

  useEffect(() => {
    if (!bootstrapped && !accessToken) {
      void refreshAccessToken()
    }
  }, [bootstrapped, accessToken])

  if (!bootstrapped) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-[#0a0b10] bg-spatial-grid text-slate-300">
        <PixoLogo variant="stacked" size="lg" animated />
        <div className="flex items-center gap-2.5 text-xs text-slate-400">
          <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
          <span>Restoring Pixo session...</span>
        </div>
      </div>
    )
  }

  return <>{children}</>
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const accessToken = useAuthStore((s) => s.accessToken)
  const user = useAuthStore((s) => s.user)
  const location = useLocation()

  if (!accessToken || !user) {
    const redirect = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?redirect=${redirect}`} replace />
  }

  return <>{children}</>
}

function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const accessToken = useAuthStore((s) => s.accessToken)
  const user = useAuthStore((s) => s.user)
  const [searchParams] = useSearchParams()
  const redirect = searchParams.get('redirect') || '/dashboard'

  if (accessToken && user) {
    return <Navigate to={redirect.startsWith('/') ? redirect : '/dashboard'} replace />
  }

  return <>{children}</>
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AuthBootstrapLoader>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/register"
            element={
              <PublicOnlyRoute>
                <RegisterPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/space/:slug"
            element={
              <ProtectedRoute>
                <SpacePage />
              </ProtectedRoute>
            }
          />
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthBootstrapLoader>
    </BrowserRouter>
  )
}
