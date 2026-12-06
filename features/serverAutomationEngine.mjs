import { PermissionFlagsBits } from 'discord.js';
import fs from 'fs';
import path from 'path';

const YT_CFG_PATH = path.resolve(process.cwd(), 'data', 'youtube_alerts.json');
const TRIGGER_CFG_PATH = path.resolve(process.cwd(), 'data', 'custom_triggers.json');
const SCHEDULE_CFG_PATH = path.resolve(process.cwd(), 'data', 'scheduled_announcements.json');

// Map<guildId, { ytChannelId, discordChannelId, roleId, customMessage, lastVideoId }>
const youtubeAlerts = new Map();
// Map<guildId, Record<keywordLower, string>>
const customTriggers = new Map();
// Map<guildId, { channelId, intervalMs, message, nextRunAt }>
const scheduledAnnouncements = new Map();

const triggerCooldowns = new Map();

function loadMap(filePath, targetMap) {
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      for (const [k, v] of Object.entries(parsed)) targetMap.set(k, v);
    }
  } catch (err) {
    console.warn('[ServerAutomation] Load warning:', err.message);
  }
}

function saveMap(filePath, sourceMap) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(Object.fromEntries(sourceMap), null, 2));
  } catch (err) {
    console.warn('[ServerAutomation] Save warning:', err.message);
  }
}

loadMap(YT_CFG_PATH, youtubeAlerts);
loadMap(TRIGGER_CFG_PATH, customTriggers);
loadMap(SCHEDULE_CFG_PATH, scheduledAnnouncements);

// Ensure Krims Code HQ (#📺・ᴋʀɪᴍs-ᴜᴘʟᴏᴀᴅs) always auto-syncs @krims-code uploads even after stateless restarts
const HQ_GUILD_ID = '1561174283294609479';
if (!youtubeAlerts.has(HQ_GUILD_ID)) {
  youtubeAlerts.set(HQ_GUILD_ID, {
    ytChannelId: 'UCAWvtKwWUgWOdA4bvjT0jZw',
    discordChannelId: '1578823116321456381',
    roleId: '1578823750407684119',
    customMessage: '📺 **NEW KRIMS CODE UPLOAD!**\n**{video.title}**\n**[▶ Watch on YouTube]({video.url})**',
    lastVideoId: null,
  });
}

async function fetchLatestYouTubeVideo(ytChannelId) {
  const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(ytChannelId)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const xml = await res.text();
  const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/);
  if (!entryMatch) return null;
  const entry = entryMatch[1];
  const videoId = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
  const title = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1]
    ?.replace(/&amp;/g, '&')
    ?.replace(/&lt;/g, '<')
    ?.replace(/&gt;/g, '>')
    ?.replace(/&quot;/g, '"')
    ?.replace(/&#39;/g, "'");
  if (!videoId) return null;
  return { videoId, title: title || 'New Video', url: `https://www.youtube.com/watch?v=${videoId}` };
}

export async function handleYouTubeAlertCommand(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: '❌ `/youtubealert` can only be used inside a server.', ephemeral: true });
  }
  if (!interaction.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
    return interaction.reply({ content: '❌ You need **Manage Server** permission to configure `/youtubealert`.', ephemeral: true });
  }

  const sub = interaction.options.getSubcommand(false) || 'status';
  if (sub === 'disable') {
    youtubeAlerts.delete(interaction.guild.id);
    saveMap(YT_CFG_PATH, youtubeAlerts);
    return interaction.reply({ content: '⚠️ **YouTube Upload Alerts disabled** for this server.', ephemeral: true });
  }

  if (sub === 'status') {
    const cfg = youtubeAlerts.get(interaction.guild.id);
    if (!cfg) return interaction.reply({ content: 'ℹ️ No YouTube alert configured. Use `/youtubealert setup`!', ephemeral: true });
    return interaction.reply({
      content: `📺 **YouTube Alert Active:** Channel \`${cfg.ytChannelId}\` → <#${cfg.discordChannelId}>${cfg.roleId ? ` (Ping: <@&${cfg.roleId}>)` : ''}`,
      ephemeral: true,
    });
  }

  const ytChannelId = interaction.options.getString('channel_id', true).trim();
  const discordChannel = interaction.options.getChannel('discord_channel', true);
  const pingRole = interaction.options.getRole('ping_role');
  const customMessage = interaction.options.getString('message') || 'NEW VIDEO JUST DROPPED! **{video.title}**\n{video.url}';

  await interaction.deferReply({ ephemeral: true });
  const latest = await fetchLatestYouTubeVideo(ytChannelId).catch(() => null);
  if (!latest) {
    return interaction.editReply('❌ Could not read that YouTube Channel ID. Make sure it starts with `UC...` (e.g. `UCAWVtKwWUgWOdA4bvjT0jZw`).');
  }

  youtubeAlerts.set(interaction.guild.id, {
    ytChannelId,
    discordChannelId: discordChannel.id,
    roleId: pingRole ? pingRole.id : null,
    customMessage,
    lastVideoId: latest.videoId,
  });
  saveMap(YT_CFG_PATH, youtubeAlerts);

  return interaction.editReply(
    `✅ **YouTube Upload Alerts Enabled!**\n` +
      `• Watching: \`${ytChannelId}\` (latest: **${latest.title}**)\n` +
      `• Posting to: <#${discordChannel.id}>${pingRole ? ` • Ping: <@&${pingRole.id}>` : ''}`
  );
}

