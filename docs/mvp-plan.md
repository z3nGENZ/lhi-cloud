# Linux Hardware Intelligence → Hosted Monitoring SaaS: MVP Plan (Agent + API)

## Hinglish summary (pehle ye padho)

Buddy, sach ye hai: tumhara LHI engine abhi **inventory snapshot** hai — ek baar chalao, machine me kya-kya hardware hai bata deta hai. SaaS ke liye chahiye **time-series metrics** — har 30 second me CPU kitna busy, disk kitna bhara, temperature kitna. Ye dono alag cheezein hain, aur yahi is plan ka sabse bada kaam hai.

Achhi khabar: engine chhota aur saaf hai (sirf ~1,065 lines C, binary sirf 45 KB), JSON output pehle se hai, hardware change detection pehle se hai. Matlab agent ka aadha kaam ho chuka hai. Bacha hua kaam: (1) metrics collectors jodo (CPU usage, load, disk usage, network speed), (2) agent ko daemon banao jo cloud ko data bheje, (3) API + database, (4) dashboard ko asal data se jodo.

Paisa pehle din se nahi aayega. Pehle 3 machines free wala plan chalega, agent dusro ki machine par bina dikkat chalna chahiye — yahi asal test hai. Netdata/Grafana se feature-ladai mat lado; tumhara angle hai **physical machine ki sehat** (disk marne wali hai, RAM badli gayi) chhote server/homelab walo ke liye.

Total realistic time: school ke saath part-time kaam karke **6–10 hafte** public beta tak. Neeche phase-wise plan hai.

---

## 1. Current state of the engine (inspected on rex, 2026-12-11)

Project: `rex:~/muse-home/z3n/linux-hardware-intelligence` (github.com/z3nGENZ/linux-hardware-intelligence), MIT, 3 commits, ~1.7 MB repo.

### What exists and is reusable

| Piece | State | Reuse for SaaS |
|---|---|---|
| Language/build | C11, CMake ≥3.16, `-Wall -Wextra`, optional libpci with pure-sysfs fallback | Agent stays C — this is the differentiator (tiny, no runtime) |
| Size | ~1,065 LOC total (`src/`), binary `build/lhi` = **45 KB**, static core lib 51 KB | Excellent. Agent target <500 KB easily met |
| Architecture | Collectors → unified model (`src/model.h`, fixed-size structs, no malloc storms) → JSON serializer / dashboard / change detection | Perfect seam: agent = same collectors + new "metrics" collectors + HTTP push instead of print |
| Collectors | system, cpu, memory, gpu, storage, network, thermal, devices (PCI/USB) via `/proc`, `/sys`, libpci | Inventory half of agent is done |
| JSON output | `lhi json` — clean, structured (see `examples/sample_report.json`) | Payload schema can extend this format |
| Hardware change detection | `lhi baseline` / `lhi changes`, baseline in `~/.lhi-baseline`, diff unit-tested (`tests/test_diff.c`) | Directly becomes the "hardware change events" feature — move diff server-side |
| Web dashboard | Python-stdlib server (`web/server.py`, 362 lines), `127.0.0.1:8081`, Basic Auth, SSE every 5 s, systemd user unit `lhi-web.service` | Proof the JSON drives a UI; SaaS dashboard is a rewrite, but UX ideas carry over |
| Tests/CI | CTest unit tests (procfs parsing, diff), GitHub workflows folder | Extend, don't restart |

What it collects today (from `src/model.h`): hostname/kernel/distro/arch/uptime; CPU model/vendor/cores/max+current MHz; RAM/swap totals; GPU name/vendor/driver (DRM/sysfs + PCI IDs); disk name/model/type/size + SMART status string; netif name/MAC/state/driver/speed/wireless; thermal zones (°C); full PCI + USB inventory.

### What is missing (the real MVP work)

