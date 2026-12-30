import { useCallback, useEffect, useMemo, useState } from "react"
import {
    CheckCircle2,
    ChevronDown,
    CircleAlert,
    Eye,
    LoaderCircle,
    Plus,
    RefreshCw,
    Shield,
    ShieldCheck,
    Trash2
} from "lucide-react"
import {
    applyFirewallRule,
    getFirewallApplications,
    getFirewallRules,
    getFirewallStatus,
    previewFirewallRule,
    removeFirewallRule
} from "../api/firewall"

const initialRule = {
    mode: "port",
    action: "allow",
    protocol: "tcp",
    port: "443",
    profile: "",
    source: "",
    comment: ""
}

const responseError = error =>
    error.response?.data?.message || error.response?.data?.details || error.message || "The request could not be completed."

function Firewall() {
    const [status, setStatus] = useState(null)
    const [rules, setRules] = useState([])
    const [applications, setApplications] = useState([])
    const [loading, setLoading] = useState(true)
    const [refreshing, setRefreshing] = useState(false)
    const [applicationsLoading, setApplicationsLoading] = useState(true)
    const [applicationsError, setApplicationsError] = useState("")
    const [error, setError] = useState("")
    const [notice, setNotice] = useState("")
    const [ruleForm, setRuleForm] = useState(initialRule)
    const [preview, setPreview] = useState(null)
    const [previewKey, setPreviewKey] = useState("")
    const [previewing, setPreviewing] = useState(false)
    const [busyAction, setBusyAction] = useState("")
    const [confirmation, setConfirmation] = useState(null)
    const [openSelect, setOpenSelect] = useState(null)

    useEffect(() => {
        const closeOnOutsideClick = event => {
            if (!event.target.closest("[data-firewall-select]")) setOpenSelect(null)
        }
        document.addEventListener("pointerdown", closeOnOutsideClick)
        return () => document.removeEventListener("pointerdown", closeOnOutsideClick)
    }, [])

    // Status and rules are refreshed together so the dashboard does not show
    // a new firewall state beside an older rule list.
    const refreshFirewallData = useCallback(async ({ quiet = false } = {}) => {
        if (!quiet) setRefreshing(true)

        try {
            const [statusResponse, rulesResponse] = await Promise.all([
                getFirewallStatus(),
                getFirewallRules()
            ])
            setStatus(statusResponse.data.status)
            setRules(rulesResponse.data.rules || [])
            setError("")
        } catch (requestError) {
            console.error("Failed to load UFW data:", requestError)
            setError(responseError(requestError))
        } finally {
            setLoading(false)
            if (!quiet) setRefreshing(false)
        }
    }, [])

    // Refresh host state periodically. Profile definitions are read separately
    // because they change much less often than active UFW rules.
    useEffect(() => {
        refreshFirewallData()
        const intervalId = window.setInterval(() => refreshFirewallData({ quiet: true }), 30000)
        return () => window.clearInterval(intervalId)
    }, [refreshFirewallData])

    useEffect(() => {
        let current = true
        getFirewallApplications()
            .then(response => {
                if (current) {
                    setApplications(response.data.applications || [])
                    setApplicationsError("")
                }
            })
            .catch(requestError => {
                if (current) setApplicationsError(responseError(requestError))
            })
            .finally(() => {
                if (current) setApplicationsLoading(false)
            })

        return () => { current = false }
    }, [])

    // Keep a preview attached to the exact values that were reviewed. If an
    // input changes afterward, the operator must preview the updated rule.
    const proposedRule = useMemo(() => ({
        action: ruleForm.action,
        direction: "in",
        ...(ruleForm.mode === "profile"
            ? { profile: ruleForm.profile }
            : { protocol: ruleForm.protocol, port: ruleForm.port.trim() }),
        ...(ruleForm.source.trim() ? { source: ruleForm.source.trim() } : {}),
        ...(ruleForm.comment.trim() ? { comment: ruleForm.comment.trim() } : {})
    }), [ruleForm])
    const proposedRuleKey = JSON.stringify(proposedRule)
    const previewIsCurrent = Boolean(preview && previewKey === proposedRuleKey)

    const updateRuleField = event => {
        const { name, value } = event.target
        setRuleForm(current => ({ ...current, [name]: value }))
        setNotice("")
    }

    const renderSelect = ({ name, value, options, onChange, disabled = false, required = false }) => {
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
            if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !isOpen) setOpenSelect(name)
            else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                const index = options.findIndex(option => String(option.value) === String(value))
                const nextIndex = (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length
                if (options.length) choose(options[nextIndex])
            }
        }

        return (
            <div className="relative" data-firewall-select>
                <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={isOpen}
                    aria-label={name + " selection"}
                    aria-required={required}
                    disabled={disabled}
                    onClick={() => setOpenSelect(current => current === name ? null : name)}
                    onKeyDown={handleKeyDown}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xs border border-gray-300 bg-white px-3 py-2 text-left text-sm font-normal text-gray-900 outline-none transition-colors hover:border-sky-500 focus:border-sky-700 focus:ring-1 focus:ring-sky-600 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400"
                >
                    <span className="truncate">{selectedOption?.label || "Select an option"}</span>
                    <ChevronDown size={16} className={"shrink-0 text-gray-500 transition-transform duration-200 " + (isOpen ? "rotate-180" : "rotate-0")} />
                </button>
                {isOpen && !disabled && (
                    <div role="listbox" aria-label={name + " options"} className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-xs border border-gray-200 bg-white p-1 shadow-lg shadow-slate-900/10">
                        {options.map(option => {
                            const isSelected = String(option.value) === String(value)
                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    role="option"
                                    aria-selected={isSelected}
                                    onClick={() => choose(option)}
                                    className={"flex w-full cursor-pointer items-center justify-between rounded-xs px-2.5 py-2 text-left text-sm transition-colors " + (isSelected ? "bg-sky-50 font-semibold text-sky-900" : "text-gray-700 hover:bg-slate-100 hover:text-gray-900")}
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

    const handlePreview = async event => {
        event.preventDefault()
        setPreviewing(true)
        setError("")
        setNotice("")
        setPreview(null)
        setPreviewKey("")

        try {
            const response = await previewFirewallRule(proposedRule)
            setPreview(response.data.preview)
            setPreviewKey(proposedRuleKey)
        } catch (requestError) {
            setError(responseError(requestError))
        } finally {
            setPreviewing(false)
        }
    }

    const applyProposedRule = async rule => {
        setBusyAction("apply")
        setError("")
        setNotice("")
        try {
            const response = await applyFirewallRule(rule)
            setNotice(response.data.message || "Firewall rule applied.")
            setPreview(null)
            setPreviewKey("")
            await refreshFirewallData({ quiet: true })
        } catch (requestError) {
            setError(responseError(requestError))
        } finally {
            setBusyAction("")
        }
    }

    const deleteSelectedRule = async rule => {
        setBusyAction(`remove-${rule.id}`)
        setError("")
        setNotice("")
        try {
            const response = await removeFirewallRule(rule.id)
            setNotice(response.data.message || "Firewall rule removed.")
            await refreshFirewallData({ quiet: true })
        } catch (requestError) {
            setError(responseError(requestError))
        } finally {
            setBusyAction("")
        }
    }

    const handleConfirm = () => {
        const selected = confirmation
        setConfirmation(null)
        if (selected?.type === "apply") applyProposedRule(selected.rule)
        if (selected?.type === "remove") deleteSelectedRule(selected.rule)
    }

    const active = status?.active === true
    const incomingPolicy = status?.defaultPolicies?.incoming || "Unknown"
    const logging = status?.logging || "Unknown"

    if (loading && !status) {
        return (
            <div className="p-6">
                <section className="space-y-6" aria-busy="true">
                    <div className="space-y-2">
                        <div className="h-9 w-48 animate-pulse rounded bg-slate-200" />
                        <div className="h-4 w-72 max-w-full animate-pulse rounded bg-slate-200" />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-28 animate-pulse border border-slate-200 bg-white" />)}
                    </div>
                    <div className="h-80 animate-pulse border border-slate-200 bg-white" />
                </section>
            </div>
        )
    }

    return (
        <div className="p-6">
            {confirmation && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
                    onMouseDown={event => {
                        if (event.target === event.currentTarget) setConfirmation(null)
                    }}
                >
                    <section
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="firewall-confirm-title"
                        aria-describedby="firewall-confirm-message"
                        className="w-full max-w-md border border-gray-200 bg-white p-6 shadow-xl"
                    >
                        <h2 id="firewall-confirm-title" className="text-lg font-semibold text-gray-900">
                            {confirmation.type === "apply" ? "Apply this firewall rule?" : "Remove this firewall rule?"}
                        </h2>
                        <p id="firewall-confirm-message" className="mt-2 text-sm leading-6 text-gray-600">
                            {confirmation.type === "apply"
                                ? `UFW will apply an incoming ${confirmation.rule.action} rule. This changes the active firewall immediately.`
                                : `UFW will remove rule ${confirmation.rule.ruleNumber}: ${confirmation.rule.target} ${confirmation.rule.action.toUpperCase()} from ${confirmation.rule.source}.`}
                        </p>
                        <div className="mt-6 flex gap-3">
                            <button
                                type="button"
                                onClick={() => setConfirmation(null)}
                                className="flex-1 rounded-xs border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 cursor-pointer"
                            >
                                No
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirm}
                                className={`flex-1 rounded-xs px-4 py-2.5 text-sm font-medium text-white transition-colors cursor-pointer ${confirmation.type === "remove" ? "bg-red-600 hover:bg-red-700" : "bg-sky-800 hover:bg-sky-900"}`}
                            >
                                {confirmation.type === "remove" ? "Yes, remove" : "Yes, apply"}
                            </button>
                        </div>
                    </section>
                </div>
            )}

            <section className="space-y-6">
                <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                    <div>
                        <h1 className="text-3xl font-semibold text-gray-900">Firewall</h1>
                        <p className="mt-1 text-sm text-gray-600">UFW status, installed profiles, and incoming rules</p>
                    </div>
                    <button
                        type="button"
                        onClick={() => refreshFirewallData()}
                        disabled={refreshing}
                        className="w-full md:w-auto flex items-center justify-center gap-2 px-4 py-2 bg-sky-800 border border-gray-300 rounded-xs text-white text-sm font-medium-500 hover:bg-sky-900 hover:border-sky-500 transition-all active:scale-95 cursor-pointer disabled:cursor-wait disabled:opacity-60"
                    >
                        <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
                        {refreshing ? "Refreshing..." : "Refresh"}
                    </button>
                </header>

                {error && (
                    <div role="alert" className="flex items-start gap-3 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                        <CircleAlert size={18} className="mt-0.5 shrink-0" />
                        <span>{error}</span>
                    </div>
                )}
                {notice && (
                    <div role="status" className="flex items-start gap-3 border border-green-200 bg-green-50 p-4 text-sm text-green-800">
                        <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
                        <span>{notice}</span>
                    </div>
                )}

                {!active && status && (
                    <div className="flex items-start gap-3 border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                        <CircleAlert size={18} className="mt-0.5 shrink-0" />
                        <p>UFW is inactive. You can inspect and preview rules, but applying a rule is disabled until UFW is started from the VPS console.</p>
                    </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <article className="min-h-32 rounded-xs border border-gray-300 bg-white p-5 transition-colors">
                        <div className="mb-2 flex items-start justify-between">
                            <p className="text-xs font-medium uppercase tracking-wide text-gray-600">UFW Status</p>
                            {active ? <ShieldCheck className="text-sky-800" /> : <Shield className="text-sky-800" />}
                        </div>
                        <p className="text-xl font-bold capitalize text-black sm:text-2xl">{status?.status || "Unknown"}</p>
                        <p className="mt-1 text-xs text-gray-500">
                            {status?.version ? `Version ${status.version} · ` : ""}
                            IPv6 {status?.ipv6Enabled === null || status?.ipv6Enabled === undefined ? "unknown" : status.ipv6Enabled ? "enabled" : "disabled"}
                        </p>
                    </article>
                    <article className="min-h-32 rounded-xs border border-gray-300 bg-white p-5 transition-colors">
                        <div className="mb-2 flex items-start justify-between">
                            <p className="text-xs font-medium uppercase tracking-wide text-gray-600">Incoming Default</p>
                            <Shield className="text-sky-800" />
                        </div>
                        <p className="text-xl font-bold capitalize text-black sm:text-2xl">{incomingPolicy}</p>
                    </article>
                    <article className="min-h-32 rounded-xs border border-gray-300 bg-white p-5 transition-colors">
                        <div className="mb-2 flex items-start justify-between">
                            <p className="text-xs font-medium uppercase tracking-wide text-gray-600">Outgoing Default</p>
                            <Shield className="text-sky-800" />
                        </div>
                        <p className="text-xl font-bold capitalize text-black sm:text-2xl">{status?.defaultPolicies?.outgoing || "Unknown"}</p>
                        <p className="mt-1 text-xs text-gray-500">Routed: {status?.defaultPolicies?.routed || "Unknown"}</p>
                    </article>
                    <article className="min-h-32 rounded-xs border border-gray-300 bg-white p-5 transition-colors">
                        <div className="mb-2 flex items-start justify-between">
                            <p className="text-xs font-medium uppercase tracking-wide text-gray-600">Logging</p>
                            <Eye className="text-sky-800" />
                        </div>
                        <p className="text-xl font-bold capitalize text-black sm:text-2xl">{logging}</p>
                        <p className="mt-1 text-xs text-gray-500">IPv6: {status?.ipv6Enabled === null || status?.ipv6Enabled === undefined ? "Unknown" : status.ipv6Enabled ? "Enabled" : "Disabled"}</p>
                    </article>
                </div>

                <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                    <section className="overflow-hidden border border-gray-300 bg-white">
                        <div className="border-b border-gray-200 px-5 py-4">
                            <h2 className="text-sm font-semibold text-gray-900">Add incoming rule</h2>
                            <p className="mt-1 text-xs text-gray-500">Preview the UFW change before applying it.</p>
                        </div>

                        <form onSubmit={handlePreview} className="space-y-5 p-5">
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="space-y-1.5 text-sm font-medium text-gray-700"><span className="block">Action</span>
                                    {renderSelect({
                                        name: "action",
                                        value: ruleForm.action,
                                        options: [{ value: "allow", label: "Allow" }, { value: "limit", label: "Limit connections" }],
                                        onChange: value => updateRuleField({ target: { name: "action", value } })
                                    })}
                                </div>
                                <div className="space-y-1.5 text-sm font-medium text-gray-700"><span className="block">Rule target</span>
                                    {renderSelect({
                                        name: "mode",
                                        value: ruleForm.mode,
                                        options: [{ value: "port", label: "Port and protocol" }, { value: "profile", label: "UFW application profile" }],
                                        onChange: value => updateRuleField({ target: { name: "mode", value } })
                                    })}
                                </div>

                                {ruleForm.mode === "port" ? <>
                                    <label className="space-y-1.5 text-sm font-medium text-gray-700">Port or range
                                        <input name="port" value={ruleForm.port} onChange={updateRuleField} required inputMode="numeric" placeholder="443 or 8000:8100" className="w-full rounded-xs border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 outline-none focus:border-sky-700" />
                                    </label>
                                    <div className="space-y-1.5 text-sm font-medium text-gray-700"><span className="block">Protocol</span>
                                        {renderSelect({
                                            name: "protocol",
                                            value: ruleForm.protocol,
                                            options: [{ value: "tcp", label: "TCP" }, { value: "udp", label: "UDP" }],
                                            onChange: value => updateRuleField({ target: { name: "protocol", value } })
                                        })}
                                    </div>
                                </> : <div className="space-y-1.5 text-sm font-medium text-gray-700 sm:col-span-2"><span className="block">Application profile</span>
                                    {renderSelect({
                                        name: "profile",
                                        value: ruleForm.profile,
                                        options: [
                                            { value: "", label: applicationsLoading ? "Loading profiles..." : "Select a profile" },
                                            ...applications.map(application => ({
                                                value: application.name,
                                                label: application.name + (application.ports?.length ? ` — ${application.ports.join(", ")}` : "")
                                            }))
                                        ],
                                        onChange: value => updateRuleField({ target: { name: "profile", value } }),
                                        required: true,
                                        disabled: applicationsLoading || applications.length === 0
                                    })}
                                    {applicationsError && <span className="block text-xs font-normal text-red-700">{applicationsError}</span>}
                                    {!applicationsLoading && !applicationsError && applications.length === 0 && <span className="block text-xs font-normal text-gray-500">No UFW application profiles were found.</span>}
                                </div>}

                                <label className="space-y-1.5 text-sm font-medium text-gray-700 sm:col-span-2">Source IP or CIDR <span className="font-normal text-gray-500">(optional)</span>
                                    <input name="source" value={ruleForm.source} onChange={updateRuleField} placeholder="Leave blank for any source, or enter 203.0.113.0/24" className="w-full rounded-xs border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 outline-none focus:border-sky-700" />
                                </label>
                                <label className="space-y-1.5 text-sm font-medium text-gray-700 sm:col-span-2">Comment <span className="font-normal text-gray-500">(optional)</span>
                                    <input name="comment" value={ruleForm.comment} onChange={updateRuleField} maxLength={80} placeholder="HTTPS for public site" className="w-full rounded-xs border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 outline-none focus:border-sky-700" />
                                </label>
                            </div>

                            <div className="flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                                <p className="text-xs text-gray-500">Only incoming allow and limit rules are available.</p>
                                <button type="submit" disabled={previewing || Boolean(busyAction)} className="inline-flex items-center justify-center gap-2 rounded-xs border border-sky-800 bg-sky-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-900 cursor-pointer disabled:cursor-wait disabled:opacity-60">
                                    {previewing ? <LoaderCircle size={16} className="animate-spin" /> : <Eye size={16} />}
                                    {previewing ? "Previewing..." : "Preview rule"}
                                </button>
                            </div>

                            {preview && (
                                <div className="border border-sky-200 bg-sky-50 p-4">
                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                        <div>
                                            <p className="text-sm font-semibold text-sky-950">UFW preview</p>
                                            <p className="mt-1 text-xs text-sky-800">{previewIsCurrent ? "This preview matches the current form values." : "The form changed. Preview again before applying."}</p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setConfirmation({ type: "apply", rule: proposedRule })}
                                            disabled={!previewIsCurrent || !active || Boolean(busyAction)}
                                            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xs border border-green-700 bg-green-700 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-green-800 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            <Plus size={16} /> Apply rule
                                        </button>
                                    </div>
                                    {preview.output && <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap break-words border border-sky-100 bg-white p-3 text-xs leading-5 text-gray-700">{preview.output}</pre>}
                                </div>
                            )}
                        </form>
                    </section>

                    <section className="overflow-hidden border border-gray-300 bg-white">
                        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
                            <div>
                                <h2 className="text-sm font-semibold text-gray-900">Current rules</h2>
                                <p className="mt-1 text-xs text-gray-500">Rules reported by UFW, including IPv4 and IPv6 entries.</p>
                            </div>
                            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-gray-600">{rules.length}</span>
                        </div>

                        {rules.length === 0 ? (
                            <div className="px-5 py-12 text-center">
                                <Shield size={28} className="mx-auto text-gray-400" />
                                <p className="mt-3 text-sm font-medium text-gray-700">No UFW rules found</p>
                                <p className="mt-1 text-xs text-gray-500">The firewall may be inactive or have no user rules configured.</p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[620px] text-left">
                                    <thead className="border-b border-gray-200 bg-gray-100 text-[11px] font-semibold uppercase tracking-wide text-gray-600">
                                        <tr>
                                            <th className="px-4 py-3">Target</th>
                                            <th className="px-4 py-3">Action</th>
                                            <th className="px-4 py-3">Source</th>
                                            <th className="px-4 py-3">Family</th>
                                            <th className="px-4 py-3 text-right">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {rules.map(rule => (
                                            <tr key={rule.id} className="bg-white transition-colors hover:bg-gray-50">
                                                <td className="px-4 py-3">
                                                    <p className="text-sm font-medium text-gray-900">{rule.profile || rule.target || rule.port || "-"}</p>
                                                    <p className="mt-0.5 text-xs uppercase text-gray-500">{rule.direction}{rule.protocol ? ` · ${rule.protocol}` : ""}</p>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${rule.action === "allow" ? "border-green-200 bg-green-50 text-green-700" : rule.action === "limit" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-gray-200 bg-gray-50 text-gray-700"}`}>
                                                        {rule.action}
                                                    </span>
                                                </td>
                                                <td className="max-w-40 truncate px-4 py-3 text-sm text-gray-700" title={rule.source}>{rule.source || "-"}</td>
                                                <td className="px-4 py-3 text-xs text-gray-600">{rule.ipv6 ? "IPv6" : "IPv4"}</td>
                                                <td className="px-4 py-3 text-right">
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmation({ type: "remove", rule })}
                                                        disabled={Boolean(busyAction)}
                                                        aria-label={`Remove rule ${rule.ruleNumber}`}
                                                        title={`Remove rule ${rule.ruleNumber}`}
                                                        className="rounded-sm p-1.5 text-red-600 transition-colors hover:bg-red-50 cursor-pointer disabled:cursor-wait disabled:opacity-50"
                                                    >
                                                        {busyAction === `remove-${rule.id}` ? <LoaderCircle size={16} className="animate-spin" /> : <Trash2 size={16} />}
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                </div>
            </section>
        </div>
    )
}

export default Firewall
