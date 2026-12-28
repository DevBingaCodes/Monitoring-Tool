import { useEffect, useState } from "react"
import { CircleAlert, FileCode2, X } from "lucide-react"
import { getNginxSiteDetails } from "../api/nginx"
import { SkeletonBlock } from "./PageSkeleton"

function NginxSiteDrawer({ isOpen, onClose, siteName }) {
    const [site, setSite] = useState(null)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState("")

    // Fetch the selected site only while the drawer is open. Ignore stale
    // responses when the user closes it or quickly opens a different site.
    useEffect(() => {
        if (!isOpen || !siteName) return undefined

        let isCurrentRequest = true
        setLoading(true)
        setSite(null)
        setError("")

        getNginxSiteDetails(siteName)
            .then(response => {
                if (isCurrentRequest) setSite(response.data.site)
            })
            .catch(requestError => {
                console.error("Failed to load Nginx site details:", requestError)
                if (isCurrentRequest) setError("Could not load this site's configuration.")
            })
            .finally(() => {
                if (isCurrentRequest) setLoading(false)
            })

        return () => {
            isCurrentRequest = false
        }
    }, [isOpen, siteName])

    return (
        <div
            className={`fixed inset-0 z-40 bg-black/20 backdrop-blur-sm transition-opacity duration-300 ${isOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"}`}
            onClick={onClose}
            aria-hidden={!isOpen}
        >
            <aside
                onClick={event => event.stopPropagation()}
                className={`fixed right-0 top-0 flex h-screen w-full flex-col border-l border-gray-300 bg-white shadow-2xl transition-transform duration-300 ease-in-out md:w-1/2 lg:w-1/3 ${isOpen ? "translate-x-0" : "translate-x-full"}`}
                role="dialog"
                aria-modal="true"
                aria-label={`Nginx site details${siteName ? `: ${siteName}` : ""}`}
            >
                <header className="flex items-center justify-between border-b border-gray-300 bg-gray-200 p-4 sm:p-6">
                    <div className="min-w-0">
                        <h2 className="truncate text-lg font-bold">{siteName || "Nginx site"}</h2>
                        <p className="truncate text-sm text-gray-500">{site?.configPath || "Site configuration"}</p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close site details"
                        className="ml-3 cursor-pointer rounded-full p-2 text-gray-600 transition-colors hover:bg-gray-200 hover:text-gray-800"
                    >
                        <X />
                    </button>
                </header>

                <div className="flex-1 overflow-y-auto">
                    {loading ? (
                        <div className="space-y-4 p-4 sm:p-6" aria-busy="true">
                            <SkeletonBlock className="h-24" />
                            <SkeletonBlock className="h-64" />
                        </div>
                    ) : error ? (
                        <div role="alert" className="m-4 flex items-start gap-3 rounded-sm border border-red-200 bg-red-50 p-4 text-sm text-red-800 sm:m-6">
                            <CircleAlert size={18} className="mt-0.5 shrink-0" />
                            <span>{error}</span>
                        </div>
                    ) : site ? (
                        <div className="space-y-6 p-4 sm:p-6">
                            <section>
                                <h3 className="mb-3 flex items-center gap-2 font-semibold uppercase tracking-wide text-gray-600">
                                    <FileCode2 size={17} />
                                    Configuration
                                </h3>
                                <div className="mb-4 flex flex-wrap gap-2 text-xs">
                                    <span className={`rounded-full border px-2.5 py-1 ${site.available ? "border-sky-200 bg-sky-50 text-sky-800" : "border-gray-200 bg-gray-50 text-gray-600"}`}>
                                        {site.available ? "Available" : "Enabled only"}
                                    </span>
                                    <span className={`rounded-full border px-2.5 py-1 ${site.enabled ? "border-green-200 bg-green-50 text-green-700" : "border-gray-200 bg-gray-50 text-gray-600"}`}>
                                        {site.enabled ? "Enabled" : "Disabled"}
                                    </span>
                                </div>
                                <pre className="max-h-[65vh] overflow-auto whitespace-pre-wrap break-words border border-gray-300 bg-white p-4 font-sans text-sm leading-6 text-gray-800">
                                    <code>{site.config}</code>
                                </pre>
                            </section>
                        </div>
                    ) : null}
                </div>
            </aside>
        </div>
    )
}

export default NginxSiteDrawer
