/**
 * Frontend WebSocket Client Integration
 * Example: How to integrate with chat widget
 */

import { io } from 'socket.io-client';

class WebSocketClient {
  constructor(url = 'http://localhost:3001') {
    this.url = url;
    this.socket = null;
    this.sessionId = null;
    this.connected = false;
    this.messageCallbacks = [];
    this.progressCallbacks = [];
  }

  /**
   * Connect to WebSocket server
   */
  connect(sessionId, propertyId, propertyName) {
    this.sessionId = sessionId;

    // Create socket connection
    this.socket = io(this.url, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 10
    });

    // Setup event listeners
    this.setupListeners(propertyId, propertyName);

    return new Promise((resolve, reject) => {
      this.socket.on('connect', () => {
        console.log('✅ Connected to WebSocket server');
        this.connected = true;
        resolve();
      });

      this.socket.on('connect_error', (error) => {
        console.error('❌ Connection error:', error);
        reject(error);
      });
    });
  }

  /**
   * Setup event listeners
   */
  setupListeners(propertyId, propertyName) {
    // Connection established
    this.socket.on('connect', () => {
      console.log('🔌 Socket connected, joining session...');
      
      // Join session room
      this.socket.emit('join', {
        sessionId: this.sessionId,
        propertyId,
        userId: this.getUserId()
      });
    });

    // Joined session confirmation
    this.socket.on('joined', (data) => {
      console.log('✅ Joined session:', data);
    });

    // Incoming AI messages
    this.socket.on('message', (data) => {
      console.log('📨 Received message:', data);
      this.messageCallbacks.forEach(callback => callback(data));
    });

    // Progress updates
    this.socket.on('progress', (data) => {
      console.log('📊 Progress:', data);
      this.progressCallbacks.forEach(callback => callback(data));
    });

    // Typing indicator
    this.socket.on('typing', (data) => {
      console.log('✍️  Typing:', data.isTyping);
      // Update UI to show typing indicator
      this.showTypingIndicator(data.isTyping);
    });

    // Message sent acknowledgment
    this.socket.on('message_sent', (data) => {
      console.log('✅ Message sent:', data);
    });

    // Errors
    this.socket.on('error', (error) => {
      console.error('❌ Socket error:', error);
    });

    // Disconnection
    this.socket.on('disconnect', (reason) => {
      console.log('🔌 Disconnected:', reason);
      this.connected = false;
    });

    // Reconnection
    this.socket.on('reconnect', (attemptNumber) => {
      console.log('🔄 Reconnected after', attemptNumber, 'attempts');
      this.connected = true;
    });
  }

  /**
   * Send a message
   */
  sendMessage(message, metadata = {}) {
    if (!this.socket || !this.connected) {
      console.error('❌ Not connected to WebSocket');
      return false;
    }

    this.socket.emit('message', {
      sessionId: this.sessionId,
      message,
      metadata: {
        ...metadata,
        timestamp: new Date().toISOString()
      }
    });

    return true;
  }

  /**
   * Send typing indicator
   */
  sendTypingIndicator(isTyping) {
    if (!this.socket || !this.connected) return;

    this.socket.emit('typing', {
      sessionId: this.sessionId,
      isTyping
    });
  }

  /**
   * Register message callback
   */
  onMessage(callback) {
    this.messageCallbacks.push(callback);
  }

  /**
   * Register progress callback
   */
  onProgress(callback) {
    this.progressCallbacks.push(callback);
  }

  /**
   * Disconnect
   */
  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.connected = false;
    }
  }

  /**
   * Get or create user ID
   */
  getUserId() {
    let userId = localStorage.getItem('userId');
    if (!userId) {
      userId = 'user-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
      localStorage.setItem('userId', userId);
    }
    return userId;
  }

  /**
   * Show typing indicator (implement in your UI)
   */
  showTypingIndicator(isTyping) {
    const indicator = document.getElementById('typing-indicator');
    if (indicator) {
      indicator.style.display = isTyping ? 'block' : 'none';
    }
  }
}

// ==========================================
// USAGE EXAMPLE (React Component)
// ==========================================

