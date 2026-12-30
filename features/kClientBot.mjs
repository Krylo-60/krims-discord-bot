import {
  ActivityType,
  ChannelType,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
} from 'discord.js';

// Standalone secondary Discord bot cluster for K-Client.
// Runs inside the same Render process ONLY when K_CLIENT_DISCORD_TOKEN is set.
// Zero Krims Code branding is shown to users of this bot.

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function startKClientBot() {
  const TOKEN = (process.env.K_CLIENT_DISCORD_TOKEN || '').trim();
  if (!TOKEN) {
    console.log('[K-Client Bot] K_CLIENT_DISCORD_TOKEN not set — skipping secondary bot.');
    return null;
  }

  const BRAND = process.env.K_CLIENT_BRAND_NAME || 'K-Client';
  const COLOR = parseInt((process.env.K_CLIENT_ACCENT_COLOR || '#00E5FF').replace('#', ''), 16) || 0x00e5ff;
  const API_BASE = (process.env.K_CLIENT_API_URL || 'https://kryloclient.krims-code.net').replace(/\/+$/, '');
  const DOWNLOAD_PAGE = process.env.K_CLIENT_DOWNLOAD_URL || 'https://www.krims-code.net/projects/kryloclient';
  const RELEASES_URL = process.env.K_CLIENT_RELEASES_URL || 'https://github.com/Krylo-60/KryloClient/releases/tag/latest';
  const GUILD_ID = (process.env.K_CLIENT_GUILD_ID || '').trim();

  const commands = [
    new SlashCommandBuilder()
      .setName('status')
      .setDescription(`Show live ${BRAND} network status, online players, and latest version`),
    new SlashCommandBuilder()
      .setName('download')
      .setDescription(`Get official ${BRAND} download links for Windows, Linux, and macOS`),
    new SlashCommandBuilder()
      .setName('link')
      .setDescription(`Link your Minecraft account to ${BRAND} using a 6-digit code`)
      .addStringOption((opt) =>
        opt.setName('code').setDescription('6-digit link code from the client').setRequired(true)
      ),
    new SlashCommandBuilder()
      .setName('setup-server')
      .setDescription(`Build the starter ${BRAND} Discord server layout (roles & channels)`)
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  ].map((c) => c.toJSON());

  const kClient = new Client({
    intents: [GatewayIntentBits.Guilds],
  });

  async function refreshPresence() {
    try {
      const data = await fetchJson(`${API_BASE}/users`);
      const count = Array.isArray(data.users) ? data.users.length : 0;
      kClient.user?.setActivity(`${count} ${count === 1 ? 'player' : 'players'} online`, {
        type: ActivityType.Watching,
      });
    } catch {
      kClient.user?.setActivity(`${BRAND}`, { type: ActivityType.Playing });
    }
  }

  kClient.once('clientReady', async () => {
    console.log(`[K-Client Bot] Logged in as ${kClient.user.tag} (brand: ${BRAND}, guilds: ${kClient.guilds.cache.size})`);
    const rest = new REST({ version: '10' }).setToken(TOKEN);
    try {
      if (GUILD_ID) {
        await rest.put(Routes.applicationGuildCommands(kClient.user.id, GUILD_ID), { body: commands });
        console.log(`[K-Client Bot] Registered ${commands.length} guild commands in ${GUILD_ID}`);
      } else {
        await rest.put(Routes.applicationCommands(kClient.user.id), { body: commands });
        console.log(`[K-Client Bot] Registered ${commands.length} global slash commands`);
      }
    } catch (err) {
      console.error('[K-Client Bot] Failed to register commands:', err.message);
    }
    await refreshPresence();
    setInterval(refreshPresence, 60_000);
  });

  kClient.on('interactionCreate', async (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    try {
      if (interaction.commandName === 'status') {
        await interaction.deferReply();
        const [users, ver] = await Promise.all([
          fetchJson(`${API_BASE}/users`).catch(() => ({ users: [] })),
          fetchJson(`${API_BASE}/version`).catch(() => ({ version: 'unknown', commit: 'n/a' })),
        ]);
        const count = Array.isArray(users.users) ? users.users.length : 0;
        const embed = new EmbedBuilder()
          .setColor(COLOR)
          .setTitle(`⚡ ${BRAND} — Network Status`)
          .addFields(
            { name: '🟢 Online Players', value: `**${count}**`, inline: true },
            { name: '📦 Latest Version', value: `\`${ver.version || 'n/a'}\` (\`${ver.commit || 'n/a'}\`)`, inline: true },
            { name: '🌐 Edge API', value: 'Operational', inline: true },
          )
          .setFooter({ text: `${BRAND} • Live Status` })
          .setTimestamp();
        await interaction.editReply({ embeds: [embed] });
        return;
      }

      if (interaction.commandName === 'download') {
        const embed = new EmbedBuilder()
          .setColor(COLOR)
          .setTitle(`⬇️ Download ${BRAND}`)
          .setDescription(
            [
              `Official builds for Windows, Linux, and macOS:`,
              `• [Download Page](${DOWNLOAD_PAGE})`,
              `• [Latest GitHub Release](${RELEASES_URL})`,
              '',
              `*If Windows SmartScreen appears, click **More info → Run anyway**.*`,
            ].join('\n')
          )
          .setFooter({ text: `${BRAND}` });
        await interaction.reply({ embeds: [embed] });
        return;
      }

      if (interaction.commandName === 'link') {
        const code = interaction.options.getString('code', true).trim();
        if (!/^\d{6}$/.test(code)) {
          await interaction.reply({ content: 'Please enter a valid 6-digit code.', ephemeral: true });
          return;
        }
        await interaction.reply({
          content: `Link code \`${code}\` received! Backend verification will connect right after we turn on the \`/link\` API endpoint.`,
          ephemeral: true,
        });
        return;
      }

      if (interaction.commandName === 'setup-server') {
        if (!interaction.guild) {
          await interaction.reply({ content: 'Run this inside a Discord server.', ephemeral: true });
          return;
        }
        await interaction.deferReply({ ephemeral: true });
        const guild = interaction.guild;

        const rolesSpec = [
          { name: '👑 Founder', color: 0x00e5ff, hoist: true },
          { name: '🛡️ Staff', color: 0x5ee7d6, hoist: true },
          { name: '💎 Supporter', color: 0xf59e0b, hoist: true },
          { name: '🧪 Beta Tester', color: 0x38bdf8, hoist: true },
          { name: '✅ Verified Player', color: 0x3ddc97, hoist: false },
        ];
        for (const r of rolesSpec) {
          if (!guild.roles.cache.some((x) => x.name === r.name)) {
            await guild.roles.create({ name: r.name, color: r.color, hoist: r.hoist }).catch(() => {});
          }
        }

        const blueprint = [
          {
            category: '📌 INFORMATION',
            channels: [
              { name: '📜・rules', readOnly: true },
              { name: '📢・announcements', readOnly: true },
              { name: '🚀・updates', readOnly: true },
              { name: '⬇️・downloads', readOnly: true },
            ],
          },
          {
            category: '💬 COMMUNITY',
            channels: [
              { name: '💭・general', readOnly: false },
              { name: '📸・screenshots', readOnly: false },
              { name: '💡・suggestions', readOnly: false },
            ],
          },
          {
            category: '🛠️ SUPPORT',
            channels: [
              { name: '❓・help', readOnly: false },
              { name: '🐛・bug-reports', readOnly: false },
              { name: '🤖・bot-commands', readOnly: false },
            ],
          },
        ];

        let created = 0;
        for (const section of blueprint) {
          let cat = guild.channels.cache.find(
            (c) => c.type === ChannelType.GuildCategory && c.name.toUpperCase() === section.category
          );
          if (!cat) {
            cat = await guild.channels.create({
              name: section.category,
              type: ChannelType.GuildCategory,
            });
            created++;
          }
          for (const ch of section.channels) {
            const exists = guild.channels.cache.some((c) => c.name === ch.name && c.parentId === cat.id);
            if (exists) continue;
            const overwrites = ch.readOnly
              ? [{ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.SendMessages] }]
              : [];
            await guild.channels.create({
              name: ch.name,
              type: ChannelType.GuildText,
              parent: cat.id,
              permissionOverwrites: overwrites,
            });
            created++;
          }
        }

        await interaction.editReply({
          content: `Done! **${BRAND}** server blueprint applied (${created} categories/channels created).`,
        });
      }
    } catch (err) {
      console.error('[K-Client Bot] Command error:', err);
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: 'Something went wrong running that command.' }).catch(() => {});
      } else {
        await interaction.reply({ content: 'Something went wrong running that command.', ephemeral: true }).catch(() => {});
      }
    }
  });

  await kClient.login(TOKEN);
  return kClient;
}
