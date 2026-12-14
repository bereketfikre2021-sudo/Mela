const fs = require('fs')
const path = require('path')

const enPath = path.join(__dirname, '../src/locales/en/translation.json')
const amPath = path.join(__dirname, '../src/locales/am/translation.json')

const en = JSON.parse(fs.readFileSync(enPath, 'utf8'))
const am = JSON.parse(fs.readFileSync(amPath, 'utf8'))

// English contacts keys
en.contacts = Object.assign({}, en.contacts || {}, {
  title: 'Contacts',
  subtitle: 'Manage your customers and suppliers in one place.',
  search: 'Search customers\u2026',
  searchSuppliers: 'Search suppliers\u2026',
  noResults: 'No results',
  noResultsDesc: 'Try a different search.',
  emptyCustomers: 'No customers yet',
  emptyCustomersDesc: 'Add your first customer to track sales and payments.',
  emptySuppliers: 'No suppliers yet',
  emptySuppliersDesc: 'Add suppliers to track purchases and payments.',
  addCustomer: 'Add customer',
  editCustomer: 'Edit customer',
  deleteCustomer: 'Delete customer',
  addSupplier: 'Add supplier',
  editSupplier: 'Edit supplier',
  deleteSupplier: 'Delete supplier',
  deleteConfirm: 'Delete {{name}}? This cannot be undone.',
  since: 'Since {{date}}',
  quickAdd: 'Quick add customer',
  quickCreate: 'Add "{{name}}" as new customer',
  addNew: 'Add new customer',
  notifications: {
    added: 'Customer added',
    updated: 'Customer updated',
    deleted: 'Customer deleted',
  },
})
en.pos = Object.assign({}, en.pos || {}, {
  customerPlaceholder: 'Search or type customer name\u2026',
})

// Amharic contacts keys
am.contacts = Object.assign({}, am.contacts || {}, {
  title: '\u12a0\u12f5\u122b\u123e\u1278',
  subtitle: '\u12e8\u12f5\u1295\u1260\u129e\u127d\u12ce\u1295 \u12a5\u1293 \u12a0\u1240\u122b\u1262\u12ce\u1270\u1295 \u1260\u12a0\u1295\u12f5 \u1240\u1295 \u12ad\u1348\u1270\u12f1',
  search: '\u12f0\u1295\u1260\u129e\u127d \u12ed\u1348\u1209\u2026',
  searchSuppliers: '\u12a0\u1240\u122b\u1262\u12ce\u1270 \u12ed\u1348\u1209\u2026',
  noResults: '\u121d\u1295\u121d \u12cd\u1324\u1275 \u12a0\u120d\u1270\u1308\u1298\u121d',
  noResultsDesc: '\u121d\u12cd \u132d\u131f\u1275 \u1295\u1337\u134d',
  emptyCustomers: '\u12f0\u1295\u1260\u129e\u127d \u12a0\u120d\u1270\u1328\u1218\u1229\u121d',
  emptyCustomersDesc: '\u1218\u1300\u1218\u122a\u12eb \u12f0\u1295\u1260\u129b\u12ce\u1295 \u1208\u1218\u12ab\u1270\u120d \u12a5\u1293 \u1208\u12ad\u134d\u12eb \u1245\u1301\u121d',
  emptySuppliers: '\u12a0\u1240\u122b\u1262 \u12a0\u120d\u1270\u1328\u1218\u1229\u121d',
  emptySuppliersDesc: '\u130d\u12eb\u12ce\u1295 \u12a5\u1293 \u12ad\u134d\u12eb\u12ce\u1295 \u1208\u1218\u12ab\u1270\u120d \u12a0\u1240\u122b\u1262\u12ce\u1270\u1295 \u12ed\u1328\u121d\u1229',
  addCustomer: '\u12f0\u1295\u1260\u129b \u12e8\u121d\u122d',
  editCustomer: '\u12f0\u1295\u1260\u129b \u12a0\u122d\u1275\u12d5',
  deleteCustomer: '\u12f0\u1295\u1260\u129b \u1230\u122d\u12d5',
  addSupplier: '\u12a0\u1240\u122b\u1262 \u12e8\u121d\u122d',
  editSupplier: '\u12a0\u1240\u122b\u1262 \u12a0\u122d\u1275\u12d5',
  deleteSupplier: '\u12a0\u1240\u122b\u1262 \u1230\u122d\u12d5',
  deleteConfirm: '{{name}}\u1295 \u12ed\u1230\u122d\u12d9? \u12ed\u1205 \u1270\u130d\u1263\u122d \u120d\u12e8\u1240\u1208\u1265',
  since: '\u1232 {{date}} \u12f2\u1300\u1218\u122c',
  quickAdd: '\u1366\u1265\u12f6 \u12f0\u1295\u1260\u129b \u12e8\u121d\u122d',
  quickCreate: '"{{name}}"\u1295 \u12a5\u12b0\u12f0\u1295\u1260\u129b \u12e8\u121d\u122d',
  addNew: '\u12a0\u12f2\u1235 \u12f0\u1295\u1260\u129b \u12e8\u121d\u122d',
  notifications: {
    added: '\u12f0\u1295\u1260\u129b \u1273\u12ad\u1209\u12cb\u120d',
    updated: '\u12f0\u1295\u1260\u129b \u1270\u1235\u1270\u12ab\u12ad\u1209\u12cb\u120d',
    deleted: '\u12f0\u1295\u1260\u129b \u1270\u1230\u122d\u12e3\u120d',
  },
})
am.pos = Object.assign({}, am.pos || {}, {
  customerPlaceholder: '\u12f0\u1295\u1260\u129b \u1235\u121d \u12ed\u1348\u1209 \u12af\u12f0 \u12ed\u132b\u12f1\u2026',
})

fs.writeFileSync(enPath, JSON.stringify(en, null, 2) + '\n')
fs.writeFileSync(amPath, JSON.stringify(am, null, 2) + '\n')
console.log('contacts i18n keys added')
