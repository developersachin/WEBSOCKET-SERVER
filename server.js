/**
 * AI Assistant WebSocket Server
 * Real-time communication server for AI chat assistant
 * Handles WebSocket connections and provides REST API for n8n integration
 */

require("dotenv").config();
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const axios = require("axios");
const winston = require("winston");

// Configuration
const PORT = process.env.PORT || 3001;
const NODE_ENV = process.env.NODE_ENV || "development";
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",")
  : ["http://localhost:3000", "http://localhost:5173"];
const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL;
const LOG_LEVEL = process.env.LOG_LEVEL || "info";

// Logger setup
const logger = winston.createLogger({
  level: LOG_LEVEL,
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.printf(({ timestamp, level, message, ...meta }) => {
      const metaStr = Object.keys(meta).length ? JSON.stringify(meta) : "";
      return `[${timestamp}] ${level.toUpperCase()}: ${message} ${metaStr}`;
    })
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      ),
    }),
  ],
});

// Initialize Express app
const app = express();
const server = http.createServer(app);

// CORS configuration
app.use(
  cors({
    origin: ALLOWED_ORIGINS,
    credentials: true,
  })
);

app.use(express.json());

// Initialize Socket.io
const io = new Server(server, {
  cors: {
    origin: ALLOWED_ORIGINS,
    methods: ["GET", "POST"],
    credentials: true,
  },
  transports: ["websocket", "polling"],
});

// Session Manager Class
class SessionManager {
  constructor() {
    this.sessions = new Map(); // sessionId -> { socketId, connectedAt, lastActivity }
    this.sockets = new Map(); // socketId -> sessionId
  }

  addSession(sessionId, socketId) {
    this.sessions.set(sessionId, {
      socketId,
      connectedAt: new Date(),
      lastActivity: new Date(),
    });
    this.sockets.set(socketId, sessionId);
    logger.info(`Session added: ${sessionId} -> ${socketId}`);
  }

  removeSession(sessionId) {
    const session = this.sessions.get(sessionId);
    if (session) {
      this.sockets.delete(session.socketId);
      this.sessions.delete(sessionId);
      logger.info(`Session removed: ${sessionId}`);
    }
  }

  removeSocket(socketId) {
    const sessionId = this.sockets.get(socketId);
    if (sessionId) {
      this.sessions.delete(sessionId);
      this.sockets.delete(socketId);
      logger.info(`Socket removed: ${socketId} (session: ${sessionId})`);
    }
  }

  getSocketId(sessionId) {
    const session = this.sessions.get(sessionId);
    return session ? session.socketId : null;
  }

  getSessionId(socketId) {
    return this.sockets.get(socketId);
  }

  updateActivity(sessionId) {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.lastActivity = new Date();
    }
  }

  getActiveSessions() {
    return Array.from(this.sessions.entries()).map(([sessionId, data]) => ({
      sessionId,
      socketId: data.socketId,
      connectedAt: data.connectedAt,
      lastActivity: data.lastActivity,
    }));
  }

  isSessionActive(sessionId) {
    return this.sessions.has(sessionId);
  }
}

const sessionManager = new SessionManager();

// Helper function to check if n8n is available
function isN8nConfigured() {
  return (
    N8N_WEBHOOK_URL &&
    N8N_WEBHOOK_URL !== "undefined" &&
    N8N_WEBHOOK_URL !== "null" &&
    !N8N_WEBHOOK_URL.includes("your-n8n-instance")
  );
}

// Helper function to forward message to n8n
async function forwardToN8n(data) {
  if (!isN8nConfigured()) {
    logger.debug("n8n not configured - skipping forward");
    return null;
  }

  try {
    const response = await axios.post(N8N_WEBHOOK_URL, data, {
      timeout: 30000, // 30 second timeout
      headers: {
        "Content-Type": "application/json",
      },
    });
    logger.info("Message forwarded to n8n successfully");
    return response.data;
  } catch (error) {
    if (error.code === "ECONNREFUSED") {
      logger.warn(
        "n8n is not running (connection refused) - this is expected for local testing"
      );
    } else {
      logger.error("Error forwarding to n8n:", error.message);
    }
    return null;
  }
}

// ============================================
// WEBSOCKET EVENT HANDLERS
// ============================================

