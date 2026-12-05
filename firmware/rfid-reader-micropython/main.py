# Renova RFID reader: ESP32 + MFRC522 + LCD 16x2 (I2C), MicroPython.
# Sends each badge to POST /api/rfid/scan with the reader's device key.
# Save this file on the ESP32 as main.py (Thonny: File > Save as > MicroPython device).

from machine import Pin, SPI, I2C
from time import sleep_ms, sleep
import network
import ujson
import urequests

# ==========================================
# WIFI AND API CONFIGURATION
# Same values as firmware/rfid-reader/secrets.h. On another PC or network, change
# API_BASE to that PC's IP (ipconfig) and DEVICE_KEY to a key made on that PC:
#   cd workshops-backend && npm run device:key -- WS-02
# ==========================================
WIFI_SSID = "EPI-STUDENTS"
WIFI_PASSWORD = "epietud2027"
API_BASE = "http://20.20.22.68:5001"
READER_CODE = "WS-02"
DEVICE_KEY = "K809bK0KbWEV_Q2vgo5kNlYIwnkQMrYi"

API_URL = API_BASE + "/api/rfid/scan"
HEALTH_URL = API_BASE + "/api/health"


# =====================================================
# 1. LCD 16x2 I2C DRIVER
# =====================================================

class I2cLcd:

    def __init__(self, i2c, address, rows, cols):
        self.i2c = i2c
        self.address = address
        self.rows = rows
        self.cols = cols

        self.RS = 0x01
        self.EN = 0x04
        self.BL = 0x08

        sleep_ms(50)
        self.write_nibble(0x30)
        sleep_ms(5)
        self.write_nibble(0x30)
        sleep_ms(1)
        self.write_nibble(0x30)
        sleep_ms(1)
        self.write_nibble(0x20)
        sleep_ms(1)

        self.command(0x28)
        self.command(0x0C)
        self.command(0x06)
        self.clear()

    def write_byte(self, data):
        self.i2c.writeto(self.address, bytes([data | self.BL]))

    def pulse(self, data):
        self.write_byte(data | self.EN)
        sleep_ms(1)
        self.write_byte(data & ~self.EN)
        sleep_ms(1)

    def write_nibble(self, data):
        self.pulse(data & 0xF0)

    def send(self, data, mode):
        high = (data & 0xF0) | mode
        low = ((data << 4) & 0xF0) | mode
        self.pulse(high)
        self.pulse(low)

    def command(self, cmd):
        self.send(cmd, 0)
        if cmd in (0x01, 0x02):
            sleep_ms(2)

    def write_char(self, char):
        self.send(ord(char), self.RS)

    def putstr(self, text):
        for char in str(text)[:self.cols]:
            self.write_char(char)

    def clear(self):
        self.command(0x01)

    def move_to(self, col, row):
        positions = [0x00, 0x40]
        self.command(0x80 | (positions[row] + col))


# =====================================================
# 2. INITIALIZE LCD
# =====================================================

print("Initializing LCD...")

i2c = I2C(0, scl=Pin(25), sda=Pin(21), freq=100000)
devices = i2c.scan()
print("I2C devices:", devices)

if not devices:
    raise Exception("LCD not detected!")

lcd = I2cLcd(i2c, devices[0], 2, 16)
print("LCD initialized!")


# =====================================================
# 3. WIFI CONNECTION
# =====================================================

wlan = network.WLAN(network.STA_IF)


def connect_wifi():
    wlan.active(True)

    if wlan.isconnected():
        print("Already connected to Wi-Fi")
        print("ESP32 IP:", wlan.ifconfig()[0])
        return True

    print("Connecting to Wi-Fi...")
    lcd.clear()
    lcd.putstr("Connecting WiFi")

    try:
        wlan.connect(WIFI_SSID, WIFI_PASSWORD)
        timeout = 20
        while not wlan.isconnected() and timeout > 0:
            print("Waiting for Wi-Fi...")
            sleep(1)
            timeout -= 1
    except Exception as e:
        print("Wi-Fi error:", repr(e))

    if wlan.isconnected():
        print("Wi-Fi connected!")
        print("ESP32 IP:", wlan.ifconfig()[0])
        lcd.clear()
        lcd.putstr("WiFi Connected")
        sleep(2)
        return True

    print("Wi-Fi connection failed!")
    lcd.clear()
    lcd.putstr("WiFi Failed")
    return False


# =====================================================
# 4. BACKEND CONNECTION TEST
# =====================================================

