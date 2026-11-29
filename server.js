require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const { Attendee, Session, Counter, STATUSES, TICKET_TYPES, TRACKS } = require('./models');

const { MONGODB_URI, JWT_SECRET, ADMIN_PASSWORD, PORT = 3000 } = process.env;
const SEAT_CAP = Number(process.env.SEAT_CAP) || 500;
if (!MONGODB_URI || !JWT_SECRET || !ADMIN_PASSWORD) {
  console.error('Missing MONGODB_URI, JWT_SECRET or ADMIN_PASSWORD. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const app = express();
app.use(helmet({ contentSecurityPolicy: { directives: {
  defaultSrc: ["'self'"], scriptSrc: ["'self'"], imgSrc: ["'self'", 'data:'],
  styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  fontSrc: ['https://fonts.gstatic.com']
} } }));
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false }));
const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Try again in 15 minutes.' } });

const clean = v => String(v ?? '').trim();
const sha = v => crypto.createHash('sha256').update(v).digest();

function auth(req, res, next) {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  try { jwt.verify(t, JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Your session has expired. Sign in again.' }); }
}

/* ---------- public ---------- */
app.get('/api/health', (req, res) => res.json({ ok: true }));

app.get('/api/sessions', async (req, res, next) => {
  try {
    const list = await Session.find().sort({ day: 1, time: 1 }).lean();
    res.json(list.map(s => ({ id: s._id, day: s.day, time: s.time, title: s.title, speaker: s.speaker, track: s.track })));
  } catch (e) { next(e); }
});

app.get('/api/stats', async (req, res, next) => {
  try {
    const [registered, confirmed, sessions] = await Promise.all([
      Attendee.countDocuments(), Attendee.countDocuments({ status: { $ne: 'Pending' } }), Session.countDocuments()]);
    res.json({ registered, confirmed, sessions, seatsLeft: Math.max(0, SEAT_CAP - registered) });
  } catch (e) { next(e); }
});

app.post('/api/register', async (req, res, next) => {
  try {
    const b = req.body || {};
    const name = clean(b.name), email = clean(b.email).toLowerCase(),
          phone = clean(b.phone).replace(/\s/g, ''), ticketType = clean(b.ticketType);
    const fields = {};
    if (name.length < 2 || name.length > 80) fields.name = 'Enter your full name (2 to 80 characters).';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fields.email = 'Enter a valid email, like name@example.com.';
    if (!/^[6-9]\d{9}$/.test(phone)) fields.phone = 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9.';
    if (!TICKET_TYPES.includes(ticketType)) fields.ticketType = 'Choose a valid ticket type.';
    if (b.consent !== true) fields.consent = 'Tick this box to continue.';
    if (Object.keys(fields).length) return res.status(400).json({ error: 'Fix the highlighted fields.', fields });

    if (await Attendee.exists({ email }))
      return res.status(409).json({ error: 'This email is already registered.', fields: { email: 'This email is already registered. Use ticket status to check it.' } });
    if (await Attendee.countDocuments() >= SEAT_CAP)
      return res.status(409).json({ error: 'All seats are taken. Email the organisers to join the waitlist.' });

    const c = await Counter.findOneAndUpdate({ _id: 'ticket' }, { $inc: { seq: 1 } }, { upsert: true, new: true });
    try {
      const a = await Attendee.create({ ticketId: 'NX-' + (1000 + c.seq), name, email, phone, ticketType });
      res.status(201).json({ ticketId: a.ticketId, name: a.name, status: a.status });
    } catch (e) {
      if (e.code === 11000) return res.status(409).json({ error: 'This email is already registered.', fields: { email: 'This email is already registered.' } });
      throw e;
    }
  } catch (e) { next(e); }
});

app.get('/api/status', async (req, res, next) => {
  try {
    const q = clean(req.query.q);
    if (!q || q.length > 120) return res.status(400).json({ error: 'Enter a ticket ID or email.' });
    const a = await Attendee.findOne({ $or: [{ ticketId: q.toUpperCase() }, { email: q.toLowerCase() }] }).lean();
    if (!a) return res.status(404).json({ error: 'No registration found. Check the spelling or register above.' });
    res.json({ ticketId: a.ticketId, name: a.name, ticketType: a.ticketType, status: a.status });
  } catch (e) { next(e); }
});

/* ---------- admin ---------- */
app.post('/api/admin/login', loginLimiter, (req, res) => {
  const ok = crypto.timingSafeEqual(sha(clean(req.body?.password)), sha(ADMIN_PASSWORD));
  if (!ok) return res.status(401).json({ error: 'Incorrect password. Try again.' });
  res.json({ token: jwt.sign({ role: 'admin' }, JWT_SECRET, { expiresIn: '2h' }) });
});

app.get('/api/admin/attendees', auth, async (req, res, next) => {
  try { res.json(await Attendee.find().sort({ createdAt: -1 }).select('-_id -__v').lean()); }
  catch (e) { next(e); }
});

app.patch('/api/admin/attendees/:ticketId', auth, async (req, res, next) => {
  try {
    if (!STATUSES.includes(req.body?.status)) return res.status(400).json({ error: 'Invalid status.' });
    const a = await Attendee.findOneAndUpdate({ ticketId: req.params.ticketId }, { status: req.body.status }, { new: true });
    a ? res.json({ ticketId: a.ticketId, status: a.status }) : res.status(404).json({ error: 'Attendee not found.' });
  } catch (e) { next(e); }
});

app.delete('/api/admin/attendees/:ticketId', auth, async (req, res, next) => {
  try {
    const r = await Attendee.deleteOne({ ticketId: req.params.ticketId });
    r.deletedCount ? res.json({ ok: true }) : res.status(404).json({ error: 'Attendee not found.' });
  } catch (e) { next(e); }
});

app.post('/api/admin/sessions', auth, async (req, res, next) => {
  try {
    const b = req.body || {};
    const s = { day: Number(b.day), time: clean(b.time), title: clean(b.title), speaker: clean(b.speaker), track: clean(b.track) };
    if (![1, 2].includes(s.day) || !/^\d{2}:\d{2}$/.test(s.time) || s.title.length < 3 || s.title.length > 120 ||
        s.speaker.length < 2 || s.speaker.length > 80 || !TRACKS.includes(s.track))
      return res.status(400).json({ error: 'Add a title, speaker, start time, day and track.' });
    res.status(201).json(await Session.create(s));
  } catch (e) { next(e); }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Server error. Try again shortly.' }); });

const seed = [
  { day: 1, time: '09:30', title: 'Opening keynote: the web in 2027', speaker: 'Aarav Mehta', track: 'Web' },
  { day: 1, time: '11:00', title: 'Building with AI agents safely', speaker: 'Dr. Ishita Rao', track: 'AI' },
  { day: 1, time: '14:00', title: 'Design systems that scale', speaker: 'Kabir Shah', track: 'Design' },
  { day: 1, time: '16:00', title: 'Postgres at 10× the traffic', speaker: 'Neha Kulkarni', track: 'Cloud' },
  { day: 2, time: '10:00', title: 'Accessible forms, done right', speaker: 'Sana Qureshi', track: 'Web' },
  { day: 2, time: '12:00', title: 'Prompting for product teams', speaker: 'Rohan Iyer', track: 'AI' },
  { day: 2, time: '15:00', title: 'Motion design for the web', speaker: 'Meera Joshi', track: 'Design' }
];

mongoose.connect(MONGODB_URI).then(async () => {
  if (!(await Session.countDocuments())) await Session.insertMany(seed);
  app.listen(PORT, () => console.log(`Nexus Summit running at http://localhost:${PORT}`));
}).catch(e => { console.error('MongoDB connection failed:', e.message); process.exit(1); });
