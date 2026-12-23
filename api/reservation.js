/**
 * NZ 100% — /api/reservation (Vercel Serverless Function)
 * Reçoit une demande de réservation basket et l'envoie par email via Resend.
 * AUCUNE dépendance à Supabase.
 *
 * Variables d'environnement Vercel :
 *   RESEND_API_KEY  (obligatoire)
 *   ADMIN_EMAIL     (défaut : mathieunzita60@gmail.com)
 *   FROM_EMAIL      (défaut : notifications@nz-100.com — domaine vérifié dans Resend)
 */

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const clip = (s, n) => String(s == null ? '' : s).trim().slice(0, n);

async function sendResend(key, payload) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!r.ok) {
    const t = await r.text();
    throw new Error('resend ' + r.status + ' ' + t);
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  }

  const KEY   = process.env.RESEND_API_KEY;
  const ADMIN = process.env.ADMIN_EMAIL || 'mathieunzita60@gmail.com';
  const FROM  = process.env.FROM_EMAIL  || 'notifications@nz-100.com';
  if (!KEY) {
    console.error('[reservation] RESEND_API_KEY manquante');
    return res.status(500).json({ ok: false, error: 'config' });
  }

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};

  const d = {
    name:    clip(b.name, 120),
    email:   clip(b.email, 160).toLowerCase(),
    phone:   clip(b.phone, 40),
    date:    clip(b.date, 20),
    time:    clip(b.time, 20),
    service: clip(b.service, 120) || 'Coaching basket individuel',
    details: clip(b.details, 1500)
  };

  if (!d.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email) || !d.date || !d.time) {
    return res.status(400).json({ ok: false, error: 'invalid' });
  }

  const row = (l, v) => v ? `<tr><td style="padding:6px 14px 6px 0;color:#888;font-size:13px">${l}</td><td style="padding:6px 0;font-size:14px"><strong>${esc(v)}</strong></td></tr>` : '';

  try {
    // 1. Notification à Mathieu (obligatoire : si ça échoue, on renvoie une erreur)
    await sendResend(KEY, {
      from: `NZ 100% <${FROM}>`,
      to: [ADMIN],
      reply_to: d.email,
      subject: `Nouvelle réservation basket — ${d.name} (${d.date} ${d.time})`,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px"><h2>Nouvelle demande de réservation</h2><table>${row('Nom', d.name)}${row('Email', d.email)}${row('Téléphone', d.phone)}${row('Date', d.date)}${row('Créneau', d.time)}${row('Service', d.service)}</table>${d.details ? `<p style="margin-top:16px;white-space:pre-wrap;font-size:14px">${esc(d.details.replace(/ \| /g, '\n'))}</p>` : ''}<p style="color:#888;font-size:12px;margin-top:20px">Tu peux répondre directement à cet email pour écrire au client.</p></div>`,
      text: `Nouvelle réservation basket\n${d.name}\n${d.email}\n${d.phone}\n${d.date} ${d.time}\n${d.service}\n\n${d.details}`
    });
  } catch (e) {
    console.error('[reservation] admin mail:', e.message);
    return res.status(502).json({ ok: false, error: 'send_failed' });
  }

  try {
    // 2. Confirmation de réception au client (non bloquante)
    await sendResend(KEY, {
      from: `NZ 100% <${FROM}>`,
      to: [d.email],
      reply_to: ADMIN,
      subject: 'Demande de réservation reçue — NZ 100%',
      html: `<div style="font-family:Arial,sans-serif;max-width:560px"><p>Bonjour ${esc(d.name)},</p><p>J'ai bien reçu ta demande de réservation pour le <strong>${esc(d.date)} à ${esc(d.time)}</strong>. Je reviens vers toi très vite pour la confirmer.</p><p>À bientôt !<br><strong>Mathieu — NZ 100%</strong></p></div>`,
      text: `Bonjour ${d.name},\n\nJ'ai bien reçu ta demande pour le ${d.date} à ${d.time}. Je reviens vers toi très vite.\n\nMathieu — NZ 100%`
    });
  } catch (e) {
    console.warn('[reservation] client mail:', e.message);
  }

  return res.status(200).json({ ok: true });
};
