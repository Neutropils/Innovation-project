const { DataTypes } = require('sequelize')
const sequelize = require('../config')

// Owner: Kwan - the app's append-only audit log (F02.10, F03.10, F07.3): every defect change,
// plus admin changes to lifts, contractors, user accounts and bulk imports (migration
// 20270102000000). Written only through auditService.logEvent(). actorId is null for
// system actions.
const RECORD_TYPES = ['defect', 'lift', 'contractor', 'user', 'import']

const DefectEvent = sequelize.define('DefectEvent', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
  defectId: { type: DataTypes.INTEGER, allowNull: true },         // only defect events have one
  recordType: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'defect', validate: { isIn: [RECORD_TYPES] } },
  recordId: { type: DataTypes.INTEGER, allowNull: true },         // id of the changed record (null for an import)
  recordLabel: { type: DataTypes.STRING(120), allowNull: true },  // its name at the time, e.g. LIFT-0427
  actorId: { type: DataTypes.INTEGER, allowNull: true },
  action: { type: DataTypes.STRING(50), allowNull: false },
  fromStatus: { type: DataTypes.STRING(30), allowNull: true },
  toStatus: { type: DataTypes.STRING(30), allowNull: true },
  note: { type: DataTypes.TEXT, allowNull: true },
}, {
  tableName: 'defect_events',
  underscored: true,
  updatedAt: false,   // events are never edited
  hooks: {
    // A defect event's record is its defect, even when written with DefectEvent.create()
    // directly (the seed does) instead of through logEvent()
    beforeValidate(event) {
      if (event.recordType === 'defect' && event.recordId == null) event.recordId = event.defectId
    },
  },
})

module.exports = { DefectEvent, RECORD_TYPES }
