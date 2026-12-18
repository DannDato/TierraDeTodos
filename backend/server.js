// iniciando proyecto TDT 3
import express from 'express'
import cors from 'cors'
// importando rutas del proyecto
import routes from './routes/index.js'
import { initializeDatabase } from './config/databaseBootstrap.js'
import { logAction } from "./helpers/logger.js";
import injectLogAction from "./middlewares/injectLogAction.js";
import secureDelay from "./middlewares/secureDelay.js";
import { reconcileRecentNotifications } from './helpers/reconcileNotifications.js';

import { attachLauncherSessions } from './helpers/launcherSessions.js';

// Crear la app
const app = express()

app.set('trust proxy',1);

// res.locals hace que la variable esté disponible en TODAS las vistas automáticamente
app.use((req, res, next) => {
    res.locals.folder = process.env.FOLDER || ''; // por si folder hace de las suyas como en ammfen
    next();
});

// conexion a la bd
let dbConnection = false;
let dbMessage='';
const dbInit = await initializeDatabase();
dbConnection = dbInit.dbConnection;
dbMessage = dbInit.dbMessage;

// carpeta publica
app.use( express.static('public'))

// CORS
app.use(cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    allowedHeaders: ["Content-Type", "Authorization"],
}));

// mis injections
app.use(injectLogAction);
app.use(secureDelay);

// Habilitar lectura de datos de formulario
app.use(express.urlencoded({extended: true}))
app.use(express.json());

// Routing
app.use(process.env.FOLDER || '', routes)

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = Number(error.status || error.statusCode);
    const code = Number.isInteger(status) && status >= 400 && status < 500 ? status : 500;
    if (code === 500) console.error('API ERROR:', error.name);
    return res.status(code).json({ message: code === 500 ? 'Error interno del servidor' : 'Solicitud inválida' });
});

// Definir como se ha iniciado el proeycto

const port = process.env.PORT || 3000;

const server = app.listen(port, ()=> {
    console.clear();
    console.log("\n\n____________________________________________________________________\n");
    let type= !dbConnection ? 'error' : 'info';
    logAction({accion: dbMessage,apartado: 'Server',query: 'N/A',tabla: 'N/A',condicion: 'N/A',valor: 'N/A',type: type});
    logAction({accion: `Servidor iniciado en ${process.env.NODE_ENV}`,apartado: 'Server',query: 'N/A',tabla: 'N/A',condicion: 'N/A',valor: 'N/A',type: type});
    logAction({accion: `El servidor esta funcionando en ${process.env.BACKEND_URL}:${port}/`,apartado: 'Server',query: 'N/A',tabla: 'N/A',condicion: 'N/A',valor: 'N/A',type: type});
});

attachLauncherSessions(server, (process.env.FOLDER || '').replace(/\/$/, '') + '/launcher/session-events');

setInterval(() => {
    reconcileRecentNotifications().catch((error) => {
        console.error('NOTIFICATIONS RECONCILIATION ERROR:', error.message);
    });
}, 15 * 60 * 1000);
