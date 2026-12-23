/**
 * 🎄 12 Days of Krimsmas — Autonomous Challenge Scheduler (Dec 23 – Dec 31, 2026)
 * Posts each daily challenge + /redeem code to #📢・announcements (1581050156000739369).
 * Persists sent days in SQLite + Neon so restarts never double-post.
 */

import { EmbedBuilder } from 'discord.js';
import { db, neonPool } from '../databaseEngine.mjs';

export const KRIMSMAS_CHANNEL_ID = '1581050156000739369';

try {
  db.prepare(`
    CREATE TABLE IF NOT EXISTS krimsmas_days_executed (
      day_id TEXT PRIMARY KEY,
      code TEXT,
      executed_at INTEGER,
      executed_iso TEXT
    )
  `).run();
  // Day 1 is dispatched immediately upon creation
  db.prepare(`
    INSERT OR IGNORE INTO krimsmas_days_executed (day_id, code, executed_at, executed_iso)
    VALUES (?, ?, ?, ?)
  `).run('day_1', 'KRIMSMASDAY1', Date.UTC(2026, 11, 23, 20, 15, 0), '2026-12-23T20:15:00.000Z');
} catch (e) {
  console.warn('[Krimsmas SQLite Init Warning]:', e.message);
}

if (neonPool) {
  neonPool.query(`
    CREATE TABLE IF NOT EXISTS krimsmas_days_executed (
      day_id VARCHAR(32) PRIMARY KEY,
      code VARCHAR(32),
      executed_at BIGINT,
      executed_iso VARCHAR(64)
    )
  `).then(() => neonPool.query(`
    INSERT INTO krimsmas_days_executed (day_id, code, executed_at, executed_iso)
    VALUES ($1, $2, $3, $4)
    ON CONFLICT (day_id) DO NOTHING
  `, ['day_1', 'KRIMSMASDAY1', Date.UTC(2026, 11, 23, 20, 15, 0), '2026-12-23T20:15:00.000Z']))
    .catch((e) => console.warn('[Krimsmas Neon Init Warning]:', e.message));
}

// 12 challenges scheduled from Dec 23 through Dec 31, 2026 (EST = UTC-5)
export const KRIMSMAS_CHALLENGES = [
  {
    id: 'day_1',
    day: 1,
    timestamp: Date.UTC(2026, 11, 23, 20, 15, 0), // Dec 23, 3:15 PM EST
    code: 'KRIMSMASDAY1',
    reward: '150 KR',
    title: '🎄 Day 1 of Krimsmas — Festive Intro & Roll Call!',
    challenge: 'Drop a festive greeting, your favorite winter emoji, and tag a friend in **#👋・hello** to kick off the 12 Days of Krimsmas!'
  },
  {
    id: 'day_2',
    day: 2,
    timestamp: Date.UTC(2026, 11, 24, 2, 0, 0), // Dec 23, 9:00 PM EST
    code: 'KRIMSMASDAY2',
    reward: '150 KR',
    title: '⛄ Day 2 of Krimsmas — Snowball Showdown!',
    challenge: 'Use `!snowball @someone` or challenge a friend in chat and screenshot your funniest hit or dodge!'
  },
  {
    id: 'day_3',
    day: 3,
    timestamp: Date.UTC(2026, 11, 24, 16, 0, 0), // Dec 24, 11:00 AM EST
    code: 'KRIMSMASDAY3',
    reward: '150 KR',
    title: '🎁 Day 3 of Krimsmas — Wishlist Drop!',
    challenge: 'Tell us one feature, game mode, or event you want to see in **Krims Code AI** or **KryloSMP** in 2027!'
  },
  {
    id: 'day_4',
    day: 4,
    timestamp: Date.UTC(2026, 11, 25, 1, 0, 0), // Dec 24, 8:00 PM EST
    code: 'KRIMSMASDAY4',
    reward: '200 KR',
    title: '🍪 Day 4 of Krimsmas — Midnight Snacks & Cozy Vibes!',
    challenge: 'Share your go-to holiday snack or winter drink in chat — best combo wins bonus shoutouts!'
  },
  {
    id: 'day_5',
    day: 5,
    timestamp: Date.UTC(2026, 11, 25, 16, 0, 0), // Dec 25, 11:00 AM EST
    code: 'KRIMSMASDAY5',
    reward: '200 KR',
    title: '🎅 Day 5 of Krimsmas — Merry Christmas Giveaway!',
    challenge: 'React and drop a 🎄 in chat to wish everyone a Merry Christmas and unlock today’s boosted code!'
  },
  {
    id: 'day_6',
    day: 6,
    timestamp: Date.UTC(2026, 11, 26, 1, 0, 0), // Dec 25, 8:00 PM EST
    code: 'KRIMSMASDAY6',
    reward: '200 KR',
    title: '❄️ Day 6 of Krimsmas — Winter Build / Setup Flex!',
    challenge: 'Share a screenshot of your Minecraft build, PC setup, or favorite Discord server moment!'
  },
  {
    id: 'day_7',
    day: 7,
    timestamp: Date.UTC(2026, 11, 26, 19, 0, 0), // Dec 26, 2:00 PM EST
    code: 'KRIMSMASDAY7',
    reward: '250 KR',
    title: '🧠 Day 7 of Krimsmas — Krims AI Roast or Trivia!',
    challenge: 'Ask **Krims Code AI** a funny holiday riddle with `/ask` or `!trivia` and share the funniest answer!'
  },
  {
    id: 'day_8',
    day: 8,
    timestamp: Date.UTC(2026, 11, 27, 19, 0, 0), // Dec 27, 2:00 PM EST
    code: 'KRIMSMASDAY8',
    reward: '250 KR',
    title: '🥚 Day 8 of Krimsmas — Trailer Easter Egg Hunt!',
    challenge: 'Watch the Krims Code Trailer series on YouTube (`krims-code.net/videos`) and see if you can spot a hidden Easter Egg!'
  },
  {
    id: 'day_9',
    day: 9,
    timestamp: Date.UTC(2026, 11, 28, 19, 0, 0), // Dec 28, 2:00 PM EST
    code: 'KRIMSMASDAY9',
    reward: '300 KR',
    title: '😂 Day 9 of Krimsmas — Meme / Joke Marathon!',
    challenge: 'Drop `!meme` or `!joke` (or your own best meme) in chat — make the server laugh!'
  },
  {
    id: 'day_10',
    day: 10,
    timestamp: Date.UTC(2026, 11, 29, 19, 0, 0), // Dec 29, 2:00 PM EST
    code: 'KRIMSMASDAY10',
    reward: '300 KR',
    title: '⚔️ Day 10 of Krimsmas — RPG & Coinflip Rush!',
    challenge: 'Run `/daily` or `!bet` and post your biggest win (or funniest loss) in chat!'
  },
  {
    id: 'day_11',
    day: 11,
    timestamp: Date.UTC(2026, 11, 30, 19, 0, 0), // Dec 30, 2:00 PM EST
    code: 'KRIMSMASDAY11',
    reward: '350 KR',
    title: '🌟 Day 11 of Krimsmas — 2026 Favorite Memory!',
    challenge: 'Share your favorite memory from 2026 in this community before the year wraps up!'
  },
  {
    id: 'day_12',
    day: 12,
    timestamp: Date.UTC(2026, 11, 31, 19, 0, 0), // Dec 31, 2:00 PM EST
    code: 'KRIMSMASDAY12',
    reward: '1,000 KR',
    title: '🎆 Day 12 of Krimsmas — GRAND FINALE & NEW YEAR DROP!',
    challenge: 'Happy New Year’s Eve! Drop your 2027 goals in chat and claim the **1,000 KR Grand Finale** gift code!'
  }
];

