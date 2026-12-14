import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';

/**
 * MASTER COMMAND REGISTRY
 * Single source of truth for all Krims Code AI & KryloSMP slash commands.
 */
export const masterCommandBuilders = [
  // ──────────────────────────────────────────────────────────
  // 1. 🤖 KRIMS CODE AI & MULTI-BOT ENGINE
  // ──────────────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName('setupbot')
    .setDescription('Deploy your own custom Discord bot with the Krims Code AI brain!'),

  new SlashCommandBuilder()
    .setName('memory')
    .setDescription('🧠 View, manage, or reset Krims Code AI server memory (Admin can reset)')
    .addStringOption(opt => opt.setName('action')
      .setDescription('Action to perform')
      .setRequired(false)
      .addChoices(
        { name: '📊 View Memory Matrix & Facts', value: 'view' },
        { name: '🗑️ Reset Server Memory (Admin only)', value: 'reset' },
        { name: '🧠 Remember Fact', value: 'learn' }
      ))
    .addStringOption(opt => opt.setName('fact')
      .setDescription('Fact for the bot to remember (when using learn)')
      .setRequired(false)),

  new SlashCommandBuilder()
    .setName('about')
    .setDescription('Learn about the Krims Code AI Multi-Bot Engine and get your own free bot!'),

  new SlashCommandBuilder()
    .setName('privacy')
    .setDescription('📜 View Krims Code AI official Privacy Policy, data usage & security compliance'),

  new SlashCommandBuilder()
    .setName('terms')
    .setDescription('⚖️ View Krims Code AI official Terms of Service and acceptable use policy'),

  new SlashCommandBuilder()
    .setName('setwelcome')
    .setDescription('👋 Configure the Krims Code Aura Welcome Card & channel for this server')
    .addChannelOption(opt =>
      opt.setName('channel')
        .setDescription('Channel to send welcome cards in (leave empty for setup panel)')
        .setRequired(false)
    )
    .addStringOption(opt =>
      opt.setName('format')
        .setDescription('Choose welcome display style')
        .setRequired(false)
        .addChoices(
          { name: '🖼️ Aura Image Card (Recommended)', value: 'card' },
          { name: '📝 Text Embed Only', value: 'embed' }
        )
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),


  new SlashCommandBuilder()
    .setName('automod')
    .setDescription('🛡️ Discord Native AutoMod Suite & "Uses AutoMod" Badge Qualification')
    .addSubcommand(sub =>
      sub.setName('setup')
        .setDescription('Deploy all 10 native Discord AutoMod rules to protect this server')
    )
    .addSubcommand(sub =>
      sub.setName('status')
        .setDescription('View current server AutoMod rules & global 100-rule badge progress')
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName('premium')
    .setDescription('💎 Krims Code Premium VIP Architecture & Perks')
    .addSubcommand(sub =>
      sub.setName('perks')
        .setDescription('Explore all Premium, Pro, and Enterprise VIP perks & benefits')
    )
    .addSubcommand(sub =>
      sub.setName('status')
        .setDescription('Check current server premium subscription status & multipliers')
    )
    .addSubcommand(sub =>
      sub.setName('activate')
        .setDescription('Activate a cryptographic Krims Premium license key for this server')
        .addStringOption(opt =>
          opt.setName('key')
            .setDescription('Your license key (e.g. KRIMS-PREM-XXXX-XXXX)')
            .setRequired(true)
        )
    )
    .addSubcommand(sub =>
      sub.setName('genkey')
        .setDescription('Generate a new cryptographic license key (Owner & Executives only)')
        .addStringOption(opt =>
          opt.setName('tier')
            .setDescription('Subscription tier to generate')
            .setRequired(false)
            .addChoices(
              { name: '⚡ Pro Tier (2.0x XP, 2 Bots)', value: 'pro' },
              { name: '💎 Premium VIP (3.0x XP, 5 Bots)', value: 'premium' },
              { name: '👑 Enterprise Cluster (3.0x XP, 25 Bots)', value: 'enterprise' }
            )
        )
        .addIntegerOption(opt =>
          opt.setName('days')
            .setDescription('Duration in days (0 = Lifetime)')
            .setRequired(false)
        )
    ),

  new SlashCommandBuilder()
    .setName('ask')
    .setDescription('Ask Krims Code AI or activate /ai counting partner mode!')
    .addStringOption(opt => opt.setName('prompt').setDescription('Your question or prompt').setRequired(false))
    .addStringOption(opt => opt.setName('action').setDescription('Action to perform (e.g. counting partner mode)').setRequired(false)
      .addChoices(
        { name: '🔢 AI Counting Partner Mode', value: 'counting' }
      )),

  new SlashCommandBuilder()
    .setName('diagnose')
    .setDescription('Compile local and global network diagnostic telemetry (Admin only)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('github')
    .setDescription('View Krims Code and KryloSMP official GitHub repositories!'),

  // ──────────────────────────────────────────────────────────
  // 2. 🎬 SKYBASE FILM CREW & APPLICATIONS
  // ──────────────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName('translate')
    .setDescription('🌐 Translate text into any language (English, Spanish, French, Japanese, etc.)')
    .addStringOption(opt => opt.setName('text').setDescription('The text to translate').setRequired(true))
    .addStringOption(opt => opt.setName('language').setDescription('Target language (e.g. English, Spanish, Japanese, German)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('ping')
    .setDescription('🏓 Check Krims Code AI latency, Discord WebSocket heartbeat, and database response time!'),

  new SlashCommandBuilder()
    .setName('remind')
    .setDescription('⏰ Set an active countdown timer reminder with DM / ping notification!')
    .addStringOption(opt => opt.setName('time').setDescription('Duration (e.g. 10m, 1h, 30s)').setRequired(true))
    .addStringOption(opt => opt.setName('message').setDescription('Reminder message').setRequired(true)),

  new SlashCommandBuilder()
    .setName('crew')
    .setDescription('🎬 Manage Skybase Film Crew applications status and panel (Admin only)')
    .addSubcommand(sub => sub.setName('stop').setDescription('Close Skybase Film Crew applications'))
    .addSubcommand(sub => sub.setName('status').setDescription('View current application status')),

  new SlashCommandBuilder()
    .setName('gif')
    .setDescription('🎬 Search and send GIFs, stickers, memes & clips powered by Krims Media Engine!')
    .addStringOption(opt => opt.setName('search').setDescription('Search query (e.g. minecraft, hype, victory, gg)').setRequired(false))
    .addStringOption(opt => opt.setName('type').setDescription('Content type (gifs, stickers, memes, clips)').setRequired(false)
      .addChoices(
        { name: '🎬 Animated GIFs', value: 'gifs' },
        { name: '✨ Stickers', value: 'stickers' },
        { name: '🧠 Memes', value: 'memes' },
        { name: '📹 Video Clips', value: 'clips' }
      )
    ),

  new SlashCommandBuilder()
    .setName('uptime')
    .setDescription('⏱️ View bot uptime, process memory usage, and system load status!'),

  // ──────────────────────────────────────────────────────────
  // 3. 🌐 SERVER, COMMUNITY & SUPPORT
  // ──────────────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName('ip')
    .setDescription('📡 Get the official Java & Bedrock Minecraft IP addresses and server port!'),

  new SlashCommandBuilder()
    .setName('status')
    .setDescription('📊 Check the real-time online status and player count of the Minecraft server!'),

  new SlashCommandBuilder()
    .setName('help')
    .setDescription('📚 View the official directory of all Krims Code AI bot commands & features!')
    .addStringOption(opt => opt.setName('category')
      .setDescription('Filter commands by module')
      .setRequired(false)
      .addChoices(
        { name: '🤖 AI & Custom Bots', value: 'ai' },
        { name: '🛡️ Moderation & Safety', value: 'mod' },
        { name: '📡 Server & Community Tools', value: 'server' },
        { name: '💰 Economy & Quests', value: 'economy' },
        { name: '⚔️ Duels, RPG & Games', value: 'rpg' },
        { name: '🧭 Utility & Fun', value: 'utility' }
      )),

  new SlashCommandBuilder()
    .setName('rules')
    .setDescription('📜 View the official server rules, behavior guidelines & strike policy!'),

  new SlashCommandBuilder()
    .setName('apply')
    .setDescription('📋 Apply for Staff, Builder, Developer or Media Creator!'),

  new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('🎫 Open a secure private support ticket channel with staff!')
    .addStringOption(opt => opt.setName('reason').setDescription('The reason or question for opening this ticket').setRequired(false)),

  new SlashCommandBuilder()
    .setName('close')
    .setDescription('🔒 Resolve and close the current support ticket channel!'),

  new SlashCommandBuilder()
    .setName('suggest')
    .setDescription('💡 Submit an official suggestion or improvement idea for the server!')
    .addStringOption(opt => opt.setName('idea').setDescription('Your suggestion idea').setRequired(true)),

  new SlashCommandBuilder()
    .setName('announce')
    .setDescription('📢 Broadcast an announcement to the community (Staff only)')
    .addStringOption(opt => opt.setName('message').setDescription('Announcement message').setRequired(true))
    .addStringOption(opt => opt.setName('title').setDescription('Announcement title header').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.MentionEveryone),

  new SlashCommandBuilder()
    .setName('poll')
    .setDescription('📊 Create an interactive community voting poll!')
    .addStringOption(opt => opt.setName('question').setDescription('The poll question').setRequired(true))
    .addStringOption(opt => opt.setName('options').setDescription('Comma-separated choices (e.g. Red, Blue, Green)').setRequired(false))
    .addStringOption(opt => opt.setName('option1').setDescription('First option').setRequired(false))
    .addStringOption(opt => opt.setName('option2').setDescription('Second option').setRequired(false))
    .addStringOption(opt => opt.setName('option3').setDescription('Third option (optional)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('🎉 Launch an interactive server giveaway event!')
    .addStringOption(opt => opt.setName('prize').setDescription('What is the giveaway prize?').setRequired(true))
    .addStringOption(opt => opt.setName('duration').setDescription('Duration (e.g. 30m, 1h, 1d)').setRequired(true))
    .addIntegerOption(opt => opt.setName('winners').setDescription('Number of winners (default: 1, max: 10)').setMinValue(1).setMaxValue(10).setRequired(false))
    .addChannelOption(opt => opt.setName('channel').setDescription('Channel to host the giveaway in (default: current)').setRequired(false))
    .addRoleOption(opt => opt.setName('required_role').setDescription('Optional role required to enter').setRequired(false)),

  new SlashCommandBuilder()
    .setName('serverinfo')
    .setDescription('🏰 Display detailed server statistics, member counts, boost level & specs!'),

  new SlashCommandBuilder()
    .setName('userinfo')
    .setDescription('👤 Display user account details, joined date, avatar & assigned roles!')
    .addUserOption(opt => opt.setName('user').setDescription('The user to inspect').setRequired(false)),

  new SlashCommandBuilder()
    .setName('avatar')
    .setDescription('🖼️ View and download high-resolution user avatar image!')
    .addUserOption(opt => opt.setName('user').setDescription('The user to get the avatar of').setRequired(false)),

  new SlashCommandBuilder()
    .setName('link')
    .setDescription('🔗 Link your Discord account to your Minecraft account!'),

  new SlashCommandBuilder()
    .setName('verify')
    .setDescription('✅ Link your Minecraft account or submit in-game verification code!')
    .addStringOption(opt => opt.setName('code').setDescription('Verification code from Minecraft (or your IGN)').setRequired(false))
    .addStringOption(opt => opt.setName('username').setDescription('Your Minecraft In-Game Username').setRequired(false)),

  new SlashCommandBuilder()
    .setName('startstream')
    .setDescription('🔴 Broadcast live stream notification to the server (Admin only)')
    .addStringOption(opt => opt.setName('title').setDescription('Stream title / topic').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('stopstream')
    .setDescription('🛑 End active live stream broadcast and reset activity (Admin only)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('adminabuse')
    .setDescription('⚡ Trigger the official Monthly Admin Abuse & Chaos Event (Admin only)')
    .addStringOption(opt => opt.setName('details').setDescription('Custom drop party details or rewards').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('genkey')
    .setDescription('🔑 Generate a custom API key for integrations (Admin only)')
    .addStringOption(opt => opt.setName('prefix').setDescription('Custom key prefix (e.g. krylo, krims)').setRequired(false))
    .addStringOption(opt => opt.setName('env').setDescription('Environment (live, dev, admin)').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  // ──────────────────────────────────────────────────────────
  // 4. 🛡️ ADVANCED AUTONOMOUS MODERATION & SECURITY SUITE
  // ──────────────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName('warn')
    .setDescription('⚠️ Issue an official warning strike to a user (Staff only)')
    .addUserOption(opt => opt.setName('user').setDescription('Target user').setRequired(true))
    .addStringOption(opt => opt.setName('reason').setDescription('Reason for the warning').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  new SlashCommandBuilder()
    .setName('mute')
    .setDescription('🔇 Timeout / mute a member from sending messages (Staff only)')
    .addUserOption(opt => opt.setName('user').setDescription('Target member').setRequired(true))
    .addIntegerOption(opt => opt.setName('minutes').setDescription('Duration in minutes (default 10)').setRequired(false))
    .addStringOption(opt => opt.setName('reason').setDescription('Reason for timeout').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  new SlashCommandBuilder()
    .setName('unmute')
    .setDescription('🔊 Remove timeout / unmute a member (Staff only)')
    .addUserOption(opt => opt.setName('user').setDescription('Target member').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  new SlashCommandBuilder()
    .setName('kick')
    .setDescription('👢 Kick a member from the server (Staff only)')
    .addUserOption(opt => opt.setName('user').setDescription('Target member').setRequired(true))
    .addStringOption(opt => opt.setName('reason').setDescription('Reason for kick').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers),

  new SlashCommandBuilder()
    .setName('ban')
    .setDescription('🔨 Ban a user from the server (Staff only)')
    .addUserOption(opt => opt.setName('user').setDescription('Target user').setRequired(true))
    .addStringOption(opt => opt.setName('reason').setDescription('Reason for ban').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),

  new SlashCommandBuilder()
    .setName('purge')
    .setDescription('🧹 Bulk delete messages from the channel (Staff only)')
    .addIntegerOption(opt => opt.setName('count').setDescription('Number of messages to delete (1-100)').setRequired(false))
    .addIntegerOption(opt => opt.setName('amount').setDescription('Number of messages to delete (1-100)').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  new SlashCommandBuilder()
    .setName('lockdown')
    .setDescription('🔒 Lock down channels or the entire server to prevent messages (Staff only)')
    .addBooleanOption(opt => opt.setName('all').setDescription('Lock down ALL public channels across the entire server').setRequired(false))
    .addChannelOption(opt => opt.setName('channel').setDescription('Specific channel to lock down').setRequired(false))
    .addStringOption(opt => opt.setName('reason').setDescription('Reason for lockdown').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('unlock')
    .setDescription('🔓 Unlock channels or the entire server (Staff only)')
    .addBooleanOption(opt => opt.setName('all').setDescription('Unlock ALL channels across the entire server').setRequired(false))
    .addChannelOption(opt => opt.setName('channel').setDescription('Specific channel to unlock').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('antinuke')
    .setDescription('🛡️ Configure Anti-Nuke & Anti-Raid Shield (Owner / Staff)')
    .addSubcommand(sub => sub.setName('status').setDescription('View Anti-Nuke status and maintenance unlock timer'))
    .addSubcommand(sub => sub.setName('enable').setDescription('Enable Anti-Nuke & Anti-Raid protection'))
    .addSubcommand(sub => sub.setName('disable').setDescription('Disable Anti-Nuke & Anti-Raid protection'))
    .addSubcommand(sub =>
      sub.setName('whitelist')
        .setDescription('Manage trusted Anti-Nuke whitelist')
        .addStringOption(opt =>
          opt.setName('action')
            .setDescription('Whitelist action')
            .setRequired(true)
            .addChoices(
              { name: 'List', value: 'list' },
              { name: 'Add User', value: 'add' },
              { name: 'Remove User', value: 'remove' }
            )
        )
        .addUserOption(opt => opt.setName('user').setDescription('User or bot to add/remove').setRequired(false))
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('antilink')
    .setDescription('🔗 Block all http/https links for everyone & log attempts (Ultra Shield)')
    .addSubcommand(sub => sub.setName('enable').setDescription('Block all https:// and http:// links for everyone'))
    .addSubcommand(sub => sub.setName('disable').setDescription('Disable link blocking'))
    .addSubcommand(sub => sub.setName('status').setDescription('Check Anti-Link status'))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('quickstart')
    .setDescription('⚡ 1-Command Server Security & Log Setup (Maintenance Release)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('backup')
    .setDescription('📦 Snapshot or inspect server roles & channels (Owner only)')
    .addSubcommand(sub => sub.setName('create').setDescription('Create a snapshot of roles and channels'))
    .addSubcommand(sub => sub.setName('info').setDescription('View latest saved server snapshot'))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('verifypanel')
    .setDescription('✅ Post 1-Click Member Verification Panel or set Auto-Role')
    .addSubcommand(sub =>
      sub.setName('setup')
        .setDescription('Post verification button panel in this channel')
        .addRoleOption(opt => opt.setName('role').setDescription('Role to grant when verified').setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('autorole')
        .setDescription('Set automatic role granted when members join')
        .addRoleOption(opt => opt.setName('role').setDescription('Role to auto-assign on join (omit to clear)').setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('welcomeguide')
        .setDescription('Post Welcome Guide + Server Rules with an "I Agree" button')
        .addRoleOption(opt => opt.setName('verified_role').setDescription('Role to grant when clicking I Agree').setRequired(false))
        .addStringOption(opt => opt.setName('rules').setDescription('Custom rules separated by | (optional)').setRequired(false))
        .addStringOption(opt => opt.setName('guide').setDescription('Custom welcome guide text (optional)').setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('roles')
        .setDescription('Post a Choose-Your-Role button panel (up to 5 roles)')
        .addRoleOption(opt => opt.setName('role1').setDescription('1st selectable role').setRequired(true))
        .addRoleOption(opt => opt.setName('role2').setDescription('2nd selectable role').setRequired(false))
        .addRoleOption(opt => opt.setName('role3').setDescription('3rd selectable role').setRequired(false))
        .addRoleOption(opt => opt.setName('role4').setDescription('4th selectable role').setRequired(false))
        .addRoleOption(opt => opt.setName('role5').setDescription('5th selectable role').setRequired(false))
        .addStringOption(opt => opt.setName('title').setDescription('Panel title (default: 🎭 Choose Your Roles)').setRequired(false))
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('appform')
    .setDescription('📝 Create & manage custom server application forms (Staff / Crew / Mod)')
    .addSubcommand(sub =>
      sub.setName('create')
        .setDescription('Create a custom application form')
        .addStringOption(opt => opt.setName('name').setDescription('Form name (e.g. Staff Application)').setRequired(true))
        .addStringOption(opt => opt.setName('questions').setDescription('Up to 5 questions separated by | (e.g. Age? | Why staff? | Timezone?)').setRequired(true))
        .addChannelOption(opt => opt.setName('review_channel').setDescription('Staff channel to send submitted applications').setRequired(true))
        .addRoleOption(opt => opt.setName('role').setDescription('Optional role to grant when accepted').setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('panel')
        .setDescription('Post an Apply Now button panel in this channel')
        .addStringOption(opt => opt.setName('form').setDescription('Name of the form to post').setRequired(true))
    )
    .addSubcommand(sub => sub.setName('list').setDescription('List all custom application forms in this server'))
    .addSubcommand(sub =>
      sub.setName('delete')
        .setDescription('Delete a custom application form')
        .addStringOption(opt => opt.setName('form').setDescription('Name of the form to delete').setRequired(true))
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('starboard')
    .setDescription('⭐ Highlight top-starred messages in a dedicated channel (Carl-bot style)')
    .addSubcommand(sub =>
      sub.setName('setup')
        .setDescription('Configure Starboard channel & star threshold')
        .addChannelOption(opt => opt.setName('channel').setDescription('Channel to post starred messages').setRequired(true))
        .addIntegerOption(opt => opt.setName('stars').setDescription('Stars required (default: 3)').setMinValue(1).setMaxValue(25).setRequired(false))
    )
    .addSubcommand(sub => sub.setName('disable').setDescription('Disable Starboard for this server'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName('snipe')
    .setDescription('🔍 View the most recently deleted message in this channel'),

  new SlashCommandBuilder()
    .setName('sticky')
    .setDescription('📌 Pin a sticky notice that stays at the bottom of this channel')
    .addSubcommand(sub =>
      sub.setName('set')
        .setDescription('Set or update the sticky message in this channel')
        .addStringOption(opt => opt.setName('message').setDescription('Sticky message text').setRequired(true))
    )
    .addSubcommand(sub => sub.setName('remove').setDescription('Remove the sticky message from this channel'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  new SlashCommandBuilder()
    .setName('youtubealert')
    .setDescription('📺 Built-in YouTube upload alerts via free RSS (no third-party bot needed)')
    .addSubcommand(sub =>
      sub.setName('setup')
        .setDescription('Watch a YouTube channel and post new uploads to Discord')
        .addStringOption(opt => opt.setName('channel_id').setDescription('YouTube Channel ID (starts with UC...)').setRequired(true))
        .addChannelOption(opt => opt.setName('discord_channel').setDescription('Discord channel to post alerts').setRequired(true))
        .addRoleOption(opt => opt.setName('ping_role').setDescription('Optional role to ping on upload').setRequired(false))
        .addStringOption(opt => opt.setName('message').setDescription('Custom message ({video.title}, {video.url})').setRequired(false))
    )
    .addSubcommand(sub => sub.setName('status').setDescription('View current YouTube alert configuration'))
    .addSubcommand(sub => sub.setName('disable').setDescription('Disable YouTube upload alerts'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName('trigger')
    .setDescription('⚡ Auto-responder for custom keyword replies')
    .addSubcommand(sub =>
      sub.setName('add')
        .setDescription('Add a keyword auto-reply')
        .addStringOption(opt => opt.setName('keyword').setDescription('Trigger keyword or phrase').setRequired(true))
        .addStringOption(opt => opt.setName('reply').setDescription('Reply message').setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName('remove')
        .setDescription('Remove a keyword trigger')
        .addStringOption(opt => opt.setName('keyword').setDescription('Trigger keyword to remove').setRequired(true))
    )
    .addSubcommand(sub => sub.setName('list').setDescription('List all custom triggers in this server'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  new SlashCommandBuilder()
    .setName('schedule')
    .setDescription('⏰ Schedule recurring server announcements or vote reminders')
    .addSubcommand(sub =>
      sub.setName('add')
        .setDescription('Schedule a recurring message')
        .addChannelOption(opt => opt.setName('channel').setDescription('Channel to post in').setRequired(true))
        .addIntegerOption(opt => opt.setName('interval_hours').setDescription('Repeat every X hours (1-168)').setMinValue(1).setMaxValue(168).setRequired(true))
        .addStringOption(opt => opt.setName('message').setDescription('Message to post automatically').setRequired(true))
    )
    .addSubcommand(sub => sub.setName('status').setDescription('View scheduled announcement'))
    .addSubcommand(sub => sub.setName('remove').setDescription('Remove scheduled announcement'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName('devlogs')
    .setDescription('🛠️ Developer audit telemetry and diagnostic logs from the last 3 days (Owner only)')
    .addStringOption(opt =>
      opt.setName('category')
        .setDescription('Filter logs by category')
        .setRequired(false)
        .addChoices(
          { name: 'All Categories', value: 'all' },
          { name: 'Lockdown Events', value: 'LOCKDOWN' },
          { name: 'Errors & Warnings', value: 'ERROR' },
          { name: 'Command Executions', value: 'COMMAND' }
        )
    )
    .addIntegerOption(opt =>
      opt.setName('limit')
        .setDescription('Number of logs to view (default 10, max 25)')
        .setMinValue(1)
        .setMaxValue(25)
        .setRequired(false)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('slowmode')
    .setDescription('⏳ Set channel slowmode cooldown in seconds (Staff only)')
    .addIntegerOption(opt => opt.setName('seconds').setDescription('Cooldown in seconds (0 to disable)').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

  new SlashCommandBuilder()
    .setName('afk')
    .setDescription('💤 Set your AFK status with an automated notification message!')
    .addStringOption(opt => opt.setName('reason').setDescription('AFK reason / notice').setRequired(false)),

  new SlashCommandBuilder()
    .setName('activity')
    .setDescription('🚀 Launch Discord Voice Activities & Games (YouTube Together, Chess, Poker, Gartic & more!)')
    .addStringOption(opt => opt.setName('game').setDescription('Select the Discord Activity or Mini-Game to launch').setRequired(false)
      .addChoices(
        { name: '📺 YouTube Together / Watch Together', value: 'youtube' },
        { name: '♟️ Chess in the Park', value: 'chess' },
        { name: '🃏 Poker Night', value: 'poker' },
        { name: '🎨 Gartic on Discord', value: 'gartic' },
        { name: '⛳ Putt Party (Mini Golf)', value: 'puttparty' },
        { name: '⚽ Bobble League', value: 'bobble' },
        { name: '✏️ Sketch Heads (Doodle Crew)', value: 'sketchheads' },
        { name: '🔤 Letter League (Scrabble)', value: 'letterleague' },
        { name: '🍪 Word Snacks', value: 'wordsnacks' },
        { name: '🧙 SpellCast', value: 'spellcast' },
        { name: '🏁 Checkers in the Park', value: 'checkers' },
        { name: '🎴 Blazing 8s (Uno / Ocho)', value: 'blazing8s' },
        { name: '🗺️ Land-io', value: 'landio' },
        { name: '🌾 Colonist (Catan)', value: 'colonist' },
        { name: '🧠 Know What I Meme', value: 'meme' },
        { name: '📝 Jamspace (Interactive Whiteboard)', value: 'jamspace' },
        { name: '⚡ Krims Code AI Portal (Web Activity)', value: 'krimscode' }
      )
    )
    .addChannelOption(opt => opt.setName('channel').setDescription('Voice channel to launch the activity in (defaults to your current voice channel)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('embed')
    .setDescription('📜 Create a custom styled announcement embed message (Staff only)')
    .addStringOption(opt => opt.setName('title').setDescription('Embed Title').setRequired(true))
    .addStringOption(opt => opt.setName('description').setDescription('Embed Description').setRequired(true))
    .addStringOption(opt => opt.setName('color').setDescription('Hex color (e.g. #00E5FF)').setRequired(false))
    .addStringOption(opt => opt.setName('image_url').setDescription('Optional image attachment URL').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  new SlashCommandBuilder()
    .setName('wiki')
    .setDescription('📖 Search the official Krims Wiki guides, articles, and commands!')
    .addStringOption(opt => opt.setName('query').setDescription('Search query (e.g. levels, vote, setupbot, memory)').setRequired(false)),

  // ──────────────────────────────────────────────────────────
  // 5. 🧭 UTILITY, RADAR & FUN
  // ──────────────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName('locator')
    .setDescription('🧭 Calculate Minecraft 90% normalized radar locator bar color!')
    .addStringOption(opt => opt.setName('player_or_color').setDescription('Minecraft Username, UUID, or Hex Color (#00E5FF)').setRequired(true)),

  new SlashCommandBuilder()
    .setName('coinflip')
    .setDescription('🪙 Flip a coin — Heads or Tails!'),

  new SlashCommandBuilder()
    .setName('roll')
    .setDescription('🎲 Roll a random dice number!')
    .addIntegerOption(opt => opt.setName('max').setDescription('Maximum number (default 6)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('eightball')
    .setDescription('🎱 Ask the Magic 8-Ball a fortune question!')
    .addStringOption(opt => opt.setName('question').setDescription('Your question for the 8-Ball').setRequired(true)),

  new SlashCommandBuilder()
    .setName('joke')
    .setDescription('😂 Get a funny Minecraft or gaming joke!'),

  new SlashCommandBuilder()
    .setName('meme')
    .setDescription('🐸 Fetch a random funny Minecraft meme!'),

  new SlashCommandBuilder()
    .setName('bday')
    .setDescription('🎂 Celebrate a user birthday with fireworks, double XP & bonus coins!')
    .addUserOption(opt => opt.setName('user').setDescription('The birthday user (leave blank for yourself)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('gameboost')
    .setDescription('⚡ Optimize PC RAM & close background apps for 100+ FPS Minecraft gaming!'),

  new SlashCommandBuilder()
    .setName('voice')
    .setDescription('🔊 Control Krims Bot Voice AI in voice channels')
    .addStringOption(opt => opt.setName('action').setDescription('Action: join, leave, or status').setRequired(true)
      .addChoices(
        { name: 'join', value: 'join' },
        { name: 'leave', value: 'leave' },
        { name: 'status', value: 'status' }
      )),

  new SlashCommandBuilder()
    .setName('jtc')
    .setDescription('🔊 Join-to-Create Dynamic Voice Channel System')
    .addSubcommand(sub =>
      sub.setName('setup')
        .setDescription('Automatically create the Category and "➕ Join to Create" voice channel')
    )
    .addSubcommand(sub =>
      sub.setName('panel')
        .setDescription('Send an interactive Voice Channel Controller Panel into this channel')
    )
    .addSubcommand(sub =>
      sub.setName('status')
        .setDescription('View current Join-to-Create hub status and active voice channels')
    )
    .addSubcommand(sub =>
      sub.setName('reset')
        .setDescription('Reset and disable Join-to-Create system')
    ),

  new SlashCommandBuilder()
    .setName('setupjtc')
    .setDescription('🎙️ 1-Click Setup: Automatically create the Category and Join-to-Create voice hub'),

  // ──────────────────────────────────────────────────────────
  // 6. ⚔️ PVP & DUELS SUITE
  // ──────────────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName('pvp')
    .setDescription('⚔️ Toggle your access to the private PvP combat channel!'),

  new SlashCommandBuilder()
    .setName('tournament')
    .setDescription('🏆 Toggle your access to the private tournaments channel!'),

  new SlashCommandBuilder()
    .setName('challenge')
    .setDescription('⚔️ Challenge another player to an official 1v1 PvP duel!')
    .addUserOption(opt => opt.setName('opponent').setDescription('The player you want to challenge').setRequired(true)),

  new SlashCommandBuilder()
    .setName('endduel')
    .setDescription('🏁 End the current PvP duel match and clear queue!'),

  new SlashCommandBuilder()
    .setName('duel')
    .setDescription('⚔️ Challenge a player to a 1v1 KC wager duel!')
    .addUserOption(opt => opt.setName('opponent').setDescription('Player to challenge').setRequired(true))
    .addIntegerOption(opt => opt.setName('wager').setDescription('KC wager amount (min 50)').setRequired(false)),

  // ──────────────────────────────────────────────────────────
  // 7. 💰 ECONOMY & KRIMS LEVELING PROGRESSION
  // ──────────────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName('rank')
    .setDescription('⭐ View your chat level, rank position, and total XP card!')
    .addUserOption(opt => opt.setName('user').setDescription('Target user').setRequired(false)),

  new SlashCommandBuilder()
    .setName('calc')
    .setDescription('🧮 Calculate any mathematical expression, equation, or formula!')
    .addStringOption(opt => opt.setName('expression').setDescription('Math expression (e.g. 25 * 4, sqrt(144), 2^8)').setRequired(true)),

  new SlashCommandBuilder()
    .setName('weather')
    .setDescription('☀️ Get current real-time weather and forecast for any city or location!')
    .addStringOption(opt => opt.setName('location').setDescription('City or place name (e.g. New York, Tokyo, London)').setRequired(true)),

  new SlashCommandBuilder()
    .setName('daily')
    .setDescription('🎁 Claim your free daily KryloCoins & diamond reward streak!'),

  new SlashCommandBuilder()
    .setName('work')
    .setDescription('💼 Work a minigame shift to earn KryloCoins!'),

  new SlashCommandBuilder()
    .setName('counting')
    .setDescription('🔢 Configure and play the server counting game')
    .addSubcommand(sub =>
      sub.setName('setup')
        .setDescription('⚙️ Setup and link the official counting channel for this server')
        .addChannelOption(opt => opt.setName('channel').setDescription('Channel to link as counting room (defaults to current)').setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('status')
        .setDescription('📊 View current counting chain streak, record high score and counter')
        .addChannelOption(opt => opt.setName('channel').setDescription('Channel to check status for (defaults to current)').setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('reset')
        .setDescription('🔄 Reset the counting chain back to 1 (Staff Only)')
        .addChannelOption(opt => opt.setName('channel').setDescription('Channel to reset (defaults to current)').setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('ai')
        .setDescription('🤖 Start a 15-minute AI Counting Partner session')
        .addChannelOption(opt => opt.setName('channel').setDescription('Channel for AI counting (defaults to current)').setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('leaderboard')
        .setDescription('🏆 View global cross-server counting leaderboard')
    )
    .addSubcommand(sub =>
      sub.setName('unlink')
        .setDescription('❌ Unlink the official counting channel (Staff Only)')
        .addChannelOption(opt => opt.setName('channel').setDescription('Channel to unlink (defaults to current)').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('setupcounting')
    .setDescription('🔢 1-Click Setup: Link the official counting room for your server')
    .addChannelOption(opt => opt.setName('channel').setDescription('Channel to link as counting room (defaults to current)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('balance')
    .setDescription('💎 Check your current Krims Rewards (KR) vault balance!')
    .addUserOption(opt => opt.setName('user').setDescription('User to check balance of').setRequired(false)),

  new SlashCommandBuilder()
    .setName('pay')
    .setDescription('💸 Transfer Krims Rewards (KR) securely to another player!')
    .addUserOption(opt => opt.setName('user').setDescription('Recipient player').setRequired(true))
    .addIntegerOption(opt => opt.setName('amount').setDescription('Amount of Krims Rewards (KR) to send').setRequired(true))
    .addStringOption(opt => opt.setName('note').setDescription('Optional memo/note').setRequired(false)),

  new SlashCommandBuilder()
    .setName('tip')
    .setDescription('✨ Tip Krims Rewards (KR) to another community member!')
    .addUserOption(opt => opt.setName('user').setDescription('Recipient player').setRequired(true))
    .addIntegerOption(opt => opt.setName('amount').setDescription('Amount of Krims Rewards (KR) to tip').setRequired(true))
    .addStringOption(opt => opt.setName('note').setDescription('Optional memo/note').setRequired(false)),

  new SlashCommandBuilder()
    .setName('gift')
    .setDescription('🎁 Send a Krims Rewards (KR) gift to a friend!')
    .addUserOption(opt => opt.setName('user').setDescription('Recipient player').setRequired(true))
    .addIntegerOption(opt => opt.setName('amount').setDescription('Amount of Krims Rewards (KR) to gift').setRequired(true))
    .addStringOption(opt => opt.setName('note').setDescription('Optional memo/note').setRequired(false)),

  new SlashCommandBuilder()
    .setName('xmasgift')
    .setDescription('🎄 Christmas-Only (Dec 1-31): Buy & gift Pro, Premium, or KR packs to a friend!')
    .addUserOption(opt => opt.setName('user').setDescription('Friend to receive the gift').setRequired(true))
    .addStringOption(opt =>
      opt.setName('item')
        .setDescription('What to gift')
        .setRequired(true)
        .addChoices(
          { name: '⚡ Pro Fleet Pass (30 Days) — $4.99', value: 'pro_30d' },
          { name: '👑 Premium Sprint Pass (7 Days) — $1.99', value: 'premium_7d' },
          { name: '💎 Enterprise Lifetime Pass — $14.99', value: 'enterprise_life' },
          { name: '🪙 8,000 KR Christmas Pack — $4.99', value: 'kr_8000' },
          { name: '💰 25,000 KR Mega Pack — $14.99', value: 'kr_25000' }
        )
    )
    .addStringOption(opt => opt.setName('note').setDescription('Optional Christmas message').setRequired(false))
    .addBooleanOption(opt => opt.setName('instant_deliver').setDescription('Founder-only instant gift key delivery').setRequired(false)),

  new SlashCommandBuilder()
    .setName('slots')
    .setDescription('🎰 Spin the casino slot machine to win big KryloCoins!')
    .addIntegerOption(opt => opt.setName('bet').setDescription('Amount of KryloCoins to bet (min 10)').setRequired(true)),

  new SlashCommandBuilder()
    .setName('spin')
    .setDescription('🎡 Spin the Krylo Wheel of Fortune for free daily prizes & ranks!'),

  new SlashCommandBuilder()
    .setName('chest')
    .setDescription('🧰 Open your FREE Daily Lucky Chest for random loot and coins!'),

  new SlashCommandBuilder()
    .setName('jackpot')
    .setDescription('💎 View the live KryloCoins Global Server Jackpot Pool!'),

  new SlashCommandBuilder()
    .setName('quests')
    .setDescription('📜 View active Season Quests and claim KryloCoins rewards!'),

  new SlashCommandBuilder()
    .setName('store')
    .setDescription('🛒 Get official KryloSMP Webstore link and store catalog!'),

  new SlashCommandBuilder()
    .setName('vote')
    .setDescription('🗳️ Vote on Top.gg to activate 2.0x XP booster, vote streak bonuses, and rewards!'),

  new SlashCommandBuilder()
    .setName('refer')
    .setDescription('👥 Refer a friend to earn +2,000 KC and referral keys!')
    .addUserOption(opt => opt.setName('friend').setDescription('Friend you invited').setRequired(false)),

  new SlashCommandBuilder()
    .setName('bump')
    .setDescription('📢 Check Disboard bump status and set a 2-hour reminder!'),

  new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('🏆 View top community messages & XP activity leaderboards!')
    .addStringOption(opt => opt.setName('type')
      .setDescription('Leaderboard category to display')
      .setRequired(false)
      .addChoices(
        { name: '💬 Messages (Chat Activity)', value: 'messages' },
        { name: '⚡ XP & Levels', value: 'xp' }
      )),

  new SlashCommandBuilder()
    .setName('clan')
    .setDescription('🏰 SMP Clan & Faction System')
    .addSubcommand(sub => sub.setName('create').setDescription('Create a new clan')
      .addStringOption(opt => opt.setName('name').setDescription('Clan Name').setRequired(true))
      .addStringOption(opt => opt.setName('tag').setDescription('3-4 letter Tag').setRequired(true)))
    .addSubcommand(sub => sub.setName('info').setDescription('View your Clan status & vault'))
    .addSubcommand(sub => sub.setName('leaderboard').setDescription('View top Clans ranked by wealth')),

  // ──────────────────────────────────────────────────────────
  // 8. 🏹 KRYLOSMP RPG UNIVERSE
  // ──────────────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName('bounty')
    .setDescription('🎯 Place or view active bounties on players for KC rewards!')
    .addUserOption(opt => opt.setName('target').setDescription('Player to bounty').setRequired(false))
    .addIntegerOption(opt => opt.setName('amount').setDescription('KC bounty amount (min 100)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('trade')
    .setDescription('🤝 Trade Krims Rewards (KR) and items with another player securely!')
    .addSubcommand(sub =>
      sub.setName('kr')
        .setDescription('🪙 Trade Krims Rewards (KR) with another player securely!')
        .addUserOption(opt => opt.setName('user').setDescription('Player to trade with').setRequired(true))
        .addIntegerOption(opt => opt.setName('amount').setDescription('Amount of Krims Rewards (KR) to offer').setRequired(true).setMinValue(1))
        .addStringOption(opt => opt.setName('item').setDescription('Item, gear, or note you are trading for (optional)').setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('item')
        .setDescription('📦 Propose an item trade offer with another player')
        .addUserOption(opt => opt.setName('player').setDescription('Player to trade with').setRequired(true))
        .addStringOption(opt => opt.setName('offer').setDescription('What you are offering').setRequired(true))
        .addStringOption(opt => opt.setName('for').setDescription('What you want in return (optional)').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('pet')
    .setDescription('🐾 View, feed or train your virtual companion pet!')
    .addStringOption(opt => opt.setName('action').setDescription('Pet action').setRequired(false)
      .addChoices(
        { name: 'View', value: 'view' },
        { name: 'Feed', value: 'feed' },
        { name: 'Train', value: 'train' },
        { name: 'Adopt', value: 'adopt' }
      )),

  new SlashCommandBuilder()
    .setName('fish')
    .setDescription('🎣 Go fishing in KryloSMP waters for rare catches and KC rewards!'),

  new SlashCommandBuilder()
    .setName('mine')
    .setDescription('⛏️ Go mining in caves for ores, gems and KC rewards!'),

  new SlashCommandBuilder()
    .setName('craft')
    .setDescription('🔨 Craft items from gathered materials for special rewards!'),

  new SlashCommandBuilder()
    .setName('enchant')
    .setDescription('✨ Enchant your gear with magical abilities for combat bonuses!'),

  new SlashCommandBuilder()
    .setName('raid')
    .setDescription('⚔️ Launch or join a server-wide raid boss event for epic loot!')
    .addStringOption(opt => opt.setName('action').setDescription('Raid action').setRequired(false)
      .addChoices(
        { name: 'View', value: 'view' },
        { name: 'Join', value: 'join' },
        { name: 'Leaderboard', value: 'leaderboard' }
      )),

  new SlashCommandBuilder()
    .setName('profile')
    .setDescription('📜 View your full player profile, rank, wealth and stats!')
    .addUserOption(opt => opt.setName('player').setDescription('Player to view').setRequired(false)),

  new SlashCommandBuilder()
    .setName('inventory')
    .setDescription('🎒 View your inventory of items, keys, and collectibles!'),

  new SlashCommandBuilder()
    .setName('achievements')
    .setDescription('🏅 View your unlocked achievements and milestone badges!'),

  new SlashCommandBuilder()
    .setName('heist')
    .setDescription('🏦 Attempt a KC heist on the Bank vault for massive payouts!'),

  new SlashCommandBuilder()
    .setName('rob')
    .setDescription('🦹 Attempt to pickpocket KryloCoins from another player!')
    .addUserOption(opt => opt.setName('target').setDescription('Player to rob').setRequired(true)),

  new SlashCommandBuilder()
    .setName('lottery')
    .setDescription('🎟️ Buy a lottery ticket for the weekly mega jackpot!')
    .addIntegerOption(opt => opt.setName('tickets').setDescription('Number of tickets (100 KC each)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('lootbox')
    .setDescription('📦 Open a mystery lootbox for random items and KC rewards!')
    .addStringOption(opt => opt.setName('type').setDescription('Lootbox tier').setRequired(false)
      .addChoices(
        { name: 'Common (FREE)', value: 'common' },
        { name: 'Rare (500 KC)', value: 'rare' },
        { name: 'Epic (2,000 KC)', value: 'epic' },
        { name: 'Legendary (5,000 KC)', value: 'legendary' }
      )),

  new SlashCommandBuilder()
    .setName('supporters')
    .setDescription('📊 View the live breakdown of YouTube Subscribers, Twitch Followers, and Dual Supporters!'),

  new SlashCommandBuilder()
    .setName('verifytwitch')
    .setDescription('🟣 Get your secure code to link your Twitch in stream chat & claim roles!')
    .addStringOption(opt => opt.setName('username').setDescription('Your Twitch username (optional)').setRequired(false)),


  // ──────────────────────────────────────────────────────────
  // 9. 📈 V5.9 & V6.0 KRIMS REWARDS PROTOCOL & GA CONVERGENCE
  // ──────────────────────────────────────────────────────────
  new SlashCommandBuilder()
    .setName('stake')
    .setDescription('📈 Stake Krims Rewards (KR) to earn 12.5% compounding daily APY yield!')
    .addIntegerOption(opt => opt.setName('amount').setDescription('Amount of KR to stake').setRequired(true).setMinValue(1)),

  new SlashCommandBuilder()
    .setName('unstake')
    .setDescription('📉 Unstake Krims Rewards (KR) and return them to your liquid wallet.')
    .addIntegerOption(opt => opt.setName('amount').setDescription('Amount of KR to unstake').setRequired(true).setMinValue(1)),

  new SlashCommandBuilder()
    .setName('yield')
    .setDescription('🌾 Check your accumulated staking yield and claim your interest rewards!'),

  new SlashCommandBuilder()
    .setName('kr-top')
    .setDescription('🏆 View the Top 10 wealthiest members and coin holders across the entire network!'),

  new SlashCommandBuilder()
    .setName('cli-key')
    .setDescription('🔑 Generate a secure API token for the Krims CLI (NPM & pip) terminal integration!')
    .addStringOption(opt => opt.setName('label').setDescription('Friendly label for this CLI token').setRequired(false)),

  new SlashCommandBuilder()
    .setName('redeem')
    .setDescription('🛍️ Redeem Krims Rewards perks or gift codes (e.g. KRIMSMAS26)!')
    .addStringOption(opt => opt.setName('perk').setDescription('Perk to redeem').setRequired(false)
      .addChoices(
        { name: '👑 Founder Pioneer Profile Badge (5,000 KR)', value: 'founder_badge' },
        { name: '⚡ Priority 0ms Bot Neural Compute (15,000 KR)', value: 'vip_queue' },
        { name: '🎨 Custom Discord Name Color (25,000 KR)', value: 'color_custom' },
        { name: '⛏️ KryloSMP In-Game Particle Aura & Whitelist (50,000 KR)', value: 'ksmp_cosmetic' }
      ))
    .addStringOption(opt => opt.setName('code').setDescription('Event or promo gift code (e.g. KRIMSMAS26)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('emojis')
    .setDescription('✨ View all official custom Application Emojis available across Krims Code AI!'),

  new SlashCommandBuilder()
    .setName('setup-server')
    .setDescription('⚡ 1-Click FREE Server Builder: Auto-create clean channels, rules & support hub in 5s!')
    .addStringOption(opt =>
      opt.setName('template')
        .setDescription('Choose your server layout template')
        .setRequired(true)
        .addChoices(
          { name: '🎮 Gaming / SMP Server', value: 'smp' },
          { name: '📺 YouTube / Creator Hub', value: 'creator' },
          { name: '💻 Dev / Coding Community', value: 'dev' },
          { name: '💬 General Community', value: 'community' }
        )
    )
    .addBooleanOption(opt =>
      opt.setName('overwrite')
        .setDescription('Delete existing channels & categories first for a clean overwrite (keeps current channel)')
        .setRequired(false)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('export-template')
    .setDescription('📦 Export this server layout into a builder.krims-code.net blueprint!')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('videos')
    .setDescription('🎬 Watch the Official Krims Code AI™ Trailers (Part 1/5, Part 2/5) & Shorts!'),

  new SlashCommandBuilder()
    .setName('automations')
    .setDescription('⚡ View & toggle your server workflows from Krims Automation Studio!')
    .addStringOption(opt =>
      opt.setName('toggle_id')
        .setDescription('Optional workflow ID (e.g. wf_...) to toggle ON/OFF')
        .setRequired(false)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName('security-audit')
    .setDescription('🛡️ Scan your server security (0–100 score) + 1-Click Auto-Fix risky permissions!')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('rank-color')
    .setDescription('🎨 Customize your /rank card accent color (preset or custom #HEX)!')
    .addStringOption(opt =>
      opt.setName('color')
        .setDescription('Choose a preset or type any #HEX (e.g. #22d3ee, #a855f7, #10b981)')
        .setRequired(true)
        .addChoices(
          { name: '⚡ Electric Cyan (#22d3ee)', value: '#22d3ee' },
          { name: '🟣 Mystic Purple (#a855f7)', value: '#a855f7' },
          { name: '🟢 Emerald Green (#10b981)', value: '#10b981' },
          { name: '🟡 Neon Gold (#f59e0b)', value: '#f59e0b' },
          { name: '🔴 Crimson Red (#ef4444)', value: '#ef4444' },
          { name: '🌸 Hot Pink (#ec4899)', value: '#ec4899' }
        )
    )
];

/**
 * Array of raw JSON definitions ready for Discord REST API registration
 */
/**
 * Commands streamlined to prefix commands (!) to keep slash commands below Discord's 100-command ceiling
 */
export const PREFIX_ONLY_COMMANDS = new Set([
  'calc', 'roll', 'eightball', 'joke', 'meme', 'coinflip', 'afk', 'ip', 'bday',
  'locator', 'gameboost', 'adminabuse', 'endduel', 'stopstream', 'gif', 'weather',
  'tip', 'gift', 'inventory', 'achievements', 'unstake', 'yield'
]);

/**
 * Niche / server-specific commands moved out of global slash commands into Krims Code HQ guild commands
 * so global slash command count stays cleanly below Discord's 100-command ceiling.
 */
export const GUILD_HQ_ONLY_COMMANDS = new Set([
  'crew', 'apply', 'startstream', 'genkey', 'devlogs', 'supporters',
  'verifytwitch', 'cli-key', 'redeem', 'emojis', 'pvp', 'tournament',
  'challenge', 'bump'
]);

const SUBCOMMAND_GROUPS = {
  mod: {
    description: 'Moderation commands (warn, mute, unmute, kick, ban, purge, lockdown, slowmode)',
    members: ['warn', 'mute', 'unmute', 'kick', 'ban', 'purge', 'lockdown', 'unlock', 'slowmode']
  },
  eco: {
    description: 'Economy & KR Coin commands (balance, daily, work, pay, store, vote, leaderboard)',
    members: ['balance', 'daily', 'work', 'pay', 'store', 'vote', 'refer', 'leaderboard', 'kr-top']
  },
  game: {
    description: 'Mini-games & wagering (slots, spin, chest, jackpot, duel, heist, rob, lottery)',
    members: ['slots', 'spin', 'chest', 'jackpot', 'duel', 'heist', 'rob', 'lottery', 'lootbox', 'stake']
  },
  rpg: {
    description: 'RPG & progression (pet, fish, mine, craft, enchant, raid, bounty, quests, profile)',
    members: ['pet', 'fish', 'mine', 'craft', 'enchant', 'raid', 'bounty', 'quests', 'profile']
  },
  ticket: {
    description: 'Support ticket management (open & close tickets)',
    members: ['ticket', 'close'],
    rename: { ticket: 'open' }
  },
  server: {
    description: 'Server builder, template export, automations & security audit',
    members: ['setup-server', 'export-template', 'automations', 'security-audit'],
    rename: { 'setup-server': 'setup', 'export-template': 'export' }
  },
  krims: {
    description: 'Krims Rank Card Studio & Official Videos',
    members: ['rank-color', 'videos']
  }
};

function groupSlashCommands(commands) {
  const memberToGroup = new Map();
  for (const [groupName, cfg] of Object.entries(SUBCOMMAND_GROUPS)) {
    for (const m of cfg.members) memberToGroup.set(m, groupName);
  }

  const buckets = new Map(Object.keys(SUBCOMMAND_GROUPS).map(g => [g, []]));
  const result = [];

  for (const cmd of commands) {
    const groupName = memberToGroup.get(cmd.name);
    if (!groupName) {
      result.push(cmd);
      continue;
    }
    const cfg = SUBCOMMAND_GROUPS[groupName];
    const subName = cfg.rename?.[cmd.name] || cmd.name;
    buckets.get(groupName).push({
      type: 1,
      name: subName,
      description: cmd.description || `${subName} command`,
      options: Array.isArray(cmd.options) ? cmd.options : []
    });
  }

  for (const [groupName, cfg] of Object.entries(SUBCOMMAND_GROUPS)) {
    const subs = buckets.get(groupName);
    if (subs && subs.length > 0) {
      result.push({
        name: groupName,
        description: cfg.description,
        options: subs
      });
    }
  }
  return result;
}

/**
 * Array of raw JSON definitions ready for Discord REST API registration (grouped <= 100)
 */
const ungroupedMasterJson = masterCommandBuilders
  .map(cmd => typeof cmd?.toJSON === 'function' ? cmd.toJSON() : cmd)
  .filter(cmd => !PREFIX_ONLY_COMMANDS.has(cmd.name) && !GUILD_HQ_ONLY_COMMANDS.has(cmd.name));

export const masterCommandJson = groupSlashCommands(ungroupedMasterJson);

export function buildAllCommandsChunks() {
  const lines = ['### 📜 All Krims Code AI™ Commands (Slash + Prefix)\n'];
  for (const cmd of masterCommandJson) {
    const subs = Array.isArray(cmd.options) ? cmd.options.filter(o => o.type === 1) : [];
    if (subs.length > 0) {
      lines.push(`**/${cmd.name}** — ${cmd.description || ''}`);
      for (const s of subs) {
        lines.push(`• \`/${cmd.name} ${s.name}\` — ${s.description || ''}`);
      }
    } else {
      lines.push(`• \`/${cmd.name}\` — ${cmd.description || ''}`);
    }
  }
  lines.push('\n**Prefix Commands (`!`):**');
  lines.push([...PREFIX_ONLY_COMMANDS].map(c => `\`!${c}\``).join(' • '));

  const chunks = [];
  let buf = '';
  for (const line of lines) {
    if ((buf + '\n' + line).length > 1950) {
      if (buf) chunks.push(buf);
      buf = line;
    } else {
      buf = buf ? `${buf}\n${line}` : line;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

/**
 * Guild-exclusive slash commands synced to Krims Code HQ & Skybase servers.
 */
export const hqGuildOnlyCommandJson = masterCommandBuilders
  .map(cmd => typeof cmd?.toJSON === 'function' ? cmd.toJSON() : cmd)
  .filter(cmd => GUILD_HQ_ONLY_COMMANDS.has(cmd.name));

/**
 * Essential, clean slash command whitelist for Custom Community Bots (Mini X, Baby Phoenix, etc.)
 * Strips out developer clutter, KryloSMP specifics, deprecated commands, and non-needed filler commands.
 */
export const CUSTOM_BOT_SLASH_COMMANDS = new Set([
  // Core AI & Info
  'about', 'help', 'ask',
  // Voice & JTC (PRIMARY)
  'jtc', 'setupjtc',
  // Moderation
  'warn', 'mute', 'unmute', 'kick', 'ban', 'purge', 'lockdown', 'unlock', 'slowmode', 'automod',
  // Support & Tickets
  'ticket', 'close', 'setwelcome',
  // Community engagement
  'announce', 'poll', 'giveaway', 'suggest',
  // Identity & User tools
  'serverinfo', 'userinfo', 'avatar', 'ping', 'remind',
  // Economy & Progression
  'daily', 'balance', 'pay', 'trade', 'work', 'rank', 'profile', 'leaderboard', 'store', 'redeem',
  // Games, Counting & Tournaments
  'counting', 'setupcounting', 'tournament', 'challenge', 'duel', 'pvp', 'slots', 'spin', 'chest', 'jackpot',
  // Server Tools, Security & Krims Studio
  'setup-server', 'export-template', 'automations', 'security-audit', 'rank-color', 'videos'
]);

export const customBotCommandJson = groupSlashCommands(
  masterCommandBuilders
    .map(cmd => typeof cmd?.toJSON === 'function' ? cmd.toJSON() : cmd)
    .filter(cmd => CUSTOM_BOT_SLASH_COMMANDS.has(cmd.name))
);