def test_backend():
    print("\nTesting backend connection...")
    response = None
    try:
        response = urequests.get(HEALTH_URL)
        print("Backend HTTP Status:", response.status_code)
        print("Backend Response:", response.text)
        if 200 <= response.status_code < 300:
            print("Backend reachable!")
            return True
        print("Backend returned an unexpected status.")
        return False
    except Exception as e:
        print("BACKEND CONNECTION FAILED:", repr(e))
        return False
    finally:
        if response is not None:
            response.close()


# =====================================================
# 5. RFID SPI CONFIGURATION
# =====================================================

spi = SPI(2, baudrate=100000, polarity=0, phase=0,
          sck=Pin(18), mosi=Pin(23), miso=Pin(19))

cs = Pin(5, Pin.OUT)
rst = Pin(22, Pin.OUT)
cs.value(1)
rst.value(1)


# =====================================================
# 6. RFID REGISTER FUNCTIONS
# =====================================================

def write_reg(reg, value):
    cs.value(0)
    spi.write(bytes([(reg << 1) & 0x7E, value]))
    cs.value(1)


def read_reg(reg):
    cs.value(0)
    spi.write(bytes([((reg << 1) & 0x7E) | 0x80]))
    value = spi.read(1, 0x00)[0]
    cs.value(1)
    return value


def set_mask(reg, mask):
    write_reg(reg, read_reg(reg) | mask)


def clear_mask(reg, mask):
    write_reg(reg, read_reg(reg) & (~mask))


# =====================================================
# 7. RFID COMMUNICATION
# =====================================================

def communicate(data):
    write_reg(0x02, 0x77)
    clear_mask(0x04, 0x80)
    set_mask(0x0A, 0x80)
    write_reg(0x01, 0x00)

    for byte in data:
        write_reg(0x09, byte)

    write_reg(0x01, 0x0C)
    set_mask(0x0D, 0x80)

    count = 2000
    while count > 0:
        irq = read_reg(0x04)
        if irq & 0x30 or irq & 0x01:
            break
        count -= 1

    clear_mask(0x0D, 0x80)

    if count == 0:
        return None

    error = read_reg(0x06)
    if error & 0x1B:
        return None

    size = read_reg(0x0A)
    if size == 0:
        return None

    return [read_reg(0x09) for _ in range(size)]


# =====================================================
# 8. RFID INITIALIZATION
# =====================================================

def init_rfid():
    print("Resetting MFRC522...")

    # Hardware reset
    rst.value(0)
    sleep_ms(50)
    rst.value(1)
    sleep_ms(100)

    # Verify SPI communication before configuration
    version = read_reg(0x37)
    print("MFRC522 version after hardware reset:", hex(version))

    if version not in (0x91, 0x92):
        raise Exception("MFRC522 hardware communication failed!")

    # Timer
    write_reg(0x2A, 0x8D)
    write_reg(0x2B, 0x3E)
    write_reg(0x2D, 30)
    write_reg(0x2C, 0)

    # Modulation and mode
    write_reg(0x15, 0x40)
    write_reg(0x11, 0x3D)

    # Antenna on
    set_mask(0x14, 0x03)

    # Receiver gain
    set_mask(0x26, 0x80)

    sleep_ms(50)
    print("RFID initialization completed!")


# =====================================================
# 9. READ RFID UID
# =====================================================

def read_uid():
    # Request card
    write_reg(0x0D, 0x07)
    response = communicate([0x26])
    if not response or len(response) != 2:
        return None

    # Anti-collision
    write_reg(0x0D, 0x00)
    uid_data = communicate([0x93, 0x20])
    if not uid_data or len(uid_data) != 5:
        return None

    uid = uid_data[:4]
    checksum = uid[0] ^ uid[1] ^ uid[2] ^ uid[3]
    if checksum != uid_data[4]:
        return None

    # Upper case, no spaces: the format stored in rfid_cards (e.g. 32D0FA06)
    return "".join("{:02X}".format(x) for x in uid)


# =====================================================
# 10. SEND RFID SCAN TO THE API
# =====================================================

# Second LCD line (16 characters max): workshop.status after a granted scan, or the reason of a denied one.
WORKSHOP_MESSAGES = {
    "RECORDED": "Attendance OK",      # counted in today's open session
    "NO_SESSION": "No session open",  # open today's session in Workshops first
    "NOT_ENROLLED": "Not enrolled",   # resident not enrolled in this reader's workshop
    "NO_WORKSHOP": "No workshop",     # no workshop uses this reader
}


