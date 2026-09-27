#!/data/data/com.termux/files/usr/bin/bash
# ═══════════════════════════════════════════════════════════════
#  Crypto Signal Pro — Termux One-Time Setup
#  Run once: bash termux-setup.sh
# ═══════════════════════════════════════════════════════════════
set -e
echo ""; echo "╔══════════════════════════════════════════╗"
echo "║   Crypto Signal Pro — Android Setup      ║"
echo "╚══════════════════════════════════════════╝"; echo ""

echo "📦 Step 1: Update packages..."
pkg update -y && pkg upgrade -y

echo "📦 Step 2: Install dependencies..."
pkg install -y python git clang make libffi openssl

echo "🐍 Step 3: Install Python packages..."
pip install --upgrade pip
pip install fastapi "uvicorn[standard]" aiohttp numpy requests python-multipart

echo "📊 Step 4: Install TA-Lib..."
pip install ta-lib-binary 2>/dev/null && echo "  ✅ ta-lib-binary installed" || {
    echo "  ⚠️  ta-lib-binary failed, trying pandas-ta..."
    pip install pandas-ta
}

echo "📁 Step 5: Setup engine folder..."
mkdir -p ~/crypto-engine
mkdir -p ~/.termux/boot

echo "📋 Step 6: Copy engine from sdcard..."
if [ -d "/sdcard/crypto-engine" ]; then
    cp -r /sdcard/crypto-engine/* ~/crypto-engine/
    echo "  ✅ Engine files copied from /sdcard/crypto-engine/"
else
    echo "  ⚠️  Put these files in /sdcard/crypto-engine/ then re-run:"
    echo "     main.py  strategy_rsi_confluence.py  trader.py"
    echo "     guard.py  db.py  bot_config.json"
fi

echo "🚀 Step 7: Create start script..."
cat > ~/crypto-engine/start.sh << 'START'
#!/data/data/com.termux/files/usr/bin/bash
echo "🔒 Acquiring wake lock..."
termux-wake-lock
echo "🚀 Starting Crypto Signal Engine on port 8732..."
cd ~/crypto-engine
python3 main.py
START
chmod +x ~/crypto-engine/start.sh

echo "⚙️  Step 8: Setup auto-start on Termux boot..."
cat > ~/.termux/boot/start-engine.sh << 'BOOT'
#!/data/data/com.termux/files/usr/bin/bash
termux-wake-lock
sleep 15
cd ~/crypto-engine
python3 main.py >> ~/crypto-engine/engine.log 2>&1 &
BOOT
chmod +x ~/.termux/boot/start-engine.sh

echo ""
echo "╔══════════════════════════════════════════╗"
echo "║  ✅ Setup complete!                       ║"
echo "║                                          ║"
echo "║  Start engine:  bash ~/crypto-engine/start.sh"
echo "║  Engine URL:    http://localhost:8732    ║"
echo "║  Auto-starts on Termux boot              ║"
echo "╚══════════════════════════════════════════╝"
