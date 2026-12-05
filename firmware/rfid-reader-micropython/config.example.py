# Copy this file to config.py on the ESP32 (Thonny: File > Save as > MicroPython device)
# and fill in your values. config.py is never pushed to Git.

WIFI_SSID = "YOUR_WIFI_NAME"
WIFI_PASSWORD = "YOUR_WIFI_PASSWORD"

# IP of the PC that runs "npm run dev" in workshops-backend (ipconfig > IPv4 address), port 5001.
API_BASE = "http://192.168.1.10:5001"

READER_CODE = "WS-02"

# On that same PC, in workshops-backend: npm run device:key -- WS-02
DEVICE_KEY = "PASTE_THE_KEY_HERE"
