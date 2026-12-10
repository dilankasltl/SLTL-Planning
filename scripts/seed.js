import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { connectDB } from '../server/lib/db.js';
import { normalizeComType } from '../server/lib/normalize.js';
import { User } from '../server/models/User.js';
import { TyreMaster } from '../server/models/TyreMaster.js';
import { AppSettings } from '../server/models/AppSettings.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function normalizeKey(str) {
  return String(str || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

async function main() {
  await connectDB();

  // 1. Seed Avishka admin user
  const passwordHash = await bcrypt.hash('Avishka@123', 10);
  await User.findOneAndUpdate(
    { username: 'Avishka' },
    {
      $set: {
        username: 'Avishka',
        passwordHash,
        role: 'admin',
        displayName: 'Avishka',
      },
    },
    { upsert: true }
  );
  console.log('Seeded user: Avishka');

  // 2. Seed global settings
  await AppSettings.findOneAndUpdate(
    { key: 'global' },
    { $setOnInsert: { key: 'global', activeMonth: 'DEC' } },
    { upsert: true }
  );
  console.log('Seeded settings: activeMonth=DEC');

  // 3. Seed TyreMaster from scripts/master_tyres.json
  const jsonPath = path.join(__dirname, 'master_tyres.json');
  if (!fs.existsSync(jsonPath)) {
    throw new Error(`Missing ${jsonPath}. Run scripts/export_master.py first.`);
  }
  const tyres = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
  console.log(`Loaded ${tyres.length} tyres from master_tyres.json`);

  // Replace master catalogue cleanly when seeding fresh (only if empty or --force)
  const existingCount = await TyreMaster.countDocuments();
  const force = process.argv.includes('--force');

  if (existingCount > 0 && !force) {
    console.log(`TyreMaster already has ${existingCount} records. Pass --force to re-seed.`);
  } else {
    if (force && existingCount > 0) {
      await TyreMaster.deleteMany({});
      console.log('Cleared existing TyreMaster records (--force).');
    }

    const docs = tyres.map((t, idx) => ({
      pid: String(t.pid ?? '').trim(),
      pid2: String(t.pid2 ?? '').trim(),
      category: String(t.category ?? '').trim().toUpperCase(),
      greenTyreWeight: Number(t.greenTyreWeight) || 0,
      curingTime: String(t.curingTime ?? '').trim(),
      comType: normalizeComType(t.comType),
      tyreName: String(t.tyreName ?? '').trim(),
      normalizedKey: normalizeKey(t.tyreName),
      rowOrder: Number(t.rowOrder) || idx + 1,
    }));

    const batchSize = 500;
    for (let i = 0; i < docs.length; i += batchSize) {
      await TyreMaster.insertMany(docs.slice(i, i + batchSize), { ordered: false });
    }
    console.log(`Inserted ${docs.length} TyreMaster records into MongoDB.`);
  }

  process.exit(0);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
