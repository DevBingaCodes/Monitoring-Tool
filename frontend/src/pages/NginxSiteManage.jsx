import { useEffect, useMemo, useState } from "react"
import { ArrowLeft, CheckCircle2, CircleAlert, LoaderCircle, Play, Save, ShieldCheck, Square, Wrench } from "lucide-react"
import { Link, useNavigate, useParams } from "react-router-dom"
import {
    createNginxSite,
    disableNginxSite,
    enableNginxSite,
    getNginxSiteDetails,
    reloadNginx,
    updateNginxSite,
    validateNginxConfig
} from "../api/nginx"

const emptyForm = {
    name: "",
    domains: "",
    ports: "80",
    upstream: "http://127.0.0.1:3000",
    tlsEnabled: false,
    certificate: "",
    certificateKey: ""
}

// Read the common site directives for display. Manager-owned files can be
// edited from these values; other files use the same parsing only to show what
// they currently contain, while their settings remain read-only.
const parseSiteConfig = config => {
    const uncommented = config.replace(/#.*$/gm, "")
    const domains = [...uncommented.matchAll(/\bserver_name\s+([^;]+);/g)]
        .flatMap(match => match[1].trim().split(/\s+/))
        .filter(domain => domain && domain !== "_")
    const ports = [...uncommented.matchAll(/\blisten\s+([^;]+);/g)]
        .map(match => {
            const address = match[1].trim().split(/\s+/)[0]
            return address.match(/:(\d+)$/)?.[1] || address.match(/^(\d+)$/)?.[1]
        })
        .filter(Boolean)
    const upstreamGroups = new Map(
        [...uncommented.matchAll(/\bupstream\s+([^\s{]+)\s*\{([^}]*)\}/g)].map(match => [
            match[1],
            [...match[2].matchAll(/\bserver\s+([^;\s]+)/g)].map(server => server[1])
        ])
    )
    const upstreamTargets = [...uncommented.matchAll(/\b(?:proxy_pass|fastcgi_pass|uwsgi_pass|grpc_pass)\s+([^;\s]+)\s*;/g)]
        .map(match => {
            const target = match[1]
            const upstreamName = target.match(/^https?:\/\/([^/:]+)$/i)?.[1]
            const servers = upstreamName ? upstreamGroups.get(upstreamName) : null
            return servers?.length ? `${target} (servers: ${servers.join(", ")})` : target
        })
    const upstream = [...new Set(upstreamTargets)].join("; ")
    const certificate = uncommented.match(/\bssl_certificate\s+"?([^";]+)"?;/)?.[1] || ""
    const certificateKey = uncommented.match(/\bssl_certificate_key\s+"?([^";]+)"?;/)?.[1] || ""

    return {
        ...emptyForm,
        domains: [...new Set(domains)].join(", "),
        ports: [...new Set(ports)].join(", ") || "80",
        upstream,
        tlsEnabled: Boolean(certificate && certificateKey),
        certificate,
        certificateKey
    }
}

const getErrorMessage = error =>
    error.response?.data?.message || error.response?.data?.details || error.message || "The request could not be completed."

