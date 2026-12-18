const os = require("os")
const crypto = require("crypto")
const Docker = require("dockerode")
const pm2 = require("pm2")
const si = require("systeminformation")
const client = require("@prometheus-io/client")
const { getRuntime } = require("./pm2-runtime")

const registry = new client.Registry()
registry.setDefaultLabels({ application: "monitoring-tool" })
client.collectDefaultMetrics({ register: registry })

const gauge = (name, help, labelNames = []) => new client.Gauge({
    name,
    help,
    labelNames,
    registers: [registry]
})

const vpsCpuUsage = gauge("monitor_vps_cpu_usage_percent", "Current VPS CPU load percentage.")
const vpsCpuCores = gauge("monitor_vps_cpu_cores", "Number of logical CPU cores on the VPS.")
const vpsMemoryBytes = gauge("monitor_vps_memory_bytes", "VPS memory in bytes by state.", ["state"])
const vpsFilesystemBytes = gauge("monitor_vps_filesystem_bytes", "Root filesystem capacity in bytes by state.", ["state", "mount"])
const vpsUptimeSeconds = gauge("monitor_vps_uptime_seconds", "VPS uptime in seconds.")
const instanceInfo = gauge("monitor_vps_instance_info", "Static information about the monitored VPS.", ["hostname", "platform"])
const collectorSuccess = gauge("monitor_collector_success", "Whether the latest collection succeeded.", ["collector"])
const pm2Processes = gauge("monitor_pm2_processes", "Number of PM2 processes by state.", ["state"])
const pm2AppCpu = gauge("monitor_pm2_app_cpu_percent", "PM2 application CPU usage percentage.", ["app", "pm_id"])
const pm2AppMemory = gauge("monitor_pm2_app_memory_bytes", "PM2 application resident memory in bytes.", ["app", "pm_id"])
const pm2AppRestarts = gauge("monitor_pm2_app_restart_count", "Current PM2 application restart count.", ["app", "pm_id"])
const pm2AppDuration = gauge("monitor_pm2_app_state_duration_seconds", "Seconds in the current observed PM2 application state.", ["app", "pm_id", "state"])
const dockerContainers = gauge("monitor_docker_containers", "Number of Docker containers by state.", ["state"])
const dockerContainerCpu = gauge("monitor_docker_container_cpu_percent", "Docker container CPU usage percentage.", ["container", "container_id"])
const dockerContainerMemory = gauge("monitor_docker_container_memory_bytes", "Docker container memory in bytes by state.", ["container", "container_id", "state"])
const httpRequests = new client.Counter({
    name: "monitor_http_requests_total",
    help: "Total HTTP requests served by the monitoring API.",
    labelNames: ["method", "route", "status_code"],
    registers: [registry]
})
const httpRequestDuration = new client.Histogram({
    name: "monitor_http_request_duration_seconds",
    help: "HTTP request duration in seconds.",
    labelNames: ["method", "route", "status_code"],
    registers: [registry]
})

const docker = new Docker()

const collectVps = async () => {
    const [cpu, memory, filesystems, time, osInfo] = await Promise.all([
        si.currentLoad(),
        si.mem(),
        si.fsSize(),
        si.time(),
        si.osInfo()
    ])

    vpsCpuUsage.set(Number(cpu.currentLoad) || 0)
    vpsCpuCores.set(cpu.cpus?.length || os.cpus().length)
    vpsMemoryBytes.set({ state: "total" }, memory.total || 0)
    vpsMemoryBytes.set({ state: "available" }, memory.available || 0)
    vpsMemoryBytes.set({ state: "used" }, Math.max(0, (memory.total || 0) - (memory.available || 0)))
    vpsUptimeSeconds.set(time.uptime || os.uptime())

    const rootFilesystem = filesystems.find(filesystem => filesystem.mount === "/") || filesystems[0]
    vpsFilesystemBytes.reset()
    if (rootFilesystem) {
        const mount = rootFilesystem.mount || "/"
        vpsFilesystemBytes.set({ state: "total", mount }, rootFilesystem.size || 0)
        vpsFilesystemBytes.set({ state: "used", mount }, rootFilesystem.used || 0)
        vpsFilesystemBytes.set({ state: "available", mount }, rootFilesystem.available || 0)
    }

    instanceInfo.reset()
    instanceInfo.set({ hostname: osInfo.hostname || os.hostname(), platform: osInfo.platform || os.platform() }, 1)
}

const listPm2 = () => new Promise((resolve, reject) => {
    pm2.connect(error => {
        if (error) return reject(error)

        pm2.list((listError, processes) => {
            pm2.disconnect()
            if (listError) return reject(listError)
            resolve(processes)
        })
    })
})

