const mongoose = require('mongoose');

const STATUSES = ['Pending', 'Confirmed', 'Checked in'];
const TICKET_TYPES = ['Student', 'General', 'VIP'];
const TRACKS = ['Web', 'AI', 'Design', 'Cloud'];

const Attendee = mongoose.model('Attendee', new mongoose.Schema({
  ticketId:   { type: String, required: true, unique: true },
  name:       { type: String, required: true, trim: true, maxlength: 80 },
  email:      { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone:      { type: String, required: true },
  ticketType: { type: String, enum: TICKET_TYPES, required: true },
  status:     { type: String, enum: STATUSES, default: 'Pending' }
}, { timestamps: true }));

const Session = mongoose.model('Session', new mongoose.Schema({
  day:     { type: Number, enum: [1, 2], required: true },
  time:    { type: String, required: true, match: /^\d{2}:\d{2}$/ },
  title:   { type: String, required: true, trim: true, maxlength: 120 },
  speaker: { type: String, required: true, trim: true, maxlength: 80 },
  track:   { type: String, enum: TRACKS, required: true }
}, { timestamps: true }));

// Atomic counter so two simultaneous sign-ups never get the same ticket ID.
const Counter = mongoose.model('Counter', new mongoose.Schema({
  _id: String, seq: { type: Number, default: 0 }
}));

module.exports = { Attendee, Session, Counter, STATUSES, TICKET_TYPES, TRACKS };
