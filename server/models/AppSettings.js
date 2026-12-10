import mongoose from 'mongoose';

const AppSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    activeMonth: { type: String, default: 'DEC', uppercase: true },
  },
  { timestamps: true }
);

export const AppSettings =
  mongoose.models.AppSettings || mongoose.model('AppSettings', AppSettingsSchema);
