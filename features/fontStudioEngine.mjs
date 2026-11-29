import { EmbedBuilder } from 'discord.js';

const mapRange = (str, upperBase, lowerBase, digitBase = null) => {
  let out = '';
  for (const ch of str) {
    const c = ch.codePointAt(0);
    if (c >= 65 && c <= 90) out += String.fromCodePoint(upperBase + (c - 65));
    else if (c >= 97 && c <= 122) out += String.fromCodePoint(lowerBase + (c - 97));
    else if (digitBase !== null && c >= 48 && c <= 57) out += String.fromCodePoint(digitBase + (c - 48));
    else out += ch;
  }
  return out;
};

const SMALL_CAPS = {
  a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ғ', g: 'ɢ', h: 'ʜ', i: 'ɪ', j: 'ᴊ',
  k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ', s: 's', t: 'ᴛ',
  u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ',
};

export const FONT_STYLES = {
  sans: { label: 'Krims Sans', fn: (s) => mapRange(s, 0x1D5A0, 0x1D5BA, 0x1D7E2) },
  bold: { label: 'Krims Bold', fn: (s) => mapRange(s, 0x1D5D4, 0x1D5EE, 0x1D7EC) },
  italic: { label: 'Krims Italic', fn: (s) => mapRange(s, 0x1D608, 0x1D622) },
  mono: { label: 'Krims Mono', fn: (s) => mapRange(s, 0x1D670, 0x1D68A, 0x1D7F6) },
  smallcaps: {
    label: 'Small Caps',
    fn: (s) => [...s].map((c) => (SMALL_CAPS[c.toLowerCase()] && c === c.toLowerCase() ? SMALL_CAPS[c] : c)).join(''),
  },
  script: { label: 'Krims Script', fn: (s) => mapRange(s, 0x1D4D0, 0x1D4EA) },
  double: { label: 'Double-Struck', fn: (s) => mapRange(s, 0x1D538, 0x1D552, 0x1D7D8) },
  fullwidth: { label: 'Cyber Wide', fn: (s) => mapRange(s, 0xFF21, 0xFF41, 0xFF10) },
};

export function convertToKrimsFont(text, style = 'sans', { titleCase = true, emoji = '' } = {}) {
  const base = titleCase
    ? String(text).replace(/(^|[\s\-_])([a-z])/g, (_, sep, ch) => sep + ch.toUpperCase())
    : String(text);
  const entry = FONT_STYLES[style] || FONT_STYLES.sans;
  const converted = entry.fn(base);
  return emoji ? `${emoji.trim()}・${converted}` : converted;
}

export async function handleFontCommand(interaction) {
  const text = interaction.options.getString('text', true).trim();
  const style = interaction.options.getString('style') || 'all';
  const titleCase = interaction.options.getBoolean('capitalize') ?? true;
  const emoji = interaction.options.getString('emoji') || '';

  if (style !== 'all' && FONT_STYLES[style]) {
    const output = convertToKrimsFont(text, style, { titleCase, emoji });
    return interaction.reply({
      content: `🔤 **${FONT_STYLES[style].label}:**\n\`\`\`\n${output}\n\`\`\`\nPreview: ${output}`,
      ephemeral: true,
    });
  }

  const lines = Object.entries(FONT_STYLES).map(([key, cfg]) => {
    const val = convertToKrimsFont(text, key, { titleCase, emoji });
    return `• **${cfg.label}:** \`${val}\``;
  });

  const embed = new EmbedBuilder()
    .setColor(0x00f2ff)
    .setTitle('🔤 Krims Font Studio')
    .setDescription(lines.join('\n'))
    .setFooter({ text: 'Secret Preview • Use /font style:<name> for 1-click copy block' });

  return interaction.reply({ embeds: [embed], ephemeral: true });
}
