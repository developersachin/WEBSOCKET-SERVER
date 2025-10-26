# 🚀 WebSocket Server - Quick Start Guide

## ⚡ 5-Minute Setup

### Step 1: Install Dependencies (1 min)

```bash
cd websocket-server
npm install
```

### Step 2: Configure Environment (1 min)

```bash
cp .env.example .env
nano .env
```

**Update these values:**
```env
PORT=3001
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173
N8N_WEBHOOK_URL=https://your-n8n-instance.com/webhook
```

### Step 3: Start Server (30 seconds)

```bash
npm start
```

### Step 4: Test Connection (30 seconds)

```bash
# Open new terminal
npm run test
```

### Step 5: Check Health (30 seconds)

```bash
curl http://localhost:3001/health
```

**Expected Response:**
```json
{
  "status": "healthy",
  "uptime": 5,
  "activeSessions": 1,
  "totalConnections": 1
}
```

---

## ✅ Verification Checklist

- [ ] Server starts without errors
- [ ] Health check returns 200 OK
- [ ] Test client connects successfully
- [ ] No CORS errors in browser console

---

## 🔗 Next Steps

1. **Deploy to Production**
   - Option A: Use PM2 (recommended)
   - Option B: Use Docker
   - Option C: Deploy to Railway/Render

2. **Integrate with n8n**
   - Update n8n workflows to use WebSocket endpoints
   - Test message flow

3. **Build Frontend**
   - Use `client-example.js` as reference
   - Integrate with Base44 widget

---

## 🐛 Common Issues

### Port Already in Use

```bash
# Find process using port 3001
lsof -i :3001

# Kill process
kill -9 <PID>
```

### CORS Errors

Add your frontend URL to `.env`:
```env
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173,https://yoursite.com
```

### Connection Timeout

Check firewall rules:
```bash
# Allow port 3001
sudo ufw allow 3001
```

---

## 📊 Production Deployment

### Option 1: PM2 (Recommended)

```bash
# Install PM2
npm install -g pm2

# Start with PM2
pm2 start server.js --name websocket-server

# Save PM2 configuration
pm2 save

# Setup auto-restart on reboot
pm2 startup
```

### Option 2: Docker

```bash
# Build
docker build -t websocket-server .

# Run
docker run -d -p 3001:3001 --env-file .env websocket-server
```

### Option 3: Railway (Cloud)

```bash
# Install Railway CLI
npm install -g @railway/cli

# Login
railway login

# Deploy
railway up
```

---

## 🎯 Integration with n8n

Update your n8n HTTP Request nodes:

**Send Message Endpoint:**
```
URL: http://your-server:3001/send
Method: POST
Body:
{
  "sessionId": "{{ $json.sessionId }}",
  "type": "message",
  "data": {
    "message": "{{ $json.response }}"
  }
}
```

**Send Progress Endpoint:**
```
URL: http://your-server:3001/progress
Method: POST
Body:
{
  "sessionId": "{{ $json.sessionId }}",
  "message": "🔍 Searching hotels...",
  "progressPercent": 50
}
```

---

## 📞 Support

**Logs:**
```bash
pm2 logs websocket-server
```

**Restart:**
```bash
pm2 restart websocket-server
```

**Health Check:**
```bash
curl http://localhost:3001/health
```

---

**Ready to go!** 🎉
