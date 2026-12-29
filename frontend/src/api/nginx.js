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

// Management operations use the structured site model accepted by the API.
export const createNginxSite = settings =>
    axios.post(`${endpoint}/nginx/sites/add`, settings)

export const updateNginxSite = (name, settings) =>
    axios.put(`${endpoint}/nginx/sites/${encodeURIComponent(name)}/update`, settings)

export const enableNginxSite = name =>
    axios.post(`${endpoint}/nginx/sites/${encodeURIComponent(name)}/enable`)

export const disableNginxSite = name =>
    axios.delete(`${endpoint}/nginx/sites/${encodeURIComponent(name)}/disable`)

export const validateNginxConfig = () =>
    axios.post(`${endpoint}/nginx/validate`)

export const reloadNginx = () =>
    axios.post(`${endpoint}/nginx/reload`)
