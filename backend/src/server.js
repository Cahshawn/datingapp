import 'dotenv/config';
import { Readable } from 'stream';
import express from 'express';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import multer from 'multer';
import cloudinaryPkg from 'cloudinary';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import mysql from 'mysql2/promise';

const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, { cors: { origin: '*'} });

const userSockets = new Map();

io.on('connection', (socket) => {
  socket.on('auth', (userId) => {
    userSockets.set(userId, socket.id);
    socket.on('disconnect', () => userSockets.delete(userId));
  });
});
app.use(cors());
app.use(express.json());

const {
  PORT = 4000,
  JWT_SECRET = 'please_change_me',
  DB_HOST = 'localhost',
  DB_PORT = 3306,
  DB_USER = 'root',
  DB_PASS = '',
  DB_NAME = 'datingapp'
} = process.env;

const cloudinary = cloudinaryPkg.v2;
if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
  });
}

const upload = multer({ storage: multer.memoryStorage() });

let pool;
async function initDB() {
  pool = await mysql.createPool({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASS,
    database: DB_NAME,
    connectionLimit: 10
  });
  console.log('✅ DB pool created');
}
initDB().catch(err => {
  console.error('DB init error:', err);
  process.exit(1);
});

function signToken(user) {
  return jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
}

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ error: 'Missing Authorization header' });
  const token = authHeader.split(' ')[1];
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// Health
app.get('/api/health', (req, res) => res.json({ ok: true }));

// Auth
app.post('/api/auth/register', async (req, res) => {
  const { email, password, displayName } = req.body;
  if (!email || !password || !displayName) return res.status(400).json({ error: 'email, password, displayName required' });
  try {
    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.execute('INSERT INTO users (email, password_hash) VALUES (?, ?)', [email, hash]);
    const userId = result.insertId;
    await pool.execute('INSERT INTO profiles (user_id, display_name) VALUES (?, ?)', [userId, displayName]);
    const token = signToken({ id: userId, email });
    res.json({ token });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Email already in use' });
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'email and password required' });
  try {
    const [rows] = await pool.execute('SELECT * FROM users WHERE email = ?', [email]);
    const user = rows[0];
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
    const token = signToken({ id: user.id, email: user.email });
    res.json({ token });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Me + Profile
app.get('/api/users/me', authMiddleware, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT u.id, u.email, p.display_name, p.bio, p.age, p.gender, p.interests, p.photo_url, p.location
       FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`,
      [req.user.id]
    );
    res.json(rows[0] || null);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

app.put('/api/profile', authMiddleware, async (req, res) => {
  let { display_name, bio, age, gender, interests, photo_url, location } = req.body;
  // Fix: If age is empty string, set to null
  if (age === '' || age === undefined) age = null;
  try {
    await pool.execute(
      `UPDATE profiles SET display_name = ?, bio = ?, age = ?, gender = ?, interests = ?, photo_url = ?, location = ?
       WHERE user_id = ?`,
      [display_name, bio, age, gender, JSON.stringify(interests || []), photo_url, location, req.user.id]
    );
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Feed: simple - return other users' profiles not yet swiped

app.get('/api/feed', authMiddleware, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page || '1', 10));
    const limit = Math.min(50, parseInt(req.query.limit || '10', 10));
    const offset = (page - 1) * limit;
    const lat = req.query.lat ? parseFloat(req.query.lat) : null;
    const lng = req.query.lng ? parseFloat(req.query.lng) : null;

    // Debug log for SQL arguments
    console.log('FEED SQL ARGS:', {
      userId: req.user.id,
      limit,
      offset,
      lat,
      lng
    });
    // Ensure limit and offset are numbers
    const safeLimit = Number(limit) || 10;
    const safeOffset = Number(offset) || 0;
    let distanceSelect, distanceOrder, baseQuery, rows;
    if (lat !== null && lng !== null) {
      distanceSelect = (
        "( " +
        "  6371 * acos( " +
        "    cos(radians(?)) * cos(radians(p.latitude)) * cos(radians(p.longitude) - radians(?)) + " +
        "    sin(radians(?)) * sin(radians(p.latitude)) " +
        "  ) " +
        ") as distance_km"
      );
      distanceOrder = "distance_km ASC";
      baseQuery = `SELECT p.user_id as id, p.display_name, p.bio, p.age, p.gender, p.interests, p.photo_url, p.location, p.latitude, p.longitude, ${distanceSelect}
       FROM profiles p
       WHERE p.user_id != ? AND p.user_id NOT IN (
         SELECT target_user_id FROM swipes WHERE swiper_id = ?
       )
       ORDER BY ${distanceOrder}
       LIMIT ? OFFSET ?`;
      [rows] = await pool.execute(baseQuery, [lat, lng, lat, req.user.id, req.user.id, safeLimit, safeOffset]);
    } else {
      distanceSelect = "NULL as distance_km";
      distanceOrder = "p.updated_at DESC";
      baseQuery = `SELECT p.user_id as id, p.display_name, p.bio, p.age, p.gender, p.interests, p.photo_url, p.location, p.latitude, p.longitude, ${distanceSelect}
       FROM profiles p
       WHERE p.user_id != ? AND p.user_id NOT IN (
         SELECT target_user_id FROM swipes WHERE swiper_id = ?
       )
       ORDER BY ${distanceOrder}
       LIMIT ? OFFSET ?`;
      [rows] = await pool.execute(baseQuery, [req.user.id, req.user.id, safeLimit, safeOffset]);
    }

    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

// app.post('/api/swipes', authMiddleware, async (req, res) => {
app.post('/api/swipes', authMiddleware, async (req, res) => {
  const { target_user_id, liked } = req.body;
  if (typeof liked !== 'boolean' || !target_user_id) return res.status(400).json({ error: 'target_user_id and liked required' });
  try {
    await pool.execute(
      'INSERT INTO swipes (swiper_id, target_user_id, liked) VALUES (?, ?, ?)',
      [req.user.id, target_user_id, liked ? 1 : 0]
    );
    // If liked, check for mutual like -> create a match
    if (liked) {
      const [rows] = await pool.execute(
        'SELECT 1 FROM swipes WHERE swiper_id = ? AND target_user_id = ? AND liked = 1 LIMIT 1',
        [target_user_id, req.user.id]
      );
      if (rows.length > 0) {
        const u1 = Math.min(req.user.id, target_user_id);
        const u2 = Math.max(req.user.id, target_user_id);
        await pool.execute(
          'INSERT IGNORE INTO matches (user1_id, user2_id) VALUES (?, ?)',
          [u1, u2]
        );
      }
    }
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Matches for current user
app.get('/api/matches', authMiddleware, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT m.id as match_id,
              IF(m.user1_id = ?, m.user2_id, m.user1_id) as other_user_id,
              p.display_name, p.photo_url
       FROM matches m
       JOIN profiles p ON p.user_id = IF(m.user1_id = ?, m.user2_id, m.user1_id)
       WHERE m.user1_id = ? OR m.user2_id = ?
       ORDER BY m.created_at DESC`,
      [req.user.id, req.user.id, req.user.id, req.user.id]
    );
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Image upload (profile photos) via Cloudinary
app.post('/api/upload/photo', authMiddleware, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file' });
    if (!cloudinary.config().cloud_name) return res.status(500).json({ error: 'Cloudinary not configured' });
    const uploadStream = cloudinary.uploader.upload_stream({ folder: 'dating-app/profile-photos' }, (err, result) => {
      if (err) {
        if (!res.headersSent) res.status(500).json({ error: 'Upload failed' });
        return;
      }
      if (!res.headersSent) res.json({ url: result.secure_url });
    });
    Readable.from(req.file.buffer).pipe(uploadStream);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.status(500).json({ error: 'Server error' });
  }
});

