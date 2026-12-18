import Sidebar from "./Sidebar"

export function SkeletonBlock({ className = "" }) {
    return <div className={`animate-pulse rounded bg-slate-200 ${className}`} />
}

export function PageSkeleton({ title = "Loading page" }) {
    return (
        <div className="min-h-screen bg-slate-50" aria-label={title} aria-busy="true">
            <Sidebar />
            <main className="flex-1 overflow-y-auto p-4 md:p-6">
                <div className="mx-auto max-w-7xl space-y-6">
                    <div className="flex items-end justify-between gap-4">
                        <div className="space-y-2">
                            <SkeletonBlock className="h-8 w-56" />
                            <SkeletonBlock className="h-4 w-72 max-w-full" />
                        </div>
                        <SkeletonBlock className="h-10 w-28" />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        {Array.from({ length: 4 }, (_, index) => (
                            <div key={index} className="space-y-4 border border-slate-200 bg-white p-5">
                                <SkeletonBlock className="h-4 w-24" />
                                <SkeletonBlock className="h-8 w-20" />
                            </div>
                        ))}
                    </div>
                    <div className="space-y-4 border border-slate-200 bg-white p-5">
                        <SkeletonBlock className="h-5 w-40" />
                        {Array.from({ length: 6 }, (_, index) => (
                            <SkeletonBlock key={index} className="h-10 w-full" />
                        ))}
                    </div>
                </div>
            </main>
        </div>
    )
}

export function DetailSkeleton() {
    return (
        <div className="min-h-screen bg-slate-50" aria-label="Loading application" aria-busy="true">
            <Sidebar />
            <main className="flex-1 overflow-y-auto p-4 sm:p-6">
                <div className="mx-auto max-w-7xl space-y-6">
                    <div className="space-y-2">
                        <SkeletonBlock className="h-8 w-64" />
                        <SkeletonBlock className="h-4 w-40" />
                    </div>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                        {Array.from({ length: 4 }, (_, index) => <SkeletonBlock key={index} className="h-28" />)}
                    </div>
                    <SkeletonBlock className="h-72" />
                </div>
            </main>
        </div>
    )
}

