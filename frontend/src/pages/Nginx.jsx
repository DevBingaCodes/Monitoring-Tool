import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { CheckCircle2, CircleAlert, Eye, FileCode2, Plus, RefreshCw, Server, Wrench } from "lucide-react"
import { getNginxSites, getNginxStatus } from "../api/nginx"
import NginxSiteDrawer from "../components/NginxSiteDrawer"

function Nginx() {
    const [status, setStatus] = useState(null)
    const [sites, setSites] = useState([])
    const [drawerSiteName, setDrawerSiteName] = useState(null)
    const [isDrawerOpen, setIsDrawerOpen] = useState(false)
    const [loading, setLoading] = useState(true)
    const [refreshing, setRefreshing] = useState(false)
    const [error, setError] = useState("")

    // Fetch service status and site inventory together so the dashboard reflects
    // one refresh cycle. Quiet polling leaves the manual refresh button alone.
    const refreshNginxData = useCallback(async ({ quiet = false } = {}) => {
        if (!quiet) setRefreshing(true)

        try {
            const [statusResponse, sitesResponse] = await Promise.all([
                getNginxStatus(),
                getNginxSites()
            ])

            setStatus(statusResponse.data.status)
            setSites(sitesResponse.data.sites || [])
            setError("")
        } catch (requestError) {
            console.error("Failed to load Nginx monitoring data:", requestError)
            setError("Could not load Nginx data. Check the API connection and try again.")
        } finally {
            setLoading(false)
            if (!quiet) setRefreshing(false)
        }
    }, [])

    // Load on entry, then refresh the read-only monitoring data every 30 seconds.
    useEffect(() => {
        refreshNginxData()

        const intervalId = window.setInterval(() => {
            refreshNginxData({ quiet: true })
        }, 30000)

        return () => window.clearInterval(intervalId)
    }, [refreshNginxData])

    const enabledCount = sites.filter(site => site.enabled).length
    const serviceIsActive = status?.running === true

    if (loading && !status) {
        return (
            <div className="p-6">
                <section className="space-y-6" aria-busy="true">
                    <div className="space-y-2">
                        <div className="h-9 w-48 animate-pulse rounded bg-slate-200" />
                        <div className="h-4 w-72 max-w-full animate-pulse rounded bg-slate-200" />
                    </div>
                    <div className="flex flex-row gap-3 sm:gap-6">
                        {Array.from({ length: 3 }, (_, index) => (
                            <div key={index} className="h-28 min-w-0 flex-1 animate-pulse border border-slate-200 bg-white" />
                        ))}
                    </div>
                    <div className="h-72 animate-pulse border border-slate-200 bg-white" />
                </section>
            </div>
        )
    }

    return (
        <div className="p-6">
            <NginxSiteDrawer
                isOpen={isDrawerOpen}
                onClose={() => setIsDrawerOpen(false)}
                siteName={drawerSiteName}
            />

            <section className="space-y-6">
                <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                    <div>
                        <h1 className="text-3xl font-semibold text-gray-900">NGINX</h1>
                        <p className="mt-1 text-sm text-gray-600">Service health and configured site files</p>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                        <Link
                            to="/nginx/manage/new"
                            className="flex items-center justify-center gap-2 rounded-xs border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 cursor-pointer"
                        >
                            <Plus size={16} />
                            Add Site
                        </Link>
                        <button
                            type="button"
                            onClick={() => refreshNginxData()}
                            disabled={refreshing}
                            className="w-full md:w-auto flex items-center justify-center gap-2 px-4 py-2 bg-sky-800 border border-gray-300 rounded-xs text-white text-sm font-medium-500 hover:bg-sky-900 hover:border-sky-500 transition-all active:scale-95 cursor-pointer disabled:cursor-wait disabled:opacity-60"
                        >
                            <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
                            {refreshing ? "Refreshing..." : "Refresh"}
                        </button>
                    </div>
                </header>

            {error && (
                <div role="alert" className="flex items-start gap-3 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                    <CircleAlert size={18} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            <div className="flex flex-row gap-3 sm:gap-6">
                <article className="min-h-32 min-w-0 flex-1 rounded-xs border border-gray-300 bg-white p-5 transition-colors">
                    <div className="flex h-full flex-col justify-between">
                        <div>
                            <div className="mb-2 flex items-start justify-between">
                                <p className="text-xs font-medium uppercase tracking-wide text-gray-600">Installation</p>
                                <Server className="text-sky-800" />
                            </div>
                            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                                <p className="text-xl font-bold text-black sm:text-2xl">
                                    {status?.installed ? "Installed" : "Not detected"}
                                </p>
                                {status?.version && (
                                    <span className="text-xs font-medium text-gray-500">v{status.version}</span>
                                )}
                            </div>
                        </div>
                    </div>
                </article>

                <article className="min-h-32 min-w-0 flex-1 rounded-xs border border-gray-300 bg-white p-5 transition-colors">
                    <div className="flex h-full flex-col justify-between">
                        <div>
                            <div className="mb-2 flex items-start justify-between">
                                <p className="text-xs font-medium uppercase tracking-wide text-gray-600">Service</p>
                                {serviceIsActive
                                    ? <CheckCircle2 className="text-sky-800" />
                                    : <CircleAlert className="text-sky-800" />}
                            </div>
                            <p className="text-xl font-bold capitalize text-black sm:text-2xl">
                                {status?.serviceState || "Unknown"}
                            </p>
                        </div>
                    </div>
                </article>

                <article className="min-h-32 min-w-0 flex-1 rounded-xs border border-gray-300 bg-white p-5 transition-colors">
                    <div className="flex h-full flex-col justify-between">
                        <div>
                            <div className="mb-2 flex items-start justify-between">
                                <p className="text-xs font-medium uppercase tracking-wide text-gray-600">Sites</p>
                                <FileCode2 className="text-sky-800" />
                            </div>
                            <p className="text-xl font-bold text-black sm:text-2xl">{enabledCount} enabled</p>
                        </div>
                    </div>
                </article>
            </div>

            <section className="overflow-hidden border border-gray-300 bg-white">
                    <div className="flex items-center justify-between border-b border-gray-200 px-4 py-4 sm:px-5">
                        <div>
                            <h2 className="text-sm font-semibold text-gray-900">Configured sites</h2>
                            <p className="mt-1 text-xs text-gray-500">Select a site to inspect its config</p>
                        </div>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-gray-600">
                            {sites.length}
                        </span>
                    </div>

                    {sites.length === 0 ? (
                        <div className="px-5 py-12 text-center">
                            <FileCode2 size={28} className="mx-auto text-gray-400" />
                            <p className="mt-3 text-sm font-medium text-gray-700">No site files found</p>
                            <p className="mt-1 text-xs text-gray-500">The configured Nginx site directories may be empty or unavailable.</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <div className="min-w-[640px]">
                                <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(5rem,.6fr)_minmax(0,1.5fr)_auto] items-center gap-3 border-b border-gray-200 bg-gray-100 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-gray-600 sm:px-5">
                                    <span>Site</span>
                                    <span>Port</span>
                                    <span>Domain</span>
                                    <span className="text-right">Status / Actions</span>
                                </div>
                                <div className="divide-y divide-gray-100">
                                    {sites.map(site => (
                                        <div
                                            key={site.name}
                                            onClick={() => {
                                                setDrawerSiteName(site.name)
                                                setIsDrawerOpen(true)
                                            }}
                                            onKeyDown={event => {
                                                if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                                                    event.preventDefault()
                                                    setDrawerSiteName(site.name)
                                                    setIsDrawerOpen(true)
                                                }
                                            }}
                                            role="button"
                                            tabIndex={0}
                                            aria-label={`View ${site.name} details`}
                                            className="group grid w-full cursor-pointer grid-cols-[minmax(0,1.4fr)_minmax(5rem,.6fr)_minmax(0,1.5fr)_auto] items-center gap-3 bg-white px-4 py-3 text-left transition-colors hover:bg-gray-50 sm:px-5"
                                        >
                                            <span className="min-w-0">
                                                <span className="block truncate text-sm font-medium text-gray-900">{site.name}</span>
                                                <span className="mt-1 block text-xs text-gray-500">
                                                    {site.available ? "Available" : "Enabled only"}
                                                </span>
                                            </span>
                                            <span className="text-sm text-gray-700">{site.ports?.join(", ") || "-"}</span>
                                            <span className="truncate text-sm text-gray-700">{site.domains?.join(", ") || "-"}</span>
                                            <div className="flex shrink-0 items-center justify-end gap-2">
                                                <span className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${site.enabled
                                                    ? "border-green-200 bg-green-50 text-green-700"
                                                    : "border-gray-200 bg-gray-50 text-gray-600"
                                                    }`}>
                                                    {site.enabled ? "Enabled" : "Disabled"}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={event => {
                                                        event.stopPropagation()
                                                        setDrawerSiteName(site.name)
                                                        setIsDrawerOpen(true)
                                                    }}
                                                    aria-label={`View ${site.name} details`}
                                                    className="group/tooltip relative rounded-sm p-1.5 text-gray-500 transition-colors group-hover:bg-gray-200 cursor-pointer"
                                                >
                                                    <Eye size={18} />
                                                    <span className="pointer-events-none absolute -top-8 left-1/2 z-10 -translate-x-1/2 scale-0 whitespace-nowrap rounded bg-sky-900 px-2 py-1 text-xs text-white transition-all group-hover/tooltip:scale-100">
                                                        View Details
                                                    </span>
                                                </button>
                                                <Link
                                                    to={`/nginx/manage/${encodeURIComponent(site.name)}`}
                                                    onClick={event => event.stopPropagation()}
                                                    aria-label={`Manage ${site.name}`}
                                                    title={`Manage ${site.name}`}
                                                    className="rounded-sm p-1.5 text-sky-800 transition-colors hover:bg-sky-50 cursor-pointer"
                                                >
                                                    <Wrench size={18} />
                                                </Link>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}
                </section>
            </section>
        </div>
    )
}

export default Nginx
