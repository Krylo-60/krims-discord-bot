import crypto from 'crypto';
import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';

const KRYLO_ID = '1414143825538191373';
const EMAIL_INBOX_CHANNEL_ID = '1578196725548454061'; // #📩・ᴇᴍᴀɪʟ-ɪɴʙᴏx (Owner-only)
const pendingDrafts = new Map(); // draftId -> { to, from, subject, body, authorId, createdAt }

function buildDraftPayload(draftId, draft) {
  const embed = new EmbedBuilder()
    .setColor(0x00F2FF)
    .setTitle('📧 Email Draft Preview')
    .addFields(
      { name: 'From', value: `\`Krims Code AI <${draft.from}>\``, inline: true },
      { name: 'To', value: `\`${draft.to}\``, inline: true },
      { name: 'Subject', value: draft.subject.slice(0, 256) },
      { name: 'Body', value: draft.body.slice(0, 1024) }
    )
    .setFooter({ text: 'Krylo Owner-Only Mailer • Expires in 10 mins' })
    .setTimestamp();

  const otherFrom = draft.from.startsWith('support@') ? 'contact@krims-code.net' : 'support@krims-code.net';
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`btn_email_send_${draftId}`)
      .setLabel('📧 Send Email')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`btn_email_flip_${draftId}`)
      .setLabel(`🔄 Use ${otherFrom.split('@')[0]}@`)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`btn_email_cancel_${draftId}`)
      .setLabel('❌ Cancel')
      .setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [row] };
}

export async function handleAiEmailCommand(message, rawText, geminiAskFn) {
  if (message.author.id !== KRYLO_ID) {
    return message.reply('🔒 Only **Krylo** can send emails from `@krims-code.net`.').catch(() => {});
  }

  const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (!emailMatch) {
    return message.reply(
      '📧 **Usage:** `krims email <recipient@email.com> <what to say>`\n' +
      'Example: `krims email user@example.com using contact tell them their Pro pass is active`'
    ).catch(() => {});
  }

  const to = emailMatch[0];
  const from = /\bcontact(@krims-code\.net)?\b/i.test(rawText)
    ? 'contact@krims-code.net'
    : 'support@krims-code.net';

  const instructions = rawText
    .replace(to, '')
    .replace(/^(?:please\s+)?(?:send\s+)?(?:an?\s+)?email(?:\s+to)?/i, '')
    .replace(/\b(?:using|from)\s+(?:support|contact)(?:@krims-code\.net)?\b/gi, '')
    .trim() || 'Quick follow-up from Krylo / Krims Code Support.';

  let subject = 'Message from Krims Code Support';
  let body = instructions;

  if (typeof geminiAskFn === 'function') {
    try {
      const prompt =
        `Draft a clean, friendly, professional email on behalf of Krylo / Krims Code.\n` +
        `Recipient: ${to}\n` +
        `From address: ${from}\n` +
        `Instructions: "${instructions}"\n\n` +
        `Output ONLY valid JSON (no markdown fences): {"subject":"...","body":"..."}`;
      const raw = await geminiAskFn(prompt, 'Output valid JSON only. Keep the email concise, polite, and signed "— Krylo & Krims Code Team".');
      const m = raw && raw.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        if (parsed.subject) subject = String(parsed.subject).trim();
        if (parsed.body) body = String(parsed.body).trim();
      }
    } catch (_) {}
  }

  const draftId = crypto.randomBytes(6).toString('hex');
  const draft = { to, from, subject, body, authorId: message.author.id, createdAt: Date.now() };
  pendingDrafts.set(draftId, draft);

  // Prune drafts older than 10 minutes
  for (const [id, d] of pendingDrafts.entries()) {
    if (Date.now() - d.createdAt > 10 * 60 * 1000) pendingDrafts.delete(id);
  }

  return message.reply(buildDraftPayload(draftId, draft)).catch(() => {});
}

export async function handleEmailButtonInteraction(interaction) {
  const customId = interaction.customId || '';
  if (!customId.startsWith('btn_email_')) return false;

  if (interaction.user.id !== KRYLO_ID) {
    await interaction.reply({ content: '🔒 Only **Krylo** can manage email drafts.', flags: 64 }).catch(() => {});
    return true;
  }

  const parts = customId.split('_'); // btn_email_<action>_<draftId>
  const action = parts[2];
  const draftId = parts[3];
  const draft = pendingDrafts.get(draftId);

  if (!draft) {
    await interaction.update({ content: '⏳ This email draft has expired or was already handled.', embeds: [], components: [] }).catch(() => {});
    return true;
  }

  if (action === 'cancel') {
    pendingDrafts.delete(draftId);
    await interaction.update({ content: '❌ Email draft canceled.', embeds: [], components: [] }).catch(() => {});
    return true;
  }

  if (action === 'flip') {
    draft.from = draft.from.startsWith('support@') ? 'contact@krims-code.net' : 'support@krims-code.net';
    await interaction.update(buildDraftPayload(draftId, draft)).catch(() => {});
    return true;
  }

  if (action === 'send') {
    const apiKey = (process.env.RESEND_API_KEY || '').trim();
    if (!apiKey) {
      await interaction.reply({
        content: '⚠️ `RESEND_API_KEY` is not set in Render / `.env` yet! Add your free Resend API key (with `krims-code.net` verified) and redeploy to send.',
        flags: 64
      }).catch(() => {});
      return true;
    }

    await interaction.deferUpdate().catch(() => {});
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: `Krims Code <${draft.from}>`,
          to: [draft.to],
          subject: draft.subject,
          text: draft.body,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        await interaction.editReply({
          content: `❌ **Failed to send email (${res.status}):** \`${data.message || data.name || 'Unknown Resend error'}\``,
          components: [],
        }).catch(() => {});
        return true;
      }

      pendingDrafts.delete(draftId);
      await interaction.editReply({
        content: `✅ **Email sent!**\n• **From:** \`${draft.from}\`\n• **To:** \`${draft.to}\`\n• **Subject:** ${draft.subject}\n• **ID:** \`${data.id || 'ok'}\``,
        embeds: [],
        components: [],
      }).catch(() => {});
    } catch (err) {
      await interaction.editReply({
        content: `❌ **Network error sending email:** ${err.message}`,
        components: [],
      }).catch(() => {});
    }
    return true;
  }

  return false;
}

