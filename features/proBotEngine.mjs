import {
  Client,
  GatewayIntentBits,
  ActivityType,
  EmbedBuilder,
  SlashCommandBuilder,
  REST,
  Routes,
  PermissionFlagsBits,
} from 'discord.js';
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

  proClient.once('ready', async () => {
    console.log(`[ProBot] 🔮 Krims Code Pro online as ${proClient.user.tag} (${proClient.guilds.cache.size} guilds)`);
    proClient.user.setPresence({
      activities: [{ name: 'Krims Code Pro ⚡ • Pro Tier', type: ActivityType.Playing }],
      status: 'online',
    });

    // Register grouped Pro-exclusive slash commands under /pro (3 subcommand groups: ai, mod, server)
    const proCommands = [
      new SlashCommandBuilder()
        .setName('pro')
        .setDescription('🔮 Krims Code Pro — Flagship Pro Tier Commands')
        .addSubcommandGroup((grp) =>
          grp
            .setName('ai')
            .setDescription('🤖 Priority Pro AI tools')
            .addSubcommand((sub) =>
              sub
                .setName('ask')
                .setDescription('🔮 Priority Pro AI — faster, sharper answers')
                .addStringOption((o) => o.setName('prompt').setDescription('Question for Krims Code Pro').setRequired(true))
            )
            .addSubcommand((sub) =>
              sub
                .setName('summarize')
                .setDescription('📝 Summarize text or notes into crisp bullet points')
                .addStringOption((o) => o.setName('text').setDescription('Text to summarize').setRequired(true))
            )
        )
        .addSubcommandGroup((grp) =>
          grp
            .setName('mod')
            .setDescription('🛡️ Pro Moderation & Channel Control')
            .addSubcommand((sub) =>
              sub
                .setName('purge')
                .setDescription('🧹 Bulk delete 1–50 recent messages')
                .addIntegerOption((o) => o.setName('amount').setDescription('Number of messages (1-50)').setMinValue(1).setMaxValue(50).setRequired(true))
            )
            .addSubcommand((sub) =>
              sub
                .setName('slowmode')
                .setDescription('⏱️ Set channel slowmode (0-3600 seconds)')
                .addIntegerOption((o) => o.setName('seconds').setDescription('Slowmode seconds (0 to disable)').setMinValue(0).setMaxValue(3600).setRequired(true))
            )
            .addSubcommand((sub) => sub.setName('lock').setDescription('🔒 Lock current channel for @everyone'))
            .addSubcommand((sub) => sub.setName('unlock').setDescription('🔓 Unlock current channel for @everyone'))
        )
        .addSubcommandGroup((grp) =>
          grp
            .setName('server')
            .setDescription('📊 Pro Server Telemetry, Audit & Announcements')
            .addSubcommand((sub) =>
              sub.setName('status').setDescription('🔮 View Krims Code Pro tier status, 1.25x XP & gateway ping')
            )
            .addSubcommand((sub) =>
              sub.setName('audit').setDescription('🛡️ Run a Pro Server Security & Channel Health Audit')
            )
            .addSubcommand((sub) =>
              sub.setName('info').setDescription('📈 Detailed server stats, boosts & member breakdown')
            )
            .addSubcommand((sub) =>
              sub
                .setName('announce')
                .setDescription('📢 Send a Mystic Purple Pro announcement card')
                .addStringOption((o) => o.setName('title').setDescription('Announcement title').setRequired(true))
                .addStringOption((o) => o.setName('message').setDescription('Announcement body').setRequired(true))
                .addChannelOption((o) => o.setName('channel').setDescription('Target channel (defaults to current)'))
            )
        ),
    ].map((c) => c.toJSON());

    try {
      const rest = new REST({ version: '10' }).setToken(token);
      await rest.put(Routes.applicationCommands(proClient.user.id), { body: proCommands });
      console.log(`[ProBot] ✅ Registered ${proCommands.length} Pro-exclusive slash commands.`);
    } catch (err) {
      console.warn('[ProBot] Slash command registration notice:', err.message);
    }
  });

  proClient.on('interactionCreate', async (interaction) => {
    if (!interaction.isChatInputCommand() || !interaction.guild || interaction.commandName !== 'pro') return;
    if (!hasProAccess(interaction.guild.id)) {
      return interaction.reply({
        content: '🔮 **Krims Code Pro** is not unlocked in this server yet! Unlock it **FREE with 5,000 KR** at https://www.krims-code.net/rewards',
        ephemeral: true,
      }).catch(() => {});
    }

    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand();

    if (group === 'server' && sub === 'status') {
      const st = getGuildPremiumStatus(interaction.guild.id);
      const isPrem = Boolean(st?.isPremium || st?.tier === 'premium');
      const embed = new EmbedBuilder()
        .setColor(0x8a2be2)
        .setTitle('🔮 Krims Code Pro — Status & Tier')
        .addFields(
          { name: 'Active Tier', value: isPrem ? '👑 Premium (Full)' : '🔮 Pro Tier', inline: true },
          { name: 'XP Boost', value: isPrem ? '`2.0x`' : '`1.25x`', inline: true },
          { name: 'Ping', value: `\`${proClient.ws.ping}ms\``, inline: true }
        )
        .setFooter({ text: 'Krims Code Pro • Pro > Normal, < Premium' });
      return interaction.reply({ embeds: [embed] }).catch(() => {});
    }

    if (group === 'server' && sub === 'audit') {
      const g = interaction.guild;
      const textCount = g.channels.cache.filter((c) => c.isTextBased?.()).size;
      const roleCount = g.roles.cache.size;
      const embed = new EmbedBuilder()
        .setColor(0x8a2be2)
        .setTitle('🛡️ Pro Server Health Audit')
        .addFields(
          { name: 'Server', value: g.name, inline: true },
          { name: 'Members', value: `\`${g.memberCount}\``, inline: true },
          { name: 'Text Channels / Roles', value: `\`${textCount}\` ch / \`${roleCount}\` roles`, inline: true },
          { name: 'Verification Level', value: `\`Level ${g.verificationLevel}\``, inline: true }
        )
        .setFooter({ text: 'Krims Code Pro • Security Audit' })
        .setTimestamp();
      return interaction.reply({ embeds: [embed], ephemeral: true }).catch(() => {});
    }

    if (group === 'server' && sub === 'info') {
      const g = interaction.guild;
      const embed = new EmbedBuilder()
        .setColor(0x8a2be2)
        .setTitle(`📈 ${g.name} — Pro Server Info`)
        .setThumbnail(g.iconURL() || null)
        .addFields(
          { name: 'Members', value: `\`${g.memberCount}\``, inline: true },
          { name: 'Boosts', value: `\`${g.premiumSubscriptionCount || 0}\` (Tier ${g.premiumTier})`, inline: true },
          { name: 'Channels / Roles', value: `\`${g.channels.cache.size}\` / \`${g.roles.cache.size}\``, inline: true }
        )
        .setFooter({ text: 'Krims Code Pro • Server Telemetry' })
        .setTimestamp();
      return interaction.reply({ embeds: [embed] }).catch(() => {});
    }

    if (group === 'server' && sub === 'announce') {
      if (!interaction.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ content: '❌ You need **Manage Server** to use `/pro server announce`.', ephemeral: true });
      }
      const title = interaction.options.getString('title', true);
      const body = interaction.options.getString('message', true);
      const target = interaction.options.getChannel('channel') || interaction.channel;
      const embed = new EmbedBuilder()
        .setColor(0x8a2be2)
        .setTitle(`🔮 ${title}`)
        .setDescription(body)
        .setFooter({ text: `Announced by ${interaction.user.username} • Krims Code Pro` })
        .setTimestamp();
      await target.send({ embeds: [embed] }).catch(() => {});
      return interaction.reply({ content: `✅ Pro announcement posted in <#${target.id}>!`, ephemeral: true });
    }

    if (group === 'mod') {
      if (!interaction.member?.permissions?.has(PermissionFlagsBits.ManageMessages)) {
        return interaction.reply({ content: '❌ You need **Manage Messages** to use `/pro mod`.', ephemeral: true });
      }
      if (sub === 'purge') {
        const amt = interaction.options.getInteger('amount', true);
        const deleted = await interaction.channel.bulkDelete(amt, true).catch(() => null);
        return interaction.reply({ content: `🧹 Purged **${deleted ? deleted.size : 0}** messages.`, ephemeral: true });
      }
      if (sub === 'slowmode') {
        const secs = interaction.options.getInteger('seconds', true);
        await interaction.channel.setRateLimitPerUser(secs).catch(() => {});
        return interaction.reply({ content: secs === 0 ? '⏱️ Slowmode disabled.' : `⏱️ Slowmode set to **${secs}s**.`, ephemeral: true });
      }
      if (sub === 'lock' || sub === 'unlock') {
        const allow = sub === 'unlock' ? null : false;
        await interaction.channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: allow }).catch(() => {});
        return interaction.reply({ content: sub === 'lock' ? '🔒 Channel locked for `@everyone`.' : '🔓 Channel unlocked for `@everyone`.' });
      }
    }

    if (group === 'ai') {
      if (typeof aiProvider !== 'function') {
        return interaction.reply({ content: '⚠️ Pro AI engine is warming up.', ephemeral: true });
      }
      await interaction.deferReply();
      try {
        const input = sub === 'summarize'
          ? `Summarize this into 3-5 crisp bullet points:\n\n${interaction.options.getString('text', true)}`
          : `You are Krims Code Pro (Pro-tier AI, sharper than Normal, below Premium). User (${interaction.user.username}): ${interaction.options.getString('prompt', true)}`;
        const replyText = await aiProvider(input);
        return interaction.editReply(String(replyText || 'No response.').slice(0, 1900));
      } catch {
        return interaction.editReply('⚠️ Pro AI hit a temporary limit.');
      }
    }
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
