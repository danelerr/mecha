const { getDefaultConfig } = require('expo/metro-config')
const path = require('path')

const config = getDefaultConfig(__dirname)
// A cache per project: the machine-wide Metro cache can serve stale transforms from other projects.
config.cacheStores = ({ FileStore }) => [new FileStore({ root: path.join(__dirname, 'node_modules', '.cache', 'metro') })]

module.exports = config
