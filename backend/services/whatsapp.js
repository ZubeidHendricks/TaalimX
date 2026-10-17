// WhatsApp Business Cloud API (Meta). Business-initiated messages must use a pre-approved
// template, so every notification goes through one generic "utility" template with two
// body variables: {{1}} = title, {{2}} = message. Create it in WhatsApp Manager as
// WHATSAPP_TEMPLATE (default "taalimx_update"), language WHATSAPP_TEMPLATE_LANG (default "en").
const GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION || 'v21.0';

const isConfigured = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);

// International numbers only: +61 412 345 678 / 0061412345678 -> +61412345678.
// Local formats (0412…) are ambiguous worldwide, so we ask for the country code.
function normaliseNumber(input) {
  let digits = String(input || '').replace(/[^\d+]/g, '');
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

// Template variables can't contain newlines/tabs or 4+ consecutive spaces
const clean = (s, max) => String(s).replace(/[\n\t]+/g, ' ').replace(/ {4,}/g, '   ').slice(0, max);

async function sendTemplate({ to, title, body }) {
  if (!isConfigured()) throw new Error('WhatsApp is not configured');
  const number = normaliseNumber(to);
  if (!number) throw new Error('Invalid WhatsApp number');
  const response = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: number.slice(1),
      type: 'template',
      template: {
        name: process.env.WHATSAPP_TEMPLATE || 'taalimx_update',
        language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en' },
        components: [{
          type: 'body',
          parameters: [{ type: 'text', text: clean(title, 60) }, { type: 'text', text: clean(body, 900) }]
        }]
      }
    })
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(json.error?.message || `WhatsApp API error ${response.status}`);
  return json.messages?.[0]?.id || null;
}

module.exports = { isConfigured, normaliseNumber, sendTemplate };