export async function handleTriggerCommand(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: '❌ `/trigger` can only be used inside a server.', ephemeral: true });
  }
  if (!interaction.member?.permissions?.has(PermissionFlagsBits.ManageMessages)) {
    return interaction.reply({ content: '❌ You need **Manage Messages** permission to manage `/trigger`.', ephemeral: true });
  }

  const sub = interaction.options.getSubcommand(false) || 'list';
  const triggers = customTriggers.get(interaction.guild.id) || {};

  if (sub === 'add') {
    const keyword = interaction.options.getString('keyword', true).trim().toLowerCase();
    const reply = interaction.options.getString('reply', true).trim();
    if (!keyword || !reply) {
      return interaction.reply({ content: '❌ Keyword and reply cannot be empty.', ephemeral: true });
    }
    triggers[keyword] = reply;
    customTriggers.set(interaction.guild.id, triggers);
    saveMap(TRIGGER_CFG_PATH, customTriggers);
    return interaction.reply({ content: `✅ Added auto-responder trigger for **\`${keyword}\`**!`, ephemeral: true });
  }

  if (sub === 'remove') {
    const keyword = interaction.options.getString('keyword', true).trim().toLowerCase();
    if (!triggers[keyword]) {
      return interaction.reply({ content: `❌ Trigger \`${keyword}\` not found.`, ephemeral: true });
    }
    delete triggers[keyword];
    customTriggers.set(interaction.guild.id, triggers);
    saveMap(TRIGGER_CFG_PATH, customTriggers);
    return interaction.reply({ content: `🗑️ Removed trigger **\`${keyword}\`**.`, ephemeral: true });
  }

  const entries = Object.entries(triggers);
  if (entries.length === 0) {
    return interaction.reply({ content: 'ℹ️ No custom triggers set. Add one with `/trigger add`!', ephemeral: true });
  }
  const list = entries.map(([k, v]) => `• \`${k}\` → ${v.slice(0, 80)}`).join('\n');
  return interaction.reply({ content: `⚡ **Custom Auto-Responder Triggers:**\n${list}`, ephemeral: true });
}