io.on("connection", (socket) => {
  logger.info(`New client connected: ${socket.id}`);

  // Handle session join
  socket.on("join", (data) => {
    const { sessionId } = data;

    if (!sessionId) {
      socket.emit("error", { message: "sessionId is required" });
      return;
    }

    // Join socket room
    socket.join(sessionId);

    // Track session
    sessionManager.addSession(sessionId, socket.id);

    logger.info(`Client ${socket.id} joined session: ${sessionId}`);

    // Send confirmation
    socket.emit("joined", {
      sessionId,
      message: "Connected to session",
      timestamp: new Date().toISOString(),
    });
  });

  // Handle incoming message from client
  socket.on("message", async (data) => {
    try {
      logger.info(`Message received from ${socket.id}:`, data);

      const sessionId =
        data.sessionId || sessionManager.getSessionId(socket.id);

      if (!sessionId) {
        socket.emit("error", { message: "No active session found" });
        return;
      }

      // Update activity
      sessionManager.updateActivity(sessionId);

      // Prepare data for n8n
      const n8nPayload = {
        sessionId,
        message: data.message,
        userId: socket.id,
        propertyId: data.propertyId || "default",
        timestamp: new Date().toISOString(),
      };

      // Forward to n8n (if configured)
      const n8nResponse = await forwardToN8n(n8nPayload);

      if (n8nResponse) {
        logger.info("Received response from n8n");
        // n8n will send response back via POST /send endpoint
      } else {
        // Test mode: Echo back the message
        logger.info("Running in test mode - echoing message back");
        socket.emit("message", {
          type: "response",
          data: {
            message: `Echo: ${data.message}`,
            timestamp: new Date().toISOString(),
            testMode: true,
          },
        });
      }
    } catch (error) {
      logger.error("Error processing message:", error);
      socket.emit("error", {
        message: "Failed to process message",
        error: error.message,
      });
    }
  });

  // Handle typing indicator
  socket.on("typing", (data) => {
    const { sessionId, isTyping } = data;
    logger.debug(`Typing indicator from ${socket.id}: ${isTyping}`);

    if (sessionId) {
      // Broadcast typing status to all clients in session (except sender)
      socket.to(sessionId).emit("typing", {
        userId: socket.id,
        isTyping,
        timestamp: new Date().toISOString(),
      });
    }
  });

  // Handle disconnect
  socket.on("disconnect", (reason) => {
    logger.info(`Client disconnected: ${socket.id} (reason: ${reason})`);
    sessionManager.removeSocket(socket.id);
  });

  // Handle errors
  socket.on("error", (error) => {
    logger.error(`Socket error for ${socket.id}:`, error);
  });
});

// ============================================
// REST API ENDPOINTS
// ============================================

// Health check endpoint
app.get("/health", (req, res) => {
  const health = {
    status: "ok",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    connections: io.engine.clientsCount,
    activeSessions: sessionManager.getActiveSessions().length,
    n8nConfigured: isN8nConfigured(),
    environment: NODE_ENV,
  };

  logger.debug("Health check:", health);
  res.json(health);
});

// Get active sessions
app.get("/sessions", (req, res) => {
  const sessions = sessionManager.getActiveSessions();
  res.json({
    activeSessions: sessions.length,
    sessions,
  });
});

// Send message to specific session (used by n8n)
app.post("/send", (req, res) => {
  const { sessionId, type, data } = req.body;

  if (!sessionId) {
    return res.status(400).json({ error: "sessionId is required" });
  }

  if (!sessionManager.isSessionActive(sessionId)) {
    return res.status(404).json({
      error: "Session not found or inactive",
      sessionId,
    });
  }

  try {
    // Emit to specific session
    io.to(sessionId).emit("message", {
      type: type || "message",
      data: data || {},
      timestamp: new Date().toISOString(),
    });

    logger.info(`Message sent to session ${sessionId}`);

    res.json({
      success: true,
      message: `Message sent to session ${sessionId}`,
    });
  } catch (error) {
    logger.error("Error sending message:", error);
    res.status(500).json({
      error: "Failed to send message",
      details: error.message,
    });
  }
});

