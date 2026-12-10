import mongoose from 'mongoose';

const TyreAliasSchema = new mongoose.Schema(
  {
    signature: { type: String, required: true, unique: true, trim: true },
    tyreMasterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TyreMaster',
      required: true,
    },
    tyreName: { type: String, required: true },
    createdBy: { type: String, default: 'Avishka' },
  },
  { timestamps: true }
);

export const TyreAlias =
  mongoose.models.TyreAlias || mongoose.model('TyreAlias', TyreAliasSchema);