export async function handleScheduleCommand(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: '❌ `/schedule` can only be used inside a server.', ephemeral: true });
  }
  if (!interaction.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
    return interaction.reply({ content: '❌ You need **Manage Server** permission to configure `/schedule`.', ephemeral: true });
  }

  const sub = interaction.options.getSubcommand(false) || 'status';
  if (sub === 'remove') {
    scheduledAnnouncements.delete(interaction.guild.id);
    saveMap(SCHEDULE_CFG_PATH, scheduledAnnouncements);
    return interaction.reply({ content: '🗑️ Scheduled announcement removed for this server.', ephemeral: true });
  }

  if (sub === 'status') {
    const cfg = scheduledAnnouncements.get(interaction.guild.id);
    if (!cfg) return interaction.reply({ content: 'ℹ️ No scheduled announcement active. Use `/schedule add`!', ephemeral: true });
    const nextUnix = Math.floor(cfg.nextRunAt / 1000);
    return interaction.reply({
      content: `⏰ **Scheduled Announcement:** Every \`${Math.round(cfg.intervalMs / 3600000)}h\` in <#${cfg.channelId}> (next: <t:${nextUnix}:R>)\n> ${cfg.message}`,
      ephemeral: true,
    });
  }

  const channel = interaction.options.getChannel('channel', true);
  const hours = Math.min(168, Math.max(1, interaction.options.getInteger('interval_hours', true)));
  const message = interaction.options.getString('message', true).trim();
  const intervalMs = hours * 3600 * 1000;

  scheduledAnnouncements.set(interaction.guild.id, {
    channelId: channel.id,
    intervalMs,
    message,
    nextRunAt: Date.now() + intervalMs,
  });
  saveMap(SCHEDULE_CFG_PATH, scheduledAnnouncements);

  return interaction.reply({
    content: `✅ **Scheduled Announcement Set!** Posting every **${hours} hour(s)** in <#${channel.id}>.`,
    ephemeral: true,
  });
}

export function registerServerAutomationListeners(client) {
  // 1. Custom Auto-Responder Triggers
  client.on('messageCreate', async (message) => {
    if (!message.guild || message.author?.bot) return;
    const triggers = customTriggers.get(message.guild.id);
    if (!triggers) return;

    const lower = (message.content || '').trim().toLowerCase();
    if (!lower) return;

    const matchedKey = Object.keys(triggers).find((k) => lower === k || lower.includes(k));
    if (!matchedKey) return;

    const cdKey = `${message.channelId}:${matchedKey}`;
    if (Date.now() < (triggerCooldowns.get(cdKey) || 0)) return;
    triggerCooldowns.set(cdKey, Date.now() + 5000);

    await message.reply({ content: triggers[matchedKey], allowedMentions: { repliedUser: false } }).catch(() => {});
  });

  // 2. YouTube RSS Poller (every 5 minutes)
  setInterval(async () => {
    for (const [guildId, cfg] of youtubeAlerts.entries()) {
      try {
        const latest = await fetchLatestYouTubeVideo(cfg.ytChannelId);
        if (!latest || latest.videoId === cfg.lastVideoId) continue;

        const guild = client.guilds.cache.get(guildId);
        const ch = guild ? await guild.channels.fetch(cfg.discordChannelId).catch(() => null) : null;
        if (!ch?.isTextBased()) continue;

        // Deduplicate against recent channel messages so stateless restarts never double-post
        const recent = await ch.messages.fetch({ limit: 15 }).catch(() => null);
        if (recent && recent.some((m) => (m.content || '').includes(latest.videoId))) {
          cfg.lastVideoId = latest.videoId;
          saveMap(YT_CFG_PATH, youtubeAlerts);
          continue;
        }

        cfg.lastVideoId = latest.videoId;
        saveMap(YT_CFG_PATH, youtubeAlerts);

        const rolePrefix = cfg.roleId ? `<@&${cfg.roleId}> ` : '';
        const text = cfg.customMessage
          .replace(/\{video\.title\}/g, latest.title)
          .replace(/\{video\.url\}/g, latest.url);

        await ch.send({
          content: `${rolePrefix}${text}`,
          allowedMentions: cfg.roleId ? { roles: [cfg.roleId] } : undefined,
        }).catch(() => {});
      } catch (_) {}
    }
  }, 5 * 60 * 1000);

  // 3. Scheduled Recurring Announcements (checked every 60 seconds)
  setInterval(async () => {
    const now = Date.now();
    for (const [guildId, cfg] of scheduledAnnouncements.entries()) {
      if (now < cfg.nextRunAt) continue;
      cfg.nextRunAt = now + cfg.intervalMs;
      saveMap(SCHEDULE_CFG_PATH, scheduledAnnouncements);

      try {
        const guild = client.guilds.cache.get(guildId);
        const ch = guild ? await guild.channels.fetch(cfg.channelId).catch(() => null) : null;
        if (ch?.isTextBased()) {
          await ch.send({ content: cfg.message }).catch(() => {});
        }
      } catch (_) {}
    }
  }, 60 * 1000);
}