const collectPm2 = async () => {
    const processes = await listPm2()
    const stateCounts = new Map()
    pm2AppCpu.reset()
    pm2AppMemory.reset()
    pm2AppRestarts.reset()
    pm2AppDuration.reset()

    processes.forEach(process => {
        const environment = process.pm2_env || {}
        const state = environment.status || "unknown"
        const app = process.name || "unknown"
        const pmId = String(process.pm_id ?? "unknown")
        const isOnline = state === "online"
        const runtime = getRuntime(pmId, state, environment.pm_uptime)
        const labels = { app, pm_id: pmId }

        stateCounts.set(state, (stateCounts.get(state) || 0) + 1)
        pm2AppCpu.set(labels, isOnline ? Number(process.monit?.cpu) || 0 : 0)
        pm2AppMemory.set(labels, isOnline ? Number(process.monit?.memory) || 0 : 0)
        pm2AppRestarts.set(labels, Number(environment.restart_time) || 0)
        pm2AppDuration.set({ ...labels, state }, Math.max(0, (Date.now() - runtime.durationSince) / 1000))
    })

    pm2Processes.reset()
    stateCounts.forEach((count, state) => pm2Processes.set({ state }, count))
}

const collectDocker = async () => {
    const containers = await docker.listContainers({ all: true })
    const stateCounts = new Map()
    dockerContainerCpu.reset()
    dockerContainerMemory.reset()
    containers.forEach(container => {
        const state = container.State || "unknown"
        stateCounts.set(state, (stateCounts.get(state) || 0) + 1)
    })

    dockerContainers.reset()
    stateCounts.forEach((count, state) => dockerContainers.set({ state }, count))

    const runningContainers = containers.filter(container => container.State === "running")
    const statsResults = await Promise.allSettled(runningContainers.map(async listedContainer => {
        const container = docker.getContainer(listedContainer.Id)
        const stats = await container.stats({ stream: false })
        const labels = {
            container: (listedContainer.Names?.[0] || "unknown").replace(/^\//, ""),
            container_id: listedContainer.Id.slice(0, 12)
        }

        const cpuDelta = (stats.cpu_stats?.cpu_usage?.total_usage || 0) -
            (stats.precpu_stats?.cpu_usage?.total_usage || 0)
        const systemDelta = (stats.cpu_stats?.system_cpu_usage || 0) -
            (stats.precpu_stats?.system_cpu_usage || 0)
        if (cpuDelta > 0 && systemDelta > 0) {
            const cpuCount = stats.cpu_stats?.online_cpus ||
                stats.cpu_stats?.cpu_usage?.percpu_usage?.length || 1
            dockerContainerCpu.set(labels, (cpuDelta / systemDelta) * cpuCount * 100)
        } else {
            dockerContainerCpu.set(labels, 0)
        }

        const memoryStats = stats.memory_stats?.stats || {}
        const cache = memoryStats.total_inactive_file ?? memoryStats.inactive_file ?? 0
        const memoryUsed = Math.max(0, (stats.memory_stats?.usage || 0) - cache)
        dockerContainerMemory.set({ ...labels, state: "used" }, memoryUsed)
        dockerContainerMemory.set({ ...labels, state: "limit" }, stats.memory_stats?.limit || 0)
    }))

    const failedStats = statsResults.filter(result => result.status === "rejected").length
    if (failedStats > 0) {
        throw new Error(`Stats failed for ${failedStats} running container(s).`)
    }
}

const refreshMetrics = async () => {
    const collectors = [
        ["vps", collectVps],
        ["pm2", collectPm2],
        ["docker", collectDocker]
    ]

    await Promise.all(collectors.map(async ([name, collect]) => {
        try {
            await collect()
            collectorSuccess.set({ collector: name }, 1)
        } catch (error) {
            collectorSuccess.set({ collector: name }, 0)
            console.error(`Prometheus ${name} collector failed:`, error.message)
        }
    }))
}

const metricsHandler = async (req, res, next) => {
    try {
        const expectedToken = process.env.PROMETHEUS_METRICS_TOKEN
        if (expectedToken) {
            const suppliedToken = req.get("authorization")?.replace(/^Bearer\s+/i, "") || ""
            const expected = Buffer.from(expectedToken)
            const supplied = Buffer.from(suppliedToken)
            const valid = expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied)
            if (!valid) return res.sendStatus(401)
        }

        await refreshMetrics()
        res.set("Content-Type", registry.contentType)
        return res.status(200).send(await registry.metrics())
    } catch (error) {
        return next(error)
    }
}

const httpMetricsMiddleware = (req, res, next) => {
    if (req.path === "/metrics") return next()

    const startedAt = process.hrtime.bigint()
    res.once("finish", () => {
        const routePath = req.route?.path
        const route = routePath
            ? `${req.baseUrl}${Array.isArray(routePath) ? routePath.join("|") : routePath}`
            : "unmatched"
        const labels = {
            method: req.method,
            route,
            status_code: String(res.statusCode)
        }
        const durationSeconds = Number(process.hrtime.bigint() - startedAt) / 1e9
        httpRequests.inc(labels)
        httpRequestDuration.observe(labels, durationSeconds)
    })
    next()
}

module.exports = { metricsHandler, httpMetricsMiddleware, registry }
