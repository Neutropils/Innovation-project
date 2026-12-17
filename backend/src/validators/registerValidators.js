// Owner: Kwan - Yup schemas for the lift, contractor and user endpoints (F04.1-F04.5, F05.1).
// The rules mirror the Admin page forms in frontend/src/schemas/admin.js, so the page and the
// API reject the same things. Use with { abortEarly: false, stripUnknown: true }.
//
// Create schemas need every required field. Update (PATCH) schemas are the same rules with every
// field optional: a field left out keeps its value, but a field that is sent must still be valid.
const Yup = require('yup')

const LIFT_CODE = /^LIFT-\d{4}$/
const POSTAL_CODE = /^\d{6}$/
const PHONE = /^[\d +()-]{8,20}$/
const USER_ROLES = ['admin', 'inspector', 'contractor']   // member is self sign-up only

const blankToNull = (value, original) => (typeof original === 'string' && original.trim() === '' ? null : value)

// A text box that must be filled in. In an update schema it may be left out, but a blank value
// is still refused (partial() keeps required's "not empty" check).
const requiredText = (label, max) =>
  Yup.string().trim().required(`${label} is required`).max(max, `${label} must be ${max} characters or fewer`)

// A text box that may be left empty - empty is stored as null
const optionalText = (label, max) =>
  Yup.string().trim().transform(blankToNull).nullable().max(max, `${label} must be ${max} characters or fewer`)

// An id picked from a list; the form sends it as a string
const optionalId = (message) =>
  Yup.number().transform(blankToNull).nullable().typeError(message).integer(message).positive(message)

// ─── Lifts ────────────────────────────────────────────────────────────────────

const createLiftSchema = Yup.object({
  liftCode: Yup.string().trim().uppercase().required('Lift code is required').matches(LIFT_CODE, 'Lift code must look like LIFT-0000'),
  block: requiredText('Block', 20),
  label: optionalText('Lift label', 20),
  street: requiredText('Street', 150),
  town: optionalText('Town', 60),
  postalCode: optionalText('Postal code', 10).matches(POSTAL_CODE, { message: 'Postal code must be 6 digits', excludeEmptyString: true }),
  contractorId: optionalId('Choose a contractor from the register').required('Choose a contractor from the register'),
  isActive: Yup.boolean().default(true),
})

const updateLiftSchema = createLiftSchema.partial().shape({ isActive: Yup.boolean() })

// GET /api/lifts?q=
const liftQuerySchema = Yup.object({
  q: Yup.string().trim().max(100),
})

// POST /api/lifts/import - the page reads the CSV file in the browser and sends its text
const importLiftsSchema = Yup.object({
  filename: Yup.string().trim().max(255),
  csv: Yup.string().required('Choose a CSV file to import').max(900000, 'The file is too large - split it into smaller files'),
  dryRun: Yup.boolean().default(true),
})

// ─── Contractors ──────────────────────────────────────────────────────────────

const createContractorSchema = Yup.object({
  name: requiredText('Company name', 150),
  contactName: optionalText('Contact name', 100),
  contactEmail: optionalText('Contact email', 255).email('Enter a valid email address'),
  contactPhone: optionalText('Contact phone', 30).matches(PHONE, { message: 'Enter a valid phone number', excludeEmptyString: true }),
  isActive: Yup.boolean().default(true),
})

const updateContractorSchema = createContractorSchema.partial().shape({ isActive: Yup.boolean() })

// ─── Users ────────────────────────────────────────────────────────────────────

const createUserSchema = Yup.object({
  name: requiredText('Name', 100),
  email: Yup.string().trim().lowercase().required('Email is required').email('Enter a valid email address').max(255),
  role: Yup.string().required('Choose a role').oneOf(USER_ROLES, 'Choose a role'),
  contractorId: optionalId('Choose the lift company this account belongs to'),
  isActive: Yup.boolean().default(true),
})

const updateUserSchema = createUserSchema.partial().shape({ isActive: Yup.boolean() })

module.exports = {
  USER_ROLES,
  createLiftSchema, updateLiftSchema, liftQuerySchema, importLiftsSchema,
  createContractorSchema, updateContractorSchema,
  createUserSchema, updateUserSchema,
}
