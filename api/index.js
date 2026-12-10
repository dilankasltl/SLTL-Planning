import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import { connectDB } from '../server/lib/db.js';
import { ensureDefaultAdmin, requireAuth, signToken } from '../server/lib/auth.js';
import { normalizeComType } from '../server/lib/normalize.js';
import { User } from '../server/models/User.js';
import { TyreMaster } from '../server/models/TyreMaster.js';
import { WorkOrder } from '../server/models/WorkOrder.js';
import { TyreAlias } from '../server/models/TyreAlias.js';
import { AppSettings } from '../server/models/AppSettings.js';

const app = express();

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Ensure DB connection on every request (serverless-friendly)
app.use(async (_req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    console.error('DB connection error:', err);
    const msg = err?.message || 'Unknown error';
    const isMissingEnv = msg.includes('MONGODB_URI');
    const hint = isMissingEnv
      ? 'MONGODB_URI environment variable is missing in Vercel Project Settings.'
      : `Database connection failed (${err?.name || 'Error'}). If on Vercel, add MONGODB_URI to Environment Variables and allow 0.0.0.0/0 in MongoDB Atlas Network Access.`;
    res.status(500).json({ error: hint });
  }
});

function normalizeKey(str) {
  return String(str || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

app.get('/api/health', async (_req, res) => {
  const tyreCount = await TyreMaster.countDocuments();
  const woCount = await WorkOrder.countDocuments();
  res.json({ ok: true, tyreCount, woCount });
});

// --- AUTH ---
app.post('/api/auth/login', async (req, res) => {
  try {
    await ensureDefaultAdmin();
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }
    const user = await User.findOne({
      username: new RegExp(`^${String(username).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
    });
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const valid = await bcrypt.compare(String(password), user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const token = signToken(user);
    return res.json({
      token,
      user: {
        username: user.username,
        role: user.role,
        displayName: user.displayName,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({
    user: {
      username: req.user.username,
      role: req.user.role,
      displayName: req.user.displayName,
    },
  });
});

// --- PUBLIC DASHBOARD DATA ---
app.get('/api/planning-data', async (_req, res) => {
  try {
    const [tyres, workOrders, settingsDoc] = await Promise.all([
      TyreMaster.find({})
        .select('pid pid2 category greenTyreWeight curingTime comType tyreName rowOrder')
        .sort({ rowOrder: 1, tyreName: 1 })
        .lean(),
      WorkOrder.find({})
        .sort({ createdAt: 1 })
        .lean(),
      AppSettings.findOne({ key: 'global' }).lean(),
    ]);

    res.json({
      tyres,
      workOrders,
      settings: settingsDoc || { activeMonth: 'DEC' },
    });
  } catch (err) {
    console.error('Error loading planning data:', err);
    res.status(500).json({ error: 'Failed to load planning data' });
  }
});

// --- SETTINGS ---
app.patch('/api/settings', requireAuth, async (req, res) => {
  try {
    const { activeMonth } = req.body || {};
    if (!activeMonth) {
      return res.status(400).json({ error: 'activeMonth is required' });
    }
    const updated = await AppSettings.findOneAndUpdate(
      { key: 'global' },
      { $set: { activeMonth: String(activeMonth).trim().toUpperCase() } },
      { upsert: true, new: true }
    ).lean();
    res.json({ settings: updated });
  } catch (err) {
    console.error('Settings update error:', err);
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

// --- TYRE MASTER ---
app.get('/api/tyres', async (_req, res) => {
  const tyres = await TyreMaster.find({})
    .select('pid pid2 category greenTyreWeight curingTime comType tyreName rowOrder')
    .sort({ rowOrder: 1, tyreName: 1 })
    .lean();
  res.json({ tyres });
});

app.post('/api/tyres', requireAuth, async (req, res) => {
  try {
    const { pid, pid2, category, greenTyreWeight, curingTime, comType, tyreName } = req.body || {};
    if (!tyreName || !String(tyreName).trim()) {
      return res.status(400).json({ error: 'Tyre name is required' });
    }
    const cleanName = String(tyreName).trim();
    const maxOrderDoc = await TyreMaster.findOne({}).sort({ rowOrder: -1 }).select('rowOrder').lean();
    const nextOrder = (maxOrderDoc?.rowOrder || 4081) + 1;

    const tyre = await TyreMaster.create({
      pid: String(pid || '').trim(),
      pid2: String(pid2 || '').trim(),
      category: String(category || '').trim().toUpperCase(),
      greenTyreWeight: Number(greenTyreWeight) || 0,
      curingTime: String(curingTime || '').trim(),
      comType: normalizeComType(comType),
      tyreName: cleanName,
      normalizedKey: normalizeKey(cleanName),
      rowOrder: nextOrder,
    });

    res.status(201).json({ tyre });
  } catch (err) {
    console.error('Create tyre error:', err);
    res.status(500).json({ error: 'Failed to create tyre' });
  }
});

app.patch('/api/tyres/:id', requireAuth, async (req, res) => {
  try {
    const { pid, pid2, category, greenTyreWeight, curingTime, comType, tyreName } = req.body || {};
    const update = {};
    if (pid !== undefined) update.pid = String(pid).trim();
    if (pid2 !== undefined) update.pid2 = String(pid2).trim();
    if (category !== undefined) update.category = String(category).trim().toUpperCase();
    if (greenTyreWeight !== undefined) update.greenTyreWeight = Number(greenTyreWeight) || 0;
    if (curingTime !== undefined) update.curingTime = String(curingTime).trim();
    if (comType !== undefined) update.comType = normalizeComType(comType);
    if (tyreName !== undefined) {
      update.tyreName = String(tyreName).trim();
      update.normalizedKey = normalizeKey(update.tyreName);
    }

    const tyre = await TyreMaster.findByIdAndUpdate(req.params.id, { $set: update }, { new: true }).lean();
    if (!tyre) return res.status(404).json({ error: 'Tyre not found' });
    res.json({ tyre });
  } catch (err) {
    console.error('Update tyre error:', err);
    res.status(500).json({ error: 'Failed to update tyre' });
  }
});

app.delete('/api/tyres/:id', requireAuth, async (req, res) => {
  try {
    const used = await WorkOrder.exists({ 'items.tyreMasterId': req.params.id });
    if (used) {
      return res.status(400).json({ error: 'Cannot delete tyre used in existing Work Orders' });
    }
    const deleted = await TyreMaster.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Tyre not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete tyre error:', err);
    res.status(500).json({ error: 'Failed to delete tyre' });
  }
});

// --- ALIASES ---
app.get('/api/aliases', requireAuth, async (_req, res) => {
  const aliases = await TyreAlias.find({}).lean();
  res.json({ aliases });
});

app.post('/api/aliases', requireAuth, async (req, res) => {
  try {
    const { signature, tyreMasterId, tyreName } = req.body || {};
    if (!signature || !tyreMasterId || !tyreName) {
      return res.status(400).json({ error: 'signature, tyreMasterId, and tyreName are required' });
    }
    const alias = await TyreAlias.findOneAndUpdate(
      { signature: String(signature).trim() },
      {
        $set: {
          tyreMasterId,
          tyreName,
          createdBy: req.user.username,
        },
      },
      { upsert: true, new: true }
    ).lean();
    res.json({ alias });
  } catch (err) {
    console.error('Save alias error:', err);
    res.status(500).json({ error: 'Failed to save mapping alias' });
  }
});

// --- WORK ORDERS ---
app.post('/api/work-orders', requireAuth, async (req, res) => {
  try {
    const { woNo, customerName, revNo, preparedDate, month, items, learnAliases } = req.body || {};

    if (!woNo || !String(woNo).trim()) {
      return res.status(400).json({ error: 'Work Order No (woNo) is required' });
    }
    if (!customerName || !String(customerName).trim()) {
      return res.status(400).json({ error: 'Customer Name is required' });
    }
    if (!month || !String(month).trim()) {
      return res.status(400).json({ error: 'Month is required' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one SLTL item is required' });
    }

    // Fetch authoritative tyre weights from DB
    const masterIds = [...new Set(items.map((i) => String(i.tyreMasterId)))];
    const masterDocs = await TyreMaster.find({ _id: { $in: masterIds } }).lean();
    const masterMap = new Map(masterDocs.map((d) => [String(d._id), d]));

    const normalizedItems = [];
    let totalQty = 0;
    let totalWeight = 0;

    for (const item of items) {
      const m = masterMap.get(String(item.tyreMasterId));
      if (!m) {
        return res.status(400).json({ error: `Invalid tyreMasterId: ${item.tyreMasterId}` });
      }
      const qty = Number(item.qty) || 0;
      const weight = Number(m.greenTyreWeight) || 0;
      totalQty += qty;
      totalWeight += qty * weight;

      normalizedItems.push({
        tyreMasterId: m._id,
        pid: m.pid || '',
        tyreName: m.tyreName,
        comType: m.comType || '',
        greenTyreWeight: weight,
        qty,
        rawSize: String(item.rawSize || ''),
        rawRim: String(item.rawRim || ''),
        rawEdc: String(item.rawEdc || ''),
        rawPlatform: String(item.rawPlatform || ''),
        rawType: String(item.rawType || ''),
        rawBrand: String(item.rawBrand || ''),
        rawSidewall: String(item.rawSidewall || ''),
        rawWtInKgs: Number(item.rawWtInKgs) || 0,
        rawRemarks: String(item.rawRemarks || ''),
        matchType: item.matchType || 'exact',
      });
    }

    const cleanWoNo = String(woNo).trim();
    const existing = await WorkOrder.findOne({ woNo: cleanWoNo }).select('revNo').lean();

    // Upsert by woNo: automatically replaces any older revision of the same WO NO
    const saved = await WorkOrder.findOneAndUpdate(
      { woNo: cleanWoNo },
      {
        $set: {
          customerName: String(customerName).trim(),
          revNo: String(revNo ?? '00').trim(),
          preparedDate: String(preparedDate || '').trim(),
          month: String(month).trim().toUpperCase(),
          items: normalizedItems,
          totalQty,
          totalWeight,
          uploadedBy: req.user.username,
        },
      },
      { upsert: true, new: true }
    ).lean();

    // Save any newly learned aliases for future auto-matching
    if (Array.isArray(learnAliases) && learnAliases.length > 0) {
      const ops = learnAliases
        .filter((a) => a.signature && a.tyreMasterId && a.tyreName)
        .map((a) => ({
          updateOne: {
            filter: { signature: String(a.signature).trim() },
            update: {
              $set: {
                tyreMasterId: a.tyreMasterId,
                tyreName: a.tyreName,
                createdBy: req.user.username,
              },
            },
            upsert: true,
          },
        }));
      if (ops.length > 0) {
        await TyreAlias.bulkWrite(ops);
      }
    }

    res.status(existing ? 200 : 201).json({
      workOrder: saved,
      replaced: Boolean(existing),
      previousRevNo: existing?.revNo || null,
    });
  } catch (err) {
    console.error('Save work order error:', err);
    res.status(500).json({ error: 'Failed to save work order' });
  }
});

app.patch('/api/work-orders/:id', requireAuth, async (req, res) => {
  try {
    const { month, revNo, customerName } = req.body || {};
    const update = {};
    if (month !== undefined) update.month = String(month).trim().toUpperCase();
    if (revNo !== undefined) update.revNo = String(revNo).trim();
    if (customerName !== undefined) update.customerName = String(customerName).trim();

    const wo = await WorkOrder.findByIdAndUpdate(req.params.id, { $set: update }, { new: true }).lean();
    if (!wo) return res.status(404).json({ error: 'Work Order not found' });
    res.json({ workOrder: wo });
  } catch (err) {
    console.error('Update WO error:', err);
    res.status(500).json({ error: 'Failed to update Work Order' });
  }
});

app.delete('/api/work-orders/:id', requireAuth, async (req, res) => {
  try {
    const deleted = await WorkOrder.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Work Order not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete WO error:', err);
    res.status(500).json({ error: 'Failed to delete Work Order' });
  }
});

export default app;
