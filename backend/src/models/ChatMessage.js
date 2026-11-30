const mongoose = require('mongoose');

const { Schema } = mongoose;

const chatMessageSchema = new Schema(
  {
    tripId: { type: Schema.Types.ObjectId, ref: 'Trip', required: true, index: true },
    senderId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required() {
        return this.type === 'message';
      },
    },
    senderName: { type: String, required: true, trim: true, maxlength: 80 },
    senderRole: { type: String, enum: ['admin', 'member', 'system'], required: true },
    type: { type: String, enum: ['message', 'system'], default: 'message' },
    text: { type: String, required: true, trim: true, minlength: 1, maxlength: 1000 },
  },
  { timestamps: true }
);

chatMessageSchema.index({ tripId: 1, createdAt: -1 });

module.exports = mongoose.model('ChatMessage', chatMessageSchema);

