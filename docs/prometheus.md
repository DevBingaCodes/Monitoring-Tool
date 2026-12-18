# Prometheus integration

The API exposes Prometheus text format at `GET /metrics`. With the current VPS
Nginx setup, scrape it at `https://api.monitor.skirill.org/metrics`.

The endpoint includes Node.js process/runtime metrics, HTTP request counts and
latencies, VPS CPU/memory/root-filesystem/uptime, PM2 process state and per-app
CPU/memory/restarts/state duration, Docker container counts and per-container
CPU/memory, and collector health. Host, PM2, and Docker collection failures are reported as
`monitor_collector_success{collector="..."} 0`; the scrape endpoint remains
available so Prometheus can still collect the API process metrics.

## Configure a scrape

Add a job like this to the Prometheus server's configuration. Keep the token in
the Prometheus server's secret store and point `bearer_token_file` to that
secret; do not commit the token.

```yaml
scrape_configs:
  - job_name: monitoring-tool
    scrape_interval: 15s
    scheme: https
    metrics_path: /metrics
    static_configs:
      - targets: [api.monitor.skirill.org]
    bearer_token_file: /etc/prometheus/secrets/monitoring-tool-token
```

Create `/home/binga/apps/Monitoring-Tool/.env.production` on the VPS with a
random token, for example:

```sh
umask 077
printf 'PROMETHEUS_METRICS_TOKEN=%s\n' "$(openssl rand -hex 32)" > /home/binga/apps/Monitoring-Tool/.env.production
```

The deploy workflow loads this ignored, VPS-only file before starting or
restarting PM2. Copy that token into the Prometheus secret file referenced by
`bearer_token_file`. Requests without a matching `Authorization: Bearer` header
receive `401` when the token is set. When it is unset, the scrape endpoint is
unauthenticated.

Prometheus must be able to reach the VPS on HTTPS. If it runs on a private
network, restrict access to the metrics path at the firewall or reverse proxy
to that network as well.

## Useful queries

```promql
monitor_vps_cpu_usage_percent
100 * monitor_vps_memory_bytes{state="used"} / monitor_vps_memory_bytes{state="total"}
monitor_pm2_app_cpu_percent
monitor_pm2_app_memory_bytes
monitor_docker_containers
rate(monitor_http_requests_total[5m])
histogram_quantile(0.95, sum by (le) (rate(monitor_http_request_duration_seconds_bucket[5m])))
```
