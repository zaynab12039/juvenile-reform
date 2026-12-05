// Copy to secrets.h (not committed) and fill in.
#pragma once
#define WIFI_SSID     "YOUR_WIFI_NAME"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"
// LAN IP of the PC running the API (npm run dev in workshops-backend), port 5001. Never localhost.
#define API_URL       "http://192.168.1.10:5001/api/rfid/scan"
#define READER_CODE   "WS-02"
// From: cd workshops-backend && npm run device:key -- WS-02
#define DEVICE_KEY    "PASTE_THE_KEY_HERE"
