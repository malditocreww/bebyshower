const express = require('express');
const cors = require('cors');
const app = express();

app.use(cors());
app.use(express.json());

// SSE clients connected (the baby app)
let clients = [];
// Last 20 messages queue
let messageQueue = [];

// ── SSE endpoint — app connects here to receive real-time messages ──
app.get('/listen', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  // Send any queued messages immediately on connect
  messageQueue.forEach(msg => {
    res.write(`data: ${JSON.stringify(msg)}\n\n`);
  });

  // Keep alive ping every 25s
  const ping = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  clients.push(res);

  req.on('close', () => {
    clearInterval(ping);
    clients = clients.filter(c => c !== res);
  });
});

// ── Telegram webhook endpoint ──
app.post('/telegram', (req, res) => {
  const body = req.body;
  const msg = body.message || body.channel_post;
  if (!msg || !msg.text) return res.sendStatus(200);

  const text = msg.text.trim();
  const from = msg.from
    ? (msg.from.first_name || '') + (msg.from.last_name ? ' ' + msg.from.last_name : '')
    : 'Alguien';

  const payload = {
    id: Date.now(),
    text: text,
    from: from.trim(),
    ts: new Date().toLocaleTimeString('es-AR')
  };

  // Keep last 20
  messageQueue.push(payload);
  if (messageQueue.length > 20) messageQueue.shift();

  // Broadcast to all connected apps
  const data = `data: ${JSON.stringify(payload)}\n\n`;
  clients.forEach(c => c.write(data));
  console.log(`[Telegram] ${from}: ${text}`);

  res.sendStatus(200);
});

// ── Manual push endpoint — send a message from a web form ──
app.post('/send', (req, res) => {
  const { text, from } = req.body;
  if (!text) return res.status(400).json({ error: 'No text' });

  const payload = {
    id: Date.now(),
    text: text.trim(),
    from: (from || 'Invitada').trim(),
    ts: new Date().toLocaleTimeString('es-AR')
  };

  messageQueue.push(payload);
  if (messageQueue.length > 20) messageQueue.shift();

  const data = `data: ${JSON.stringify(payload)}\n\n`;
  clients.forEach(c => c.write(data));
  console.log(`[Manual] ${payload.from}: ${payload.text}`);

  res.json({ ok: true });
});

// ── Health check ──
app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    clients: clients.length,
    messages: messageQueue.length
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Bebe server running on port ${PORT}`));