/**
 * Inbound Email Webhook Handler (e.g. from Cloudflare Email Worker).
 * Summarizes & categorizes incoming email, drafts a reply, and posts to #📩・ᴇᴍᴀɪʟ-ɪɴʙᴏx for Krylo's review.
 * NEVER auto-sends without Krylo clicking Send!
 */
export async function handleIncomingEmailWebhook({ from, to, subject, text, client, geminiAskFn }) {
  if (!from || !client) return { ok: false, reason: 'missing_params' };

  const replyFrom = /contact@/i.test(to || '') ? 'contact@krims-code.net' : 'support@krims-code.net';
  const cleanSubject = subject || '(No Subject)';
  const cleanBody = (text || '').trim().slice(0, 1500);

  let category = 'Support';
  let summary = cleanBody.slice(0, 220) || 'No body text.';
  let draftReply = `Hi,\n\nThanks for reaching out to Krims Code! We received your email regarding "${cleanSubject}" and will follow up shortly.\n\n— Krylo & Krims Code Team`;

  if (typeof geminiAskFn === 'function') {
    try {
      const prompt =
        `Analyze this incoming email to ${to || replyFrom} from ${from}:\n` +
        `Subject: ${cleanSubject}\n` +
        `Body: """${cleanBody}"""\n\n` +
        `Output ONLY valid JSON (no markdown fences):\n` +
        `{"category":"Support|Billing|Partnership|Verification|Spam","summary":"1-2 sentence summary","reply":"Polite, helpful draft reply signed '— Krylo & Krims Code Team'"}`;
      const raw = await geminiAskFn(prompt, 'Output valid JSON only.');
      const m = raw && raw.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        if (parsed.category) category = String(parsed.category).slice(0, 30);
        if (parsed.summary) summary = String(parsed.summary).slice(0, 400);
        if (parsed.reply) draftReply = String(parsed.reply).slice(0, 1000);
      }
    } catch (_) {}
  }

  const draftId = crypto.randomBytes(6).toString('hex');
  const draft = {
    to: from,
    from: replyFrom,
    subject: /^re:/i.test(cleanSubject) ? cleanSubject : `Re: ${cleanSubject}`,
    body: draftReply,
    authorId: KRYLO_ID,
    createdAt: Date.now(),
  };
  pendingDrafts.set(draftId, draft);

  const embed = new EmbedBuilder()
    .setColor(category === 'Spam' ? 0xEF4444 : 0x00F2FF)
    .setTitle(`📩 Incoming Email — ${category}`)
    .addFields(
      { name: 'From', value: `\`${from}\``, inline: true },
      { name: 'To', value: `\`${to || replyFrom}\``, inline: true },
      { name: 'Subject', value: cleanSubject.slice(0, 256) },
      { name: 'AI Summary', value: summary.slice(0, 1024) },
      { name: 'AI Draft Reply (Review Before Sending)', value: draft.body.slice(0, 1024) }
    )
    .setFooter({ text: 'Krylo Owner-Only Inbox • Requires your click to send' })
    .setTimestamp();

  const otherFrom = draft.from.startsWith('support@') ? 'contact@krims-code.net' : 'support@krims-code.net';
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`btn_email_send_${draftId}`)
      .setLabel('📧 Send AI Reply')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`btn_email_flip_${draftId}`)
      .setLabel(`🔄 Use ${otherFrom.split('@')[0]}@`)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`btn_email_cancel_${draftId}`)
      .setLabel('❌ Ignore')
      .setStyle(ButtonStyle.Danger)
  );

  const inboxCh = await client.channels.fetch(EMAIL_INBOX_CHANNEL_ID).catch(() => null);
  if (inboxCh && inboxCh.isTextBased()) {
    await inboxCh.send({ content: `<@${KRYLO_ID}>`, embeds: [embed], components: [row] }).catch(() => {});
  } else {
    const krylo = await client.users.fetch(KRYLO_ID).catch(() => null);
    if (krylo) await krylo.send({ embeds: [embed], components: [row] }).catch(() => {});
  }

  return { ok: true, draftId, category };
}
