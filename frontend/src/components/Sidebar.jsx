import {
    Activity,
    Container,
    Database,
    Grip,
    Home,
    Logs,
    LogOut,
    Network,
    BrickWallFire,
    UserRoundKey
} from "lucide-react"

import { NavLink, useNavigate } from "react-router-dom"
import { useState } from "react"
import { useAuth } from "../auth/AuthContext"

function Sidebar({ isOpen, setIsOpen }) {
    const { user, logout } = useAuth()
    const navigate = useNavigate()
    const [loggingOut, setLoggingOut] = useState(false)
    const [logoutError, setLogoutError] = useState("")

    const handleLogout = async () => {
        setLoggingOut(true)
        setLogoutError("")
        try {
            await logout()
            navigate("/auth/login", { replace: true })
        } catch {
            setLogoutError("Could not sign out. Please try again.")
        } finally {
            setLoggingOut(false)
        }
    }

    const navItems = [
        {
            label: "Home",
            icon: Home,
            path: "/"
        },
        {
            label: "Applications",
            icon: Grip,
            path: "/apps/pm2"
        },
        {
            label: "Docker",
            icon: Container,
            path: "/apps/docker"
        },
        {
            label: "Databases",
            icon: Database,
            path: "/databases"
        },
        {
            label: "NGINX",
            icon: Network,
            path: "/nginx"
        },
        {
            label: "Logs",
            icon: Logs,
            path: "/logs"
        },
        {
            label: "Firewall",
            icon: BrickWallFire,
            path: "/firewall"
        },
        {
            label: "Access",
            icon: UserRoundKey,
            path: "/access",
            adminOnly: true
        }
    ]
    const visibleNavItems = navItems.filter(item => !item.adminOnly || user?.role === "admin")

    return (
        <>
            {/* Overlay (mobile only) */}
            <div
                onClick={() => setIsOpen?.(false)}
                className={`fixed inset-0 bg-black/40 z-40 md:hidden transition-opacity ${isOpen ? "block" : "hidden"
                    }`}
            />

            <aside
                className={`
                    fixed top-0 left-0 h-screen z-50 flex flex-col
                    w-64 bg-white border-r border-gray-300
                    transform transition-transform duration-300

                    md:translate-x-0
                    ${isOpen ? "translate-x-0" : "-translate-x-full"}
                `}
            >
                {/* Brand */}
                <div className="h-14 flex items-center px-6 gap-3 border-b border-gray-200">
                    <div className="w-8 h-8 bg-sky-800 rounded flex items-center justify-center">
                        <Activity size={16} className="text-white" />
                    </div>

                    <div className="flex flex-col">
                        <span className="text-sm font-bold">
                            Skirill 
                        </span>
                        <span className="text-[8px] uppercase tracking-wider text-gray-500 font-bold">
                            Control Panel
                        </span>
                    </div>
                </div>

                {/* Nav */}
                <nav className="mt-4 flex-1 space-y-1 overflow-y-auto px-3">
                    {visibleNavItems.map((item) => {
                        const Icon = item.icon

                        return (
                            <NavLink
                                key={item.path}
                                to={item.path}
                                end={item.path === "/"}
                                onClick={() => setIsOpen?.(false)}
                                className={({ isActive }) =>
                                    `
                                    flex items-center gap-3 px-3 py-2 rounded-lg transition-colors
                                    ${isActive
                                        ? "bg-sky-100 text-sky-900 font-semibold"
                                        : "text-gray-800 hover:bg-sky-50 hover:text-sky-900"
                                    }
                                `
                                }
                            >
                                <Icon size={16} />

                                <span className="text-sm">
                                    {item.label}
                                </span>

                                {item.badge && (
                                    <span className="ml-auto bg-red-500 text-white text-[10px] px-2 py-0.5 rounded-full">
                                        {item.badge}
                                    </span>
                                )}
                            </NavLink>
                        )
                    })}
                </nav>

                <div className="mt-auto border-t border-gray-200 p-3">
                    {user?.login && (
                        <div className="mb-3 flex min-w-0 items-center gap-2 px-2">
                            {user.avatarUrl ? (
                                <img src={user.avatarUrl} alt="" className="h-8 w-8 rounded-full" />
                            ) : (
                                <div className="grid h-8 w-8 place-items-center rounded-full bg-sky-100 text-xs font-bold text-sky-900">
                                    {user.login.slice(0, 1).toUpperCase()}
                                </div>
                            )}
                            <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-gray-800">{user.name || user.login}</p>
                                <p className="truncate text-[11px] text-gray-500">@{user.login}</p>
                            </div>
                        </div>
                    )}
                    {logoutError && <p role="alert" className="mb-2 px-1 text-xs text-red-700">{logoutError}</p>}
                    <button
                        type="button"
                        onClick={handleLogout}
                        disabled={loggingOut}
                        className="flex w-full items-center justify-center gap-2 rounded-lg border border-sky-900 bg-sky-800 px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-sky-900 focus:outline-none focus:ring-2 focus:ring-sky-700 focus:ring-offset-2 disabled:cursor-wait disabled:opacity-60"
                    >
                        <LogOut size={16} />
                        {loggingOut ? "Signing out…" : "Sign out"}
                    </button>
                </div>
            </aside>
        </>
    )
}

export default Sidebar
