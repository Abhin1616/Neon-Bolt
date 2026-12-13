// Vercel runs this as the serverless function behind every /api/* request (see vercel.json).
// The real server is TypeScript in server/src; `npm run build --prefix server` compiles it to server/dist.
module.exports = require('../server/dist/app').default
