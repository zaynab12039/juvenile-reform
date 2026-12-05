// Renova RFID reader: ESP32 + MFRC522. Sends each badge to POST /api/rfid/scan.
// Wiring (VSPI): SDA/SS=5, SCK=18, MOSI=23, MISO=19, RST=22, 3.3V, GND.
// Libraries: MFRC522 (GithubCommunity). Settings (Wi-Fi, API address, device key) in secrets.h.
#include <WiFi.h>
#include <HTTPClient.h>
#include <SPI.h>
#include <MFRC522.h>
#include "secrets.h"

#define SS_PIN  5
#define RST_PIN 22

MFRC522 rfid(SS_PIN, RST_PIN);

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  Serial.printf("Wi-Fi: connecting to %s", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) {
    delay(250);
    Serial.print('.');
  }
  if (WiFi.status() == WL_CONNECTED) Serial.printf(" OK, IP %s\n", WiFi.localIP().toString().c_str());
  else Serial.println(" failed");
}

// "32D0FA06": upper case, no spaces, as the cards are stored in the database.
String readUid() {
  String uid;
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (rfid.uid.uidByte[i] < 0x10) uid += '0';
    uid += String(rfid.uid.uidByte[i], HEX);
  }
  uid.toUpperCase();
  return uid;
}

void sendScan(const String& uid) {
  connectWifi();
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  http.begin(API_URL);
  http.setTimeout(5000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);

  String body = String("{\"uid\":\"") + uid + "\",\"reader_code\":\"" + READER_CODE + "\"}";
  int status = http.POST(body);
  String reply = status > 0 ? http.getString() : http.errorToString(status);
  http.end();

  // 200 + "GRANTED"/"DENIED" = saved. 401 = wrong/missing key. 403 = wrong reader_code or wrong port.
  // Negative = API not reachable (IP, port 5001, firewall, same Wi-Fi).
  Serial.printf("POST %s -> %d %s\n", API_URL, status, reply.c_str());
}

void setup() {
  Serial.begin(115200);
  SPI.begin();
  rfid.PCD_Init();
  connectWifi();
  Serial.println("Ready: scan a badge.");
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  String uid = readUid();
  Serial.printf("UID: %s\n", uid.c_str());
  sendScan(uid);
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  delay(1000);  // one scan per badge tap
}
