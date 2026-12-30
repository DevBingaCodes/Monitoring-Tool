#!/usr/bin/python3
"""Restricted, self-contained UFW helper used by the Monitoring Tool.

Production installs a root-owned copy outside the writable application tree
and authorizes only that exact executable in sudoers. The helper accepts a
small JSON request on stdin and never accepts raw UFW command arguments.
"""

import hashlib
import ipaddress
import json
import os
import re
import subprocess
import sys


UFW_BIN = "/usr/sbin/ufw"
COMMAND_TIMEOUT_SECONDS = 8
COMMAND_OUTPUT_LIMIT = 1024 * 1024


class FirewallError(Exception):
    """An expected, safe-to-return firewall operation error."""

    def __init__(self, message, status_code=500, details=None):
        super().__init__(message)
        self.status_code = status_code
        self.details = details


def run_ufw(arguments):
    """Run fixed UFW arguments without a shell and normalize command errors."""
    try:
        result = subprocess.run(
            [UFW_BIN, *arguments],
            capture_output=True,
            text=True,
            timeout=COMMAND_TIMEOUT_SECONDS,
            check=False,
        )
    except FileNotFoundError as error:
        raise FirewallError("UFW was not found at /usr/sbin/ufw.", 503) from error
    except PermissionError as error:
        raise FirewallError(
            "The UFW helper does not have permission to inspect or change the firewall.",
            403,
        ) from error
    except subprocess.TimeoutExpired as error:
        raise FirewallError("The UFW command timed out.", 504) from error

    output = "\n".join(part for part in (result.stdout, result.stderr) if part).strip()
    if len(output.encode("utf-8")) > COMMAND_OUTPUT_LIMIT:
        raise FirewallError("UFW returned too much output.", 502)
    if result.returncode != 0:
        if re.search(r"must be root|need to be root|permission denied", output, re.I):
            raise FirewallError(
                "The UFW helper does not have permission to inspect or change the firewall.",
                403,
                output,
            )
        raise FirewallError("UFW rejected the requested operation.", 422, output or None)
    return output


def read_ipv6_setting():
    """Read UFW's configured IPv6 toggle without changing host state."""
    try:
        with open("/etc/default/ufw", "r", encoding="utf-8") as config_file:
            config = config_file.read()
    except OSError:
        return None
    match = re.search(r"^\s*IPV6\s*=\s*(yes|no)\s*$", config, re.I | re.M)
    return match.group(1).lower() == "yes" if match else None


def parse_status(output, version_output):
    """Normalize UFW's verbose status summary into dashboard fields."""
    status_match = re.search(r"^Status:\s*(active|inactive)\s*$", output, re.I | re.M)
    status = status_match.group(1).lower() if status_match else "unknown"
    logging_match = re.search(r"^Logging:\s*(.+)$", output, re.I | re.M)
    default_match = re.search(r"^Default:\s*(.+)$", output, re.I | re.M)
    defaults = default_match.group(1) if default_match else ""

    def policy_for(direction):
        match = re.search(
            rf"\b(allow|deny|reject|disabled)\s*\({direction}\)", defaults, re.I
        )
        return match.group(1).lower() if match else None

    version_match = re.search(r"ufw\s+([\d.]+)", version_output, re.I)
    return {
        "installed": True,
        "version": version_match.group(1) if version_match else None,
        "active": status == "active",
        "status": status,
        "logging": logging_match.group(1).strip() if logging_match else None,
        "defaultPolicies": {
            "incoming": policy_for("incoming"),
            "outgoing": policy_for("outgoing"),
            "routed": policy_for("routed"),
        },
        "ipv6Enabled": read_ipv6_setting(),
    }


def get_status():
    """Read current firewall status, version, and configured IPv6 state."""
    status_output = run_ufw(["status", "verbose"])
    version_output = run_ufw(["--version"])
    return parse_status(status_output, version_output)


