import { useState } from "react"
import { Outlet } from "react-router-dom"
import Sidebar from "./Sidebar"
import { useTheme } from "./ThemeContext"
import { Moon, Sun } from "lucide-react"

function Layout() {
    const [sidebarOpen, setSidebarOpen] = useState(false)
    const { theme, toggleTheme } = useTheme()

    return (
        <div className="min-h-screen bg-slate-50 flex">
            {/* Sidebar remains fixed/responsive globally */}
            <Sidebar isOpen={sidebarOpen} setIsOpen={setSidebarOpen} />

            {/* Main Content Area */}
            <div className="flex-1 flex flex-col md:pl-64 min-w-0">
                {/* 
                  Mobile Header: Shows ONLY on screens smaller than 'md'.
                  Ensures small phones always have an easy way to open the sidebar.
                */}
                <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-gray-200 bg-white px-4 md:justify-end md:px-6">
                    <div className="flex items-center md:hidden">
                        <button
                            onClick={() => setSidebarOpen(true)}
                            aria-label="Open navigation menu"
                            className="rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm text-gray-700 transition-colors hover:bg-gray-50"
                        >
                            ☰
                        </button>
                        <span className="ml-3 text-sm font-semibold text-gray-800">Skirill Monitor</span>
                    </div>
                    <button
                        type="button"
                        onClick={toggleTheme}
                        aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
                        aria-pressed={theme === "dark"}
                        title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
                        className="theme-toggle group relative grid h-10 w-10 place-items-center rounded-full border border-gray-200 bg-gray-50 text-gray-700 shadow-sm hover:bg-gray-100 hover:text-sky-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"
                    >
                        <Sun size={18} className={`theme-toggle-icon absolute ${theme === "dark" ? "theme-toggle-icon-active" : "theme-toggle-icon-hidden"}`} />
                        <Moon size={18} className={`theme-toggle-icon absolute ${theme === "light" ? "theme-toggle-icon-active" : "theme-toggle-icon-hidden"}`} />
                    </button>
                </header>

                {/* Page Content Injector */}
                <main className="flex-1 p-4 md:p-6 overflow-x-hidden">
                    <div className="mx-auto max-w-7xl">
                        <Outlet />
                    </div>
                </main>
            </div>
        </div>
    )
}

export default Layout
