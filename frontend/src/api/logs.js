import axios from "axios"
import { endpoint } from "../api"

export const getLogSources = () =>
    axios.get(`${endpoint}/logs/sources`)

export const getLogs = params =>
    axios.get(`${endpoint}/logs`, { params })