1. **No time-series metrics at all.** No CPU usage % (no `/proc/stat` sampling), no load average, no per-core usage, no disk *usage* (no `statvfs`), no network throughput counters (no `/proc/net/dev` rx/tx bytes), no GPU utilization/VRAM, no process stats. The engine answers "what hardware is in this machine", not "how is it behaving right now". Monitoring SaaS lives on the second question.
2. **SMART is shallow.** `src/collectors/storage.c` shells out via `popen("smartctl -H /dev/%s")` and stores only PASSED/FAILED/unknown. On rex itself the NVMe reports `"smart": "unknown"`. No attributes (reallocated sectors, wear level, power-on hours, temperature from drive), which is exactly the "disk is dying" intelligence that differentiates the product. Also `popen` + device name interpolation must go before shipping an agent to strangers.
3. **Thermal is thin.** Only `thermal_zone*` (acpitz). No hwmon sensors (CPU package, NVMe, GPU), no fan RPM.
4. **No daemon, no networking, no config, no identity.** CLI is one-shot + terminal dashboard. No HTTP client, no TLS, no token, no buffering, no systemd unit for the agent itself.
5. **No history anywhere.** Dashboard SSE re-runs the snapshot every 5 s; nothing is stored.

Honest sizing: inventory ≈ done. Metrics + agent + API + dashboard ≈ 85% of the SaaS work. Plan below is built around that.

---

## 2. Agent design (`lhi-agent`)

### Shape

One static-ish C binary, same repo, new target next to `lhi`:

```
lhi-agent run            # daemon (systemd)
lhi-agent enroll --token <enroll-token>   # one-time registration
lhi-agent status         # local health: last push, buffer size, config
lhi-agent once --json    # debug: print payload, don't send
```

Reuse `lhi_core` collectors as-is for inventory; add a `metrics` collector group. Keep the unified-model pattern: extend `model.h` with a `lhi_metrics` struct rather than bolting on globals.

### New metrics collectors (Phase 1 core work)

| Metric | Source | Notes |
|---|---|---|
| CPU usage % total + per-core, iowait, steal | `/proc/stat` delta between samples | Needs previous sample state in daemon |
| Load average 1/5/15 | `/proc/loadavg` | Trivial |
| RAM/swap used % | existing memory collector + arithmetic | Already have raw numbers |
| Disk usage per mount (used/total, inode %) | `statvfs()` on real mounts from `/proc/mounts` (filter tmpfs/overlay/snap) | New |
| Disk IO rate (read/write B/s, IOPS) | `/proc/diskstats` delta | New, cheap |
| Network throughput per iface (rx/tx B/s, errors, drops) | `/proc/net/dev` delta | New |
| Temperatures (CPU pkg, NVMe, GPU, board) + fan RPM | `/sys/class/hwmon/*` | Replace thermal_zone-only |
| GPU util % / VRAM / temp | AMD: sysfs `gpu_busy_percent`, `mem_info_vram_*`; NVIDIA: NVML if present, else skip gracefully | Best-effort, never hard-fail |
| SMART attributes | `smartctl -j -A -H` JSON parse (no `popen` string building — `fork/exec` with argv, fixed device path validation), every 15 min not every push | Wear %, reallocated, pending, power-on hours, drive temp, NVMe `percentage_used`, `media_errors` |
| Uptime, boot time, agent version | existing + compile-time version | For "machine rebooted" events |

### Identity & enrollment

- User creates account → dashboard shows **enroll token** (single-use, 1 h expiry, like SRC BEAST license keys) + install one-liner.
- `lhi-agent enroll` POSTs token + hostname + inventory snapshot → API returns permanent `machine_id` (UUID) + **machine token** (256-bit random, shown once). Agent stores in `/etc/lhi-agent/config.toml` (mode 0600, owned by `lhi` user).
- Server stores only SHA-256 hash of machine token. Token rotation endpoint from dashboard ("reset token" → re-enroll).
- Machine identity is the token, not MAC/hostname (those change; also privacy).

### Payload schema

Two payload types, versioned (`"v": 1`), gzip-compressed, JSON. Metrics every 30 s (configurable 10–300 s), inventory on enroll + every 6 h + on change, SMART every 15 min attached to a metrics push.

```json
{
  "v": 1,
  "type": "metrics",
  "machine_id": "9f2c…",
  "ts": 1765411200,
  "agent_version": "0.2.0",
  "cpu": { "usage_pct": 23.4, "per_core_pct": [31.0, 12.5], "iowait_pct": 0.8, "load": [1.2, 0.9, 0.7], "freq_mhz": 3400 },
  "memory": { "total_kb": 15623668, "available_kb": 10194156, "swap_used_pct": 0.0 },
  "disks": [
    { "name": "nvme0n1", "mount": "/", "used_pct": 41.2, "read_bps": 120000, "write_bps": 45000,
      "smart": { "health": "PASSED", "wear_pct": 7, "temp_c": 38, "power_on_hours": 5210, "media_errors": 0 } }
  ],
  "network": [ { "name": "enp2s0", "rx_bps": 820000, "tx_bps": 210000, "errors": 0 } ],
  "thermals": [ { "name": "cpu_package", "celsius": 54.0 }, { "name": "nvme0", "celsius": 38.0 } ],
  "gpus": [ { "name": "GA107M [GeForce RTX 3050 Mobile]", "util_pct": 12, "vram_used_mb": 640, "temp_c": 47 } ],
  "uptime_seconds": 342000
}
```

