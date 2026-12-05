// Settings of the WS-02 reader. Pushed to the private repo on purpose (team decision).
// After a pull on another PC, change API_URL to that PC's IP (ipconfig) and DEVICE_KEY
// to a key made on that PC: cd workshops-backend && npm run device:key -- WS-02
#pragma once
#define WIFI_SSID     "EPI-STUDENTS"
#define WIFI_PASSWORD "epietud2027"
// LAN IP of the PC running the API (npm run dev in workshops-backend), port 5001. Never localhost.
#define API_URL       "http://20.20.22.68:5001/api/rfid/scan"
#define READER_CODE   "WS-02"
#define DEVICE_KEY    "K809bK0KbWEV_Q2vgo5kNlYIwnkQMrYi"
