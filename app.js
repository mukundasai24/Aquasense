(() => {
  "use strict";

  const STORAGE_KEY = "aquasense_swms_prefs_v1";

  const state = {
    connectionMode: "idle", // "idle" | "live" | "demo"
    targetIp: "",
    pollTimerId: null,
    demoTickId: null,
    pollIntervalMs: 2000,
    tankCapacityLiters: 1000,
    minThreshold: 20,
    maxThreshold: 90,
    statusPath: "/api/status",
    motorPath: "/api/motor",
    telemetry: {
      tankLevel: 64,
      sumpLevel: 78,
      motor: false,
      mode: "AUTO",
      flowRate: 0.0,
      distanceCm: 43.2,
      rssi: -58,
      pumpSecondsToday: 0,
    },
    history: [52, 54, 57, 60, 62, 64, 63, 64],
  };

  // DOM Elements
  const el = {
    connectionPill: document.getElementById("connectionPill"),
    connectionPillText: document.getElementById("connectionPillText"),
    headerDemoBtn: document.getElementById("headerDemoBtn"),
    connectForm: document.getElementById("connectForm"),
    espIpInput: document.getElementById("espIpInput"),
    connectBtn: document.getElementById("connectBtn"),
    disconnectBtn: document.getElementById("disconnectBtn"),
    pollIntervalSelect: document.getElementById("pollIntervalSelect"),
    tankCapacitySelect: document.getElementById("tankCapacitySelect"),
    toggleEndpointSettings: document.getElementById("toggleEndpointSettings"),
    endpointDrawer: document.getElementById("endpointDrawer"),
    statusEndpointInput: document.getElementById("statusEndpointInput"),
    motorEndpointInput: document.getElementById("motorEndpointInput"),
    connectionFeedback: document.getElementById("connectionFeedback"),
    startDemoBtn: document.getElementById("startDemoBtn"),

    consoleSubtitle: document.getElementById("consoleSubtitle"),
    activeTargetText: document.getElementById("activeTargetText"),
    lastSyncText: document.getElementById("lastSyncText"),

    kpiWaterLevel: document.getElementById("kpiWaterLevel"),
    kpiWaterBadge: document.getElementById("kpiWaterBadge"),
    kpiWaterLiters: document.getElementById("kpiWaterLiters"),
    kpiMotorState: document.getElementById("kpiMotorState"),
    kpiModeBadge: document.getElementById("kpiModeBadge"),
    kpiFlowRate: document.getElementById("kpiFlowRate"),
    kpiSumpLevel: document.getElementById("kpiSumpLevel"),
    kpiSumpBadge: document.getElementById("kpiSumpBadge"),
    kpiSumpStatus: document.getElementById("kpiSumpStatus"),
    kpiRssi: document.getElementById("kpiRssi"),
    kpiSensorStatus: document.getElementById("kpiSensorStatus"),
    kpiDistance: document.getElementById("kpiDistance"),

    tankAlertTag: document.getElementById("tankAlertTag"),
    tankWaterFill: document.getElementById("tankWaterFill"),
    tankPercentDisplay: document.getElementById("tankPercentDisplay"),
    tankVolumeDisplay: document.getElementById("tankVolumeDisplay"),
    thresholdMinLine: document.getElementById("thresholdMinLine"),
    thresholdMaxLine: document.getElementById("thresholdMaxLine"),
    sumpPercentDisplay: document.getElementById("sumpPercentDisplay"),
    sumpProgressBar: document.getElementById("sumpProgressBar"),
    minThresholdRange: document.getElementById("minThresholdRange"),
    maxThresholdRange: document.getElementById("maxThresholdRange"),
    minThresholdVal: document.getElementById("minThresholdVal"),
    maxThresholdVal: document.getElementById("maxThresholdVal"),

    modeAutoBtn: document.getElementById("modeAutoBtn"),
    modeManualBtn: document.getElementById("modeManualBtn"),
    motorRotorRing: document.getElementById("motorRotorRing"),
    motorBigStatus: document.getElementById("motorBigStatus"),
    motorSubStatus: document.getElementById("motorSubStatus"),
    motorOnBtn: document.getElementById("motorOnBtn"),
    motorOffBtn: document.getElementById("motorOffBtn"),
    motorFlowStat: document.getElementById("motorFlowStat"),
    motorAmpsStat: document.getElementById("motorAmpsStat"),
    motorUptimeStat: document.getElementById("motorUptimeStat"),
    dryRunStat: document.getElementById("dryRunStat"),

    sampleCountBadge: document.getElementById("sampleCountBadge"),
    chartAreaPath: document.getElementById("chartAreaPath"),
    chartLinePath: document.getElementById("chartLinePath"),
    activityLogList: document.getElementById("activityLogList"),
    clearLogBtn: document.getElementById("clearLogBtn"),
    copySketchBtn: document.getElementById("copySketchBtn"),
    esp32SketchCode: document.getElementById("esp32SketchCode"),
  };

  function clamp(num, min, max) {
    return Math.min(max, Math.max(min, num));
  }

  function formatTime(date = new Date()) {
    return date.toLocaleTimeString([], {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }

  function formatDuration(totalSeconds) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = Math.floor(totalSeconds % 60);
    return `${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  }

  function addLog(message) {
    const li = document.createElement("li");
    const timeSpan = document.createElement("span");
    timeSpan.className = "log-time";
    timeSpan.textContent = formatTime();

    const msgSpan = document.createElement("span");
    msgSpan.className = "log-msg";
    msgSpan.textContent = message;

    li.appendChild(timeSpan);
    li.appendChild(msgSpan);
    el.activityLogList.prepend(li);

    while (el.activityLogList.children.length > 40) {
      el.activityLogList.removeChild(el.activityLogList.lastElementChild);
    }
  }

  function showFeedback(message, type = "info") {
    el.connectionFeedback.textContent = message;
    el.connectionFeedback.className = `feedback-banner is-${type}`;
  }

  function hideFeedback() {
    el.connectionFeedback.className = "feedback-banner hidden";
    el.connectionFeedback.textContent = "";
  }

  function normalizeTarget(raw) {
    let cleaned = raw.trim();
    cleaned = cleaned.replace(/^https?:\/\//i, "");
    cleaned = cleaned.replace(/\/+$/, "");
    return cleaned;
  }

  function isValidHost(host) {
    if (!host) return false;
    // Accept IPv4 with optional port, or mDNS/hostname with optional port
    const ipv4Port = /^(\d{1,3}\.){3}\d{1,3}(:\d{1,5})?$/;
    const hostnamePort = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;
    if (ipv4Port.test(host)) {
      const ipOnly = host.split(":")[0];
      return ipOnly.split(".").every((oct) => Number(oct) >= 0 && Number(oct) <= 255);
    }
    return hostnamePort.test(host) && !host.includes(" ");
  }

  function normalizePath(path, fallback) {
    const p = (path || "").trim();
    if (!p) return fallback;
    return p.startsWith("/") ? p : `/${p}`;
  }

  function savePreferences() {
    try {
      const prefs = {
        ip: el.espIpInput.value.trim(),
        pollIntervalMs: state.pollIntervalMs,
        tankCapacityLiters: state.tankCapacityLiters,
        statusPath: state.statusPath,
        motorPath: state.motorPath,
        minThreshold: state.minThreshold,
        maxThreshold: state.maxThreshold,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch (_) {
      // Ignore storage errors in restricted environments
    }
  }

  function loadPreferences() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const prefs = JSON.parse(raw);
      if (prefs.ip) el.espIpInput.value = prefs.ip;
      if (prefs.pollIntervalMs) {
        state.pollIntervalMs = Number(prefs.pollIntervalMs);
        el.pollIntervalSelect.value = String(state.pollIntervalMs);
      }
      if (prefs.tankCapacityLiters) {
        state.tankCapacityLiters = Number(prefs.tankCapacityLiters);
        el.tankCapacitySelect.value = String(state.tankCapacityLiters);
      }
      if (prefs.statusPath) {
        state.statusPath = prefs.statusPath;
        el.statusEndpointInput.value = prefs.statusPath;
      }
      if (prefs.motorPath) {
        state.motorPath = prefs.motorPath;
        el.motorEndpointInput.value = prefs.motorPath;
      }
      if (typeof prefs.minThreshold === "number") {
        state.minThreshold = prefs.minThreshold;
        el.minThresholdRange.value = String(prefs.minThreshold);
      }
      if (typeof prefs.maxThreshold === "number") {
        state.maxThreshold = prefs.maxThreshold;
        el.maxThresholdRange.value = String(prefs.maxThreshold);
      }
    } catch (_) {
      // Ignore parse errors
    }
  }

  function setConnectionStatusUI(mode, label, targetText) {
    el.connectionPill.className = "status-pill";
    if (mode === "live") {
      el.connectionPill.classList.add("status-live");
      el.connectBtn.classList.add("hidden");
      el.disconnectBtn.classList.remove("hidden");
      el.headerDemoBtn.textContent = "Run Demo";
    } else if (mode === "demo") {
      el.connectionPill.classList.add("status-demo");
      el.connectBtn.classList.remove("hidden");
      el.disconnectBtn.classList.remove("hidden");
      el.headerDemoBtn.textContent = "Stop Demo";
    } else if (mode === "error") {
      el.connectionPill.classList.add("status-error");
      el.connectBtn.classList.remove("hidden");
      el.disconnectBtn.classList.add("hidden");
      el.headerDemoBtn.textContent = "Run Demo";
    } else {
      el.connectionPill.classList.add("status-idle");
      el.connectBtn.classList.remove("hidden");
      el.disconnectBtn.classList.add("hidden");
      el.headerDemoBtn.textContent = "Run Demo";
    }
    el.connectionPillText.textContent = label;
    el.activeTargetText.textContent = targetText;
  }

  function updateThresholdsUI() {
    el.minThresholdVal.textContent = `${state.minThreshold}%`;
    el.maxThresholdVal.textContent = `${state.maxThreshold}%`;
    el.thresholdMinLine.style.bottom = `${state.minThreshold}%`;
    el.thresholdMinLine.querySelector("span").textContent = `Min ${state.minThreshold}%`;
    el.thresholdMaxLine.style.bottom = `${state.maxThreshold}%`;
    el.thresholdMaxLine.querySelector("span").textContent = `Max ${state.maxThreshold}%`;
  }

  function renderChart() {
    const pts = state.history;
    el.sampleCountBadge.textContent = `${pts.length} samples`;
    if (pts.length < 2) return;

    const width = 600;
    const height = 180;
    const padTop = 12;
    const padBottom = 12;
    const usableHeight = height - padTop - padBottom;

    const coords = pts.map((val, idx) => {
      const x = (idx / (pts.length - 1)) * width;
      const y = padTop + ((100 - clamp(val, 0, 100)) / 100) * usableHeight;
      return { x, y };
    });

    const lineD = coords
      .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ");

    const areaD = `${lineD} L${width},${height} L0,${height} Z`;

    el.chartLinePath.setAttribute("d", lineD);
    el.chartAreaPath.setAttribute("d", areaD);
  }

  function renderTelemetry() {
    const t = state.telemetry;
    const tankPct = Math.round(clamp(t.tankLevel, 0, 100));
    const sumpPct = Math.round(clamp(t.sumpLevel, 0, 100));
    const liters = Math.round((tankPct / 100) * state.tankCapacityLiters);

    // KPI Cards
    el.kpiWaterLevel.textContent = `${tankPct}%`;
    el.kpiWaterLiters.textContent = `${liters} / ${state.tankCapacityLiters} Liters`;

    if (tankPct <= 15) {
      el.kpiWaterBadge.textContent = "Critical Low";
      el.kpiWaterBadge.className = "badge badge-danger";
      el.tankAlertTag.textContent = "Critically Low";
      el.tankAlertTag.className = "badge badge-danger";
      el.tankWaterFill.className = "tank-water-fill is-critical";
    } else if (tankPct <= state.minThreshold) {
      el.kpiWaterBadge.textContent = "Low Level";
      el.kpiWaterBadge.className = "badge badge-warning";
      el.tankAlertTag.textContent = "Refill Needed";
      el.tankAlertTag.className = "badge badge-warning";
      el.tankWaterFill.className = "tank-water-fill is-low";
    } else if (tankPct >= state.maxThreshold) {
      el.kpiWaterBadge.textContent = "Tank Full";
      el.kpiWaterBadge.className = "badge badge-success";
      el.tankAlertTag.textContent = "Full / Cutoff";
      el.tankAlertTag.className = "badge badge-success";
      el.tankWaterFill.className = "tank-water-fill";
    } else {
      el.kpiWaterBadge.textContent = "Normal";
      el.kpiWaterBadge.className = "badge badge-info";
      el.tankAlertTag.textContent = "Optimal Range";
      el.tankAlertTag.className = "badge badge-info";
      el.tankWaterFill.className = "tank-water-fill";
    }

    // Tank Visualizer
    el.tankWaterFill.style.height = `${tankPct}%`;
    el.tankPercentDisplay.textContent = `${tankPct}%`;
    el.tankVolumeDisplay.textContent = `${liters} L`;

    // Sump Tank
    el.kpiSumpLevel.textContent = `${sumpPct}%`;
    el.sumpPercentDisplay.textContent = `${sumpPct}%`;
    el.sumpProgressBar.style.width = `${sumpPct}%`;
    if (sumpPct < 15) {
      el.kpiSumpBadge.textContent = "Dry-Run Risk";
      el.kpiSumpBadge.className = "badge badge-danger";
      el.kpiSumpStatus.textContent = "Pump locked to protect motor";
      el.dryRunStat.textContent = "Triggered";
      el.dryRunStat.className = "text-danger";
    } else {
      el.kpiSumpBadge.textContent = "Sufficient";
      el.kpiSumpBadge.className = "badge badge-success";
      el.kpiSumpStatus.textContent = "Dry-run protection active";
      el.dryRunStat.textContent = "Armed";
      el.dryRunStat.className = "text-success";
    }

    // Motor Card & KPI
    const isRunning = Boolean(t.motor);
    const mode = String(t.mode || "AUTO").toUpperCase() === "MANUAL" ? "MANUAL" : "AUTO";
    const flow = isRunning ? Number(t.flowRate || 18.4) : 0.0;
    const amps = isRunning ? (3.8 + flow * 0.04) : 0.0;

    el.kpiMotorState.textContent = isRunning ? "ON" : "OFF";
    el.kpiModeBadge.textContent = mode;
    el.kpiModeBadge.className = mode === "AUTO" ? "badge badge-info" : "badge badge-neutral";
    el.kpiFlowRate.textContent = `Flow: ${flow.toFixed(1)} L/min`;

    el.modeAutoBtn.classList.toggle("active", mode === "AUTO");
    el.modeManualBtn.classList.toggle("active", mode === "MANUAL");

    el.motorRotorRing.classList.toggle("is-running", isRunning);
    el.motorBigStatus.textContent = isRunning ? "MOTOR ON" : "MOTOR OFF";
    if (sumpPct < 15 && !isRunning) {
      el.motorSubStatus.textContent = "Locked: Source sump level too low";
    } else if (isRunning) {
      el.motorSubStatus.textContent = `Pumping water into tank (${mode})`;
    } else {
      el.motorSubStatus.textContent = `Standing by in ${mode} mode`;
    }

    el.motorOnBtn.disabled = isRunning || sumpPct < 15;
    el.motorOffBtn.disabled = !isRunning;

    el.motorFlowStat.textContent = `${flow.toFixed(1)} L/min`;
    el.motorAmpsStat.textContent = `${amps.toFixed(1)} A`;
    el.motorUptimeStat.textContent = formatDuration(t.pumpSecondsToday);

    // Module Health
    const rssi = typeof t.rssi === "number" ? t.rssi : -58;
    el.kpiRssi.textContent = `${rssi} dBm`;
    if (rssi >= -67) {
      el.kpiSensorStatus.textContent = "Strong Wi-Fi";
      el.kpiSensorStatus.className = "badge badge-success";
    } else if (rssi >= -80) {
      el.kpiSensorStatus.textContent = "Fair Wi-Fi";
      el.kpiSensorStatus.className = "badge badge-warning";
    } else {
      el.kpiSensorStatus.textContent = "Weak Signal";
      el.kpiSensorStatus.className = "badge badge-danger";
    }

    const dist = typeof t.distanceCm === "number"
      ? t.distanceCm
      : Number((120 * (1 - tankPct / 100)).toFixed(1));
    el.kpiDistance.textContent = `Ultrasonic gap: ${dist.toFixed(1)} cm`;

    renderChart();
  }

  function pushHistory(level) {
    state.history.push(Math.round(clamp(level, 0, 100)));
    if (state.history.length > 24) {
      state.history.shift();
    }
  }

  function applyIncomingTelemetry(payload) {
    // Support common ESP32 JSON key variants seamlessly
    const tank = payload.tankLevel ?? payload.waterLevel ?? payload.tank_level ?? payload.level;
    const sump = payload.sumpLevel ?? payload.sump_level ?? payload.sourceLevel;
    const motorVal = payload.motor ?? payload.motorOn ?? payload.pump ?? payload.relay;
    const modeVal = payload.mode ?? payload.opMode;
    const flowVal = payload.flowRate ?? payload.flow ?? payload.flow_rate;
    const distVal = payload.distanceCm ?? payload.distance ?? payload.ultrasonicCm;
    const rssiVal = payload.rssi ?? payload.wifiRssi;

    const prevMotor = state.telemetry.motor;

    if (typeof tank === "number" && !Number.isNaN(tank)) {
      state.telemetry.tankLevel = clamp(tank, 0, 100);
      pushHistory(state.telemetry.tankLevel);
    }
    if (typeof sump === "number" && !Number.isNaN(sump)) {
      state.telemetry.sumpLevel = clamp(sump, 0, 100);
    }
    if (typeof motorVal === "boolean") {
      state.telemetry.motor = motorVal;
    } else if (typeof motorVal === "string") {
      state.telemetry.motor = ["on", "true", "1", "running"].includes(motorVal.toLowerCase());
    } else if (typeof motorVal === "number") {
      state.telemetry.motor = motorVal === 1;
    }

    if (typeof modeVal === "string") {
      state.telemetry.mode = modeVal.toUpperCase() === "MANUAL" ? "MANUAL" : "AUTO";
    }
    if (typeof flowVal === "number") {
      state.telemetry.flowRate = flowVal;
    } else {
      state.telemetry.flowRate = state.telemetry.motor ? 18.4 : 0.0;
    }
    if (typeof distVal === "number") {
      state.telemetry.distanceCm = distVal;
    } else {
      state.telemetry.distanceCm = Number((120 * (1 - state.telemetry.tankLevel / 100)).toFixed(1));
    }
    if (typeof rssiVal === "number") {
      state.telemetry.rssi = rssiVal;
    }

    if (state.telemetry.motor) {
      state.telemetry.pumpSecondsToday += Math.round(state.pollIntervalMs / 1000);
    }

    if (prevMotor !== state.telemetry.motor) {
      addLog(`ESP32 reported motor ${state.telemetry.motor ? "ON" : "OFF"} (Tank ${Math.round(state.telemetry.tankLevel)}%)`);
    }

    el.lastSyncText.textContent = formatTime();
    renderTelemetry();
  }

  async function fetchEspStatus(ip) {
    const url = `http://${ip}${state.statusPath}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);

    try {
      const response = await fetch(url, {
        method: "GET",
        mode: "cors",
        cache: "no-store",
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} from ${url}`);
      }

      const data = await response.json();
      applyIncomingTelemetry(data);
      setConnectionStatusUI("live", `Live: ${ip}`, `http://${ip}`);
      el.consoleSubtitle.textContent = `Connected to ESP32 at ${ip} — polling every ${state.pollIntervalMs / 1000}s.`;
      hideFeedback();
      return true;
    } catch (err) {
      const isHttpsPage = window.location.protocol === "https:";
      let msg = `Unable to reach http://${ip}${state.statusPath}. `;
      if (err.name === "AbortError") {
        msg += "Request timed out after 3.5s. Verify the ESP32 IP and Wi-Fi network.";
      } else if (isHttpsPage) {
        msg += "Browser blocked HTTP request from an HTTPS page (Mixed Content). Serve this page over http:// or local file.";
      } else {
        msg += "Ensure the ESP32 is powered on, on the same network, and sends CORS header Access-Control-Allow-Origin: *.";
      }
      showFeedback(msg, "error");
      setConnectionStatusUI("error", "Unreachable", `http://${ip}`);
      addLog(`Connection failed to ${ip}: ${err.name === "AbortError" ? "Timeout" : "Network/CORS error"}`);
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function sendMotorCommand(desiredOn, desiredMode) {
    const nextMode = desiredMode || state.telemetry.mode;

    if (state.connectionMode === "live" && state.targetIp) {
      const url = `http://${state.targetIp}${state.motorPath}`;
      const payload = {
        state: desiredOn ? "on" : "off",
        mode: nextMode,
        minThreshold: state.minThreshold,
        maxThreshold: state.maxThreshold,
      };

      try {
        const res = await fetch(url, {
          method: "POST",
          mode: "cors",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const contentType = res.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          const updated = await res.json();
          applyIncomingTelemetry(updated);
        } else {
          state.telemetry.motor = desiredOn;
          state.telemetry.mode = nextMode;
          renderTelemetry();
        }
        addLog(`Sent command to ${state.targetIp}: Motor ${desiredOn ? "ON" : "OFF"} (${nextMode})`);
      } catch (err) {
        // Fallback query-string attempt for simple WebServer sketches
        try {
          const fallbackUrl = `${url}?state=${desiredOn ? "on" : "off"}&mode=${nextMode}`;
          const res2 = await fetch(fallbackUrl, { method: "GET", mode: "cors" });
          if (!res2.ok) throw new Error(`HTTP ${res2.status}`);
          state.telemetry.motor = desiredOn;
          state.telemetry.mode = nextMode;
          renderTelemetry();
          addLog(`Sent query command to ${state.targetIp}: Motor ${desiredOn ? "ON" : "OFF"}`);
        } catch (_) {
          showFeedback(`Failed to send motor command to ${state.targetIp}. Check CORS & endpoint path.`, "error");
          addLog(`Motor command failed for ${state.targetIp}`);
        }
      }
      return;
    }

    // Demo or Standby local state update
    if (desiredOn && state.telemetry.sumpLevel < 15) {
      addLog("Dry-run guard blocked motor start (sump < 15%)");
      return;
    }
    state.telemetry.motor = desiredOn;
    state.telemetry.mode = nextMode;
    state.telemetry.flowRate = desiredOn ? 18.6 : 0.0;
    renderTelemetry();
    addLog(`Motor switched ${desiredOn ? "ON" : "OFF"} (${nextMode} mode)`);
  }

  function stopActiveSessions() {
    if (state.pollTimerId) {
      clearInterval(state.pollTimerId);
      state.pollTimerId = null;
    }
    if (state.demoTickId) {
      clearInterval(state.demoTickId);
      state.demoTickId = null;
    }
  }

  async function connectToEsp32(rawIp) {
    const host = normalizeTarget(rawIp);
    if (!isValidHost(host)) {
      showFeedback("Please enter a valid ESP32 IPv4 address (e.g. 192.168.1.45) or local hostname.", "error");
      el.espIpInput.focus();
      return;
    }

    stopActiveSessions();
    state.statusPath = normalizePath(el.statusEndpointInput.value, "/api/status");
    state.motorPath = normalizePath(el.motorEndpointInput.value, "/api/motor");
    state.targetIp = host;
    state.connectionMode = "live";
    savePreferences();

    el.connectBtn.disabled = true;
    el.connectBtn.textContent = "Connecting...";
    showFeedback(`Connecting to http://${host}${state.statusPath}...`, "info");

    const ok = await fetchEspStatus(host);
    el.connectBtn.disabled = false;
    el.connectBtn.textContent = "Connect";

    if (ok) {
      addLog(`Connected to ESP32 module at ${host}`);
    }

    // Start periodic polling regardless so temporary glitches can recover
    state.pollTimerId = setInterval(() => {
      if (state.connectionMode === "live") {
        fetchEspStatus(state.targetIp);
      }
    }, state.pollIntervalMs);
  }

  function startDemoMode() {
    stopActiveSessions();
    state.connectionMode = "demo";
    state.targetIp = "192.168.1.45 (Simulated)";
    hideFeedback();
    setConnectionStatusUI("demo", "Simulation Mode", "Simulated ESP32");
    el.consoleSubtitle.textContent = "Running interactive ESP32 simulation — test Motor ON/OFF, thresholds, and live tank dynamics.";
    addLog("Started interactive ESP32 water management simulation");

    // Seed realistic starting values if needed
    el.lastSyncText.textContent = formatTime();
    renderTelemetry();

    state.demoTickId = setInterval(() => {
      const t = state.telemetry;

      // Simulate water usage / pump filling
      if (t.motor) {
        t.tankLevel = clamp(t.tankLevel + 2.4, 0, 100);
        t.sumpLevel = clamp(t.sumpLevel - 0.6, 5, 100);
        t.flowRate = Number((17.8 + Math.random() * 1.4).toFixed(1));
        t.pumpSecondsToday += 1;
      } else {
        t.tankLevel = clamp(t.tankLevel - 0.9, 0, 100);
        t.sumpLevel = clamp(t.sumpLevel + 0.25, 0, 100);
        t.flowRate = 0.0;
      }

      // Automatic hysteresis control when in AUTO mode
      if (t.mode === "AUTO") {
        if (!t.motor && t.tankLevel <= state.minThreshold && t.sumpLevel >= 15) {
          t.motor = true;
          addLog(`AUTO: Tank hit ${Math.round(t.tankLevel)}% (<= ${state.minThreshold}%) — Motor turned ON`);
        } else if (t.motor && t.tankLevel >= state.maxThreshold) {
          t.motor = false;
          t.flowRate = 0.0;
          addLog(`AUTO: Tank reached ${Math.round(t.tankLevel)}% (>= ${state.maxThreshold}%) — Motor cutoff OFF`);
        }
      }

      // Dry-run safety guard in both modes
      if (t.motor && t.sumpLevel < 15) {
        t.motor = false;
        t.flowRate = 0.0;
        addLog("SAFETY: Sump dropped below 15% — Dry-run protection stopped motor");
      }

      t.rssi = -56 - Math.floor(Math.random() * 6);
      t.distanceCm = Number((120 * (1 - t.tankLevel / 100)).toFixed(1));

      pushHistory(t.tankLevel);
      el.lastSyncText.textContent = formatTime();
      renderTelemetry();
    }, 1000);
  }

  function disconnectSession() {
    stopActiveSessions();
    state.connectionMode = "idle";
    state.targetIp = "";
    hideFeedback();
    setConnectionStatusUI("idle", "Standby", "Not connected");
    el.consoleSubtitle.textContent = "Showing standby telemetry. Connect an ESP32 IP or run simulation to view live operations.";
    addLog("Disconnected from telemetry source");
  }

  // Event Listeners
  el.connectForm.addEventListener("submit", (e) => {
    e.preventDefault();
    connectToEsp32(el.espIpInput.value);
  });

  el.disconnectBtn.addEventListener("click", disconnectSession);

  el.startDemoBtn.addEventListener("click", () => {
    startDemoMode();
    document.getElementById("operations").scrollIntoView({ behavior: "smooth" });
  });

  el.headerDemoBtn.addEventListener("click", () => {
    if (state.connectionMode === "demo") {
      disconnectSession();
    } else {
      startDemoMode();
      document.getElementById("operations").scrollIntoView({ behavior: "smooth" });
    }
  });

  document.querySelectorAll(".preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      el.espIpInput.value = chip.dataset.ip || "";
      el.espIpInput.focus();
    });
  });

  el.toggleEndpointSettings.addEventListener("click", () => {
    const isHidden = el.endpointDrawer.classList.toggle("hidden");
    el.toggleEndpointSettings.setAttribute("aria-expanded", String(!isHidden));
  });

  el.pollIntervalSelect.addEventListener("change", () => {
    state.pollIntervalMs = Number(el.pollIntervalSelect.value);
    savePreferences();
    if (state.connectionMode === "live" && state.targetIp) {
      clearInterval(state.pollTimerId);
      state.pollTimerId = setInterval(() => fetchEspStatus(state.targetIp), state.pollIntervalMs);
    }
  });

  el.tankCapacitySelect.addEventListener("change", () => {
    state.tankCapacityLiters = Number(el.tankCapacitySelect.value);
    savePreferences();
    renderTelemetry();
  });

  el.minThresholdRange.addEventListener("input", () => {
    const val = Number(el.minThresholdRange.value);
    state.minThreshold = Math.min(val, state.maxThreshold - 10);
    el.minThresholdRange.value = String(state.minThreshold);
    updateThresholdsUI();
    savePreferences();
    renderTelemetry();
  });

  el.maxThresholdRange.addEventListener("input", () => {
    const val = Number(el.maxThresholdRange.value);
    state.maxThreshold = Math.max(val, state.minThreshold + 10);
    el.maxThresholdRange.value = String(state.maxThreshold);
    updateThresholdsUI();
    savePreferences();
    renderTelemetry();
  });

  el.modeAutoBtn.addEventListener("click", () => {
    sendMotorCommand(state.telemetry.motor, "AUTO");
  });

  el.modeManualBtn.addEventListener("click", () => {
    sendMotorCommand(state.telemetry.motor, "MANUAL");
  });

  el.motorOnBtn.addEventListener("click", () => {
    sendMotorCommand(true, "MANUAL");
  });

  el.motorOffBtn.addEventListener("click", () => {
    sendMotorCommand(false, "MANUAL");
  });

  el.clearLogBtn.addEventListener("click", () => {
    el.activityLogList.innerHTML = "";
  });

  el.copySketchBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(el.esp32SketchCode.textContent || "");
      el.copySketchBtn.textContent = "Copied!";
      setTimeout(() => {
        el.copySketchBtn.textContent = "Copy Sketch";
      }, 1800);
    } catch (_) {
      el.copySketchBtn.textContent = "Copy failed";
    }
  });

  // Initialize UI
  loadPreferences();
  updateThresholdsUI();
  renderTelemetry();
  addLog("SWMS Console ready — enter your ESP32 IP or start Simulation Mode");
})();