def parse_rules(output):
    """Turn numbered UFW rows into normalized rules and short current IDs."""
    row_pattern = re.compile(
        r"^\[\s*(\d+)\]\s+(.+?)\s{2,}(ALLOW|DENY|REJECT|LIMIT)"
        r"(?:\s+(IN|OUT|FWD))?\s{2,}(.+)$",
        re.I,
    )
    rules = []

    for line in output.splitlines():
        match = row_pattern.match(line)
        if not match:
            continue

        rule_number = int(match.group(1))
        raw_target = match.group(2).strip()
        raw_source = match.group(5).strip()
        ipv6 = bool(re.search(r"\(v6\)\s*$", raw_target, re.I) or re.search(r"\(v6\)\s*$", raw_source, re.I))
        target = re.sub(r"\s*\(v6\)\s*$", "", raw_target, flags=re.I)
        source = re.sub(r"\s*\(v6\)\s*$", "", raw_source, flags=re.I)
        action = match.group(3).lower()
        direction = {"IN": "in", "OUT": "out", "FWD": "routed"}.get((match.group(4) or "IN").upper())
        port_match = re.match(r"^(\d+(?::\d+)?)(?:/(tcp|udp))?$", target, re.I)
        fingerprint = f"{rule_number}\0{target}\0{action}\0{direction}\0{source}\0{ipv6}"

        rules.append({
            "id": hashlib.sha256(fingerprint.encode("utf-8")).hexdigest()[:24],
            "ruleNumber": rule_number,
            "action": action,
            "direction": direction,
            "target": target,
            "port": port_match.group(1) if port_match else None,
            "protocol": port_match.group(2).lower() if port_match and port_match.group(2) else None,
            "profile": target if not port_match and target.lower() not in ("any", "anywhere") else None,
            "source": source,
            "ipv6": ipv6,
        })
    return rules


def get_rules():
    """Return UFW's current numbered user rules."""
    return {"rules": parse_rules(run_ufw(["status", "numbered"]))}


def get_profile_names():
    """List only profile names reported by UFW itself."""
    output = run_ufw(["app", "list"])
    lines = output.splitlines()
    header_index = next(
        (index for index, line in enumerate(lines) if line.strip().lower() == "available applications:"),
        None,
    )
    if header_index is None:
        return []
    return list(dict.fromkeys(line.strip() for line in lines[header_index + 1:] if line.strip()))


def parse_profile_info(name, output):
    """Extract useful profile metadata while preserving UFW's port strings."""
    title = re.search(r"^Title:\s*(.+)$", output, re.I | re.M)
    description = re.search(r"^Description:\s*([\s\S]*?)(?=^Ports:|$)", output, re.I | re.M)
    ports_section = re.search(r"^Ports:\s*([\s\S]*)$", output, re.I | re.M)
    ports = [line.strip() for line in ports_section.group(1).splitlines() if line.strip()] if ports_section else []
    return {
        "name": name,
        "title": title.group(1).strip() if title else "",
        "description": " ".join(line.strip() for line in description.group(1).splitlines() if line.strip()) if description else "",
        "ports": ports,
    }


def get_applications():
    """Return each installed UFW profile with its configured port details."""
    applications = []
    for name in get_profile_names():
        applications.append(parse_profile_info(name, run_ufw(["app", "info", name])))
    return {"applications": applications}


def validate_port(value):
    """Accept a numeric port or a numeric inclusive range only."""
    if isinstance(value, bool) or not isinstance(value, (str, int)):
        raise FirewallError("port must be a number or a port range.", 400)
    port = str(value).strip()
    match = re.fullmatch(r"(\d{1,5})(?::(\d{1,5}))?", port)
    if not match:
        raise FirewallError("port must be between 1 and 65535, or a range such as 8000:8100.", 400)
    first = int(match.group(1))
    last = int(match.group(2) or first)
    if first < 1 or last > 65535 or first > last:
        raise FirewallError("port values must be ordered and between 1 and 65535.", 400)
    return port


