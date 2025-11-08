/*
  script.js
  Frontend-only chat app with:
  - Rooms & messages stored in localStorage (persistence)
  - Multi-tab sync via BroadcastChannel with localStorage fallback
  - Rule-based bot (Zuno) replies with small delays
  - Clean, human-style comments and readable code
*/

/* ============================
   DOM references (IDs from index.html)
   ============================ */
const joinScreen = document.getElementById('joinScreen');
const chatScreen = document.getElementById('chatScreen');
const nameInput = document.getElementById('nameInput');
const roomSelect = document.getElementById('roomSelect');
const newRoomInput = document.getElementById('newRoomInput');
const createRoomBtn = document.getElementById('createRoomBtn');
const joinBtn = document.getElementById('joinBtn');
const leaveBtn = document.getElementById('leaveBtn');
const messagesEl = document.getElementById('messages');
const messageInput = document.getElementById('messageInput');
const composer = document.getElementById('composer');
const activeRoomName = document.getElementById('activeRoomName');
const activeRoomBadge = document.getElementById('activeRoomBadge');
const activeUserName = document.getElementById('activeUserName');

/* ============================
   Persistence keys & utilities
   ============================ */
const LS_ROOMS = 'frontendchat.rooms.v1';
const LS_MESSAGES = 'frontendchat.messages.v1';
const CHANNEL_NAME = 'frontendchat_channel_v1';

// Simple helper to read/write JSON to localStorage
function saveJSON(key, obj) {
  try { localStorage.setItem(key, JSON.stringify(obj)); }
  catch (e) { console.error('saveJSON failed', e); }
}
function loadJSON(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch (e) { return fallback; }
}

/* ============================
   App state
   ============================ */
let myName = '';
let currentRoom = '';
let senderId = Math.random().toString(36).slice(2, 9); // unique per tab to avoid re-processing own broadcasts

// Rooms list and messages store (persisted)
let rooms = loadJSON(LS_ROOMS, {});        // { roomName: { createdAt } }
let messages = loadJSON(LS_MESSAGES, {});  // { roomName: [ { id, author, text, time, senderId } ] }

/* Ensure at least a default room exists */
if (Object.keys(rooms).length === 0) {
  rooms['general'] = { createdAt: Date.now() };
  saveJSON(LS_ROOMS, rooms);
}

/* ============================
   BroadcastChannel with localStorage fallback
   ============================ */
let bc = null;
const canBroadcast = ('BroadcastChannel' in window);
if (canBroadcast) {
  try { bc = new BroadcastChannel(CHANNEL_NAME); }
  catch (e) { bc = null; }
}

function broadcast(payload) {
  // include a short timestamp
  const msg = { ...payload, ts: Date.now() };
  if (bc) {
    try { bc.postMessage(msg); } catch (e) { console.warn('BC post failed', e); }
  } else {
    // fallback: write to localStorage key (triggers 'storage' in other tabs)
    try { localStorage.setItem(CHANNEL_NAME, JSON.stringify(msg)); }
    catch (e) { console.warn('localStorage post failed', e); }
  }
}

/* Listen for cross-tab events */
if (bc) {
  bc.onmessage = (ev) => handleIncomingEvent(ev.data);
}
window.addEventListener('storage', (ev) => {
  if (!ev.key) return;
  if (ev.key === CHANNEL_NAME && ev.newValue) {
    try {
      const payload = JSON.parse(ev.newValue);
      handleIncomingEvent(payload);
    } catch (e) {}
  }
  // Also react to rooms/messages key changes (when another tab updates persisted data)
  if (ev.key === LS_ROOMS) {
    rooms = loadJSON(LS_ROOMS, {});
    renderRoomOptions();
    renderRoomList();
  }
  if (ev.key === LS_MESSAGES) {
    messages = loadJSON(LS_MESSAGES, {});
    if (currentRoom) renderMessages();
  }
});

/* ============================
   Bot rules (cleaned rules)
   ============================ */
