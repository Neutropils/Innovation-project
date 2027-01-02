'use strict'

// Owner: Kwan - F07.3 Audit logging. defect_events becomes the one audit log for the app:
// besides defect changes it now records admin changes to lifts, contractors, user accounts
// and bulk imports.
//
//   record_type   what kind of record changed: defect, lift, contractor, user or import
//   record_id     that record's id (for a defect, the same as defect_id)
//   record_label  what it was called at the time (e.g. LIFT-0427, an email address), so the
//                 log stays readable even if the record is renamed later
//   defect_id     now optional: only defect events have one
//
// Existing rows are all defect events, so they get record_type 'defect' and record_id = defect_id.
// Si Qi's history query (WHERE defect_id = ?) is unchanged.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn('defect_events', 'record_type', {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: 'defect',
      }, { transaction })
      await queryInterface.addColumn('defect_events', 'record_id', { type: Sequelize.INTEGER, allowNull: true }, { transaction })
      await queryInterface.addColumn('defect_events', 'record_label', { type: Sequelize.STRING(120), allowNull: true }, { transaction })

      await queryInterface.sequelize.query('UPDATE defect_events SET record_id = defect_id WHERE record_id IS NULL', { transaction })
      // Raw SQL so only NOT NULL is dropped; the foreign key to defects stays as it is
      await queryInterface.sequelize.query('ALTER TABLE defect_events ALTER COLUMN defect_id DROP NOT NULL', { transaction })

      // The audit screen lists newest first and filters by record
      await queryInterface.addIndex('defect_events', ['created_at'], { name: 'defect_events_created_at', transaction })
      await queryInterface.addIndex('defect_events', ['record_type', 'record_id'], { name: 'defect_events_record', transaction })
    })
  },

  // Undo: the non-defect events have no defect, so they are removed before defect_id is
  // required again. Only run this to roll back this migration.
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.removeIndex('defect_events', 'defect_events_record', { transaction })
      await queryInterface.removeIndex('defect_events', 'defect_events_created_at', { transaction })
      await queryInterface.sequelize.query("DELETE FROM defect_events WHERE record_type <> 'defect'", { transaction })
      await queryInterface.sequelize.query('ALTER TABLE defect_events ALTER COLUMN defect_id SET NOT NULL', { transaction })
      await queryInterface.removeColumn('defect_events', 'record_label', { transaction })
      await queryInterface.removeColumn('defect_events', 'record_id', { transaction })
      await queryInterface.removeColumn('defect_events', 'record_type', { transaction })
    })
  },
}
