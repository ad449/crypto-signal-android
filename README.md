# Crypto Signal Pro — Android App

Fully standalone Android APK — no server, no Termux, no connection to any PC.
Connects directly to Binance WebSocket from the phone.

**Author:** AD Veeha · Pakistan  
**Version:** 1.2.0  
**APK size:** ~75MB

---

## Features

| Feature | Details |
|---|---|
| **All timeframes** | 15m · 30m · 4h · 6h |
| **All strategies** | EMA Bull Pullback · EMA Bear Pullback · RSI Confluence |
| **Demo trading** | $200 paper account, $10 × 5x leverage, auto-opens on signal |
| **Background scanning** | Keeps scanning even when screen off |
| **Smart candle cache** | SQLite on-device — instant restart after first run |
| **Market Intelligence** | 5-regime classifier (Trending Bull → Trending Bear) |
| **Near Signals** | Shows top 5 pairs closest to triggering |
| **Push notifications** | Instant alert when signal fires |

## Screens

- **📡 Signals** — Live signals + "Pairs to Watch" near-signal list
- **🌍 Market** — Regime classification, indicators, near signals
- **📊 Performance** — Win rate, equity curve, signal history
- **💹 Demo** — Paper trading account, open positions, trade history
- **⚙️ Settings** — Confidence threshold, strategy toggles

---

## Install APK (easiest)

Download the latest APK from [Releases](https://github.com/ad449/crypto-signal-android/releases) and install directly on your Android phone.

Enable **Install from unknown sources** in Android Settings if prompted.

---

## Build from Source

### Prerequisites

```bash
# Java 21
sudo apt install openjdk-21-jdk

# Node.js 18
nvm install 18 && nvm use 18

# Android SDK (download cmdline-tools)
mkdir -p ~/android-sdk/cmdline-tools/latest
# Extract cmdline-tools zip here
export ANDROID_HOME=~/android-sdk
sdkmanager "platforms;android-34" "build-tools;34.0.0"

# Gradle 8.3
wget https://services.gradle.org/distributions/gradle-8.3-bin.zip
unzip gradle-8.3-bin.zip -d ~/
export PATH="~/gradle-8.3/bin:$PATH"
```

### Install dependencies

```bash
npm install --legacy-peer-deps
```

### Build APK

```bash
export ANDROID_HOME=~/android-sdk
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64

cd android
gradle assembleRelease \
  --no-daemon \
  --max-workers=2 \
  -Dorg.gradle.jvmargs="-Xmx4g" \
  -PANDROID_HOME=$ANDROID_HOME
```

APK output: `android/app/build/outputs/apk/release/app-release.apk`

---

## How it works

```
Android Phone
├── React Native UI (TypeScript)
│   ├── SignalsScreen    — live signals + near-signal pairs
│   ├── MarketScreen     — 5-regime market classifier
│   ├── PerformanceScreen— win rate, equity curve
│   ├── DemoScreen       — paper trading account
│   └── SettingsScreen   — configure thresholds
│
├── Engine (TypeScript — runs 24/7)
│   ├── websocket.ts     — connects to Binance directly (no middleman)
│   ├── strategyBull.ts  — EMA Bull Pullback (LONG, all TFs)
│   ├── strategyBear.ts  — EMA Bear Pullback (SHORT, all TFs)
│   ├── strategyRSI.ts   — RSI Confluence (LONG+SHORT, all TFs)
│   ├── marketClassifier — 5-regime market detector
│   ├── mlScorer.ts      — 39-feature weighted ML scorer
│   ├── demoTrader.ts    — paper trading engine
│   └── indicators.ts    — EMA, RSI, MACD, ATR, ADX (pure TS)
│
└── SQLite (expo-sqlite)
    ├── signals table    — all fired signals
    └── candle_cache     — 252 streams, instant restart
```

---

## Strategies

| Strategy | Timeframes | Direction | Trigger |
|---|---|---|---|
| EMA Bear Pullback | 15m/30m/4h/6h | SHORT | Price bounces into EMA21/50, RSI 42-58, MACD neg, bearish pattern |
| EMA Bull Pullback | 15m/30m/4h/6h | LONG  | Price pulls into EMA21/50, RSI oversold, MACD flip, bullish pattern |
| RSI Confluence   | 15m/30m/4h/6h | BOTH  | RSI ≤33 (oversold) or ≥67 (overbought) + candle pattern |

All signals pass through a 39-feature ML scorer (threshold: 0.60).

---

## Demo Trading

- **Starting balance:** $200
- **Margin per trade:** $10 (5% of account)
- **Leverage:** 5x ($50 notional)
- **Auto-opens:** Every signal automatically opens a demo trade
- **SL/TP checker:** Every 10 seconds with live Binance prices
- **Trailing stop:** Activates at defined R, trails below peak
- **Max positions:** 5 simultaneous

---

## Related

- **Linux Signal Engine:** [crypto-signal-pro](https://github.com/ad449/crypto-signal-pro) — Python FastAPI server scanning 340+ pairs
- **Live website:** [crypto-trading-signals-eta.vercel.app](https://crypto-trading-signals-eta.vercel.app)
