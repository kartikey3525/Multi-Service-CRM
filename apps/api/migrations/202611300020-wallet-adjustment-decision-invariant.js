const COLLECTION = 'wallet_adjustments';

module.exports = {
  async up(db) {
    const collection = await db.listCollections({ name: COLLECTION }).next();
    const existingValidator = collection?.options?.validator;
    if (!existingValidator) {
      throw new Error('wallet_adjustments must exist with a validator before this migration runs.');
    }

    await db.command({
      collMod: COLLECTION,
      validator: {
        $and: [
          existingValidator,
          {
            $or: [
              { status: { $nin: ['approved', 'rejected'] } },
              {
                status: 'approved',
                approvedByUserId: { $type: 'objectId' },
                approvedAt: { $type: 'date' },
              },
              {
                status: 'rejected',
                rejectedByUserId: { $type: 'objectId' },
                rejectedAt: { $type: 'date' },
                decisionNote: { $type: 'string', $ne: '' },
              },
            ],
          },
        ],
      },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  },

  async down() {
    // A rollback must not weaken the decision record invariants on durable rows.
  },
};
