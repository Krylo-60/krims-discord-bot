import { EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import fs from 'fs';
import path from 'path';
import { isSecuritySuiteUnlocked, SECURITY_RELEASE_AT } from './antiNukeSecurityEngine.mjs';

const FOUNDER_ID = '1414143825538191373';
const STARBOARD_CFG_PATH = path.resolve(process.cwd(), 'data', 'starboard_config.json');
const STICKY_CFG_PATH = path.resolve(process.cwd(), 'data', 'sticky_messages.json');

// Starboard: Map<guildId, { channelId: string, threshold: number, posted: Record<string, string> }>
const starboardConfigs = new Map();
// Snipe: Map<channelId, { authorTag: string, authorAvatar: string, content: string, deletedAt: number }>
const lastDeletedMessages = new Map();
// Sticky: Map<channelId, { content: string, lastMsgId: string | null, cooldownUntil: number }>
const stickyMessages = new Map();

function loadJsonMap(filePath, targetMap) {
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      for (const [k, v] of Object.entries(parsed)) targetMap.set(k, v);
    }
  } catch (err) {
    console.warn('[CommunityBest] Load warning:', err.message);
  }
}

function saveJsonMap(filePath, sourceMap) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(Object.fromEntries(sourceMap), null, 2));
  } catch (err) {
    console.warn('[CommunityBest] Save warning:', err.message);
  }
}

loadJsonMap(STARBOARD_CFG_PATH, starboardConfigs);
loadJsonMap(STICKY_CFG_PATH, stickyMessages);

function buildLockedReply(name) {
  const releaseUnix = Math.floor(SECURITY_RELEASE_AT / 1000);
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(0xf59e0b)
        .setTitle(`⏳ ${name} — Maintenance Timer Active`)
        .setDescription(
          `This feature is pre-installed and unlocks automatically during the **Maintenance Release** <t:${releaseUnix}:R> (<t:${releaseUnix}:F>).`
        )
        .setTimestamp(),
    ],
    ephemeral: true,
  };
}

export async function handleStarboardCommand(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: '❌ `/starboard` can only be used inside a server.', ephemeral: true });
  }
  if (!isSecuritySuiteUnlocked() && interaction.user.id !== FOUNDER_ID) {
    return interaction.reply(buildLockedReply('Starboard'));
  }
  if (!interaction.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
    return interaction.reply({ content: '❌ You need **Manage Server** permission to configure `/starboard`.', ephemeral: true });
  }

  const sub = interaction.options.getSubcommand(false) || 'setup';
  if (sub === 'disable') {
    starboardConfigs.delete(interaction.guild.id);
    saveJsonMap(STARBOARD_CFG_PATH, starboardConfigs);
    return interaction.reply({ content: '⚠️ **Starboard disabled** for this server.', ephemeral: true });
  }

  const channel = interaction.options.getChannel('channel', true);
  const threshold = Math.min(25, Math.max(1, interaction.options.getInteger('stars') || 3));

  const existing = starboardConfigs.get(interaction.guild.id) || { posted: {} };
  starboardConfigs.set(interaction.guild.id, {
    channelId: channel.id,
    threshold,
    posted: existing.posted || {},
  });
  saveJsonMap(STARBOARD_CFG_PATH, starboardConfigs);

  return interaction.reply({
    content: `⭐ **Starboard Configured!** Messages reaching **${threshold} ⭐** reactions will be featured in <#${channel.id}>.`,
    ephemeral: true,
  });
}

export async function handleSnipeCommand(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: '❌ `/snipe` can only be used inside a server.', ephemeral: true });
  }
  if (!isSecuritySuiteUnlocked() && interaction.user.id !== FOUNDER_ID) {
    return interaction.reply(buildLockedReply('Message Snipe'));
  }

  const sniped = lastDeletedMessages.get(interaction.channelId);
  if (!sniped) {
    return interaction.reply({ content: '🔍 Nothing recently deleted in this channel!', ephemeral: true });
  }

  const embed = new EmbedBuilder()
    .setColor(0x00f2ff)
    .setAuthor({ name: sniped.authorTag, iconURL: sniped.authorAvatar || undefined })
    .setDescription(sniped.content || '*[Attachment / Embed only]*')
    .setFooter({ text: `Sniped by ${interaction.user.username}` })
    .setTimestamp(sniped.deletedAt);

  return interaction.reply({ embeds: [embed] });
}

