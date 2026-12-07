import db from '../db/database.js';
import { requireAdmin } from '../utils/authToken.js';

export default async function contactRoutes(fastify) {
  // Public contact / game submission / DMCA inquiry endpoint
  fastify.post('/contact', async (request, reply) => {
    const { name = '', email = '', subject = 'General Inquiry', message = '' } = request.body || {};
    const cleanName = String(name).trim();
    const cleanEmail = String(email).trim();
    const cleanSubject = String(subject).trim() || 'General Inquiry';
    const cleanMessage = String(message).trim();

    if (!cleanName || cleanName.length < 2) {
      return reply.code(400).send({ success: false, message: 'Please enter your name.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return reply.code(400).send({ success: false, message: 'Please enter a valid email address.' });
    }
    if (!cleanMessage || cleanMessage.length < 10) {
      return reply.code(400).send({ success: false, message: 'Please write at least 10 characters in your message.' });
    }

    const result = db
      .prepare('INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)')
      .run(cleanName.slice(0, 120), cleanEmail.slice(0, 160), cleanSubject.slice(0, 160), cleanMessage.slice(0, 4000));

    return {
      success: true,
      id: Number(result.lastInsertRowid),
      message: 'Thank you! Your message has been received and our team will reply soon.',
    };
  });

  // Admin: list all inquiries
  fastify.get('/contact', { preHandler: requireAdmin }, async () => {
    const messages = db
      .prepare('SELECT * FROM contact_messages ORDER BY CASE status WHEN \'unread\' THEN 0 ELSE 1 END, created_at DESC')
      .all();
    const unread = messages.filter((m) => m.status === 'unread').length;
    return { success: true, messages, unread };
  });

  // Admin: update inquiry status
  fastify.patch('/contact/:id', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = request.params;
    const { status = 'read' } = request.body || {};
    if (!['unread', 'read', 'resolved'].includes(status)) {
      return reply.code(400).send({ success: false, message: 'Invalid status.' });
    }
    const res = db.prepare('UPDATE contact_messages SET status = ? WHERE id = ?').run(status, id);
    if (res.changes === 0) return reply.code(404).send({ success: false, message: 'Message not found.' });
    return { success: true };
  });

  // Admin: delete inquiry
  fastify.delete('/contact/:id', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = request.params;
    const res = db.prepare('DELETE FROM contact_messages WHERE id = ?').run(id);
    if (res.changes === 0) return reply.code(404).send({ success: false, message: 'Message not found.' });
    return { success: true };
  });
}
