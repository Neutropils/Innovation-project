'use strict'

// Owner: Kwan - adds the lift's label within its block ("Lift A", "Lift B"). A block often has
// several lifts, and inspectors tell them apart by this label (the Lifts page shows
// "Blk 512 Lift A"). Optional, so existing rows stay valid.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('lifts', 'label', {
      type: Sequelize.STRING(20),
      allowNull: true,
    })
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('lifts', 'label')
  },
}
