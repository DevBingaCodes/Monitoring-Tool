import { useCallback, useEffect, useState } from "react"
import axios from "axios"
import { ChevronDown, Plus, RefreshCw, Shield, Trash2, UserRoundCheck } from "lucide-react"
import { endpoint } from "../api"

const blankForm = { provider: "google", email: "", login: "", providerUserId: "", role: "member" }

function GoogleMark({ className = "" }) {
    return (
        <svg aria-hidden="true" viewBox="0 0 48 48" className={className}>
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" transform="translate(0 4)" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.74 7.18l7.65 5.93c4.46-4.12 7.13-10.2 7.13-17.58Z" />
            <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.9 23.9 0 0 0 0 21.56l7.98-6.19Z" transform="translate(0 4)" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.82l-7.65-5.93c-2.13 1.43-4.86 2.28-8.25 2.28-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
        </svg>
    )
}

function GithubMark({ className = "" }) {
    return (
        <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="currentColor">
            <path d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.56.1.76-.24.76-.54v-2.1c-3.1.67-3.76-1.32-3.76-1.32-.5-1.28-1.24-1.62-1.24-1.62-1.01-.69.08-.68.08-.68 1.12.08 1.71 1.15 1.71 1.15 1 .1.76 2.15 3.48 1.53.1-.72.39-1.21.7-1.49-2.48-.28-5.08-1.24-5.08-5.52 0-1.22.44-2.22 1.15-3-.12-.28-.5-1.42.11-2.96 0 0 .94-.3 3.05 1.15a10.6 10.6 0 0 1 5.55 0c2.11-1.45 3.05-1.15 3.05-1.15.61 1.54.23 2.68.11 2.96.72.78 1.15 1.78 1.15 3 0 4.29-2.61 5.23-5.1 5.5.4.35.76 1.03.76 2.08v3.09c0 .3.2.65.77.54A11.1 11.1 0 0 0 12 .9Z" />
        </svg>
    )
}

