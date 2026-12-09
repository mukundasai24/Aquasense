# AquaSense SWMS — Smart Water Management System

A responsive landing page and live operations console for monitoring and controlling an **ESP32-based Smart Water Management System** over your local Wi-Fi network.

## Features
- **ESP32 IP Connection**: Connect directly to your ESP32 module by IPv4 address (`192.168.1.45`) or mDNS hostname (`esp32-swms.local`) with configurable polling intervals and API paths.
- **Tank & Sump Water Levels**: Real-time animated overhead tank gauge (percentage + liters), ultrasonic sensor distance readout, and source sump dry-run protection.
- **Motor ON/OFF & Mode Control**: Toggle between `AUTO` (hysteresis threshold automation) and `MANUAL` override, switch the pump motor ON/OFF, and monitor flow rate, estimated current, and pump uptime.
- **Telemetry Chart & Event Log**: Live SVG water level trend graph and timestamped operations log.
- **Interactive Simulation Mode**: Test all dashboard operations without hardware connected.

## ESP32 REST API Contract
- `GET /api/status` — Returns JSON:
  ```json
  {
    "tankLevel": 64,
    "sumpLevel": 78,
    "motor": false,
    "mode": "AUTO",
    "flowRate": 0.0,
    "distanceCm": 43.2,
    "rssi": -58
  }
  ```
- `POST /api/motor` — Accepts `{"state":"on"|"off","mode":"AUTO"|"MANUAL"}` and returns the updated status JSON.

> **Note on HTTPS (GitHub Pages) vs Local HTTP ESP32:**
> Browsers block `http://` requests to a local ESP32 IP when a page is loaded over `https://` (Mixed Content). You can use **Simulation Mode** on GitHub Pages, or serve the project locally over `http://` (e.g., `npx serve .` or `python -m http.server`) / allow insecure content for local LAN ESP32 access.
