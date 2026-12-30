import { useCallback, useEffect, useState } from "react"
import axios from "axios"
import { Plus, RefreshCw, Shield, Trash2, UserRoundCheck } from "lucide-react"
import { endpoint } from "../api"

const blankForm = { provider: "google", email: "", login: "", providerUserId: "", role: "member" }

function AccessManagement() {
    const [accounts, setAccounts] = useState([])
    const [form, setForm] = useState(blankForm)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [removingId, setRemovingId] = useState("")
    const [error, setError] = useState("")
    const [notice, setNotice] = useState("")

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
                            <label className="block space-y-1.5 text-sm font-medium text-gray-700">
                                <span>Provider</span>
                                <select name="provider" value={form.provider} onChange={updateForm} className="w-full rounded-xs border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-sky-700 focus:ring-1 focus:ring-sky-600">
                                    <option value="google">Google</option>
                                    <option value="github">GitHub</option>
                                </select>
                            </label>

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

                            <label className="block space-y-1.5 text-sm font-medium text-gray-700">
                                <span>Role</span>
                                <select name="role" value={form.role} onChange={updateForm} className="w-full rounded-xs border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-sky-700 focus:ring-1 focus:ring-sky-600">
                                    <option value="member">Member</option>
                                    <option value="admin">Administrator</option>
                                </select>
                            </label>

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