function NginxSiteManage({ createMode = false }) {
    const { name = "" } = useParams()
    const navigate = useNavigate()
    const [form, setForm] = useState(emptyForm)
    const [site, setSite] = useState(null)
    const [loading, setLoading] = useState(!createMode)
    const [saving, setSaving] = useState(false)
    const [busyAction, setBusyAction] = useState("")
    const [confirmationAction, setConfirmationAction] = useState("")
    const [error, setError] = useState("")
    const [notice, setNotice] = useState("")

    const canEdit = createMode || Boolean(site?.config?.includes("# Managed by Monitoring Tool."))
    const title = createMode ? "Add NGINX site" : (site?.name || name)
    const parsedDomains = useMemo(() => form.domains.split(/[\s,]+/).map(value => value.trim()).filter(Boolean), [form.domains])
    // Certbot names a lineage after its first domain in the common case. Keep
    // these as suggestions because an existing lineage can have a custom name
    // (for example, example.com-0001) that the operator may need to enter.
    const certbotName = (parsedDomains[0] || "").toLowerCase().replace(/^\*\./, "")
    const suggestedCertificate = certbotName
        ? `/etc/letsencrypt/live/${certbotName}/fullchain.pem`
        : ""
    const suggestedCertificateKey = certbotName
        ? `/etc/letsencrypt/live/${certbotName}/privkey.pem`
        : ""

    useEffect(() => {
        if (createMode) return

        let active = true
        setLoading(true)
        getNginxSiteDetails(name)
            .then(response => {
                if (!active) return
                const loadedSite = response.data.site
                setSite(loadedSite)
                setForm({
                    ...parseSiteConfig(loadedSite.config || ""),
                    name: loadedSite.name
                })
            })
            .catch(requestError => {
                if (active) setError(getErrorMessage(requestError))
            })
            .finally(() => {
                if (active) setLoading(false)
            })

        return () => { active = false }
    }, [createMode, name])

    const updateField = event => {
        const { name: fieldName, value, checked, type } = event.target
        setForm(current => ({ ...current, [fieldName]: type === "checkbox" ? checked : value }))
    }

    const makeSettings = () => ({
        domains: parsedDomains,
        ports: form.ports.split(/[\s,]+/).map(value => Number(value.trim())).filter(Number.isFinite),
        upstream: form.upstream.trim(),
        tls: {
            enabled: form.tlsEnabled,
            ...(form.tlsEnabled ? {
                certificate: form.certificate.trim() || suggestedCertificate,
                certificateKey: form.certificateKey.trim() || suggestedCertificateKey
            } : {})
        }
    })

    const handleSave = async event => {
        event.preventDefault()
        setSaving(true)
        setError("")
        setNotice("")

        try {
            const settings = makeSettings()
            const response = createMode
                ? await createNginxSite({ name: form.name.trim(), ...settings })
                : await updateNginxSite(name, settings)
            setNotice(response.data.message || "Site settings saved.")

            if (createMode) {
                navigate(`/nginx/manage/${encodeURIComponent(response.data.site.name)}`, { replace: true })
            } else {
                setSite(current => ({ ...current, enabled: response.data.site.enabled }))
            }
        } catch (requestError) {
            setError(getErrorMessage(requestError))
        } finally {
            setSaving(false)
        }
    }

    const runSiteAction = async (action, operation) => {
        setBusyAction(action)
        setError("")
        setNotice("")
        try {
            const response = await operation()
            setNotice(response.data.message || "Nginx action completed.")
            if (action === "enable" || action === "disable") {
                setSite(current => ({ ...current, enabled: action === "enable" }))
            }
        } catch (requestError) {
            setError(getErrorMessage(requestError))
        } finally {
            setBusyAction("")
        }
    }

    const actionConfirmations = {
        enable: {
            title: "Enable this site?",
            message: `NGINX will enable ${name}, validate the configuration, and reload the service.`,
            confirmLabel: "Yes, enable site",
            confirmClass: "bg-sky-800 hover:bg-sky-900"
        },
        disable: {
            title: "Disable this site?",
            message: `NGINX will stop serving ${name}. Its site configuration will be kept so it can be enabled again later.`,
            confirmLabel: "Yes, disable site",
            confirmClass: "bg-red-600 hover:bg-red-700"
        },
        validate: {
            title: "Validate NGINX configuration?",
            message: "NGINX will check the current configuration and report whether it is valid. No site settings will be changed.",
            confirmLabel: "Yes, validate",
            confirmClass: "bg-sky-800 hover:bg-sky-900"
        },
        reload: {
            title: "Validate and reload NGINX?",
            message: "NGINX will validate the current configuration, then reload the service if validation succeeds.",
            confirmLabel: "Yes, reload",
            confirmClass: "bg-green-700 hover:bg-green-800"
        }
    }

    const confirmSelectedAction = () => {
        const selectedAction = confirmationAction
        setConfirmationAction("")
        const operations = {
            enable: () => enableNginxSite(name),
            disable: () => disableNginxSite(name),
            validate: validateNginxConfig,
            reload: reloadNginx
        }
        if (operations[selectedAction]) {
            runSiteAction(selectedAction, operations[selectedAction])
        }
    }

    if (loading) {
        return <div className="p-6"><section className="space-y-6" aria-busy="true"><div className="h-8 w-56 animate-pulse bg-slate-200" /><div className="h-96 animate-pulse border border-gray-200 bg-white" /></section></div>
    }

    return (
        <div className="p-6">
            {confirmationAction && actionConfirmations[confirmationAction] && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
                    onMouseDown={event => {
                        if (event.target === event.currentTarget) setConfirmationAction("")
                    }}
                >
                    <section
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="nginx-confirm-title"
                        aria-describedby="nginx-confirm-message"
                        className="w-full max-w-md border border-gray-200 bg-white p-6 shadow-xl"
                    >
                        <h2 id="nginx-confirm-title" className="text-lg font-semibold text-gray-900">
                            {actionConfirmations[confirmationAction].title}
                        </h2>
                        <p id="nginx-confirm-message" className="mt-2 text-sm leading-6 text-gray-600">
                            {actionConfirmations[confirmationAction].message}
                        </p>
                        <div className="mt-6 flex gap-3">
                            <button
                                type="button"
                                onClick={() => setConfirmationAction("")}
                                className="flex-1 rounded-xs border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 cursor-pointer"
                            >
                                No
                            </button>
                            <button
                                type="button"
                                onClick={confirmSelectedAction}
                                className={`flex-1 rounded-xs px-4 py-2.5 text-sm font-medium text-white transition-colors cursor-pointer ${actionConfirmations[confirmationAction].confirmClass}`}
                            >
                                {actionConfirmations[confirmationAction].confirmLabel}
                            </button>
                        </div>
                    </section>
                </div>
            )}
            <section className="mx-auto max-w-4xl space-y-6">
                <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <Link to="/nginx" className="mb-3 inline-flex items-center gap-2 text-sm text-gray-600 hover:text-sky-800 cursor-pointer">
                            <ArrowLeft size={16} /> Back to NGINX
                        </Link>
                        <h1 className="text-3xl font-semibold text-gray-900">{title}</h1>
                        <p className="mt-1 text-sm text-gray-600">Configure the site and apply it through NGINX.</p>
                    </div>
                    {!createMode && site && (
                        <span className={`inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${site.enabled ? "border-green-200 bg-green-50 text-green-700" : "border-gray-200 bg-gray-50 text-gray-600"}`}>
                            <span className={`h-2 w-2 rounded-full ${site.enabled ? "bg-green-500" : "bg-gray-400"}`} />
                            {site.enabled ? "Enabled" : "Disabled"}
                        </span>
                    )}
                </header>

                {error && <div role="alert" className="flex items-start gap-3 border border-red-200 bg-red-50 p-4 text-sm text-red-800"><CircleAlert size={18} className="mt-0.5 shrink-0" /><span>{error}</span></div>}
                {notice && <div role="status" className="flex items-start gap-3 border border-green-200 bg-green-50 p-4 text-sm text-green-800"><CheckCircle2 size={18} className="mt-0.5 shrink-0" /><span>{notice}</span></div>}

                {!createMode && site && !canEdit && (
                    <div className="flex items-start gap-3 border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
                        <CircleAlert size={18} className="mt-0.5 shrink-0" />
                        <p>This site was created outside the dashboard. You can enable or disable it here, but its existing configuration is read-only so the dashboard does not overwrite directives it does not manage.</p>
                    </div>
                )}

                {(createMode || site) && (
                    <form onSubmit={handleSave} className="overflow-hidden border border-gray-300 bg-white">
                        <div className="border-b border-gray-200 px-5 py-4">
                            <h2 className="text-sm font-semibold text-gray-900">Site settings</h2>
                            <p className="mt-1 text-xs text-gray-500">Nginx will validate the generated configuration before applying it.</p>
                        </div>
                        <div className="grid gap-5 p-5 sm:grid-cols-2">
                            {createMode && <label className="space-y-1.5 text-sm font-medium text-gray-700">Site name
                                <input name="name" value={form.name} onChange={updateField} required pattern="[A-Za-z0-9][A-Za-z0-9._-]{0,127}" title="Use letters, numbers, dots, underscores, or hyphens." placeholder="my-app" className="w-full rounded-xs border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 outline-none focus:border-sky-700" />
                                <span className="block text-xs font-normal text-gray-500">Used as the config filename in sites-available.</span>
                            </label>}
                            <label className="space-y-1.5 text-sm font-medium text-gray-700">Domains
                                <input name="domains" value={form.domains} onChange={updateField} required disabled={!canEdit} placeholder="example.com, www.example.com" className="w-full rounded-xs border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 outline-none focus:border-sky-700 disabled:bg-gray-50" />
                                <span className="block text-xs font-normal text-gray-500">Separate domain names with commas or spaces.</span>
                            </label>
                            <label className="space-y-1.5 text-sm font-medium text-gray-700">Listen ports
                                <input name="ports" value={form.ports} onChange={updateField} required disabled={!canEdit} inputMode="numeric" placeholder="80, 443" className="w-full rounded-xs border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 outline-none focus:border-sky-700 disabled:bg-gray-50" />
                                <span className="block text-xs font-normal text-gray-500">Use ports from 1 to 65535, separated by commas.</span>
                            </label>
                            <label className="space-y-1.5 text-sm font-medium text-gray-700 sm:col-span-2">Upstream URL
                                <input name="upstream" type={canEdit ? "url" : "text"} value={form.upstream} onChange={updateField} required={canEdit} disabled={!canEdit} placeholder={canEdit ? "http://127.0.0.1:3000" : "No upstream directive detected"} className="w-full rounded-xs border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 outline-none focus:border-sky-700 disabled:bg-gray-50" />
                                <span className="block text-xs font-normal text-gray-500">{canEdit ? "The HTTP or HTTPS address Nginx should proxy requests to." : "Detected from this site’s proxy or application handler directives."}</span>
                            </label>

                            <div className="sm:col-span-2 border-t border-gray-100 pt-5">
                                <label className={`flex items-center gap-3 text-sm font-medium text-gray-800 ${canEdit ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}>
                                    <input name="tlsEnabled" type="checkbox" checked={form.tlsEnabled} onChange={updateField} disabled={!canEdit} className="h-4 w-4 accent-sky-800 cursor-pointer" />
                                    Enable TLS (HTTPS)
                                </label>
                                {form.tlsEnabled && <div className="mt-4 grid gap-5 sm:grid-cols-2">
                                    <label className="space-y-1.5 text-sm font-medium text-gray-700">Certificate file path
                                        <input name="certificate" value={form.certificate || suggestedCertificate} onChange={updateField} required disabled={!canEdit} placeholder="Enter a domain above to generate the path" className="w-full rounded-xs border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 outline-none focus:border-sky-700 disabled:bg-gray-50" />
                                    </label>
                                    <label className="space-y-1.5 text-sm font-medium text-gray-700">Private key file path
                                        <input name="certificateKey" value={form.certificateKey || suggestedCertificateKey} onChange={updateField} required disabled={!canEdit} placeholder="Enter a domain above to generate the path" className="w-full rounded-xs border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 outline-none focus:border-sky-700 disabled:bg-gray-50" />
                                    </label>
                                    <p className="text-xs text-gray-500 sm:col-span-2">Paths are suggested from the first domain using Certbot’s usual naming. You can edit them if your Certbot certificate name differs. TLS automatically adds port 443; the files must already exist and be readable by Nginx.</p>
                                </div>}
                            </div>
                        </div>
                        <div className="flex flex-col-reverse gap-3 border-t border-gray-200 bg-gray-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-xs text-gray-500">Saving an enabled site validates its config and reloads Nginx.</p>
                            {canEdit && <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xs border border-sky-800 bg-sky-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-900 cursor-pointer disabled:cursor-wait disabled:opacity-60">
                                {saving ? <LoaderCircle size={16} className="animate-spin" /> : <Save size={16} />}
                                {saving ? "Saving..." : createMode ? "Create site" : "Save changes"}
                            </button>}
                        </div>
                    </form>
                )}

                {!createMode && site && <section className="border border-gray-300 bg-white">
                    <div className="border-b border-gray-200 px-5 py-4">
                        <h2 className="text-sm font-semibold text-gray-900">Site actions</h2>
                        <p className="mt-1 text-xs text-gray-500">Each change is validated before Nginx is reloaded.</p>
                    </div>
                    <div className="flex flex-wrap gap-3 p-5">
                        {site.enabled
                            ? <button type="button" onClick={() => setConfirmationAction("disable")} disabled={Boolean(busyAction)} className="inline-flex items-center gap-2 rounded-xs border border-red-600 bg-red-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 cursor-pointer disabled:cursor-wait disabled:opacity-60"><Square size={16} /> {busyAction === "disable" ? "Disabling..." : "Disable site"}</button>
                            : <button type="button" onClick={() => setConfirmationAction("enable")} disabled={Boolean(busyAction)} className="inline-flex items-center gap-2 rounded-xs border border-sky-800 bg-sky-800 px-3 py-2 text-sm font-medium text-white hover:bg-sky-900 cursor-pointer disabled:cursor-wait disabled:opacity-60"><Play size={16} /> {busyAction === "enable" ? "Enabling..." : "Enable site"}</button>}
                        <button type="button" onClick={() => setConfirmationAction("validate")} disabled={Boolean(busyAction)} className="inline-flex items-center gap-2 rounded-xs border border-sky-800 bg-sky-800 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-900 cursor-pointer disabled:cursor-wait disabled:opacity-60"><ShieldCheck size={16} /> {busyAction === "validate" ? "Validating..." : "Validate config"}</button>
                        <button type="button" onClick={() => setConfirmationAction("reload")} disabled={Boolean(busyAction)} className="inline-flex items-center gap-2 rounded-xs border border-green-700 bg-green-700 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-green-800 cursor-pointer disabled:cursor-wait disabled:opacity-60"><Wrench size={16} /> {busyAction === "reload" ? "Reloading..." : "Validate & reload"}</button>
                    </div>
                </section>}
            </section>
        </div>
    )
}

export default NginxSiteManage
