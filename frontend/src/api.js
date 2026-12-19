import axios from "axios"

export const endpoint = import.meta.env.VITE_BACKEND_ENDPOINT?.replace(/\/$/, "")
export const apiOrigin = endpoint ? new URL(endpoint).origin : ""

// Session cookies are needed for the backend OAuth session.
axios.defaults.withCredentials = true

