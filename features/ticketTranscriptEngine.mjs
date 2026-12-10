import crypto from 'crypto';
import { EmbedBuilder, AttachmentBuilder } from 'discord.js';
import { db, neonPool } from '../databaseEngine.mjs';

db.exec(`
  CREATE TABLE IF NOT EXISTS ticket_transcripts (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    guild_name TEXT,
    channel_name TEXT,
    opener_id TEXT,
    opener_tag TEXT,
    closed_by_tag TEXT,
    messages_json TEXT NOT NULL,
    message_count INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );
  CREATE INDEX IF NOT EXISTS idx_ticket_transcripts_guild ON ticket_transcripts(guild_id);
`);

const PUBLIC_BOT_URL = (process.env.PUBLIC_BOT_URL || 'https://krims-discord-bot-d57m.onrender.com').replace(/\/$/, '');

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

    const id = crypto.randomBytes(16).toString('base64url');
    const now = Date.now();
    const messagesJson = JSON.stringify(serialized);
    db.prepare(`
      INSERT INTO ticket_transcripts (id, guild_id, guild_name, channel_name, opener_id, opener_tag, closed_by_tag, messages_json, message_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      guild.id,
      guild.name,
      channel.name || 'ticket',
      openerId,
      openerTag,
      closedByUser?.tag || closedByUser?.username || null,
      messagesJson,
      serialized.length,
      now
    );
    if (neonPool) {
      neonPool.query(`
        CREATE TABLE IF NOT EXISTS ticket_transcripts (
          id TEXT PRIMARY KEY,
          guild_id TEXT NOT NULL,
          guild_name TEXT,
          channel_name TEXT,
          opener_id TEXT,
          opener_tag TEXT,
          closed_by_tag TEXT,
          messages_json TEXT NOT NULL,
          message_count INTEGER DEFAULT 0,
          created_at BIGINT DEFAULT 0
        )
      `).then(() =>
        neonPool.query(
          `INSERT INTO ticket_transcripts (id, guild_id, guild_name, channel_name, opener_id, opener_tag, closed_by_tag, messages_json, message_count, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (id) DO NOTHING`,
          [id, guild.id, guild.name, channel.name || 'ticket', openerId, openerTag, closedByUser?.tag || closedByUser?.username || null, messagesJson, serialized.length, now]
        )
      ).catch(() => {});
    }

    const transcriptUrl = `${PUBLIC_BOT_URL}/transcript/${id}`;
    const archiveUrl = `https://www.krims-code.net/transcripts?guildId=${guild.id}`;

    const txtLines = serialized.map((m) => {
      const ts = new Date(m.timestamp).toISOString();
      const body = [m.content, ...(m.embeds || []).map((e) => `[Embed: ${e.title}] ${e.description}`.trim())].filter(Boolean).join(' ');
      return `[${ts}] ${m.author}: ${body || '(attachment)'}`;
    });
    const txtContent = `Krims Ticket Transcript — #${channel.name || 'ticket'} (${guild.name})\nMessages: ${serialized.length}\nWeb Link: ${transcriptUrl}\n${'='.repeat(60)}\n${txtLines.join('\n') || '(No messages)'}\n`;
    const txtFile = new AttachmentBuilder(Buffer.from(txtContent, 'utf8'), {
      name: `${(channel.name || 'ticket').replace(/[^a-z0-9-_]+/gi, '-')}-transcript.txt`,
    });

    const recipientIds = new Set();
    if (openerId) recipientIds.add(openerId);
    else if (closedByUser?.id) recipientIds.add(closedByUser.id);
    if (guild.ownerId) recipientIds.add(guild.ownerId);

    for (const rid of recipientIds) {
      try {
        const user = await channel.client.users.fetch(rid).catch(() => null);
        if (user && !user.bot) {
          const dmEmbed = new EmbedBuilder()
            .setColor(0x00F2FF)
            .setTitle(`🎫 Ticket Closed — #${channel.name}`)
            .setDescription(
              `Ticket **#${channel.name}** in **${guild.name}** was closed (${serialized.length} messages).\n\n` +
              `🔗 **View Online:** ${transcriptUrl}\n` +
              `📚 **All Server Transcripts:** ${archiveUrl}\n` +
              `📎 *Full \`.txt\` transcript is also attached below.*`
            )
            .setFooter({ text: `${guild.name} • Krims Code AI Transcripts` })
            .setTimestamp();
          await user.send({ embeds: [dmEmbed], files: [txtFile] }).catch(() => {});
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
            `**Transcript:** [Open Online](${transcriptUrl}) • [All Transcripts](${archiveUrl})`
          )
          .setTimestamp();
        await logCh.send({ embeds: [logEmbed], files: [txtFile] }).catch(() => {});
      }
    } catch {}

    return transcriptUrl;
  } catch (err) {
    console.warn('[TicketTranscript] Error generating transcript:', err.message);
    return null;
  }
}

export async function listTicketTranscripts(guildId, limit = 50) {
  const gId = String(guildId || '').trim();
  if (!gId) return [];
  let rows = db.prepare(
    'SELECT id, guild_id, guild_name, channel_name, opener_id, opener_tag, closed_by_tag, message_count, created_at FROM ticket_transcripts WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?'
  ).all(gId, limit);
  if (rows.length === 0 && neonPool) {
    try {
      const q = await neonPool.query(
        'SELECT id, guild_id, guild_name, channel_name, opener_id, opener_tag, closed_by_tag, message_count, created_at FROM ticket_transcripts WHERE guild_id = $1 ORDER BY created_at DESC LIMIT $2',
        [gId, limit]
      );
      rows = q.rows || [];
    } catch {}
  }
  return rows.map((r) => ({
    id: r.id,
    guildId: r.guild_id,
    guildName: r.guild_name,
    channelName: r.channel_name,
    openerId: r.opener_id,
    openerTag: r.opener_tag,
    closedByTag: r.closed_by_tag,
    messageCount: Number(r.message_count || 0),
    createdAt: Number(r.created_at || 0),
    url: `${PUBLIC_BOT_URL}/transcript/${r.id}`,
  }));
}

export async function getTicketTranscriptById(id) {
  const tid = String(id || '').trim();
  if (!tid) return null;
  let row = db.prepare('SELECT * FROM ticket_transcripts WHERE id = ?').get(tid);
  if (!row && neonPool) {
    try {
      const q = await neonPool.query('SELECT * FROM ticket_transcripts WHERE id = $1', [tid]);
      row = q.rows?.[0] || null;
    } catch {}
  }
  if (!row) return null;
  let messages = [];
  try { messages = JSON.parse(row.messages_json || '[]'); } catch {}
  return {
    id: row.id,
    guildId: row.guild_id,
    guildName: row.guild_name,
    channelName: row.channel_name,
    openerId: row.opener_id,
    openerTag: row.opener_tag,
    closedByTag: row.closed_by_tag,
    messageCount: Number(row.message_count || messages.length),
    createdAt: Number(row.created_at || 0),
    messages,
  };
}