export function ChatWidget({ propertyId, propertyName }) {
  const [messages, setMessages] = React.useState([]);
  const [progress, setProgress] = React.useState(null);
  const [inputValue, setInputValue] = React.useState('');
  const wsClient = React.useRef(null);

  React.useEffect(() => {
    // Initialize WebSocket client
    const sessionId = getOrCreateSessionId();
    wsClient.current = new WebSocketClient('http://localhost:3001');

    // Connect
    wsClient.current.connect(sessionId, propertyId, propertyName).then(() => {
      console.log('Connected to chat server!');
    }).catch((error) => {
      console.error('Failed to connect:', error);
    });

    // Listen for messages
    wsClient.current.onMessage((data) => {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: data.message || data.content,
        timestamp: data.timestamp
      }]);
      setProgress(null); // Clear progress
    });

    // Listen for progress
    wsClient.current.onProgress((data) => {
      setProgress(data);
    });

    // Cleanup on unmount
    return () => {
      wsClient.current?.disconnect();
    };
  }, [propertyId, propertyName]);

  const handleSendMessage = () => {
    if (!inputValue.trim()) return;

    // Add user message to UI
    setMessages(prev => [...prev, {
      role: 'user',
      content: inputValue,
      timestamp: new Date().toISOString()
    }]);

    // Send via WebSocket
    wsClient.current.sendMessage(inputValue, { propertyName });

    // Clear input
    setInputValue('');
  };

  return (
    <div className="chat-widget">
      {/* Messages */}
      <div className="messages">
        {messages.map((msg, idx) => (
          <div key={idx} className={`message ${msg.role}`}>
            <div className="content">{msg.content}</div>
            <div className="timestamp">{formatTime(msg.timestamp)}</div>
          </div>
        ))}

        {/* Progress indicator */}
        {progress && (
          <div className="progress">
            <span className="icon">{progress.icon}</span>
            <span className="text">{progress.message}</span>
            {progress.progressPercent && (
              <div className="bar">
                <div 
                  className="fill" 
                  style={{ width: `${progress.progressPercent}%` }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Input */}
      <div className="input-area">
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyPress={(e) => e.key === 'Enter' && handleSendMessage()}
          placeholder="Type your message..."
        />
        <button onClick={handleSendMessage}>Send</button>
      </div>
    </div>
  );
}

// Helper: Get or create session ID
function getOrCreateSessionId() {
  let sessionId = sessionStorage.getItem('chatSessionId');
  if (!sessionId) {
    sessionId = 'session-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
    sessionStorage.setItem('chatSessionId', sessionId);
  }
  return sessionId;
}

// Helper: Format timestamp
function formatTime(timestamp) {
  const date = new Date(timestamp);
  return date.toLocaleTimeString('en-US', { 
    hour: '2-digit', 
    minute: '2-digit' 
  });
}

// ==========================================
// VANILLA JS EXAMPLE (No React)
// ==========================================

// Initialize
const wsClient = new WebSocketClient('http://localhost:3001');
const sessionId = 'session-' + Date.now();

// Connect
wsClient.connect(sessionId, 'property-123', 'Grand Hotel').then(() => {
  console.log('Connected!');

  // Listen for messages
  wsClient.onMessage((data) => {
    console.log('AI Response:', data.message);
    displayMessage(data.message, 'assistant');
  });

  // Listen for progress
  wsClient.onProgress((data) => {
    console.log('Progress:', data.message);
    showProgress(data.message, data.progressPercent);
  });
});

// Send message
document.getElementById('send-btn').addEventListener('click', () => {
  const input = document.getElementById('message-input');
  const message = input.value.trim();
  
  if (message) {
    displayMessage(message, 'user');
    wsClient.sendMessage(message);
    input.value = '';
  }
});

function displayMessage(content, role) {
  const messagesDiv = document.getElementById('messages');
  const messageDiv = document.createElement('div');
  messageDiv.className = `message ${role}`;
  messageDiv.textContent = content;
  messagesDiv.appendChild(messageDiv);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

function showProgress(message, percent) {
  const progressDiv = document.getElementById('progress');
  progressDiv.textContent = message;
  progressDiv.style.display = 'block';
  
  if (percent === 100) {
    setTimeout(() => {
      progressDiv.style.display = 'none';
    }, 1000);
  }
}

export default WebSocketClient;