async function hasDayExecuted(dayId) {
  try {
    const row = db.prepare('SELECT 1 FROM krimsmas_days_executed WHERE day_id = ?').get(dayId);
    if (row) return true;
  } catch {}
  if (neonPool) {
    try {
      const res = await neonPool.query('SELECT 1 FROM krimsmas_days_executed WHERE day_id = $1 LIMIT 1', [dayId]);
      if (res.rows.length > 0) return true;
    } catch {}
  }
  return false;
}

async function markDayExecuted(dayId, code) {
  const now = Date.now();
  const iso = new Date(now).toISOString();
  try {
    db.prepare('INSERT OR IGNORE INTO krimsmas_days_executed (day_id, code, executed_at, executed_iso) VALUES (?, ?, ?, ?)')
      .run(dayId, code, now, iso);
  } catch {}
  if (neonPool) {
    try {
      await neonPool.query(
        'INSERT INTO krimsmas_days_executed (day_id, code, executed_at, executed_iso) VALUES ($1, $2, $3, $4) ON CONFLICT (day_id) DO NOTHING',
        [dayId, code, now, iso]
      );
    } catch {}
  }
}

let isTicking = false;

export async function checkKrimsmasSchedule(client) {
  if (isTicking || !client?.isReady?.()) return;
  isTicking = true;
  try {
    const now = Date.now();
    for (const item of KRIMSMAS_CHALLENGES) {
      if (now < item.timestamp) continue;
      if (await hasDayExecuted(item.id)) continue;

      const channel = client.channels.cache.get(KRIMSMAS_CHANNEL_ID)
        || await client.channels.fetch(KRIMSMAS_CHANNEL_ID).catch(() => null);
      if (!channel || !channel.isTextBased?.()) continue;

      const embed = new EmbedBuilder()
        .setTitle(item.title)
        .setDescription(
          `${item.challenge}\n\n` +
          `🎁 **Daily Gift Code:** Run \`/redeem code:${item.code}\` for **+${item.reward}**!\n` +
          `📅 **Progress:** Day **${item.day}/12** • *12 Days of Krimsmas*`
        )
        .setColor(item.day === 12 ? 0xF59E0B : 0x10B981)
        .setFooter({ text: '12 Days of Krimsmas • Krims Code AI™' })
        .setTimestamp();

      await channel.send({ embeds: [embed] });
      await markDayExecuted(item.id, item.code);
      console.log(`[Krimsmas] Dispatched ${item.id} (${item.code}) to ${KRIMSMAS_CHANNEL_ID}`);
    }
  } catch (err) {
    console.warn('[Krimsmas] Scheduler error:', err.message);
  } finally {
    isTicking = false;
  }
}
