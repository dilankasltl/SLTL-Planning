import mongoose from 'mongoose';

const WorkOrderItemSchema = new mongoose.Schema(
  {
    tyreMasterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TyreMaster',
      required: true,
    },
    pid: { type: String, default: '' },
    tyreName: { type: String, required: true },
    comType: { type: String, default: '' },
    greenTyreWeight: { type: Number, default: 0 },
    qty: { type: Number, required: true, min: 0 },
    rawSize: { type: String, default: '' },
    rawRim: { type: String, default: '' },
    rawEdc: { type: String, default: '' },
    rawPlatform: { type: String, default: '' },
    rawType: { type: String, default: '' },
    rawBrand: { type: String, default: '' },
    rawSidewall: { type: String, default: '' },
    rawWtInKgs: { type: Number, default: 0 },
    rawRemarks: { type: String, default: '' },
    matchType: {
      type: String,
      enum: ['exact', 'fuzzy', 'alias', 'manual', 'new_tyre'],
      default: 'exact',
    },
  },
  { _id: false }
);

const WorkOrderSchema = new mongoose.Schema(
  {
    woNo: { type: String, required: true, unique: true, trim: true },
    customerName: { type: String, required: true, trim: true },
    revNo: { type: String, default: '00', trim: true },
    preparedDate: { type: String, default: '' },
    month: { type: String, required: true, trim: true, uppercase: true, index: true },
    items: { type: [WorkOrderItemSchema], default: [] },
    totalQty: { type: Number, default: 0 },
    totalWeight: { type: Number, default: 0 },
    uploadedBy: { type: String, default: 'Avishka' },
  },
  { timestamps: true }
);

export const WorkOrder =
  mongoose.models.WorkOrder || mongoose.model('WorkOrder', WorkOrderSchema);
