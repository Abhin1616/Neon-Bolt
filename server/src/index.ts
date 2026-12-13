// Local development only. On Vercel the function in /api/index.js serves src/app.ts.
import 'dotenv/config'
import app from './app'

const port = Number(process.env.PORT) || 5000
app.listen(port, () => console.log(`API on http://localhost:${port}`))
