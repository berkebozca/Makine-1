# MAKİNE PARTİSİ — 5 Kişilik İnternet Multiplayer Endüstriyel Parti Oyunu

**Makine Partisi**, PS1/CRT görsel estetiğine sahip, **5 kişiye kadar internet üzerinden 6 haneli oda koduyla** arkadaşlarla oynanabilen 3D endüstriyel korku parti oyunudur. Hem **Windows masaüstü uygulaması (`.exe`)** hem de **tarayıcı** üzerinden oynanabilir.

---

## Özellikler

- **5 Kişilik İnternet Multiplayer:** 6 haneli oda kodu (`7K4M9P`), oda oluşturma/katılma/ayrılma, hazır durumu, oda sahibi (host) yetkileri, eksik slotlara yapay zekâ bot ekleme, lobi telsiz sohbeti ve **25 saniyelik otomatik yeniden bağlanma (reconnect)** desteği.
- **3 Oynanabilir Mini Oyun + Karışık Rotasyon:**
  1. **#01 SAĞLAM BASMA:** Çöken 7×7 çelik karolar üzerinde boşluklardan zıplayarak hayatta kal ve rakiplerini it.
  2. **#02 HAREKETLİ PLATFORMLAR:** Sürekli hareket eden, küçülen ve alarmla aniden çöken 7 hidrolik çelik platform arasında zıplayarak son kalan ol.
  3. **#03 BOMBA SENDE:** Kapalı endüstriyel arenada süresi dolmadan kırmızı zamanlı bombayı başka bir oyuncuya temas ederek veya iterek aktar; süre bittiğinde elinde tutan patlayarak elenir.
- **Ortak 3D Karakter & Fizik Sistemi:** Tüm modlarda aynı akıcı hareket yönü, `Space` zıplama (havada çift zıplama engeli + yere iniş fiziği), `F` / Sol Tık itme, `Shift` / Sağ Tık atılma, `E` sinyal; Blender ile sıfırdan üretilmiş özgün 3D karakter kiti, 6 yüz ifadesi, 5 kıyafet ve 10 başlık/gözlük.
- **PS1 / CRT 3D Grafik Motoru:** Gerçek zamanlı çözünürlük ölçekleme (`320×240` → Tam Çözünürlük), 4×4 Bayer dithering, PS1 vertex titremesi, CRT tarama çizgileri, eğrilik ve prosedürel endüstriyel ses sentezleyici.
- **Windows Masaüstü Uygulaması:** Electron tabanlı, tarayıcı gerektirmeyen `Portable .exe` (kurulumsuz) ve `Setup .exe` (kurulumlu) paketleme.

---

## Proje Klasör Yapısı

```text
Makine Partisi/
├── server/                     # Sunucu yetkili (30 Hz) Node.js + WebSocket multiplayer motoru
│   ├── index.js                # Express + WS sunucu, /health, /api/status, 20sn heartbeat
│   ├── RoomManager.js          # 5 kişilik oda, 6 haneli kod, 25sn reconnect oturum yönetimi
│   ├── PlayerPhysics.js        # Tüm modlarda ortak hareket, yön, zıplama ve çarpışma fiziği
│   ├── StableFootingSim.js     # Mini Oyun #01: Sağlam Basma
│   ├── MovingPlatformsSim.js   # Mini Oyun #02: Hareketli Platformlar
│   └── HotBombSim.js           # Mini Oyun #03: Bomba Sende
├── public/                     # 3D WebGL (Three.js) istemci, PS1/CRT shader, Türkçe arayüz
│   ├── index.html
│   ├── css/style.css
│   ├── js/                     # main, network, renderer, character, lobbyScene, arenaScene, audio...
│   └── models/
│       └── original_character_kit.glb  # Blender ile sıfırdan üretilmiş özgün 3D karakter kiti
├── desktop/                    # Windows Masaüstü Uygulaması (Electron)
│   ├── main.js                 # Yerel döngü sunucu + pencere yönetimi
│   └── preload.js              # Güvenli masaüstü konfigürasyon köprüsü
├── tools/
│   └── generate_original_character_assets.py  # Özgün 3D karakter kiti Blender üreteci
├── render.yaml                 # Render.com tek tık internet sunucu deploy şablonu
├── Dockerfile & fly.toml       # Docker / Fly.io (Frankfurt) bulut sunucu yapılandırması
├── .env.example                # Ortam değişkenleri şablonu
└── package.json
```