export async function handleStickyCommand(interaction) {
  if (!interaction.guild) {
    return interaction.reply({ content: '❌ `/sticky` can only be used inside a server.', ephemeral: true });
  }
  if (!isSecuritySuiteUnlocked() && interaction.user.id !== FOUNDER_ID) {
    return interaction.reply(buildLockedReply('Sticky Messages'));
  }
  if (!interaction.member?.permissions?.has(PermissionFlagsBits.ManageMessages)) {
    return interaction.reply({ content: '❌ You need **Manage Messages** permission to set sticky messages.', ephemeral: true });
  }

  const sub = interaction.options.getSubcommand(false) || 'set';
  if (sub === 'remove') {
    const old = stickyMessages.get(interaction.channelId);
    if (old?.lastMsgId) {
      await interaction.channel.messages.delete(old.lastMsgId).catch(() => {});
    }
    stickyMessages.delete(interaction.channelId);
    saveJsonMap(STICKY_CFG_PATH, stickyMessages);
    return interaction.reply({ content: '🗑️ Sticky message removed from this channel.', ephemeral: true });
  }

  const text = interaction.options.getString('message', true).trim();
  const embed = new EmbedBuilder()
    .setColor(0x00f2ff)
    .setDescription(`📌 **STICKY NOTICE**\n\n${text}`)
    .setFooter({ text: 'Krims Code Sticky' });

  const sent = await interaction.channel.send({ embeds: [embed] }).catch(() => null);
  stickyMessages.set(interaction.channelId, {
    content: text,
    lastMsgId: sent ? sent.id : null,
    cooldownUntil: Date.now() + 5000,
  });
  saveJsonMap(STICKY_CFG_PATH, stickyMessages);

  return interaction.reply({ content: '📌 **Sticky message pinned** to the bottom of this channel!', ephemeral: true });
}

export function registerCommunityBestListeners(client) {
  // 1. Snipe tracker
  client.on('messageDelete', (message) => {
    if (!message.guild || message.author?.bot) return;
    if (!message.content && message.attachments.size === 0) return;
    lastDeletedMessages.set(message.channelId, {
      authorTag: message.author?.tag || 'Unknown User',
      authorAvatar: message.author?.displayAvatarURL?.() || null,
      content: message.content || '[Media / Attachment]',
      deletedAt: Date.now(),
    });
  });

  // 2. Carl-bot Style Starboard
  client.on('messageReactionAdd', async (reaction, user) => {
    if (user?.bot || !isSecuritySuiteUnlocked()) return;
    try {
      if (reaction.partial) await reaction.fetch().catch(() => {});
      if (reaction.message?.partial) await reaction.message.fetch().catch(() => {});
      const msg = reaction.message;
      if (!msg?.guild || reaction.emoji?.name !== '⭐') return;

      const cfg = starboardConfigs.get(msg.guild.id);
      if (!cfg || msg.channelId === cfg.channelId) return;
      if ((reaction.count || 0) < cfg.threshold) return;
      if (cfg.posted && cfg.posted[msg.id]) return;

      const starCh = await msg.guild.channels.fetch(cfg.channelId).catch(() => null);
      if (!starCh?.isTextBased()) return;

      const embed = new EmbedBuilder()
        .setColor(0xfbbf24)
        .setAuthor({ name: msg.author?.tag || 'Member', iconURL: msg.author?.displayAvatarURL?.() || undefined })
        .setDescription(msg.content || '*[Media / Embed]*')
        .addFields({ name: 'Source', value: `[Jump to Message](${msg.url})` })
        .setTimestamp(msg.createdTimestamp);

      const firstImg = msg.attachments?.find((a) => a.contentType?.startsWith('image/'));
      if (firstImg) embed.setImage(firstImg.url);

      const posted = await starCh.send({ content: `⭐ **${reaction.count}** • <#${msg.channelId}>`, embeds: [embed] }).catch(() => null);
      if (posted) {
        cfg.posted[msg.id] = posted.id;
        saveJsonMap(STARBOARD_CFG_PATH, starboardConfigs);
      }
    } catch (_) {}
  });

  // 3. StickBot Style Sticky Message Reposter
  client.on('messageCreate', async (message) => {
    if (message.author?.bot || !message.guild || !isSecuritySuiteUnlocked()) return;
    const sticky = stickyMessages.get(message.channelId);
    if (!sticky || Date.now() < (sticky.cooldownUntil || 0)) return;

    sticky.cooldownUntil = Date.now() + 8000;
    try {
      if (sticky.lastMsgId) {
        await message.channel.messages.delete(sticky.lastMsgId).catch(() => {});
      }
      const embed = new EmbedBuilder()
        .setColor(0x00f2ff)
        .setDescription(`📌 **STICKY NOTICE**\n\n${sticky.content}`)
        .setFooter({ text: 'Krims Code Sticky' });
      const sent = await message.channel.send({ embeds: [embed] }).catch(() => null);
      if (sent) {
        sticky.lastMsgId = sent.id;
        saveJsonMap(STICKY_CFG_PATH, stickyMessages);
      }
    } catch (_) {}
  });
}
