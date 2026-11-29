const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Legacy field — only present for accounts created before Clerk migration.
    passwordHash: { type: String },
    // Set for all Clerk-authenticated users. Sparse so legacy accounts (no clerkUserId) are allowed.
    clerkUserId: { type: String, unique: true, sparse: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