Inventory payload = today's `lhi json` output wrapped in the same envelope (`"type": "inventory"`). Server diffs consecutive inventories → hardware change events (reuse diff logic concept from `test_diff.c`, reimplement server-side in the API language).

### Offline buffering & reliability

- Ring buffer on disk: append payloads to `/var/lib/lhi-agent/buffer/` (one file per payload or SQLite — SQLite is already in Keshav's stack and single-file; but adds dependency to C binary. Simpler: capped directory of JSON files, max 10 MB ≈ 5–6 h of metrics at 30 s). On reconnect, flush oldest-first with original timestamps; server accepts backfill up to 24 h old.
- Exponential backoff with jitter on push failure (5 s → 5 min cap). Never crash on network error; never block collection on push (separate thread or non-blocking queue — single-threaded event loop with timers is fine and simpler to reason about).
- Watchdog-friendly: `sd_notify` optional; systemd `Restart=on-failure` mandatory.
- Clock skew: send agent `ts` + server records receive time; if skew > 5 min, trust server time and flag in dashboard.

### Resource budget (hard targets, test on rex + a weak machine)

| Resource | Target | Why |
|---|---|---|
| Binary size | < 500 KB stripped (today 45 KB; TLS is the growth) | "Small agent" is the pitch |
| RAM (RSS) | < 15 MB | Netdata is ~100 MB+; win here |
| CPU | < 0.5% average on 1 core at 30 s interval | Must be invisible |
| Disk writes | Buffer only when offline; logs capped (journald) | SSD wear, SD-card machines |
| Network | ~1–3 KB gzipped per push → < 10 MB/day/machine | Metered connections, homelab |

TLS choice: linking OpenSSL adds size/dependency pain across distros. Options: (a) libcurl (present on most systems, handles TLS+HTTP, dynamic link), (b) mbedTLS vendored. **Recommendation: libcurl** for MVP — battle-tested, distro-packaged, and install script can depend on it. Static musl build later if "single file, zero deps" becomes a selling point.

### Install & updates

```bash
curl -fsSL https://lhi.example/install.sh | sudo sh -s -- --token <enroll-token>
```

Script: detect arch (x86_64/aarch64 — Keshav's Android/ARM experience helps), download signed release tarball from GitHub Releases, verify SHA-256 (publish checksums; sign with minisign later), create `lhi` system user, install binary to `/usr/local/bin/lhi-agent`, config to `/etc/lhi-agent/`, systemd unit, enroll, start, print status. Also support manual tarball install for the paranoid (document every step the script does — trust is the product for an agent running as root-ish).

systemd unit essentials: `User=lhi`, `Restart=on-failure`, `ProtectSystem=strict`, `ProtectHome=yes`, `PrivateTmp=yes`, `NoNewPrivileges=yes`, `ReadWritePaths=/var/lib/lhi-agent`, `CapabilityBoundingSet=` (empty by default; see SMART below).

Updates: agent checks `GET /v1/agent/latest` daily; **notify-only in MVP** (dashboard shows "update available"), no self-update until signing + rollback exist. Self-updating root daemons done badly = security incident. Phase 4+.

### Security & least privilege

- Agent runs as dedicated `lhi` user, **not root**. Almost everything in `/proc` + `/sys` is world-readable.
- SMART is the exception: `smartctl` needs device access. Options in order of preference: (1) udev rule granting `lhi` group read on disk devices + `CAP_SYS_RAWIO` ambient capability in unit — test carefully; (2) tiny setuid helper that only runs `smartctl -j` on validated `/dev/(sd|nvme|hd)*` paths; (3) document "run as root if you want SMART" as fallback. MVP: try (1), ship (3) documented, never silently require root.
- Outbound-only connections (agent → API over HTTPS 443). No listening ports. This is a headline feature vs agents that open ports.
- Token in config 0600; never logged; API keys hashed server-side; TLS 1.2+ with system CA store.
- Payload contains hostname, MACs, serial-ish inventory — say so plainly in privacy policy, allow disabling inventory/MAC reporting in config (`report_inventory = false` still allows metrics).

---

## 3. API design

### Endpoints (REST, JSON, `/v1`)

Agent-facing (machine token auth: `Authorization: Bearer <machine-token>`):

| Endpoint | Purpose |
|---|---|
| `POST /v1/enroll` | enroll token + inventory → `machine_id` + machine token |
| `POST /v1/metrics` | ingest metrics payload (single or batch array for backfill) |
| `POST /v1/inventory` | full inventory; server diffs → change events |
| `POST /v1/heartbeat` | lightweight liveness (only needed if metrics interval > 2 min; otherwise metrics = heartbeat) |
| `GET /v1/agent/latest?arch=x86_64` | latest version + download URL + checksum |

Dashboard-facing (user session auth):

| Endpoint | Purpose |
|---|---|
| `GET /v1/machines` / `GET /v1/machines/:id` | list + detail + health score |
| `GET /v1/machines/:id/metrics?from&to&resolution` | historical series (downsampled server-side) |
| `GET /v1/machines/:id/events` | hardware changes, reboots, alert history |
| `CRUD /v1/alerts/rules`, `GET /v1/alerts/history` | threshold rules, email/webhook targets |
| `POST /v1/enroll-tokens`, `DELETE /v1/machines/:id`, `POST /v1/machines/:id/reset-token` | management |
| `GET /v1/account/usage` | machines used vs plan limit |

Auth model, reusing SRC BEAST patterns: user accounts (email + password hashed with argon2/bcrypt, or magic-link to skip password storage), API keys for programmatic access (`lhi_live_…` prefix, hashed at rest, scoped), machine tokens separate from user keys. Rate limits: per-machine ingest (e.g. 10 req/min sustained, burst for backfill), per-IP enroll attempts, payload size cap 256 KB. Validation: strict schema, reject unknown major version, clamp timestamps.

### Hosting: Vercel serverless vs rex/VPS

| | Vercel (current MuftWeb setup) | Small VPS / rex |
|---|---|---|
| Cost | Free tier to start | rex free but home connection; VPS ~₹400–800/mo |
| Ingest load | 30 s push × N machines = 2 req/min/machine; 100 machines = 200 req/min — fine for serverless | Fine |
| Long-lived connections | Not needed (push model, no websockets required; dashboard polls) | — |
| Cron/downsampling/alerts | Vercel Cron (limited on free) | Full control |
| Risk | Function timeouts, cold starts on ingest path, vendor lock | rex uptime/power/internet = product down; **never host paying users on rex** |
| Verdict | **Start on Vercel** (already connected, zero ops, Keshav knows it from SRC BEAST + MuftWeb). Move ingest to a small VPS only when free-tier limits or cron needs bite. rex = dev/test machine #1, never production. | |

### Database

- **MongoDB Atlas** (Keshav already has a login; free M0 512 MB): metrics as time-series collections (native time-series support), flexible schema suits evolving payload. 512 MB fills fast: 1 machine at 30 s ≈ 2,880 docs/day; even at ~500 B/doc ≈ 1.4 MB/day/machine → free tier ≈ 10 machines × 30 days raw. Retention/downsampling (below) is mandatory, not optional.
- **Postgres (+Timescale later)**: better for accounts/billing/relational data, aggregates in SQL. Neon/Supabase free tiers exist (SRC BEAST already uses Neon Postgres + Upstash Redis — reuse that knowledge).
- **Recommendation**: Postgres (Neon free) for accounts/machines/alerts/billing + metrics in Postgres tables with downsampling jobs for MVP; one database, one backup story, SQL aggregates for charts. Revisit Timescale/ClickHouse only past ~500 machines. If MongoDB Atlas connection string is what Keshav can actually provide first, Mongo time-series is acceptable — but pick one and don't split.
- **Retention/downsampling**: raw 30 s data 48 h → 5 min averages 30 days → 1 h averages 13 months. Downsample via scheduled job (Vercel Cron hitting an internal endpoint, or DB-side). Free plan: 7 days history; paid: 13 months. This is both cost control and a pricing lever.

---

## 4. Dashboard

- **Auth**: email magic-link or email+password; session cookie httpOnly. No social login in MVP (less surface).
- **Machine list**: name, OS/arch, agent version, last seen, health score, sparkline CPU/RAM/temp, alert badge. Sort by health worst-first (that's the point of the product).
- **Health score formula** (transparent, shown in UI tooltip — trust feature):
  start 100; deductions: SMART FAILED −60, SMART wear >90% −25, any temp >85 °C −20 (70–85 °C −8), disk used >90% −20 (80–90% −8), RAM available <5% −15, CPU sustained >90% (15 min avg) −10, machine offline >10 min → score frozen + "offline" state (not 0), hardware changed in last 24 h −5 (informational). Clamp 0–100. Bands: ≥90 healthy, 70–89 watch, <70 critical.
- **Machine detail**: charts (CPU, RAM, disk usage+IO, network, temps, GPU) with range picker (1 h/24 h/7 d/30 d), inventory tab (full hardware list from last inventory), SMART tab per disk, events timeline (changes, reboots, alerts), alert rules for this machine.
- **Alerts engine**: rules = metric + threshold + duration ("temp > 85 °C for 5 min", "disk > 90%", "machine offline > 10 min", "SMART status changed", "hardware changed"). Evaluated on ingest (threshold/duration via recent window) + cron sweep for offline detection. Channels: email (Resend/SES free tier) + webhooks (POST JSON, signed with HMAC secret, retry 3× backoff). Alert deduplication/cooldown (don't email every 30 s — fire once, remind after 6 h, send resolved notice).
- **Billing tiers**: Free = 3 machines, 7-day history, email alerts, 60 s min interval. Pro = per-machine/month (price test ₹99–149/machine/mo India, $3–5 global), 13-month history, webhooks, 10 s interval, hardware change alerts. Team later (multi-user, roles).
- **Payments from India, no credit card**: Keshav has no credit card (Oracle signup failed on this) — that affects *paying for* services, and receiving money needs care too. Options: Razorpay (UPI/cards, needs KYC/bank account; as a minor/Class 12 student, account may need a parent/guardian — check before building billing), Lemon Squeezy / Paddle as merchant-of-record for global cards (they handle tax, payout to Indian bank; also age/KYC rules apply). **Do not build billing until 10+ users ask to pay** — manual UPI + manual plan upgrade is fine for first paying users, and avoids KYC/tax complexity while validating. Free tier must run entirely on free tiers (Vercel + Neon/Atlas + Resend) so the product costs ~₹0 until revenue exists.

---

## 5. Phased roadmap

Effort assumes part-time (school first): ~6–10 focused hours/week. Calendar time will stretch around exams — that's fine, phases are sized to pause cleanly.

### Phase 0 — Prototype (done)
Landing page + dashboard prototype with demo data. **Done when:** page live, 5+ people from homelab/Linux communities have seen it and at least 2 say "I'd install this". (Validation gate — if nobody cares, stop here cheaply.)

### Phase 1 — Agent MVP on rex + test machines (2–3 weeks)
Tasks:
1. Metrics collectors: `/proc/stat` CPU, loadavg, `statvfs` disk usage, `/proc/diskstats`, `/proc/net/dev`, hwmon thermals. Unit tests with fixture `/proc` files.
2. SMART attributes via `smartctl -j` with fork/exec (kill `popen`), parse wear/temp/hours/errors; graceful "unavailable".
3. `lhi-agent` binary: config file, enroll stub (hardcoded endpoint), daemon loop, libcurl HTTPS push, disk buffer + backoff, `once --json` debug mode.
4. Install script + systemd unit + `lhi` user + udev/capability test for SMART as non-root.
5. Run on rex + 1–2 other machines (old laptop, a friend's server, a cheap/free VM) for 7 days straight.
**Done when:** agent runs 7 days unattended on 3 machines, RSS <15 MB, CPU <0.5%, survives network outage + reboot, payloads landing in a test endpoint, zero crashes in journal.

### Phase 2 — Hosted API + real dashboard (2–3 weeks)
Tasks:
1. DB schema (users, machines, tokens, metrics raw+rollups, inventory snapshots, events, alert rules/history).
2. API endpoints above on Vercel; enroll flow end-to-end from dashboard one-liner.
3. Dashboard: auth, machine list + health score, detail charts from real data, inventory + events views.
4. Downsampling job + retention enforcement; free-plan limit (3 machines) enforced at enroll.
5. Landing page waitlist → real signup; privacy policy + terms (plain language, what data agent sends).
**Done when:** a stranger can sign up, run one command, and see their machine's live graphs within 2 minutes, without Keshav's help. Test with 3–5 beta users from Phase 0.

### Phase 3 — Alerts (1–2 weeks)
Tasks: rule engine on ingest + offline sweep, email via Resend, signed webhooks with retries, cooldown/resolved notices, alert history UI, default rules pre-created per machine (offline, disk 90%, temp 85 °C, SMART fail).
**Done when:** pulling rex's network cable / filling a disk / heating CPU produces exactly one correct alert per channel, and a resolved notice after.

### Phase 4 — Billing + public beta (2–4 weeks, only if users pull)
Tasks: payment provider decision after KYC check (Razorpay vs Lemon Squeezy vs manual UPI), plan upgrade/downgrade, usage metering, agent update notifications, signed releases (minisign) + checksums, docs site (install, config reference, privacy, FAQ), status page, support email + response-time expectations set honestly ("student project, best-effort").
**Done when:** first user pays without manual intervention (or manual UPI flow documented), public announcement post (r/selfhosted, r/homelab, Hacker News Show HN) with install stats tracked.

---

## 6. Risks (honest list)

1. **Netdata/Grafana gravity.** Both free, mature, huge feature sets. LHI wins only on: tiny agent, hardware-health focus, dead-simple setup, homelab/small-fleet pricing. If it becomes "worse Netdata", it dies. Every feature decision: does this serve physical-machine health for small fleets?
2. **Agent reliability on strangers' machines.** Distro variance (Debian/Ubuntu/Arch/Fedora/RHEL), ARM vs x86, containers/VMs where `/sys` lies, smartctl absent, hwmon naming chaos. Mitigation: graceful degradation everywhere (missing sensor = absent field, never crash), CI matrix builds, beta on diverse machines before public launch.
3. **SMART permissions.** The #1 support ticket will be "SMART shows unknown" (it already does on rex). Solve non-root access in Phase 1 or the differentiator is hollow.
4. **Support burden vs Class 12.** Exams + boards (2027 graduation) vs users whose alerts didn't fire at 2 AM. Mitigation: free tier = community/best-effort support stated upfront, good docs/FAQ, status page, no SLA promises until revenue justifies it. School wins ties, always.
5. **Costs creeping before revenue.** Free tiers: Vercel, Neon/Atlas, Resend, GitHub Releases for binaries. Domain ~₹800–1,200/yr is the only unavoidable spend. Set billing alerts on every account; ingest rate limits protect against abuse-driven bills.
6. **Security/trust.** A root-adjacent agent from a student project must over-communicate: open-source agent (already MIT), signed releases, outbound-only, documented payload, privacy policy. One incident (leaked tokens, RCE via update) ends the product.
7. **Data growth.** Metrics firehose vs free DB — retention/downsampling from day one (Section 3), or the first 50 users bankrupt the free tier.

---

## 7. Exact next 5 actions

1. **Keshav:** Show the Phase 0 landing/dashboard to 5 people (r/homelab, r/selfhosted, Linux Discord/Telegram groups) and ask one question: "Would you install this agent on your server? Why/why not?" Record answers. No code until this is done.
2. **zen + Keshav:** On rex, add metrics collectors to LHI (`/proc/stat` CPU %, loadavg, `statvfs`, `/proc/net/dev`, hwmon) with fixture-based unit tests; extend `model.h` + JSON. Verify `lhi json` shows live usage numbers.
3. **zen:** Fix SMART: replace `popen` with fork/exec `smartctl -j`, parse attributes, and test non-root access on rex (udev rule / capability) until rex's NVMe reports real wear/temp instead of `"unknown"`.
4. **Keshav:** Decide database (Neon Postgres recommended; or provide MongoDB Atlas connection string via secure card — not chat) and confirm domain name for the product; zen sets up Vercel project + DB schema skeleton with enroll/metrics endpoints returning stub responses.
5. **zen + Keshav:** Build `lhi-agent` daemon (config, enroll, 30 s push, disk buffer, systemd unit, install script) and run it on rex against the stub API for 7 days; measure RSS/CPU and fix what breaks before any dashboard work.
