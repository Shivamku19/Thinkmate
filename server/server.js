import express from 'express'
import 'dotenv/config'
import cors from 'cors'
import connectDB from './configs/db.js'
import userRouter from './routes/userRoutes.js'
import chatRouter from './routes/chatRoutes.js'
import messageRouter from './routes/messageRoutes.js'
import creditRouter from './routes/creditRoutes.js'
import { stripeWebhooks } from './controllers/webhooks.js'
import { compressionMiddleware } from './middleware/compression.js'

const app = express()
app.disable('x-powered-by')

await connectDB()
 
//stripe webhooks
app.post('/api/stripe',express.raw({type:'application/json'}),stripeWebhooks)


//Middleware
app.use(cors())
app.use(compressionMiddleware)
app.use(express.json({ limit: '1mb' }))

//Routes
app.get('/',(req,res)=>res.send('server is live hurrey !'))
app.use('/api/user',userRouter)
app.use('/api/chat',chatRouter)
app.use('/api/message',messageRouter)
app.use('/api/credit',creditRouter)

const PORT=process.env.PORT || 3000

const server = app.listen(PORT,()=>{
  console.log(`server is running on port ${PORT}`)
})

// Keep HTTP connections warm across reverse proxies / load balancers to reduce TLS & TCP handshake latency
server.keepAliveTimeout = 65000
server.headersTimeout = 66000