const botRules = [
  { test: /^(hi|hey|hello|yo|hey there)\b/i, reply: "Hey there! How can I help you?" },
  { test: /^\s*i\s*$/i, reply: "Hey — did you mean to say something? Tell me how I can help." },
  { test: /\b(help|assist).*(schedule|timetable|routine|manage my schedule|manage my routine)\b/i,
    reply: "Yeah, sure — send me your upcoming tasks and which days they fall on. I'll help you build a simple day-wise routine." },
  { test: /\b(college|assignments|internship|internships|coding|coding practice|cooking|event|class|tasks pending)\b/i,
    reply: "That sounds exhausting, but don't worry — I can help. Let's organize tasks day-by-day. Try to focus on one main task per day and spread the rest across the week." },
  { test: /\b(thanks|thank you|thx|ty)\b/i, reply: "You're welcome — I'm glad I could help!" },
  { test: /\b(great|awesome|nice|perfect).*(thanks|thank you)?\b/i, reply: "I'm glad you like it — no worries, it's my job to help." },
  { test: /\b(your name|who are you|what are you called)\b/i, reply: "I'm Zuno — your friendly chat buddy. 🙂" },
  { test: /\b(bye|goodbye|see you|later)\b/i, reply: "Goodbye! Take care and best of luck with your tasks." },
  { test: /\b(how).*(manage|organize|plan|schedule)\b/i, reply: "Start with a simple plan: list tasks, set priorities, assign each task a day, and keep time blocks short. If you want, send me your tasks and I will suggest a spread." }
];
const genericReplies = [
  "Sorry, I didn't understand that. Can you rephrase?",
  "I can help with scheduling, prioritizing tasks, and simple suggestions. Try typing: 'help me to manage my schedule'.",
  "Tell me more — what tasks are you juggling this week?"
];

/* ============================
   Helpers: time, escape, pick
   ============================ */
function nowTime() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
function escapeHtml(txt) {
  const d = document.createElement('div'); d.textContent = txt; return d.innerHTML;
}
function pick(arr) { return arr[Math.floor(Math.random()*arr.length)]; }

/* ============================
   Rendering: rooms select, rooms list (if any), messages
   ============================ */
function renderRoomOptions() {
  roomSelect.innerHTML = '<option value="">Select room...</option>';
  for (const r of Object.keys(rooms)) {
    const o = document.createElement('option');
    o.value = r; o.textContent = r;
    roomSelect.appendChild(o);
  }
}
function renderRoomList() {
  // optional: could show UI list; for simplicity we ensure select stays up-to-date
  renderRoomOptions();
}

// Render messages for current room
function renderMessages() {
  messagesEl.innerHTML = '';
  const list = messages[currentRoom] || [];
  list.forEach(m => {
    const el = document.createElement('div');
    const isMe = (m.senderId === senderId) || (m.author === myName && m.senderId === undefined);
    el.className = 'msg ' + (isMe ? 'me' : 'other');
    el.innerHTML = `<div class="text">${escapeHtml(m.text)}</div><div class="meta">${escapeHtml(m.author)} • ${escapeHtml(m.time)}</div>`;
    messagesEl.appendChild(el);
  });
  // auto-scroll with tiny delay so CSS animations can run
  setTimeout(()=> { messagesEl.scrollTop = messagesEl.scrollHeight; }, 40);
}

/* ============================
   Message & room helpers (persist + broadcast)
   ============================ */
function ensureRoom(name) {
  if (!rooms[name]) {
    rooms[name] = { createdAt: Date.now() };
    saveJSON(LS_ROOMS, rooms);
    broadcast({ type: 'room-created', room: name });
    renderRoomOptions();
  }
}
function pushMessage(room, messageObj, doBroadcast = true) {
  if (!messages[room]) messages[room] = [];
  messages[room].push(messageObj);
  saveJSON(LS_MESSAGES, messages);
  if (currentRoom === room) renderMessages();

  if (doBroadcast) {
    broadcast({ type: 'new-message', room, message: messageObj });
  }
}

/* ============================
   Incoming event handler (from other tabs)
   ============================ */
