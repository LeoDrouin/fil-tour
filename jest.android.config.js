/** The same tests, run as Android (npm test runs them as iPhone). */
const base = require('./package.json').jest;

module.exports = { ...base, preset: 'jest-expo/android' };
