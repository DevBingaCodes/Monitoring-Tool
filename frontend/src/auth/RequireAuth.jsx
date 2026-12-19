import { Navigate, useLocation } from "react-router-dom"
import { useAuth } from "./AuthContext"

function RequireAuth({ children }) {
    const { user, loading, authError } = useAuth()
    const location = useLocation()

    if (loading) {
        return (
            <div className="min-h-screen bg-slate-50 p-6" aria-busy="true" aria-label="Checking sign-in">
                <div className="mx-auto flex max-w-7xl gap-6 animate-pulse">
                    <div className="hidden h-[calc(100vh-3rem)] w-64 rounded bg-slate-200 md:block" />
                    <div className="flex-1 space-y-5">
                        <div className="h-10 w-56 rounded bg-slate-200" />
                        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                            {Array.from({ length: 4 }, (_, index) => (
                                <div key={index} className="h-28 rounded border border-slate-200 bg-white" />
                            ))}
                        </div>
                        <div className="h-72 rounded border border-slate-200 bg-white" />
                    </div>
                </div>
            </div>
        )
    }

    if (!user) {
        return <Navigate to="/auth/login" replace state={{ from: location }} />
    }

    if (authError) {
        return <Navigate to="/auth/login" replace state={{ from: location, error: authError }} />
    }

    return children
}

export default RequireAuth