// Messages
app.get('/api/messages/:matchId', authMiddleware, async (req, res) => {
  const { matchId } = req.params;
  try {
    const [msgs] = await pool.execute(
      'SELECT id, match_id, sender_id, content, created_at FROM messages WHERE match_id = ? ORDER BY created_at ASC',
      [matchId]
    );
    res.json(msgs);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/messages/:matchId', authMiddleware, async (req, res) => {
  const { matchId } = req.params;
  const { content } = req.body;
  if (!content) return res.status(400).json({ error: 'content required' });
  try {
    // Optional: verify user is part of the match
    const [rows] = await pool.execute('SELECT * FROM matches WHERE id = ?', [matchId]);
    const match = rows[0];
    if (!match) return res.status(404).json({ error: 'Match not found' });
    if (match.user1_id !== req.user.id && match.user2_id !== req.user.id) return res.status(403).json({ error: 'Not part of this match' });

    const [ins] = await pool.execute(
      'INSERT INTO messages (match_id, sender_id, content) VALUES (?, ?, ?)',
      [matchId, req.user.id, content]
    );
    // notify other user if connected
    const otherUser = match.user1_id === req.user.id ? match.user2_id : match.user1_id;
    const socketId = userSockets.get(otherUser);
    if (socketId) {
      io.to(socketId).emit('message:new', { id: ins.insertId, match_id: Number(matchId), sender_id: req.user.id, content, created_at: new Date().toISOString() });
    }

    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

server.listen(PORT, () => {
  console.log(`✅ Backend + Socket.IO on http://localhost:${PORT}`);
});
