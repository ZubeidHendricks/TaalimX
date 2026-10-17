// LiveKit online classrooms: one room per class, tokens only for the class's teacher
// and the student's parent, and attendance recorded from LiveKit webhooks.
const { AccessToken, WebhookReceiver } = require('livekit-server-sdk');
const { query } = require('../db');
const ledger = require('./ledger');

const JOIN_EARLY_MINUTES = 15;
const JOIN_LATE_MINUTES = 30;

const isConfigured = () =>
  Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);

const roomName = (classId) => `class-${classId}`;
const classIdFromRoom = (name) => {
  const match = /^class-(\d+)$/.exec(name || '');
  return match ? parseInt(match[1], 10) : null;
};

// Loads the class with the caller's relationship to it (or null if they're not a party).
async function loadClassForUser(classId, user) {
  const result = await query(
    `SELECT c.*, t.user_id AS teacher_user_id, t.first_name AS teacher_first_name, t.last_name AS teacher_last_name,
            p.user_id AS parent_user_id, s.first_name AS student_first_name, s.last_name AS student_last_name
     FROM classes c
     JOIN teachers t ON t.id = c.teacher_id
     JOIN students s ON s.id = c.student_id
     JOIN parents p ON p.id = s.parent_id
     WHERE c.id = $1`,
    [classId]
  );
  const c = result.rows[0];
  if (!c) return null;
  if (user.role === 'admin') return { ...c, as: 'admin' };
  if (user.role === 'teacher' && c.teacher_user_id === user.id) return { ...c, as: 'teacher' };
  if (user.role === 'parent' && c.parent_user_id === user.id) return { ...c, as: 'parent' };
  return null;
}

function joinWindow(c) {
  const opensAt = new Date(new Date(c.start_time).getTime() - JOIN_EARLY_MINUTES * 60e3);
  const closesAt = new Date(new Date(c.end_time).getTime() + JOIN_LATE_MINUTES * 60e3);
  return { opensAt, closesAt };
}

// Returns { url, token, room, ... } or throws an Error with .status for the API to relay.
async function createJoinToken(classId, user) {
  const fail = (status, message, extra) => Object.assign(new Error(message), { status, extra });
  if (!isConfigured()) throw fail(503, 'Online classrooms are not configured yet');

  const c = await loadClassForUser(classId, user);
  if (!c) throw fail(404, 'Class not found');
  if (c.delivery_mode !== 'online') throw fail(409, 'This class is in person');
  if (c.status === 'scheduled') throw fail(409, 'This class has not been paid for yet');
  if (c.status !== 'confirmed') throw fail(409, `This class is ${c.status}`);

  const { opensAt, closesAt } = joinWindow(c);
  const now = new Date();
  if (c.as !== 'admin' && (now < opensAt || now > closesAt)) {
    throw fail(409, now < opensAt ? 'The classroom opens 15 minutes before the class starts' : 'This classroom has closed',
      { opensAt, closesAt });
  }

  const displayName = c.as === 'teacher'
    ? `${c.teacher_first_name} ${c.teacher_last_name} (Teacher)`
    : c.as === 'parent' ? `${c.student_first_name} ${c.student_last_name}` : 'TaalimX Admin';

  const at = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, {
    identity: `user-${user.id}`,
    name: displayName,
    metadata: JSON.stringify({ role: c.as, classId: c.id }),
    // token is valid until the room closes
    ttl: Math.max(60, Math.ceil((closesAt - now) / 1000))
  });
  at.addGrant({
    room: roomName(c.id),
    roomJoin: true,
    canPublish: c.as !== 'admin',
    canSubscribe: true,
    canPublishData: true,
    hidden: c.as === 'admin'
  });

  return {
    url: process.env.LIVEKIT_URL,
    token: await at.toJwt(),
    room: roomName(c.id),
    role: c.as,
    displayName,
    class: {
      id: c.id, subject: c.subject, startTime: c.start_time, endTime: c.end_time,
      teacherName: `${c.teacher_first_name} ${c.teacher_last_name}`,
      studentName: `${c.student_first_name} ${c.student_last_name}`
    },
    closesAt
  };
}

let receiver;
async function receiveWebhook(rawBody, authHeader) {
  receiver = receiver || new WebhookReceiver(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
  return receiver.receive(rawBody, authHeader);
}

async function recordWebhookEvent(event) {
  const classId = classIdFromRoom(event.room?.name);
  const participant = event.participant;
  if (!classId || !participant) return;
  const userId = parseInt(String(participant.identity).replace(/^user-/, ''), 10) || null;
  let role = 'parent';
  try { role = JSON.parse(participant.metadata || '{}').role || role; } catch { /* default */ }
  const at = event.createdAt ? new Date(Number(event.createdAt) * 1000) : new Date();

  if (event.event === 'participant_joined') {
    await query(
      `INSERT INTO class_attendance (class_id, user_id, role, participant_sid, joined_at)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (participant_sid) WHERE participant_sid IS NOT NULL DO NOTHING`,
      [classId, userId, role, participant.sid, at]
    );
  } else if (event.event === 'participant_left') {
    await query(
      `UPDATE class_attendance SET left_at = $2 WHERE participant_sid = $1 AND left_at IS NULL`,
      [participant.sid, at]
    );
  }
}

// Minutes each side spent in the room (open sessions count up to now).
async function attendanceSummary(classId) {
  const result = await query(
    `SELECT role,
            COALESCE(SUM(EXTRACT(EPOCH FROM (COALESCE(left_at, NOW()) - joined_at)) / 60), 0)::float AS minutes,
            MIN(joined_at) AS first_joined
     FROM class_attendance WHERE class_id = $1 GROUP BY role`,
    [classId]
  );
  const byRole = Object.fromEntries(result.rows.map(r => [r.role, r]));
  return {
    teacherMinutes: Math.round(byRole.teacher?.minutes || 0),
    studentMinutes: Math.round(byRole.parent?.minutes || 0),
    teacherJoinedAt: byRole.teacher?.first_joined || null,
    studentJoinedAt: byRole.parent?.first_joined || null
  };
}

// Completion evidence for online classes: both sides must have been in the room.
async function checkAttendanceForCompletion(c) {
  if (c.delivery_mode !== 'online' || !isConfigured()) return { ok: true, skipped: true };
  const required = await ledger.getSetting('require_attendance_for_completion', true);
  if (required === false || required === 'false') return { ok: true, skipped: true };
  const min = Number(await ledger.getSetting('min_attendance_minutes', 10));
  const summary = await attendanceSummary(c.id);
  const ok = summary.teacherMinutes >= min && summary.studentMinutes >= min;
  return { ok, minimumMinutes: min, ...summary };
}

module.exports = {
  isConfigured, roomName, createJoinToken, receiveWebhook, recordWebhookEvent,
  attendanceSummary, checkAttendanceForCompletion, joinWindow, loadClassForUser
};
