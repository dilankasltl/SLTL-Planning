import mongoose from 'mongoose';

const TyreMasterSchema = new mongoose.Schema(
  {
    pid: { type: String, default: '', trim: true, index: true },
    pid2: { type: String, default: '', trim: true },
    category: { type: String, default: '', trim: true, index: true },
    greenTyreWeight: { type: Number, default: 0 },
    curingTime: { type: String, default: '', trim: true },
    comType: { type: String, default: '', trim: true, index: true },
    tyreName: { type: String, required: true, trim: true, index: true },
    normalizedKey: { type: String, default: '', index: true },
    rowOrder: { type: Number, default: 999999, index: true },
  },
  { timestamps: true }
);

export const TyreMaster =
  mongoose.models.TyreMaster || mongoose.model('TyreMaster', TyreMasterSchema);
