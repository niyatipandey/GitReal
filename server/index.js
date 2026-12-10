const dns = require('node:dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config();

const express = require('express');
const session = require('express-session');
const connectMongo = require('connect-mongo');
const MongoStore = connectMongo.MongoStore || connectMongo.default || connectMongo;
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
// Fail at startup, not on the first request, if configuration is missing.
const REQUIRED_ENV = [
    'SESSION_SECRET',
    'GITHUB_CLIENT_ID',
    'GITHUB_CLIENT_SECRET',
    'OPEN_ROUTER_KEY',
    'OPENROUTER_MODEL',
    'MONGODB_URI'
];

const missing = REQUIRED_ENV.filter(name => !process.env[name]);

if (missing.length > 0) {
    console.error(`Missing environment variables: ${missing.join(', ')}`);
    process.exit(1);
}

const resumeRoute = require('./routes/resume');
const authRoutes = require('./routes/auth');

const app = express();

// Render runs behind a proxy; trust it for secure cookies and real client IPs.
app.set('trust proxy', 1);

const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);

app.use(cors({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        return callback(new Error('Not allowed by CORS'));
    },
    credentials: true
}));

app.use(express.json());

const isProduction = process.env.NODE_ENV === 'production';
const ONE_DAY = 24 * 60 * 60 * 1000;

app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
        mongoUrl: process.env.MONGODB_URI,
        ttl: ONE_DAY / 1000
    }),
    cookie: {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? 'none' : 'lax',
        maxAge: ONE_DAY
    }
}));

// Each upload costs an AI call, so limit them per client.
app.use('/resume/upload', rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many uploads. Please try again later.' }
}));

app.use('/auth', authRoutes);
app.use('/resume', resumeRoute);

app.get('/', (req, res) => {
    res.json({ message: 'GitReal API running' });
});

app.use((err, req, res, next) => {
    if (err.message === 'Not allowed by CORS') {
        return res.status(403).json({ error: 'Origin not allowed' });
    }

    console.error('Unhandled error:', err.message);
    res.status(500).json({ error: 'Something went wrong' });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});