def validate_source(value):
    """Accept an IPv4/IPv6 address or CIDR range and reject other text."""
    if value in (None, ""):
        return None
    if not isinstance(value, str):
        raise FirewallError("source must be an IP address or CIDR range.", 400)
    source = value.strip()
    try:
        ipaddress.ip_network(source, strict=False)
    except ValueError as error:
        raise FirewallError("source must be a valid IPv4 or IPv6 address or CIDR range.", 400) from error
    return source


def normalize_rule(request):
    """Validate the complete rule object before any UFW command is built."""
    if not isinstance(request, dict):
        raise FirewallError("A structured firewall rule is required.", 400)
    allowed_keys = {"action", "direction", "protocol", "port", "source", "profile", "comment"}
    unsupported = next((key for key in request if key not in allowed_keys), None)
    if unsupported:
        raise FirewallError(f"Unsupported rule field: {unsupported}.", 400)

    action = str(request.get("action", "")).lower()
    if action not in ("allow", "limit"):
        raise FirewallError("Only allow and limit rules can be added by the first firewall release.", 400)
    direction = str(request.get("direction", "in")).lower()
    if direction != "in":
        raise FirewallError("Only incoming rules are supported currently.", 400)

    source = validate_source(request.get("source"))
    comment_text = request.get("comment", "Managed by Monitoring Tool")
    if not isinstance(comment_text, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 .:_-]{0,79}", comment_text.strip()):
        raise FirewallError("comment may contain letters, numbers, spaces, dots, colons, underscores, and hyphens (up to 80 characters).", 400)
    comment = f"Monitoring Tool: {comment_text.strip()}"

    profile = request.get("profile")
    if profile not in (None, ""):
        if not isinstance(profile, str) or len(profile) > 128:
            raise FirewallError("profile must be a valid UFW application profile name.", 400)
        if "port" in request or "protocol" in request:
            raise FirewallError("Choose either a UFW application profile or a port/protocol, not both.", 400)
        if action != "allow":
            raise FirewallError("UFW application profiles can only be used with allow rules.", 400)
        if profile not in get_profile_names():
            raise FirewallError("The selected UFW application profile was not found.", 404)
        return {"action": action, "direction": direction, "source": source, "profile": profile, "comment": comment}

    protocol = str(request.get("protocol", "tcp")).lower()
    if protocol not in ("tcp", "udp"):
        raise FirewallError("protocol must be tcp or udp.", 400)
    return {
        "action": action,
        "direction": direction,
        "protocol": protocol,
        "port": validate_port(request.get("port")),
        "source": source,
        "comment": comment,
    }


def build_rule_arguments(rule, dry_run=False):
    """Build only UFW's supported full-syntax argument sequence."""
    arguments = ["--dry-run"] if dry_run else []
    arguments.extend([rule["action"], rule["direction"]])
    if rule.get("profile"):
        if rule.get("source"):
            arguments.extend(["from", rule["source"]])
        arguments.extend(["to", "any", "app", rule["profile"]])
    else:
        arguments.extend(["proto", rule["protocol"]])
        if rule.get("source"):
            arguments.extend(["from", rule["source"]])
        arguments.extend(["to", "any", "port", rule["port"]])
    arguments.extend(["comment", rule["comment"]])
    return arguments


def preview_rule(request):
    """Return UFW's dry-run output without changing the active firewall."""
    rule = normalize_rule(request)
    return {"rule": rule, "applied": False, "output": run_ufw(build_rule_arguments(rule, True))}


def apply_rule(request):
    """Apply one reviewed rule, refusing to mutate an inactive UFW setup."""
    rule = normalize_rule(request)
    if not get_status()["active"]:
        raise FirewallError("UFW is inactive. Start it from the VPS console before applying dashboard rules.", 409)
    output = run_ufw(build_rule_arguments(rule))
    return {"rule": rule, "applied": True, "output": output}


