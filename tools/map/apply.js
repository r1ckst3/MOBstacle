const apply = require('./apply.cts'); // Implementierung: apply.cts
module.exports = apply;
// `node tools/map/apply.js` (Serverstart): in apply.cts waere require.main nie das Modul.
if(require.main === module) { apply.run(); }
