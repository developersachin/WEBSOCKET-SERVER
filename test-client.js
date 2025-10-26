/**
 * Test Client for WebSocket Server
 * Run: node test-client.js
 */

const { io } = require('socket.io-client');

// Configuration
const SOCKET_URL = process.env.SOCKET_URL || 'http://localhost:3001';
const SESSION_ID = 'test-session-' + Date.now();

console.log('\n🧪 WebSocket Test Client');
console.log('========================\n');
console.log(`📍 Connecting to: ${SOCKET_URL}`);
console.log(`🆔 Session ID: ${SESSION_ID}\n`);

// Create socket connection
const socket = io(SOCKET_URL, {
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionAttempts: 5
});

// Connection events
socket.on('connect', () => {
  console.log('✅ Connected to server');
  console.log(`🔌 Socket ID: ${socket.id}\n`);

  // Join session
  console.log('📥 Joining session...');
  socket.emit('join', {
    sessionId: SESSION_ID,
    propertyId: 'test-property-123',
    userId: 'test-user-456'
  });
});

socket.on('joined', (data) => {
  console.log('✅ Joined session:', data);
  
  // Send a test message after joining
  setTimeout(() => {
    console.log('\n📤 Sending test message...');
    socket.emit('message', {
      sessionId: SESSION_ID,
      message: 'I need a hotel in Dubai for 3 nights',
      metadata: {
        propertyName: 'Test Hotel',
        timestamp: new Date().toISOString()
      }
    });
  }, 1000);
});

socket.on('message_sent', (data) => {
  console.log('✅ Message sent acknowledgment:', data);
});

// Incoming messages
socket.on('message', (data) => {
  console.log('\n📨 Received message:');
  console.log(JSON.stringify(data, null, 2));
});

// Progress updates
socket.on('progress', (data) => {
  console.log(`\n📊 Progress update: ${data.icon} ${data.message} (${data.progressPercent}%)`);
});

// Typing indicator
socket.on('typing', (data) => {
  console.log(`\n✍️  ${data.isTyping ? 'AI is typing...' : 'AI stopped typing'}`);
});

// Error handling
socket.on('error', (error) => {
  console.error('\n❌ Socket error:', error);
});

socket.on('connect_error', (error) => {
  console.error('\n❌ Connection error:', error.message);
});

socket.on('disconnect', (reason) => {
  console.log(`\n🔌 Disconnected: ${reason}`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n\n🛑 Closing connection...');
  socket.disconnect();
  setTimeout(() => {
    console.log('✅ Test client closed\n');
    process.exit(0);
  }, 500);
});

// Keep alive
setInterval(() => {
  if (socket.connected) {
    console.log(`💚 Still connected (${socket.id})`);
  } else {
    console.log('💔 Not connected');
  }
}, 10000);

console.log('⏳ Connecting...\n');