---

## Kurulum ve Yerel Çalıştırma

Gereksinim: **Node.js 20+**

```bash
git clone https://github.com/<KULLANICI_ADIN>/<REPO_ADIN>.git
cd makine-partisi
npm install
```

### 1. Web Sunucusu Olarak Başlatma
```bash
npm start
```
Tarayıcıda `http://localhost:3000` adresini açın.

### 2. Masaüstü Uygulamasını Geliştirme Modunda Açma
```bash
npm run desktop:dev
```

---

## İnternet Üzerinden Gerçek Multiplayer Sunucusu Kurma

Farklı internet bağlantılarındaki 5 arkadaşın port açmadan oynayabilmesi için sunucuyu birkaç dakikada buluta yükleyebilirsiniz:

### Seçenek A — Render.com (Ücretsiz & En Kolay)
1. [Render.com](https://render.com) hesabına gir → **New + → Blueprint**.
2. Bu GitHub reposunu seç; `render.yaml` otomatik algılanır.
3. Deploy bittiğinde `https://makine-partisi-server.onrender.com` benzeri kalıcı bir HTTPS/WSS adresin olur.
4. Oyunu aç → **ÇEVRİMİÇİ OYNA** → üstteki **MULTIPLAYER SUNUCU ADRESİ** kutusuna bu adresi yapıştırıp **BAĞLAN** de.
5. Oda kurup oluşan **6 haneli kodu** (örn. `7K4M9P`) arkadaşlarına gönder!

### Seçenek B — Fly.io / Docker (Düşük Gecikme — Frankfurt)
```bash
fly launch --no-deploy
fly deploy
```
veya herhangi bir Docker sunucusunda:
```bash
docker build -t makine-partisi-server .
docker run -d -p 3000:3000 --name makine-partisi makine-partisi-server
```

---

## Windows İçin `.exe` Derleme (Electron)

Windows'ta hem **kurulumsuz tek dosya (`Portable`)** hem de **kurulumlu (`Setup`)** sürümü üretmek için:

```bash
npm run build:win
```

Derleme çıktıları `dist/` klasöründe oluşur:
- `dist/Makine-Partisi-Portable-0.2.0-x64.exe` — Kurulum gerektirmez, doğrudan çift tıklanır.
- `dist/Makine-Partisi-Setup-0.2.0-x64.exe` — Masaüstü kısayolu oluşturan Windows kurulum dosyası.

### Arkadaşlarınla Paylaşma (GitHub Releases)
1. GitHub deponda **Releases → Draft a new release** aç.
2. Etiket ver (ör. `v0.2.0`) ve `dist/Makine-Partisi-Portable-0.2.0-x64.exe` dosyasını sürükleyip bırak.
3. Arkadaşların doğrudan Releases sayfasından `.exe` dosyasını indirir, açar, **ÇEVRİMİÇİ OYNA** ekranında bulut sunucu adresini ve **6 haneli oda kodunu** girerek 5 kişi birlikte oynar!

---

## Kontroller

| Tuş | İşlev |
|---|---|
| `W A S D` / Ok Tuşları | Hareket (karakter hareket yönüne döner) |
| `BOŞLUK (Space)` | Zıplama |
| `F` veya `Sol Tık` | İtme / Sabotaj / Bomba Aktarma |
| `SHIFT` veya `Sağ Tık` | Atılma (Dash) |
| `E` | Telsiz Sinyali / Alay |
| `ESC` | Duraklatma / Ayarlar |
| `F11` | Tam Ekran |
