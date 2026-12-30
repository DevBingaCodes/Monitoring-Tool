import { useState } from "react"
import { Activity } from "lucide-react"
import { Navigate, useLocation } from "react-router-dom"
import { apiOrigin } from "../api"
import { useAuth } from "../auth/AuthContext"

function Login() {
    const { user, loading } = useAuth()
    const location = useLocation()
    const [startingLogin, setStartingLogin] = useState("")
    const errorMessage = location.state?.error || new URLSearchParams(location.search).get("error")

    if (loading) {
        return (
            <div className="grid min-h-screen place-items-center bg-white p-6" aria-busy="true">
                <div className="h-96 w-full max-w-md animate-pulse rounded-lg border border-gray-200 bg-slate-50" />
            </div>
        )
    }

    if (user) return <Navigate to="/" replace />

    return (
        <div className="flex min-h-screen flex-col bg-white text-gray-900">
            <header className="flex h-16 items-center border-b border-gray-200 px-5 sm:px-8">
                <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-md bg-sky-800 text-white">
                        <Activity size={19} strokeWidth={2.2} />
                    </div>
                    <div>
                        <p className="text-sm font-bold leading-tight">Skirill Monitor</p>
                        <p className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-gray-500">
                            VPS control panel
                        </p>
                    </div>
                </div>
            </header>

            <main className="flex flex-1 items-center justify-center px-5 py-12">
                <section className="w-full max-w-md rounded-lg border border-gray-300 bg-white p-7 shadow-sm sm:p-9">
                    <div className="mb-7 flex flex-col items-center text-center">
                        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-sky-100 text-sky-900">
                            <Activity size={30} strokeWidth={2} />
                        </div>
                        <h1 className="text-2xl font-semibold tracking-tight text-gray-900">
                            Sign in to Skirill VPS Control Panel
                        </h1>
                        <p className="mt-2 max-w-xs text-sm leading-6 text-gray-600">
                            Continue with an approved GitHub or Google account to monitor and manage this VPS.
                        </p>
                    </div>

                    {errorMessage && (
                        <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                            {errorMessage}
                        </p>
                    )}

                    <button
                        type="button"
                        disabled={Boolean(startingLogin)}
                        onClick={() => {
                            setStartingLogin("github")
                            window.location.assign(`${apiOrigin}/system-monitor/v1/auth/github`)
                        }}
                        className="flex h-12 w-full items-center justify-center gap-3 rounded-md bg-sky-800 px-5 text-sm font-semibold text-white transition-colors hover:bg-sky-900 focus:outline-none focus:ring-2 focus:ring-sky-700 focus:ring-offset-2 disabled:cursor-wait disabled:opacity-70 cursor-pointer"
                    >
                        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-current">
                            <path d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.56.1.76-.24.76-.54v-2.1c-3.1.67-3.76-1.32-3.76-1.32-.5-1.28-1.24-1.62-1.24-1.62-1.01-.69.08-.68.08-.68 1.12.08 1.71 1.15 1.71 1.15 1 .1.76 2.15 3.48 1.53.1-.72.39-1.21.7-1.49-2.48-.28-5.08-1.24-5.08-5.52 0-1.22.44-2.22 1.15-3-.12-.28-.5-1.42.11-2.96 0 0 .94-.3 3.05 1.15a10.6 10.6 0 0 1 5.55 0c2.11-1.45 3.05-1.15 3.05-1.15.61 1.54.23 2.68.11 2.96.72.78 1.15 1.78 1.15 3 0 4.29-2.61 5.23-5.1 5.5.4.35.76 1.03.76 2.08v3.09c0 .3.2.65.77.54A11.1 11.1 0 0 0 12 .9Z" />
                        </svg>
                        {startingLogin === "github" ? "Connecting to GitHub…" : "Continue with GitHub"}
                    </button>

                    <div className="my-5 flex items-center gap-3" aria-hidden="true">
                        <div className="h-px flex-1 bg-gray-200" />
                        <span className="text-[11px] font-medium uppercase tracking-wider text-gray-400">or</span>
                        <div className="h-px flex-1 bg-gray-200" />
                    </div>

                    <button
                        type="button"
                        disabled={Boolean(startingLogin)}
                        onClick={() => {
                            setStartingLogin("google")
                            window.location.assign(`${apiOrigin}/system-monitor/v1/auth/google`)
                        }}
                        className="flex h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-md border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-sky-700 focus:ring-offset-2 disabled:cursor-wait disabled:opacity-70"
                    >
                        <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5">
                            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" transform="translate(0 4)" />
                            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.74 7.18l7.65 5.93c4.46-4.12 7.13-10.2 7.13-17.58Z" />
                            <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.9 23.9 0 0 0 0 21.56l7.98-6.19Z" transform="translate(0 4)" />
                            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.82l-7.65-5.93c-2.13 1.43-4.86 2.28-8.25 2.28-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
                        </svg>
                        {startingLogin === "google" ? "Connecting to Google…" : "Continue with Google"}
                    </button>

                    <p className="mt-6 text-center text-xs leading-5 text-gray-500">
                        Access is limited to accounts approved by the server administrator.
                    </p>
                </section>
            </main>

            <footer className="border-t border-gray-200 px-5 py-4 text-center text-xs text-gray-500">
                Secure access to your VPS
            </footer>
        </div>
    )
}

export default Login
