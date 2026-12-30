import Sidebar from "../components/Sidebar"
import axios from "axios"
import { endpoint } from "../api"
import { useEffect, useState } from "react"
import { ChartLine, Cpu, Database, RotateCw, Server } from "lucide-react"
import { Link } from "react-router-dom"
import { PageSkeleton } from "../components/PageSkeleton"
import { getLogs } from "../api/logs"

function Home() {
    const [vpsMetrics, setVpsMetrics] = useState(null)
    const [appsMetrics, setAppsMetrics] = useState(null)
    const [loading, setLoading] = useState(true)
    const [refreshing, setRefreshing] = useState(false)
    const [error, setError] = useState(null)
    const [recentLogs, setRecentLogs] = useState([])
    const [recentLogsLoading, setRecentLogsLoading] = useState(true)
    const [recentLogsError, setRecentLogsError] = useState(false)

    //Dashboard Data API and useEffect
    const fetchDashboardData = async ({
        isInitialLoad = false,
        isManualRefresh = false,
    } = {}) => {
        try {
            if (isInitialLoad) {
                setLoading(true)
            }

            if (isManualRefresh) {
                setRefreshing(true)
            }

            const [vpsResponse, appsResponse] = await Promise.all([
                axios.get(`${endpoint}/metrics/vps`),
                axios.get(`${endpoint}/metrics/apps`)
            ])

            setVpsMetrics(vpsResponse.data)
            setAppsMetrics(appsResponse.data)
            setError(null)

        } catch (error) {
            console.error(error)
            setError("Failed to load dashboard metrics")
        } finally {
            if (isInitialLoad) {
                setLoading(false)
            }

            if (isManualRefresh) {
                setRefreshing(false)
            }
        }
    }

    //useEffect
    useEffect(() => {
        fetchDashboardData({ isInitialLoad: true })

        const interval = setInterval(() => {
            fetchDashboardData() // Background refresh
        }, 30000)

        return () => clearInterval(interval)
    }, [])

    // The dashboard's recent panel is focused on the PM2 apps shown beside it.
    // Fetch a few tail lines per app and refresh them independently of metrics.
    useEffect(() => {
        const apps = appsMetrics?.apps
        if (!apps) return undefined

        let isCurrentEffect = true
        const fetchRecentLogs = async () => {
            if (apps.length === 0) {
                setRecentLogs([])
                setRecentLogsLoading(false)
                setRecentLogsError(false)
                return
            }

            const results = await Promise.allSettled(
                apps.map(app => getLogs({
                    source: "pm2",
                    target: String(app.id),
                    stream: "all",
                    limit: 4
                }))
            )

            if (!isCurrentEffect) return

            const entries = results.flatMap((result, index) => {
                if (result.status !== "fulfilled") return []
                const app = apps[index]
                return (result.value.data.entries || []).map(entry => ({
                    ...entry,
                    appName: app.name,
                    appId: app.id
                }))
            })

            entries.sort((first, second) => {
                const firstTime = first.timestamp ? Date.parse(first.timestamp) : 0
                const secondTime = second.timestamp ? Date.parse(second.timestamp) : 0
                return secondTime - firstTime
            })

            setRecentLogs(entries.slice(0, 12))
            setRecentLogsError(results.every(result => result.status === "rejected"))
            setRecentLogsLoading(false)
        }

        fetchRecentLogs()
        const intervalId = window.setInterval(fetchRecentLogs, 10000)

        return () => {
            isCurrentEffect = false
            window.clearInterval(intervalId)
        }
    }, [appsMetrics?.apps])

    //Loading State
    if (loading) return <PageSkeleton title="Loading dashboard" />

    //Error Return
    if (error) {
        return (
            <div className="flex min-h-screen items-center justify-center text-red-500">
                {error}
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-slate-50">
            <Sidebar />
            <main className="flex-1 overflow-y-auto p-4 md:p-6">
                <div className="mx-auto max-w-7xl space-y-6">
                    {/* Page Header */}
                    <div className="flex flex-col gap-4 md:flex-row md:justify-between md:items-end">
                        <div>
                            <h2 className="text-xl sm:text-2xl md:text-3xl font-semibold">Dashboard</h2>
                            <p className="text-sm text-gray-600 mt-1 sm:text-xs">Real-time infrastructure health across your clusters</p>
                        </div>
                        <button
                            disabled={refreshing}
                            onClick={() => fetchDashboardData({ isManualRefresh: true })}
                            className="w-full md:w-auto flex items-center justify-center gap-2 px-4 py-2 bg-sky-800 border border-gray-300 rounded-xs text-white text-sm font-medium-500 hover:bg-sky-900 hover:border-sky-500 transition-all active:scale-95 cursor-pointer"
                        >
                            <RotateCw
                                size={16}
                                className={refreshing ? "animate-spin" : ""}
                            />

                            {refreshing ? "Refreshing..." : "Refresh"}
                        </button>
                    </div>

                    {/* Bento Grid: System Overview */}
                    {/* Server Information */}
                    <div className="bg-gray-50 border border-gray-300 rounded-sm p-4">
                        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">

                            {/* Left */}
                            <div className="flex items-start sm:items-center gap-4">
                                <div className="p-2 bg-sky-600/5 rounded-lg shrink-0">
                                    <span className="text-sky-800">
                                        <Server />
                                    </span>
                                </div>

                                <div className="min-w-0">
                                    <h2 className="text-[12px] font-medium uppercase tracking-wider text-gray-500">
                                        Server Information
                                    </h2>

                                    <p className="mt-1 font-semibold text-black break-words">
                                        {vpsMetrics?.server?.hostname}
                                    </p>

                                    <p className="text-sm text-gray-500">
                                        {vpsMetrics?.server?.platform}
                                    </p>
                                </div>
                            </div>

                            {/* Right */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 lg:gap-8">

                                {/* Status */}
                                <div className="rounded-sm border border-gray-200 bg-white p-3">
                                    <p className="text-[11px] uppercase tracking-wider text-gray-500">
                                        Status
                                    </p>

                                    <div className="mt-2 flex items-center gap-2">
                                        <span
                                            className={`w-2.5 h-2.5 rounded-full ${vpsMetrics?.status === "healthy"
                                                    ? "bg-green-500"
                                                    : "bg-red-500"
                                                }`}
                                        />

                                        <span
                                            className={`font-semibold text-sm ${vpsMetrics?.status === "healthy"
                                                    ? "text-green-700"
                                                    : "text-red-700"
                                                }`}
                                        >
                                            {vpsMetrics?.status === "healthy"
                                                ? "Healthy"
                                                : "Unhealthy"}
                                        </span>
                                    </div>
                                </div>

                                {/* Last Updated */}
                                <div className="rounded-sm border border-gray-200 bg-white p-3">
                                    <p className="text-[11px] uppercase tracking-wider text-gray-500">
                                        Last Updated
                                    </p>

                                    <p className="mt-2 text-sm text-gray-700 break-words">
                                        {vpsMetrics?.timestamp
                                            ? new Date(vpsMetrics.timestamp).toLocaleString()
                                            : "-"}
                                    </p>
                                </div>

                            </div>

                        </div>
                    </div>

                    {/* Bento Grid: System Overview */}
                    {/* CPU, Memory Load and Disk Usage */}
                    <div className="grid grid-cols-12 gap-4 mb-6">
                        {/* Health Card - CPU */}
                        <div className="col-span-12 sm:col-span-6 xl:col-span-4 bg-gray-50 border border-gray-300 rounded-md p-6 transition-colors">
                            <div className="flex justify-between items-start mb-4">
                                <div className="p-2 bg-gray-200 text-sky-800 rounded-xs">
                                    <Cpu />
                                </div>
                            </div>

                            <div className="mb-4">
                                <p className="font-semibold text-gray-500 text-sm tracking-wider uppercase">
                                    CPU Utilization
                                </p>
                                <h3 className="font-semibold text-2xl text-black">{vpsMetrics?.cpu?.usagePercent}
                                    <span className="text-md">
                                        %
                                    </span>
                                </h3>
                            </div>

                            <div className="h-2 w-full overflow-hidden rounded-full bg-sky-100">
                                <div className="h-full rounded-full bg-sky-700 transition-all" style={{ width: `${Math.min(100, Math.max(0, vpsMetrics?.cpu?.usagePercent || 0))}%` }} />
                            </div>
                        </div>

                        {/* Health Card - Memory Load*/}
                        <div className="col-span-12 md:col-span-4 bg-gray-50 border border-gray-300 rounded-md p-6 transition-colors">
                            <div className="flex justify-between items-start mb-4">
                                <div className="p-2 bg-gray-200 text-sky-800 rounded-xs">
                                    <ChartLine />
                                </div>
                            </div>

                            <div className="mb-4">
                                <p className="font-semibold text-gray-500 text-sm tracking-wider uppercase">
                                    Memory Load
                                </p>
                                <h3 className="font-semibold text-2xl text-black">{vpsMetrics?.memory?.usagePercent}
                                    <span className="text-2xl">
                                        %
                                    </span>
                                </h3>
                            </div>

                            <div className="h-2 w-full overflow-hidden rounded-full bg-amber-100">
                                <div className="h-full rounded-full bg-amber-600 transition-all" style={{ width: `${Math.min(100, Math.max(0, vpsMetrics?.memory?.usagePercent || 0))}%` }} />
                            </div>
                        </div>

                        {/* Health Card - Disk Storage*/}
                        <div className="col-span-12 md:col-span-4 bg-gray-50 border border-gray-300 rounded-md p-6 transition-colors">
                            <div className="flex justify-between items-start mb-4">
                                <div className="p-2 bg-gray-200 text-sky-900 rounded-xs">
                                    <Database />
                                </div>
                            </div>

                            <div className="mb-4">
                                <p className="font-semibold text-gray-500 text-sm tracking-wider uppercase">
                                    Disk Usage
                                </p>
                                <h3 className="font-semibold text-2xl text-black">{vpsMetrics?.disk?.usagePercent}
                                    <span className="text-2xl font-normal">
                                        %
                                    </span>
                                </h3>
                            </div>

                            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                                <div className="h-full rounded-full bg-slate-700 transition-all" style={{ width: `${Math.min(100, Math.max(0, vpsMetrics?.disk?.usagePercent || 0))}%` }} />
                            </div>
                        </div>
                    </div>

                    {/* Main Workspace Split */}
                    <div className="grid grid-cols-12 gap-6">
                        {/* Active Applications Table */}
                        <div className="col-span-12 lg:col-span-8 self-start bg-gray-100 border border-gray-300 rounded-xs overflow-hidden">
                            <div className="px-6 py-5 border-b border-gray-300 flex justify-between items-center bg-gray-100">
                                <h2 className="font-semibold text-sm text-gray-700">Active Applications</h2>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="min-w-[700px] w-full text-left">
                                    <thead className="bg-gray-300 border-b border-gray-300">
                                        <tr>
                                            <th className="px-6 py-3 font-medium text-xs text-black">SERVICE</th>
                                            <th className="px-6 py-3 font-medium text-xs text-black">STATUS</th>
                                            <th className="px-6 py-3 font-medium text-xs text-black text-right">CPU</th>
                                            <th className="px-6 py-3 font-medium text-xs text-black text-right">MEMORY</th>
                                            <th className="px-6 py-3 font-medium text-xs text-black text-right">RESTARTS</th>
                                            <th className="px-6 py-3 font-medium text-xs text-black"></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-50">
                                        {appsMetrics?.apps?.map(app => (
                                            <tr
                                                key={app.id}
                                                className="bg-white hover:bg-gray-50 transition-colors group">
                                                <td className="px-4 py-3">
                                                    <div className="flex items-center gap-3">
                                                        <div>
                                                            <p className="font-semibold text-sm text-black">{app.name}</p>

                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className={`text-sm font-medium capitalize ${app.status === "online" ? "text-green-700" : "text-red-600"}`}>
                                                        {app.status}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 text-right font-medium text-sm">{app.cpuPercent}%</td>
                                                <td className="px-4 py-3 text-right font-medium text-sm">{app.memoryMB} MB</td>
                                                <td className="px-4 py-3 text-right font-bold text-sm">{app.restarts}</td>
                                                <td className="px-4 py-3 text-right">
                                                    <Link
                                                        to={`/apps/pm2/${app.name}`}
                                                        className="opacity-0 group-hover:opacity-100 transition-opacity text-sky-800 font-semibold text-sm cursor-pointer hover:text-sky-900">Details</Link>
                                                </td>
                                            </tr>
                                        ))}

                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {/* Recent Logs Section */}
                        <div className="col-span-12 lg:col-span-4 bg-gray-100 border border-gray-300 rounded-sm flex flex-col h-full overflow-hidden">
                            <div className="px-6 py-5 border border-gray-300 flex justify-between items-center gap-3 bg-gray-100">
                                <h2 className="font-semibold text-sm text-gray-700">Recent Logs</h2>
                                <Link to="/logs?source=pm2" className="shrink-0 text-xs font-semibold text-sky-800 hover:text-sky-900 hover:underline">
                                    View all
                                </Link>
                            </div>
                            <div className="flex-1 overflow-y-auto max-h-80 lg:max-h-[460px] p-4 space-y-3">
                                {recentLogsLoading ? (
                                    <div className="space-y-3" aria-busy="true">
                                        {[0, 1, 2].map(item => (
                                            <div key={item} className="h-16 animate-pulse rounded-sm bg-white" />
                                        ))}
                                    </div>
                                ) : recentLogsError ? (
                                    <p className="rounded-sm border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                                        PM2 logs are unavailable for this account.
                                    </p>
                                ) : recentLogs.length === 0 ? (
                                    <p className="rounded-sm border border-gray-200 bg-white p-4 text-center text-xs text-gray-500">
                                        No recent PM2 log entries.
                                    </p>
                                ) : recentLogs.map((entry, index) => (
                                    <div key={`${entry.appId}-${entry.stream}-${index}`} className="flex gap-3 rounded-sm border border-transparent bg-white p-3 transition-colors hover:border-gray-300">
                                        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${entry.stream === "stderr" ? "bg-red-500" : "bg-sky-700"}`} />
                                        <div className="min-w-0 flex-1">
                                            <div className="mb-1 flex items-center justify-between gap-2">
                                                <span className="truncate text-xs font-semibold text-gray-800">{entry.appName}</span>
                                                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] uppercase ${entry.stream === "stderr" ? "bg-red-50 text-red-700" : "bg-sky-50 text-sky-800"}`}>
                                                    {entry.stream}
                                                </span>
                                            </div>
                                            <p className="break-words text-xs leading-5 text-gray-600">{entry.message}</p>
                                            {entry.timestamp && (
                                                <p className="mt-1 text-[10px] text-gray-400">
                                                    {new Date(entry.timestamp).toLocaleTimeString()}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </main>
        </div>
    )
}

export default Home