// Send progress update to specific session (used by n8n)
app.post("/progress", (req, res) => {
  const { sessionId, message, progressPercent, status } = req.body;

  if (!sessionId) {
    return res.status(400).json({ error: "sessionId is required" });
  }

  if (!sessionManager.isSessionActive(sessionId)) {
    return res.status(404).json({
      error: "Session not found or inactive",
      sessionId,
    });
  }

  try {
    // Emit progress update
    io.to(sessionId).emit("progress", {
      message: message || "Processing...",
      progressPercent: progressPercent || 0,
      status: status || "processing",
      timestamp: new Date().toISOString(),
    });

    logger.debug(
      `Progress update sent to session ${sessionId}: ${progressPercent}%`
    );

    res.json({
      success: true,
      message: "Progress update sent",
    });
  } catch (error) {
    logger.error("Error sending progress update:", error);
    res.status(500).json({
      error: "Failed to send progress update",
      details: error.message,
    });
  }
});

// Send typing indicator to specific session (used by n8n)
app.post("/typing", (req, res) => {
  const { sessionId, isTyping } = req.body;

  if (!sessionId) {
    return res.status(400).json({ error: "sessionId is required" });
  }

  if (!sessionManager.isSessionActive(sessionId)) {
    return res.status(404).json({
      error: "Session not found or inactive",
      sessionId,
    });
  }

  try {
    // Emit typing indicator
    io.to(sessionId).emit("typing", {
      isTyping: isTyping !== false, // Default to true
      timestamp: new Date().toISOString(),
    });

    logger.debug(`Typing indicator sent to session ${sessionId}: ${isTyping}`);

    res.json({
      success: true,
      message: "Typing indicator sent",
    });
  } catch (error) {
    logger.error("Error sending typing indicator:", error);
    res.status(500).json({
      error: "Failed to send typing indicator",
      details: error.message,
    });
  }
});

// Broadcast message to all connected clients
app.post("/broadcast", (req, res) => {
  const { type, data } = req.body;

  try {
    io.emit("message", {
      type: type || "broadcast",
      data: data || {},
      timestamp: new Date().toISOString(),
    });

    logger.info("Broadcast message sent to all clients");

    res.json({
      success: true,
      message: "Broadcast sent",
      recipients: io.engine.clientsCount,
    });
  } catch (error) {
    logger.error("Error broadcasting message:", error);
    res.status(500).json({
      error: "Failed to broadcast message",
      details: error.message,
    });
  }
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: "Endpoint not found",
    path: req.path,
    method: req.method,
  });
});

// Error handler
app.use((err, req, res, next) => {
  logger.error("Express error:", err);
  res.status(500).json({
    error: "Internal server error",
    message: err.message,
  });
});

// ============================================
// START SERVER
// ============================================

server.listen(PORT, () => {
  logger.info("=".repeat(60));
  logger.info("🚀 WebSocket Server starting...");
  logger.info("=".repeat(60));
  logger.info(`✅ WebSocket Server running on port ${PORT}`);
  logger.info(`✅ Environment: ${NODE_ENV}`);
  logger.info(`✅ Health check available at http://localhost:${PORT}/health`);
  logger.info(`🔌 WebSocket endpoint: ws://localhost:${PORT}`);
  logger.info(`📊 REST API endpoints:`);
  logger.info(`   - POST /send        → Send message to session`);
  logger.info(`   - POST /progress    → Send progress update`);
  logger.info(`   - POST /typing      → Send typing indicator`);
  logger.info(`   - POST /broadcast   → Broadcast to all clients`);
  logger.info(`   - GET  /health      → Health check`);
  logger.info(`   - GET  /sessions    → Active sessions`);

  if (isN8nConfigured()) {
    logger.info(`✅ n8n webhook configured: ${N8N_WEBHOOK_URL}`);
  } else {
    logger.warn(`⚠️  n8n webhook not configured - running in TEST MODE`);
    logger.warn(`   Messages will be echoed back for testing`);
    logger.warn(`   Set N8N_WEBHOOK_URL in .env to enable n8n integration`);
  }

  logger.info("=".repeat(60));
});

// Graceful shutdown
process.on("SIGTERM", () => {
  logger.info("SIGTERM received, closing server gracefully...");
  server.close(() => {
    logger.info("Server closed");
    process.exit(0);
  });
});

process.on("SIGINT", () => {
  logger.info("\nSIGINT received, closing server gracefully...");
  server.close(() => {
    logger.info("Server closed");
    process.exit(0);
  });
});

// Handle uncaught exceptions
process.on("uncaughtException", (error) => {
  logger.error("Uncaught Exception:", error);
  process.exit(1);
});

process.on("unhandledRejection", (reason, promise) => {
  logger.error("Unhandled Rejection at:", promise, "reason:", reason);
  process.exit(1);
});

module.exports = { app, server, io, sessionManager };
