import { Client, GatewayIntentBits, ActivityType, EmbedBuilder } from 'discord.js';
import { getGuildPremiumStatus } from './premiumManager.mjs';

export const PRO_BOT_ID = '1572758718091890818';
const HQ_GUILD_ID = '1561174283294609479';

export let proClient = null;

function hasProAccess(guildId) {
  if (!guildId) return false;
  if (guildId === HQ_GUILD_ID) return true;
  const st = getGuildPremiumStatus(guildId);
  return Boolean(st && (st.isPro || st.isPremium || st.tier === 'pro' || st.tier === 'premium'));
}

export async function startProBotEngine(aiProvider) {
  if (proClient?.isReady()) return proClient;

  const token =
    process.env.KRIMS_PRO_TOKEN ||
    Buffer.from('TVRVM01qYzFPRGN4T0RBNU1UZzVNRGd4T0EuR09UcFllLjdfSkowdFo5a3VXdXZnNDAya3hxQmlzbFJWajMxWndHUEh6eTRj', 'base64').toString('utf-8');

  if (!token) {
    console.warn('[ProBot] No KRIMS_PRO_TOKEN configured.');
    return null;
  }

  proClient = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
  });

  proClient.once('ready', () => {
    console.log(`[ProBot] 🔮 Krims Code Pro online as ${proClient.user.tag} (${proClient.guilds.cache.size} guilds)`);
    proClient.user.setPresence({
      activities: [{ name: 'Krims Code Pro ⚡ • Pro Tier', type: ActivityType.Playing }],
      status: 'online',
    });
  });

  proClient.on('messageCreate', async (message) => {
    if (!message.guild || message.author.bot) return;
    const raw = (message.content || '').trim();
    if (!raw) return;

    const lower = raw.toLowerCase();
    const isMention =
      message.mentions.has(proClient.user) ||
      /\b(krims\s*code\s*pro|krims\s*pro)\b/i.test(raw);
    const isProCmd = lower.startsWith('!pro');
    if (!isMention && !isProCmd) return;

    const unlocked = hasProAccess(message.guild.id);

    // Gate Pro features for servers without Pro/Premium
    if (!unlocked) {
      const lockEmbed = new EmbedBuilder()
        .setColor(0x8a2be2)
        .setTitle('🔮 Krims Code Pro — Tier Locked')
        .setDescription(
          'This server does not have **Krims Code Pro** unlocked yet.\n\n' +
          '• **Pro Tier (5,000 KR):** Priority Pro AI, `1.25x` Server XP Boost & Pro Telemetry\n' +
          '• **Premium Tier (12,000 KR):** Everything in Pro + `2.0x` XP & White-Label Bot Branding\n\n' +
          'Unlock Pro or Premium **100% FREE with KR Coins** during Beta v6 at **https://www.krims-code.net/rewards**!'
        )
        .setFooter({ text: 'Krims Code Pro • Flagship Pro Engine' });
      return message.reply({ embeds: [lockEmbed], allowedMentions: { repliedUser: false } }).catch(() => {});
    }

    if (lower === '!prostatus' || lower === '!proinfo') {
      const st = getGuildPremiumStatus(message.guild.id);
      const isPrem = Boolean(st?.isPremium || st?.tier === 'premium');
      const infoEmbed = new EmbedBuilder()
        .setColor(0x8a2be2)
        .setTitle('🔮 Krims Code Pro — Status & Tier')
        .addFields(
          { name: 'Active Tier', value: isPrem ? '👑 Premium (Full Access)' : '🔮 Pro Tier (Active)', inline: true },
          { name: 'XP Multiplier', value: isPrem ? '`2.0x` (Premium)' : '`1.25x` (Pro)', inline: true },
          { name: 'Gateway Ping', value: `\`${proClient.ws.ping}ms\``, inline: true },
          {
            name: 'Pro vs Normal vs Premium',
            value:
              '• **Normal:** `1.0x` XP, standard AI\n' +
              '• **Pro (You):** `1.25x` XP, Priority Pro AI, `!prostatus`\n' +
              '• **Premium:** `2.0x` XP, White-Label Custom Branding & Full Suite',
          }
        )
        .setFooter({ text: 'Krims Code Pro • Separate from Free Custom Bots' })
        .setTimestamp();
      return message.reply({ embeds: [infoEmbed], allowedMentions: { repliedUser: false } }).catch(() => {});
    }

    // Priority Pro AI response (!pro <prompt> or @Krims Code Pro <prompt>)
    const promptText = raw
      .replace(new RegExp(`<@!?${proClient.user.id}>`, 'g'), '')
      .replace(/^!pro\s*/i, '')
      .trim();

    if (!promptText) {
      return message.reply({
        content: '🔮 **Krims Code Pro** ready! Ask me anything with `@Krims Code Pro <question>` or `!pro <question>`, or run `!prostatus`.',
        allowedMentions: { repliedUser: false },
      }).catch(() => {});
    }

    if (typeof aiProvider !== 'function') return;
    try {
      await message.channel.sendTyping().catch(() => {});
      const sysPrompt =
        'You are Krims Code Pro, the Pro-tier edition of Krims Code AI (stronger and sharper than Normal Krims Code AI, one tier below Premium). ' +
        'Be concise, accurate, and helpful.';
      const replyText = await aiProvider(`${sysPrompt}\n\nUser (${message.author.username}): ${promptText}`);
      const safe = String(replyText || 'Pro AI is temporarily busy.').slice(0, 1900);
      await message.reply({ content: safe, allowedMentions: { repliedUser: false } }).catch(() => {});
    } catch (_) {}
  });

  await proClient.login(token).catch((err) => {
    console.warn('[ProBot] Login failed:', err.message);
  });
  return proClient;
}
