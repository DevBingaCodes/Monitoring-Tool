const observedStates = new Map()

// PM2 exposes the last start time for live processes, but not a stop time for
// stopped ones. Track when this monitor first observes each offline period.
const getRuntime = (id, status, pmUptime) => {
    const key = String(id)
    const now = Date.now()
    const previous = observedStates.get(key)

    if (!previous || previous.status !== status) {
        observedStates.set(key, { status, since: status === "online" && pmUptime ? pmUptime : now })
    }

    const since = status === "online" && pmUptime
        ? pmUptime
        : observedStates.get(key).since

    return {
        durationSince: since,
        durationMinutes: Math.max(0, Math.floor((now - since) / 60000))
    }
}

module.exports = { getRuntime }
