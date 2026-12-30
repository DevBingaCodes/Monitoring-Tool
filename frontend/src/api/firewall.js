import axios from "axios"
import { endpoint } from "../api"

// Firewall endpoints use the same authenticated session cookie as the rest of
// the dashboard, configured globally in api.js.
export const getFirewallStatus = () =>
    axios.get(`${endpoint}/firewall/status`)

export const getFirewallRules = () =>
    axios.get(`${endpoint}/firewall/rules`)

export const getFirewallApplications = () =>
    axios.get(`${endpoint}/firewall/applications`)

export const previewFirewallRule = rule =>
    axios.post(`${endpoint}/firewall/rules/preview`, rule)

export const applyFirewallRule = rule =>
    axios.post(`${endpoint}/firewall/rules/apply`, rule)

export const removeFirewallRule = id =>
    axios.delete(`${endpoint}/firewall/rules/${encodeURIComponent(id)}/remove`)
