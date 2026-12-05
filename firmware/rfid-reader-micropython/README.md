# RFID reader (ESP32 + MFRC522 + LCD 16x2, MicroPython)

The code that runs on the WS-02 reader. Each badge is sent to `POST /api/rfid/scan`;
the scan appears in **RFID Access** (cards and access history) within 5 seconds.

## Wiring
- MFRC522 (SPI 2): SCK 18, MOSI 23, MISO 19, SDA/CS 5, RST 22, 3.3 V, GND
- LCD I2C: SCL 25, SDA 21

## Setup (Thonny)
1. Check the settings at the top of `main.py` (Wi-Fi, `API_BASE` = IP of the PC running the API, device key).
2. Save `main.py` on the ESP32 (File > Save as > MicroPython device).
3. Run `main.py`. After a scan it prints `HTTP Status: 200` and `ACCESS GRANTED!`.

## On the PC that runs the API (Windows)
- API running: `npm run dev` in `workshops-backend` (port 5001).
- Device key: `npm run device:key -- WS-02` (shown once, put it in `DEVICE_KEY` at the top of `main.py`).
- Firewall, once, in an administrator PowerShell:
  `New-NetFirewallRule -DisplayName "Renova API 5001" -Direction Inbound -Protocol TCP -LocalPort 5001 -Action Allow -Profile Any`
- Wi-Fi network profile set to **Private**.

## Errors
| Thonny / LCD | Meaning |
|---|---|
| `OSError(113)` | ESP32 cannot reach the PC: wrong `API_BASE` in `main.py`, PC on another Wi-Fi, or the laptop's Wi-Fi power saving ignores the ESP32. Turn power saving off (Device Manager > Wi-Fi card > Power Management) or keep `ping -t <ESP32 IP>` running on the PC. |
| `401` / "Invalid Device Key" | Key missing or made on another PC: run `npm run device:key -- WS-02` on the API's PC. |
| `403` / "Device Forbidden" | `READER_CODE` is not the reader the key belongs to. |
| `DENIED` + `UNKNOWN_CARD` | Card not registered: add it in RFID Access > Register a new RFID card. |

## After ACCESS GRANTED (second LCD line)
A granted scan is always saved in RFID Access. It counts as **attendance in Workshops** only for a
resident enrolled in the workshop that uses this reader, while today's session of it is open.

| LCD | `workshop.status` | What to do |
|---|---|---|
| Attendance OK | `RECORDED` | Nothing: the resident is present in today's session (Workshops page). |
| No session open | `NO_SESSION` | Workshops > the reader's workshop > **Open today's session**, then scan again (earlier scans of today are picked up too). |
| Not enrolled | `NOT_ENROLLED` | The card's resident is in another workshop: use their workshop's reader, or enroll them in this one. |
| No workshop | `NO_WORKSHOP` | No workshop uses this reader: set it in Workshops > Edit workshop > RFID reader. |