def get_ssh_ports():
    """Find effective sshd ports; use the conventional port if sshd is absent."""
    try:
        result = subprocess.run(
            ["/usr/sbin/sshd", "-T"],
            capture_output=True,
            text=True,
            timeout=4,
            check=False,
        )
        if result.returncode == 0:
            ports = {int(match.group(1)) for match in re.finditer(r"^port\s+(\d+)\s*$", result.stdout, re.I | re.M)}
            if ports:
                return ports
    except (FileNotFoundError, PermissionError, subprocess.TimeoutExpired):
        pass
    return {22}


def rule_touches_ssh(rule):
    """Identify allow/limit rules that could be the only SSH access path."""
    if re.search(r"ssh", rule.get("target", ""), re.I) or re.search(r"ssh", rule.get("profile") or "", re.I):
        return True
    if not rule.get("port"):
        return False
    pieces = [int(piece) for piece in rule["port"].split(":")]
    first, last = pieces[0], pieces[-1]
    return any(first <= port <= last for port in get_ssh_ports()) and rule.get("protocol") in (None, "tcp")


def remove_rule(rule_id):
    """Refresh and verify a rule fingerprint before deleting its current row."""
    if not isinstance(rule_id, str) or not re.fullmatch(r"[a-f0-9]{24}", rule_id):
        raise FirewallError("A valid firewall rule ID is required.", 400)
    rules = parse_rules(run_ufw(["status", "numbered"]))
    rule = next((item for item in rules if item["id"] == rule_id), None)
    if not rule:
        raise FirewallError("That rule changed or no longer exists. Refresh the rules and try again.", 409)
    if rule["action"] in ("allow", "limit") and rule_touches_ssh(rule):
        raise FirewallError("This rule may be needed for SSH access. Remove it from the VPS console after confirming another SSH path is available.", 409)
    output = run_ufw(["--force", "delete", str(rule["ruleNumber"])])
    return {"removed": rule, "output": output}


def dispatch(request):
    """Dispatch a fixed helper operation; never accept raw process arguments."""
    if not isinstance(request, dict):
        raise FirewallError("A helper request object is required.", 400)
    operation = request.get("operation")
    if operation == "status":
        return get_status()
    if operation == "rules":
        return get_rules()
    if operation == "applications":
        return get_applications()
    if operation == "preview":
        return preview_rule(request.get("rule"))
    if operation == "apply":
        return apply_rule(request.get("rule"))
    if operation == "remove":
        return remove_rule(request.get("id"))
    raise FirewallError("Unsupported firewall helper operation.", 400)


def main():
    """Read one bounded JSON request and return one machine-readable result."""
    request_bytes = sys.stdin.buffer.read(16 * 1024 + 1)
    if len(request_bytes) > 16 * 1024:
        raise FirewallError("The firewall helper request is too large.", 413)
    try:
        request = json.loads(request_bytes.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise FirewallError("The firewall helper request must be valid JSON.", 400) from error
    return dispatch(request)


try:
    result = main()
    sys.stdout.write(json.dumps({"success": True, "data": result}, separators=(",", ":")))
except FirewallError as error:
    status_code = error.status_code
    response = {
        "success": False,
        "statusCode": status_code,
        "message": "UFW operation failed." if status_code >= 500 else str(error),
    }
    if error.details:
        response["details"] = error.details
    sys.stdout.write(json.dumps(response, separators=(",", ":")))
    if status_code >= 500:
        sys.stderr.write(f"{error}\n")
except Exception as error:  # noqa: BLE001 - keep unexpected details server-side only.
    sys.stderr.write(f"Unexpected UFW helper error: {error}\n")
    sys.stdout.write(json.dumps({
        "success": False,
        "statusCode": 500,
        "message": "UFW operation failed.",
    }, separators=(",", ":")))