def post_scan(payload):
    # The PC's Wi-Fi can be slow to answer (power saving): try 3 times before giving up.
    for attempt in range(3):
        try:
            return urequests.post(
                API_URL,
                data=ujson.dumps(payload),
                headers={
                    "Content-Type": "application/json",
                    "X-Device-Key": DEVICE_KEY
                }
            )
        except OSError as e:
            print("Attempt", attempt + 1, "failed:", repr(e))
            if attempt == 2:
                raise
            sleep(1)


def send_scan(uid):
    print("\nSending RFID scan to API...")

    if not wlan.isconnected():
        print("Wi-Fi disconnected!")
        if not connect_wifi():
            print("Cannot send scan: Wi-Fi unavailable.")
            lcd.clear()
            lcd.putstr("WiFi Offline")
            return

    payload = {"uid": uid, "reader_code": READER_CODE}
    response = None

    try:
        response = post_scan(payload)

        print("HTTP Status:", response.status_code)
        print("API Response:", response.text)

        if 200 <= response.status_code < 300:
            result = response.json()

            if result.get("success"):
                access = result.get("access")
                reason = result.get("reason") or "Access denied"
                lcd.clear()

                if access == "GRANTED":
                    # Does the scan count as attendance in this reader's workshop?
                    workshop = result.get("workshop") or {}
                    status = workshop.get("status")
                    print("ACCESS GRANTED!")
                    print("Workshop:", workshop.get("name"), "->", status)
                    lcd.putstr("ACCESS GRANTED")
                    lcd.move_to(0, 1)
                    lcd.putstr(WORKSHOP_MESSAGES.get(status, "Welcome!"))
                else:
                    print("ACCESS DENIED!")
                    print("Reason:", reason)
                    lcd.putstr("ACCESS DENIED")
                    lcd.move_to(0, 1)
                    lcd.putstr(WORKSHOP_MESSAGES.get(reason, str(reason))[:16])
            else:
                print("API reported an unsuccessful operation.")
                lcd.clear()
                lcd.putstr("API Error")

        else:
            print("HTTP request failed:", response.status_code)
            lcd.clear()

            if response.status_code == 401:
                lcd.putstr("Invalid Device")
                lcd.move_to(0, 1)
                lcd.putstr("Key")
            elif response.status_code == 403:
                lcd.putstr("Device Forbidden")
            else:
                lcd.putstr("HTTP Error")
                lcd.move_to(0, 1)
                lcd.putstr(str(response.status_code))

    except Exception as e:
        print("API connection/response error:", repr(e))
        lcd.clear()
        lcd.putstr("API OFFLINE")

    finally:
        if response is not None:
            response.close()

    sleep(3)


# =====================================================
# 11. CONNECT TO WIFI AND TEST BACKEND
# =====================================================

if not connect_wifi():
    print("Warning: starting without Wi-Fi.")
else:
    test_backend()


# =====================================================
# 12. INITIALIZE RFID
# =====================================================

print("\nInitializing RFID...")
init_rfid()
sleep_ms(100)

version = read_reg(0x37)
print("MFRC522 version after initialization:", hex(version))

if version not in (0x91, 0x92):
    raise Exception("RFID reader initialization failed!")

print("RFID initialized successfully!")


# =====================================================
# 13. STARTUP SCREEN
# =====================================================

lcd.clear()
lcd.putstr("RFID SYSTEM")
lcd.move_to(0, 1)
lcd.putstr("Starting...")
sleep(2)

lcd.clear()
lcd.putstr("Scan your card")

print("\nRFID SYSTEM READY!")
print("Reader:", READER_CODE)
print("Waiting for card...")


# =====================================================
# 14. MAIN LOOP
# =====================================================

last_uid = None

while True:
    try:
        uid = read_uid()

        if uid:
            if uid != last_uid:
                print("\n--------------------")
                print("CARD DETECTED!")
                print("UID:", uid)
                print("READER:", READER_CODE)

                lcd.clear()
                lcd.putstr("Card Detected!")
                lcd.move_to(0, 1)
                lcd.putstr(uid)

                last_uid = uid
                sleep(1)

                send_scan(uid)

                lcd.clear()
                lcd.putstr("Scan your card")
        else:
            last_uid = None

        sleep_ms(100)

    except Exception as e:
        print("RFID LOOP ERROR:", repr(e))
        lcd.clear()
        lcd.putstr("Reader Error")
        sleep(2)

        # Try to reinitialize the reader
        init_rfid()
        sleep_ms(100)
        print("RFID version:", hex(read_reg(0x37)))