function handleIncomingEvent(payload) {
  if (!payload || !payload.type) return;
  // Avoid processing our own messages if they contain same senderId and we already handled (but we handle idempotently)
  switch(payload.type) {
    case 'room-created':
      if (payload.room && !rooms[payload.room]) {
        rooms[payload.room] = { createdAt: Date.now() };
        saveJSON(LS_ROOMS, rooms);
        renderRoomOptions();
      }
      break;

    case 'new-message':
      {
        const room = payload.room;
        const msg = payload.message;
        if (!room || !msg) return;
        // Prevent duplicate if message already stored (check by id)
        messages[room] = messages[room] || [];
        const exists = messages[room].some(m => m.id === msg.id);
        if (!exists) {
          messages[room].push(msg);
          saveJSON(LS_MESSAGES, messages);
          if (currentRoom === room) renderMessages();
        }
      }
      break;

    default:
      // ignore unknown
      break;
  }
}

/* ============================
   Bot rule matching & simulated reply
   ============================ */
function determineBotReply(userText) {
  if (!userText) return null;
  const t = userText.trim();
  for (const r of botRules) {
    if (r.test.test(t)) {
      return (typeof r.reply === 'function') ? r.reply(t) : r.reply;
    }
  }
  return pick(genericReplies);
}
function scheduleBotReply(userText, replyAuthor = 'Zuno') {
  const reply = determineBotReply(userText);
  if (!reply) return;
  const delay = 700 + Math.floor(Math.random()*900);
  setTimeout(() => {
    const msg = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2,6),
      author: replyAuthor,
      text: reply,
      time: nowTime(),
      senderId: 'bot'
    };
    pushMessage(currentRoom, msg, true); // broadcast the bot message too
  }, delay);
}

/* ============================
   Event wiring: create/join/leave/send
   ============================ */
createRoomBtn.addEventListener('click', () => {
  const raw = (newRoomInput.value || '').trim();
  if (!raw) return alert('Enter a room name');
  ensureRoom(raw);
  newRoomInput.value = '';
  renderRoomOptions();
});

joinBtn.addEventListener('click', () => {
  const sel = roomSelect.value;
  if (!sel) return alert('Select a room or create one');
  myName = (nameInput.value || '').trim();
  if (!myName) return alert('Enter your name');
  joinRoom(sel);
});

function joinRoom(roomName) {
  currentRoom = roomName;
  ensureRoom(roomName); // ensure exists
  // UI: switch screens
  joinScreen.classList.add('hidden');
  joinScreen.classList.remove('active');
  chatScreen.classList.remove('hidden');
  chatScreen.classList.add('active');
  activeRoomName.textContent = currentRoom;
  activeRoomBadge.textContent = currentRoom[0] ? currentRoom[0].toUpperCase() : '#';
  activeUserName.textContent = `You: ${myName}`;
  // load messages if any and render
  messages = loadJSON(LS_MESSAGES, messages);
  if (!messages[currentRoom]) messages[currentRoom] = [];
  renderMessages();
  // broadcast join (optional: could be used to show system message)
  broadcast({ type: 'user-joined', room: currentRoom, name: myName, senderId });
}

leaveBtn.addEventListener('click', () => {
  // lighten chat UI back to join screen
  currentRoom = '';
  chatScreen.classList.add('hidden');
  chatScreen.classList.remove('active');
  joinScreen.classList.remove('hidden');
  joinScreen.classList.add('active');
});

/* Send messages */
composer.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const txt = (messageInput.value || '').trim();
  if (!txt || !currentRoom) return;
  // create message object and persist
  const msgObj = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2,6),
    author: myName,
    text: txt,
    time: nowTime(),
    senderId
  };
  pushMessage(currentRoom, msgObj, true);

  // Bot simulates reply based on content
  scheduleBotReply(txt);

  messageInput.value = '';
  messageInput.focus();
});

/* ============================
   Init & rendering on load
   ============================ */
function startupRender() {
  renderRoomOptions();
  renderRoomList();
  // If there are persisted messages and last joined room, we could auto-open — but keep it explicit for user
}
startupRender();

/* ============================
   Small improvements:
   - Clicking a room name in the select and pressing Enter joins quickly
   - Allow double click to join
   ============================ */
roomSelect.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    joinBtn.click();
  }
});
roomSelect.addEventListener('dblclick', () => {
  if (roomSelect.value) joinBtn.click();
});

/* ============================
   Notes:
   - This is frontend-only. BroadcastChannel only works within same browser (or same-origin) tabs.
   - For true cross-device realtime you would replace `broadcast()` with a WebSocket/Socket.io server.
   - You can extend botRules to add more special-case replies or dynamic behavior.
   ============================ */
