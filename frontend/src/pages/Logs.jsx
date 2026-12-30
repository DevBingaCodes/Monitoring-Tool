import { useEffect, useMemo, useState } from "react"
import { ChevronDown, Download, Pause, Play, RefreshCw, Search, Terminal, TriangleAlert } from "lucide-react"
import { useSearchParams } from "react-router-dom"
import { getLogSources, getLogs } from "../api/logs"

const formatTimestamp = timestamp => {
    if (!timestamp) return "--:--:--"
    const date = new Date(timestamp)
    return Number.isNaN(date.getTime()) ? "--:--:--" : date.toLocaleTimeString()
}

const getEntryTone = entry => {
    const message = (entry.message || "").toLowerCase()
    if (entry.stream === "stderr" || /\b(error|fatal|critical)\b/.test(message)) {
        return { label: entry.stream === "stderr" ? "STDERR" : "ERROR", className: "text-red-400" }
    }
    if (/\b(warn|warning)\b/.test(message)) {
        return { label: "WARN", className: "text-amber-300" }
    }
    return { label: (entry.stream || "log").toUpperCase(), className: "text-sky-300" }
}

function Logs() {
    const [searchParams] = useSearchParams()
    const requestedSourceId = searchParams.get("source")
    const [sources, setSources] = useState([])
    const [selectedSourceId, setSelectedSourceId] = useState(requestedSourceId || "system")
    const [selectedTargetId, setSelectedTargetId] = useState("")
    const [selectedStream, setSelectedStream] = useState("")
    const [limit, setLimit] = useState(200)
    const [searchTerm, setSearchTerm] = useState("")
    const [entries, setEntries] = useState([])
    const [fetchedAt, setFetchedAt] = useState(null)
    const [loadingSources, setLoadingSources] = useState(true)
    const [loadingEntries, setLoadingEntries] = useState(true)
    const [refreshing, setRefreshing] = useState(false)
    const [isLive, setIsLive] = useState(true)
    const [reloadKey, setReloadKey] = useState(0)
    const [sourceError, setSourceError] = useState("")
    const [logsError, setLogsError] = useState("")
    const [openSelect, setOpenSelect] = useState(null)

    useEffect(() => {
        const closeOnOutsideClick = event => {
            if (!event.target.closest("[data-log-select]")) setOpenSelect(null)
        }
        document.addEventListener("pointerdown", closeOnOutsideClick)
        return () => document.removeEventListener("pointerdown", closeOnOutsideClick)
    }, [])

    const selectedSource = sources.find(source => source.id === selectedSourceId)
    const selectedTarget = selectedSource?.targets.find(target => target.id === selectedTargetId)

    // Discover targets once so selectors always use server-provided IDs.
    useEffect(() => {
        let isCurrentRequest = true

        getLogSources()
            .then(response => {
                if (!isCurrentRequest) return
                const availableSources = response.data.sources || []
                setSources(availableSources)
                if (availableSources.length === 0) setLoadingEntries(false)
                if (!availableSources.some(source => source.id === requestedSourceId)) {
                    setSelectedSourceId(availableSources[0]?.id || "system")
                }
                setSourceError("")
            })
            .catch(requestError => {
                console.error("Failed to discover log sources:", requestError)
                if (isCurrentRequest) {
                    setSourceError("Could not discover log sources. Check the API connection and try again.")
                    setLoadingEntries(false)
                }
            })
            .finally(() => {
                if (isCurrentRequest) setLoadingSources(false)
            })

        return () => {
            isCurrentRequest = false
        }
    }, [requestedSourceId])

    // Reset target and stream when the selected source changes.
    useEffect(() => {
        if (!selectedSource) return

        setSelectedTargetId(currentTarget =>
            selectedSource.targets.some(target => target.id === currentTarget)
                ? currentTarget
                : selectedSource.targets[0]?.id || ""
        )

        const defaultStream = selectedSource.id === "nginx"
            ? "error"
            : selectedSource.streams[0] || ""
        setSelectedStream(currentStream =>
            selectedSource.streams.includes(currentStream) ? currentStream : defaultStream
        )
    }, [selectedSource])

    // Fetch an initial snapshot and poll while Live is enabled. Cleanup makes
    // late responses from a previous source/target selection harmless.
    useEffect(() => {
        if (!selectedSource) return undefined

        const requiresTarget = ["docker", "pm2", "database"].includes(selectedSource.id)
        const hasValidTarget = !requiresTarget || selectedSource.targets.some(target => target.id === selectedTargetId)
        let isCurrentRequest = true

        if (!hasValidTarget) {
            setEntries([])
            setLoadingEntries(false)
            return undefined
        }

        const fetchSnapshot = async (showLoading = false) => {
            if (showLoading) setLoadingEntries(true)

            try {
                const response = await getLogs({
                    source: selectedSourceId,
                    target: selectedTargetId || undefined,
                    stream: selectedStream || undefined,
                    limit
                })
                if (!isCurrentRequest) return
                setEntries(response.data.entries || [])
                setFetchedAt(response.data.fetchedAt || new Date().toISOString())
                setLogsError("")
            } catch (requestError) {
                console.error("Failed to fetch logs:", requestError)
                if (isCurrentRequest) setLogsError("Could not load logs from this source.")
            } finally {
                if (isCurrentRequest) {
                    setLoadingEntries(false)
                    setRefreshing(false)
                }
            }
        }

        fetchSnapshot(true)
        const intervalId = isLive ? window.setInterval(() => fetchSnapshot(), 10000) : null

        return () => {
            isCurrentRequest = false
            if (intervalId) window.clearInterval(intervalId)
        }
    }, [selectedSource, selectedSourceId, selectedTargetId, selectedStream, limit, isLive, reloadKey])

    const visibleEntries = useMemo(() => {
        const query = searchTerm.trim().toLowerCase()
        if (!query) return entries
        return entries.filter(entry =>
            (entry.message || "").toLowerCase().includes(query) ||
            (entry.stream || "").toLowerCase().includes(query) ||
            (entry.target || "").toLowerCase().includes(query)
        )
    }, [entries, searchTerm])

    const downloadVisibleLogs = () => {
        const content = visibleEntries
            .map(entry => "[" + (entry.timestamp || "timestamp unavailable") + "] [" + entry.stream + "] " + entry.message)
            .join("\n")
        const file = new Blob([content], { type: "text/plain;charset=utf-8" })
        const url = URL.createObjectURL(file)
        const link = document.createElement("a")
        link.href = url
        link.download = (selectedSourceId + "-" + (selectedTargetId || "host") + "-logs.txt").replace(/[^a-z0-9_.-]/gi, "_")
        link.click()
        URL.revokeObjectURL(url)
    }

    const renderSelect = ({ name, value, options, onChange, disabled = false }) => {
        const isOpen = openSelect === name
        const selectedOption = options.find(option => String(option.value) === String(value)) || options[0]
        const choose = option => {
            onChange(option.value)
            setOpenSelect(null)
        }
        const handleKeyDown = event => {
            if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) event.preventDefault()
            if (event.key === "Escape" || event.key === "Tab") return setOpenSelect(null)
            if (event.key === "Enter" || event.key === " ") {
                if (!isOpen) setOpenSelect(name)
                else if (selectedOption) choose(selectedOption)
                return
            }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                if (!isOpen) return setOpenSelect(name)
                const index = options.findIndex(option => String(option.value) === String(value))
                const nextIndex = (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length
                if (options.length) choose(options[nextIndex])
            }
        }

        return (
            <div className="relative" data-log-select>
                <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={isOpen}
                    aria-label={name + " filter"}
                    disabled={disabled}
                    onClick={() => setOpenSelect(current => current === name ? null : name)}
                    onKeyDown={handleKeyDown}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-sm border border-gray-300 bg-white px-3 py-2 text-left text-sm text-gray-800 outline-none transition-colors hover:border-sky-500 focus:border-sky-600 focus:ring-1 focus:ring-sky-600 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400"
                >
                    <span className="truncate">{selectedOption?.label || "No options"}</span>
                    <ChevronDown size={16} className={"shrink-0 text-gray-500 transition-transform duration-200 " + (isOpen ? "rotate-180" : "")} />
                </button>
                {isOpen && !disabled && (
                    <div role="listbox" aria-label={name + " options"} className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-sm border border-gray-200 bg-white p-1 shadow-lg shadow-slate-900/10">
                        {options.map(option => {
                            const isSelected = String(option.value) === String(value)
                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    role="option"
                                    aria-selected={isSelected}
                                    onClick={() => choose(option)}
                                    className={"flex w-full cursor-pointer items-center justify-between rounded-sm px-2.5 py-2 text-left text-sm transition-colors " + (isSelected ? "bg-sky-50 font-semibold text-sky-900" : "text-gray-700 hover:bg-slate-100 hover:text-gray-900")}
                                >
                                    <span className="truncate">{option.label}</span>
                                    {isSelected && <span className="ml-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-700" />}
                                </button>
                            )
                        })}
                    </div>
                )}
            </div>
        )
    }

    if (loadingSources) {
        return (
            <div className="p-6" aria-busy="true">
                <div className="mb-6 space-y-2">
                    <div className="h-9 w-40 animate-pulse rounded bg-slate-200" />
                    <div className="h-4 w-72 max-w-full animate-pulse rounded bg-slate-200" />
                </div>
                <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {[0, 1, 2, 3].map(item => <div key={item} className="h-16 animate-pulse border border-slate-200 bg-white" />)}
                </div>
                <div className="h-[460px] animate-pulse border border-slate-200 bg-slate-200" />
            </div>
        )
    }

    return (
        <div className="p-6">
            <section className="space-y-6">
                <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                    <div>
                        <h1 className="text-3xl font-semibold text-gray-900">Logs</h1>
                        <p className="mt-1 text-sm text-gray-600">Search live logs from services running on this server</p>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                        <button
                            type="button"
                            onClick={() => setIsLive(current => !current)}
                            className={"inline-flex cursor-pointer items-center justify-center gap-2 rounded-xs border px-3 py-2 text-sm font-medium transition-colors " + (isLive ? "border-green-200 bg-green-50 text-green-700 hover:bg-green-100" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50")}
                        >
                            {isLive ? <Pause size={15} /> : <Play size={15} />}
                            {isLive ? "Live" : "Paused"}
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setRefreshing(true)
                                setReloadKey(current => current + 1)
                            }}
                            disabled={refreshing}
                            className="w-full cursor-pointer items-center justify-center gap-2 rounded-xs border border-gray-300 bg-sky-800 px-4 py-2 text-sm font-medium-500 text-white transition-all hover:border-sky-500 hover:bg-sky-900 active:scale-95 disabled:cursor-wait disabled:opacity-60 sm:flex sm:w-auto"
                        >
                            <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
                            Refresh
                        </button>
                    </div>
                </header>

                {sourceError && (
                    <div role="alert" className="flex items-start gap-3 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                        <TriangleAlert size={18} className="mt-0.5 shrink-0" />
                        {sourceError}
                    </div>
                )}

                <section className="border border-gray-300 bg-white p-4 sm:p-5">
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <div className="space-y-1.5">
                            <span className="text-xs font-semibold uppercase tracking-wide text-gray-600">Source</span>
                            {renderSelect({
                                name: "source",
                                value: selectedSourceId,
                                options: sources.map(source => ({ value: source.id, label: source.name })),
                                onChange: setSelectedSourceId
                            })}
                        </div>
                        <div className="space-y-1.5">
                            <span className="text-xs font-semibold uppercase tracking-wide text-gray-600">Target</span>
                            {renderSelect({
                                name: "target",
                                value: selectedTargetId,
                                options: selectedSource?.targets.length
                                    ? selectedSource.targets.map(target => ({
                                        value: target.id,
                                        label: (target.engine ? target.engine + " · " : "") + target.name
                                    }))
                                    : [{ value: "", label: "No targets found" }],
                                onChange: setSelectedTargetId,
                                disabled: !selectedSource?.targets.length
                            })}
                        </div>
                        <div className="space-y-1.5">
                            <span className="text-xs font-semibold uppercase tracking-wide text-gray-600">Stream</span>
                            {renderSelect({
                                name: "stream",
                                value: selectedStream,
                                options: (selectedSource?.streams || []).map(stream => ({ value: stream, label: stream })),
                                onChange: setSelectedStream
                            })}
                        </div>
                        <div className="space-y-1.5">
                            <span className="text-xs font-semibold uppercase tracking-wide text-gray-600">Lines</span>
                            {renderSelect({
                                name: "limit",
                                value: limit,
                                options: [100, 200, 500, 1000].map(value => ({ value, label: "Last " + value })),
                                onChange: value => setLimit(Number(value))
                            })}
                        </div>
                    </div>
                </section>

                <section className="overflow-hidden rounded-xs border border-gray-300 bg-white">
                    <div className="flex flex-col gap-3 border-b border-gray-300 bg-gray-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                        <div className="flex min-w-0 items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-sky-100 text-sky-900">
                                <Terminal size={18} />
                            </div>
                            <div className="min-w-0">
                                <h2 className="truncate text-sm font-semibold text-gray-800">
                                    {(selectedSource?.name || "Log output") + (selectedTarget ? " · " + selectedTarget.name : "")}
                                </h2>
                                <p className="text-xs text-gray-500">
                                    {fetchedAt ? "Updated " + new Date(fetchedAt).toLocaleTimeString() : "Waiting for log data"}
                                </p>
                            </div>
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <div className="relative">
                                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                <input
                                    type="search"
                                    value={searchTerm}
                                    onChange={event => setSearchTerm(event.target.value)}
                                    placeholder="Search entries"
                                    className="w-full rounded-sm border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm text-gray-800 outline-none focus:border-sky-600 sm:w-52"
                                />
                            </div>
                            <button
                                type="button"
                                onClick={downloadVisibleLogs}
                                disabled={visibleEntries.length === 0}
                                title="Download visible log entries"
                                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-sm border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                <Download size={15} />
                                Export
                            </button>
                        </div>
                    </div>

                    {logsError && (
                        <div role="alert" className="m-4 flex items-start gap-3 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                            <TriangleAlert size={18} className="mt-0.5 shrink-0" />
                            <span>{logsError}</span>
                        </div>
                    )}

                    <div className="max-h-[620px] min-h-[360px] overflow-auto bg-slate-950 font-mono text-xs sm:text-sm">
                        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2">
                            <div className="flex items-center gap-1.5" aria-hidden="true">
                                <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                                <span className="h-2.5 w-2.5 rounded-full bg-green-500" />
                            </div>
                            <span className="truncate text-[11px] text-slate-400">
                                {(selectedTarget?.name || selectedSource?.id || "logs") + " · " + visibleEntries.length + " entries"}
                            </span>
                        </div>

                        {loadingEntries ? (
                            <div className="space-y-3 p-4" aria-busy="true">
                                {[0, 1, 2, 3, 4].map(item => <div key={item} className="h-4 animate-pulse rounded bg-slate-800" />)}
                            </div>
                        ) : !selectedSource?.targets.length && ["docker", "pm2", "database"].includes(selectedSource?.id) ? (
                            <div className="p-8 text-center text-sm text-slate-400">No targets were discovered for this source.</div>
                        ) : visibleEntries.length === 0 ? (
                            <div className="p-8 text-center text-sm text-slate-400">
                                {entries.length ? "No entries match your search." : "No log entries were returned from this source."}
                            </div>
                        ) : (
                            <div className="divide-y divide-slate-900">
                                {visibleEntries.map((entry, index) => {
                                    const tone = getEntryTone(entry)
                                    return (
                                        <div key={entry.id || entry.target + "-" + index} className="grid grid-cols-[5.5rem_4.5rem_minmax(0,1fr)] gap-3 px-4 py-2.5 hover:bg-slate-900/70">
                                            <time className="whitespace-nowrap text-[11px] text-slate-500">{formatTimestamp(entry.timestamp)}</time>
                                            <span className={"whitespace-nowrap text-[10px] font-semibold " + tone.className}>{tone.label}</span>
                                            <p className="min-w-0 whitespace-pre-wrap break-all text-slate-200">{entry.message}</p>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                </section>
            </section>
        </div>
    )
}

export default Logs
