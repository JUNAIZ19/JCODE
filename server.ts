import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Please check Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
    const safeBase = path
      .basename(file.originalname, path.extname(file.originalname))
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40) || 'file';
    const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    cb(null, `${safeBase}_${unique}${ext}`);
  },
});

const MAX_SERVER_UPLOAD_MB = 500;
const upload = multer({
  storage,
  limits: { fileSize: MAX_SERVER_UPLOAD_MB * 1024 * 1024 },
});

interface AuthedSocket extends WebSocket {
  uid?: string;
  displayName?: string;
  isAlive?: boolean;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.post('/api/gemini/chat', async (req, res) => {
    try {
      const body = req.body as {
        message?: unknown;
        history?: unknown;
      };
      const message = typeof body?.message === 'string' ? body.message.trim() : '';
      if (!message) {
        res.status(400).json({ error: 'Message is required.' });
        return;
      }
      if (message.length > 4000) {
        res.status(400).json({ error: 'Message is too long (max 4000 characters).' });
        return;
      }

      const ai = getGeminiClient();
      const systemInstruction =
        'You are Gemini AI inside jcode, a fast and friendly messaging assistant. Keep answers clear, concise, and helpful for mobile chat reading.';

      const rawHistory = Array.isArray(body?.history) ? body.history.slice(-16) : [];
      const priorSteps = rawHistory.flatMap((turn) => {
        if (!turn || typeof turn !== 'object') return [];
        const t = turn as { role?: unknown; text?: unknown; steps?: unknown };
        if (t.role === 'user' && typeof t.text === 'string' && t.text.trim()) {
          return [{ type: 'user_input' as const, content: [{ type: 'text' as const, text: t.text.slice(0, 4000) }] }];
        }
        if (t.role === 'model' && Array.isArray(t.steps) && t.steps.length > 0) {
          return t.steps;
        }
        if (t.role === 'model' && typeof t.text === 'string' && t.text.trim()) {
          return [{ type: 'model_output' as const, content: [{ type: 'text' as const, text: t.text.slice(0, 4000) }] }];
        }
        return [];
      });

      const inputPayload =
        priorSteps.length > 0
          ? [
              ...priorSteps,
              { type: 'user_input' as const, content: [{ type: 'text' as const, text: message }] },
            ]
          : message;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: inputPayload as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const replyText = interaction.output_text?.trim() || '';
      if (!replyText) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
        return;
      }

      res.json({
        reply: replyText,
        steps: Array.isArray(interaction.steps) ? interaction.steps : [],
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to reach Gemini AI.';
      const status = msg.includes('GEMINI_API_KEY') ? 500 : 502;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/upload', (req, res) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({
            error: `File exceeds the server upload limit of ${MAX_SERVER_UPLOAD_MB} MB.`,
          });
          return;
        }
        res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No file provided' });
        return;
      }
      res.json({
        url: `/uploads/${encodeURIComponent(req.file.filename)}`,
        name: req.file.originalname,
        size: req.file.size,
        mimeType: req.file.mimetype,
        provider: 'server',
        storagePath: req.file.filename,
      });
    });
  });

  app.delete('/api/upload/:filename', (req, res) => {
    const cleanName = path.basename(req.params.filename || '');
    if (!cleanName || cleanName === '.' || cleanName === '..') {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const filePath = path.resolve(UPLOADS_DIR, cleanName);
    if (!filePath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        res.status(500).json({ error: 'Could not delete file' });
        return;
      }
    }
    res.json({ ok: true });
  });

  app.get('/uploads/:filename', (req, res) => {
    const cleanName = path.basename(req.params.filename);
    const filePath = path.resolve(UPLOADS_DIR, cleanName);
    if (!filePath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    if (req.query.download === '1') {
      const downloadName =
        typeof req.query.name === 'string' && req.query.name.trim().length > 0
          ? req.query.name.replace(/["\r\n]/g, '')
          : cleanName;
      res.download(filePath, downloadName);
      return;
    }
    res.sendFile(filePath);
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const userSockets = new Map<string, Set<AuthedSocket>>();

  function sendToUser(targetUid: string, payload: unknown) {
    const sockets = userSockets.get(targetUid);
    if (!sockets) return;
    const raw = JSON.stringify(payload);
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(raw);
      }
    }
  }

  function broadcastOnlineUsers() {
    const onlineIds = Array.from(userSockets.keys());
    const raw = JSON.stringify({ type: 'presence:list', onlineIds });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(raw);
      }
    }
  }

  wss.on('connection', (ws: AuthedSocket) => {
    ws.isAlive = true;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString()) as Record<string, unknown>;
        const type = String(msg.type || '');

        if (type === 'auth' && typeof msg.uid === 'string' && msg.uid.length > 0) {
          ws.uid = msg.uid;
          ws.displayName = typeof msg.displayName === 'string' ? msg.displayName : 'User';
          if (!userSockets.has(ws.uid)) {
            userSockets.set(ws.uid, new Set());
          }
          userSockets.get(ws.uid)!.add(ws);
          broadcastOnlineUsers();
          return;
        }

        if (!ws.uid) return;

        if (type === 'typing:start' || type === 'typing:stop') {
          const targets = Array.isArray(msg.targetIds) ? msg.targetIds : [];
          for (const targetUid of targets) {
            if (typeof targetUid === 'string' && targetUid !== ws.uid) {
              sendToUser(targetUid, {
                type,
                chatId: msg.chatId,
                senderId: ws.uid,
                senderName: ws.displayName,
              });
            }
          }
          return;
        }

        if (type.startsWith('webrtc:') && typeof msg.targetUid === 'string') {
          sendToUser(msg.targetUid, {
            ...msg,
            fromUid: ws.uid,
            fromName: ws.displayName,
          });
        }
      } catch {
        // Ignore malformed websocket frames
      }
    });

    ws.on('close', () => {
      if (ws.uid && userSockets.has(ws.uid)) {
        const set = userSockets.get(ws.uid)!;
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(ws.uid);
        }
        broadcastOnlineUsers();
      }
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      const authed = client as AuthedSocket;
      if (authed.isAlive === false) {
        authed.terminate();
        continue;
      }
      authed.isAlive = false;
      authed.ping();
    }
  }, 30000);

  wss.on('close', () => clearInterval(heartbeat));

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
