import axios from "axios"
import { endpoint } from "../api"

// Nginx monitoring endpoints are protected by the session cookie configured in
// the shared Axios instance in api.js.
export const getNginxStatus = () =>
    axios.get(`${endpoint}/nginx/status`)

export const getNginxSites = () =>
    axios.get(`${endpoint}/nginx/sites`)

export const getNginxSiteDetails = name =>
    axios.get(`${endpoint}/nginx/sites/${encodeURIComponent(name)}`)
