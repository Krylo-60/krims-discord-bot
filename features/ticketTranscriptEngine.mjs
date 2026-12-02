import crypto from 'crypto';
import { EmbedBuilder } from 'discord.js';

const TRANSCRIPT_API_URL = 'https://www.krims-code.net/api/transcripts';

async function fetchAllChannelMessages(channel, maxMessages = 500) {
  const all = [];
  let beforeId = undefined;

  while (all.length < maxMessages) {
    const batch = await channel.messages.fetch({ limit: 100, ...(beforeId ? { before: beforeId } : {}) }).catch(() => null);
    if (!batch || batch.size === 0) break;
    const arr = [...batch.values()];
    all.push(...arr);
    beforeId = arr[arr.length - 1].id;
    if (batch.size < 100) break;
  }

  return all.reverse();
}

function resolveOpenerId(channel, messages, openerIdHint = null) {
  if (openerIdHint && /^\d{15,22}$/.test(String(openerIdHint))) {
    return String(openerIdHint);
  }
  const topicMatch = (channel?.topic || '').match(/(?:member|user|opener|owner|id)\D*(\d{15,22})/i);
  if (topicMatch) return topicMatch[1];

  for (const m of messages) {
    if (!m.author?.bot && m.author?.id) return m.author.id;
    const mentionMatch = (m.content || '').match(/<@!?(\d{15,22})>/);
    if (mentionMatch) return mentionMatch[1];
  }
  return null;
}

/**
 * Capture ticket messages, upload a 14-day private transcript to www.krims-code.net/transcript/:id,
 * and DM the link to the ticket opener (plus log to staff log channel if present).
 */
export async function generateAndSendTranscript({ channel, guild, closedByUser = null, openerIdHint = null }) {
  if (!channel || !guild) return null;

  try {
    const rawMessages = await fetchAllChannelMessages(channel, 500);
    const openerId = resolveOpenerId(channel, rawMessages, openerIdHint);
    const openerMsg = rawMessages.find((m) => m.author?.id === openerId);
    const openerTag = openerMsg?.author?.tag || openerMsg?.author?.username || (openerId ? `User ${openerId}` : null);

    const serialized = rawMessages.map((m) => ({
      id: m.id,
      author: m.member?.displayName || m.author?.globalName || m.author?.username || 'Unknown',
      isBot: Boolean(m.author?.bot),
      avatarUrl: m.author?.displayAvatarURL?.({ size: 64, extension: 'png' }) || null,
      content: m.content || '',
      timestamp: m.createdTimestamp || Date.now(),
      embeds: (m.embeds || []).map((e) => ({
        title: e.title || '',
        description: e.description || '',
      })),
      attachments: [...(m.attachments?.values() || [])].map((a) => ({
        name: a.name || 'file',
        url: a.url,
      })),
    }));

    const id = crypto.randomBytes(32).toString('base64url');
    const secret = (process.env.TRANSCRIPT_API_SECRET || process.env.DISCORD_TOKEN || '').trim();
    if (!secret) {
      console.warn('[TicketTranscript] Missing DISCORD_TOKEN / TRANSCRIPT_API_SECRET; skipping upload.');
      return null;
    }

    const res = await fetch(TRANSCRIPT_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({
        id,
        guildId: guild.id,
        guildName: guild.name,
        channelName: channel.name || 'ticket',
        openerId,
        openerTag,
        closedByTag: closedByUser?.tag || closedByUser?.username || null,
        messages: serialized,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn(`[TicketTranscript] Upload failed (${res.status}): ${errText.slice(0, 150)}`);
      return null;
    }

    const data = await res.json().catch(() => ({}));
    const transcriptUrl = data.url || `https://www.krims-code.net/transcript/${id}`;

    // DM the ticket opener
    if (openerId) {
      try {
        const user = await channel.client.users.fetch(openerId).catch(() => null);
        if (user) {
          const dmEmbed = new EmbedBuilder()
            .setColor(0x00F2FF)
            .setTitle('Your ticket was closed')
            .setDescription(
              `Your ticket (**#${channel.name}**) in **${guild.name}** was closed. You can read the whole conversation here for the next **14 days**:\n` +
              `${transcriptUrl}\n\n` +
              `🔒 *This link is private — only share it with people you want to see your ticket.*`
            )
            .setFooter({ text: `${guild.name} • Krims Code AI Transcripts` })
            .setTimestamp();
          await user.send({ embeds: [dmEmbed] }).catch(() => {});
        }
      } catch {}
    }

    // Log to staff channel if available
    try {
      const logCh = guild.channels.cache.find((c) => {
        if (!c.isTextBased?.() || c.id === channel.id) return false;
        const n = (c.name || '').toLowerCase();
        return n.includes('support-log') || n.includes('ticket-log') || n.includes('warden-deck') || n.includes('mod-log');
      });
      if (logCh) {
        const logEmbed = new EmbedBuilder()
          .setColor(0x5865F2)
          .setTitle(`🎫 Ticket Closed — #${channel.name}`)
          .setDescription(
            `**Opened By:** ${openerId ? `<@${openerId}>` : (openerTag || 'Unknown')}\n` +
            `**Closed By:** ${closedByUser ? `<@${closedByUser.id}>` : 'Staff'}\n` +
            `**Messages:** ${serialized.length}\n` +
            `**14-Day Transcript:** [Open Private Transcript](${transcriptUrl})`
          )
          .setTimestamp();
        await logCh.send({ embeds: [logEmbed] }).catch(() => {});
      }
    } catch {}

    return transcriptUrl;
  } catch (err) {
    console.warn('[TicketTranscript] Error generating transcript:', err.message);
    return null;
  }
}