function AccessManagement() {
    const [accounts, setAccounts] = useState([])
    const [form, setForm] = useState(blankForm)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [removingId, setRemovingId] = useState("")
    const [error, setError] = useState("")
    const [notice, setNotice] = useState("")
    const [openDropdown, setOpenDropdown] = useState(null)
    const [activeOptionIndex, setActiveOptionIndex] = useState(0)

    useEffect(() => {
        const closeOnOutsideClick = event => {
            if (!event.target.closest("[data-access-dropdown]")) setOpenDropdown(null)
        }
        document.addEventListener("pointerdown", closeOnOutsideClick)
        return () => document.removeEventListener("pointerdown", closeOnOutsideClick)
    }, [])

    const loadAccounts = useCallback(async () => {
        setLoading(true)
        try {
            const response = await axios.get(`${endpoint}/access/accounts`)
            setAccounts(response.data.accounts || [])
            setError("")
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Could not load access accounts.")
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { loadAccounts() }, [loadAccounts])

    const updateForm = event => {
        const { name, value } = event.target
        setForm(current => ({ ...current, [name]: value }))
        setNotice("")
    }

    const renderDropdown = (name, value, options) => {
        const isOpen = openDropdown === name
        const selectedIndex = Math.max(0, options.findIndex(option => option.value === value))
        const selectedOption = options[selectedIndex]
        const chooseOption = option => {
            setForm(current => ({ ...current, [name]: option.value }))
            setNotice("")
            setOpenDropdown(null)
        }
        const handleKeyDown = event => {
            if (event.key === "Escape") {
                setOpenDropdown(null)
                return
            }
            if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) event.preventDefault()
            if (event.key === "Enter" || event.key === " ") {
                if (!isOpen) {
                    setActiveOptionIndex(selectedIndex)
                    setOpenDropdown(name)
                } else {
                    chooseOption(options[activeOptionIndex] || selectedOption)
                }
                return
            }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                if (!isOpen) {
                    setActiveOptionIndex(selectedIndex)
                    setOpenDropdown(name)
                    return
                }
                setActiveOptionIndex(index => (index + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length)
            }
        }
        const SelectedIcon = selectedOption?.icon

        return (
            <div className="relative" data-access-dropdown>
                <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={isOpen}
                    aria-label={name + " selection"}
                    aria-activedescendant={isOpen ? `${name}-option-${activeOptionIndex}` : undefined}
                    onClick={() => {
                        setActiveOptionIndex(selectedIndex)
                        setOpenDropdown(current => current === name ? null : name)
                    }}
                    onKeyDown={handleKeyDown}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xs border border-gray-300 bg-white px-3 py-2 text-left text-sm font-normal text-gray-900 outline-none transition-colors hover:border-sky-500 focus:border-sky-700 focus:ring-1 focus:ring-sky-600"
                >
                    <span className="flex min-w-0 items-center gap-2.5">
                        {SelectedIcon && <SelectedIcon className="h-[18px] w-[18px] shrink-0" />}
                        <span className="truncate">{selectedOption?.label}</span>
                    </span>
                    <ChevronDown size={16} className={"shrink-0 text-gray-500 transition-transform duration-200 " + (isOpen ? "rotate-180" : "rotate-0")} />
                </button>
                {isOpen && (
                    <div role="listbox" aria-label={name + " options"} className="absolute left-0 right-0 top-full z-30 mt-1 overflow-y-auto rounded-xs border border-gray-200 bg-white p-1 shadow-lg shadow-slate-900/10">
                        {options.map((option, index) => {
                            const OptionIcon = option.icon
                            const isSelected = option.value === value
                            const isActive = activeOptionIndex === index
                            return (
                                <button
                                    id={`${name}-option-${index}`}
                                    key={option.value}
                                    type="button"
                                    role="option"
                                    aria-selected={isSelected}
                                    onMouseEnter={() => setActiveOptionIndex(index)}
                                    onClick={() => chooseOption(option)}
                                    className={"flex w-full cursor-pointer items-center justify-between gap-3 rounded-xs px-2.5 py-2 text-left text-sm transition-colors " + (isSelected ? "bg-sky-50 font-semibold text-sky-900" : isActive ? "bg-slate-100 text-gray-900" : "text-gray-700 hover:bg-slate-100 hover:text-gray-900")}
                                >
                                    <span className="flex min-w-0 items-center gap-2.5">
                                        {OptionIcon && <OptionIcon className="h-[18px] w-[18px] shrink-0" />}
                                        <span className="truncate">{option.label}</span>
                                    </span>
                                    {isSelected && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-700" />}
                                </button>
                            )
                        })}
                    </div>
                )}
            </div>
        )
    }

    const submitAccount = async event => {
        event.preventDefault()
        setSaving(true)
        setError("")
        setNotice("")
        const payload = {
            provider: form.provider,
            role: form.role,
            ...(form.provider === "google"
                ? { email: form.email.trim() }
                : { login: form.login.trim(), providerUserId: form.providerUserId.trim() })
        }
        try {
            const response = await axios.post(`${endpoint}/access/accounts`, payload)
            setNotice(response.data.account?.isActive ? "Access account saved." : "Access account added.")
            setForm(blankForm)
            await loadAccounts()
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Could not save the access account.")
        } finally {
            setSaving(false)
        }
    }

    const deactivateAccount = async account => {
        setRemovingId(account.id)
        setError("")
        setNotice("")
        try {
            await axios.delete(`${endpoint}/access/accounts/${account.id}`)
            setNotice("Access removed for " + (account.email || account.login || account.providerUserId) + ".")
            await loadAccounts()
        } catch (requestError) {
            setError(requestError.response?.data?.message || "Could not remove the access account.")
        } finally {
            setRemovingId("")
        }
    }

    return (
        <div className="p-6">
            <section className="space-y-6">
                <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <h1 className="text-3xl font-semibold text-gray-900">Access management</h1>
                        <p className="mt-1 text-sm text-gray-600">Choose which Google and GitHub identities can sign in.</p>
                    </div>
                    <button
                        type="button"
                        onClick={loadAccounts}
                        disabled={loading}
                        className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xs border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60"
                    >
                        <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
                    </button>
                </header>

                {error && <div role="alert" className="border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
                {notice && <div role="status" className="border border-green-200 bg-green-50 p-4 text-sm text-green-800">{notice}</div>}

                <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
                    <section className="border border-gray-300 bg-white">
                        <div className="border-b border-gray-200 px-5 py-4">
                            <h2 className="text-sm font-semibold text-gray-900">Add an account</h2>
                            <p className="mt-1 text-xs text-gray-500">The user must sign in with the same provider identity you add here.</p>
                        </div>
                        <form onSubmit={submitAccount} className="space-y-4 p-5">
                            <div className="space-y-1.5 text-sm font-medium text-gray-700">
                                <span>Provider</span>
                                {renderDropdown("provider", form.provider, [
                                    { value: "google", label: "Google", icon: GoogleMark },
                                    { value: "github", label: "GitHub", icon: GithubMark }
                                ])}
                            </div>

                            {form.provider === "google" ? (
                                <label className="block space-y-1.5 text-sm font-medium text-gray-700">
                                    <span>Google email</span>
                                    <input type="email" name="email" value={form.email} onChange={updateForm} required maxLength={254} placeholder="admin@example.com" className="w-full rounded-xs border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 outline-none focus:border-sky-700 focus:ring-1 focus:ring-sky-600" />
                                </label>
                            ) : (
                                <>
                                    <label className="block space-y-1.5 text-sm font-medium text-gray-700">
                                        <span>GitHub username</span>
                                        <input name="login" value={form.login} onChange={updateForm} maxLength={100} placeholder="octocat" className="w-full rounded-xs border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 outline-none focus:border-sky-700 focus:ring-1 focus:ring-sky-600" />
                                    </label>
                                    <label className="block space-y-1.5 text-sm font-medium text-gray-700">
                                        <span>GitHub numeric user ID <span className="font-normal text-gray-500">(optional)</span></span>
                                        <input name="providerUserId" inputMode="numeric" value={form.providerUserId} onChange={updateForm} maxLength={100} placeholder="Used to bind a known stable ID" className="w-full rounded-xs border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 outline-none focus:border-sky-700 focus:ring-1 focus:ring-sky-600" />
                                    </label>
                                </>
                            )}

                            <div className="space-y-1.5 text-sm font-medium text-gray-700">
                                <span>Role</span>
                                {renderDropdown("role", form.role, [
                                    { value: "member", label: "Member", icon: UserRoundCheck },
                                    { value: "admin", label: "Administrator", icon: Shield }
                                ])}
                            </div>

                            <button type="submit" disabled={saving} className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xs border border-sky-800 bg-sky-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-900 disabled:cursor-wait disabled:opacity-60">
                                <Plus size={16} /> {saving ? "Saving…" : "Save account"}
                            </button>
                        </form>
                    </section>

                    <section className="overflow-hidden border border-gray-300 bg-white">
                        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
                            <div>
                                <h2 className="text-sm font-semibold text-gray-900">Approved accounts</h2>
                                <p className="mt-1 text-xs text-gray-500">Inactive entries remain available for reactivation.</p>
                            </div>
                            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-gray-600">{accounts.length}</span>
                        </div>

                        {loading && accounts.length === 0 ? (
                            <div className="space-y-3 p-5" aria-busy="true">{[0, 1, 2].map(row => <div key={row} className="h-12 animate-pulse bg-slate-100" />)}</div>
                        ) : accounts.length === 0 ? (
                            <div className="p-10 text-center text-sm text-gray-500">No access accounts found.</div>
                        ) : (
                            <div className="divide-y divide-gray-200">
                                {accounts.map(account => (
                                    <article key={account.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                                        <div className="flex min-w-0 items-start gap-3">
                                            <div className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-sm bg-sky-100 text-sky-900">
                                                {account.role === "admin" ? <Shield size={17} /> : <UserRoundCheck size={17} />}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-semibold text-gray-900">{account.name || account.email || account.login || account.providerUserId}</p>
                                                <p className="mt-0.5 truncate text-xs text-gray-500">
                                                    {account.provider === "google" ? (account.email || "Google account") : (account.login ? "@" + account.login : "GitHub ID " + account.providerUserId)}
                                                    {" · " + account.provider + " · " + account.role}
                                                </p>
                                                {!account.isActive && <span className="mt-1 inline-block text-[11px] font-semibold uppercase tracking-wide text-red-700">Inactive</span>}
                                            </div>
                                        </div>
                                        {account.isActive && (
                                            <button
                                                type="button"
                                                onClick={() => deactivateAccount(account)}
                                                disabled={Boolean(removingId)}
                                                className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xs border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-wait disabled:opacity-50"
                                            >
                                                <Trash2 size={14} /> {removingId === account.id ? "Removing…" : "Remove access"}
                                            </button>
                                        )}
                                    </article>
                                ))}
                            </div>
                        )}
                    </section>
                </div>
            </section>
        </div>
    )
}

export default AccessManagement
