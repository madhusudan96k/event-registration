# Nexus Tech Summit 2027: Event Registration & Operations Website

Full-stack event site: attendees register and track their ticket, organisers manage attendees and the schedule.

**Stack:** HTML, CSS and vanilla JavaScript (front end) · Node.js + Express (API) · MongoDB + Mongoose (database). A ready-made `.env` with local test values is included: change `ADMIN_PASSWORD` and `JWT_SECRET` before deploying.

## Stakeholder, decision and success measures
- **Primary stakeholder:** the event organiser.
- **Decision enabled:** whether to open more seats or add sessions, based on live registered/confirmed/seats-left counts.
- **Success measures:** registration completes in under a minute; no duplicate emails; seat cap never exceeded in normal use; every form error says what to fix; page usable at 360px wide and by keyboard.

## Run it
1. Install Node.js 18+ and MongoDB (local) or create a free MongoDB Atlas cluster.
2. `npm install`
3. Copy `.env.example` to `.env` and set `MONGODB_URI`, `JWT_SECRET` (long random string) and `ADMIN_PASSWORD`.
4. `npm start` and open http://localhost:3000

The seven sample sessions are added automatically the first time the server starts.

## Project structure
```
server.js     Express app: routes, validation, auth, security middleware
models.js     Mongoose schemas: Attendee, Session, Counter
public/       index.html, style.css, script.js (served as static files)
.env.example  required settings
```

## API
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | /api/health | public | liveness check |
| GET | /api/sessions | public | schedule |
| GET | /api/stats | public | registered, confirmed, seats left, sessions |
| POST | /api/register | public | create attendee, returns ticket ID |
| GET | /api/status?q= | public | look up by ticket ID or email |
| POST | /api/admin/login | public, rate-limited | returns a 2-hour token |
| GET | /api/admin/attendees | admin | list attendees |
| PATCH | /api/admin/attendees/:ticketId | admin | set status |
| DELETE | /api/admin/attendees/:ticketId | admin | remove attendee |
| POST | /api/admin/sessions | admin | add session |

## Security and data integrity
- Input validated in the browser and again on the server; the server never trusts the client.
- Unique indexes on email and ticket ID; ticket IDs come from an atomic MongoDB counter.
- Admin password is read from `.env`, compared in constant time; token is a signed JWT that expires in 2 hours.
- Helmet security headers with a content-security policy, request size limit, rate limiting on the API and a stricter limit on sign-in.
- All user text is escaped before it is shown, which prevents script injection.

## Edge cases handled
Duplicate email · invalid phone/email/name · missing consent · sold out · unknown ticket ID · expired admin session · server offline · empty schedule filter · double-click on Register (button disabled while sending).

## Test checklist (record screenshots in an `evidence/` folder)
1. Register with valid data: ticket ID shown, count rises, record appears in MongoDB.
2. Register again with the same email: blocked with a clear message.
3. Submit empty/invalid fields: each field shows its own error.
4. Look up the ticket by ID and by email: status steps match.
5. Sign in with a wrong password: rejected. Sign in correctly: change status, then look up the ticket again and see it change.
6. Add a session as admin: it appears in the schedule for visitors.
7. Stop the server and submit the form: friendly offline message.
8. Resize to phone width and tab through the page with the keyboard.
9. Lighthouse run in Chrome DevTools (performance, accessibility, best practices): save the report.

## Known limitations
- The seat cap check and the insert are separate steps, so a burst of simultaneous sign-ups could slightly exceed the cap. A fix is a MongoDB transaction or a seat counter.
- One shared organiser password; no individual accounts or audit log.
- No email confirmation: ticket status is changed manually by the organiser.
- Saved sessions live in the visitor's browser only.

## Next improvements
Email confirmation and QR check-in · separate organiser and volunteer roles · CSV export · automated API tests · deploy on Render/Railway with MongoDB Atlas · pagination for large attendee lists.
