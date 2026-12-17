import axios from 'axios';

const isDev = import.meta.env.DEV;

// En desarrollo usamos proxy local (/api) para evitar preflight CORS (OPTIONS + request real).
// En producción conservamos la URL explícita configurada por entorno.
//const API_URL = isDev
//  ? '/api'
//  : `${import.meta.env.VITE_API_BASE}:${import.meta.env.VITE_API_PORT}`;
const API_URL='/api';

// Creamos una instancia de axios con la ruta base y el timeout global
const api = axios.create({
  baseURL: API_URL,
  timeout: 30000, // Si el servidor no responde en este tiempo la petición se cancela.
  headers: {
    'Content-Type': 'application/json',
  }
});

// Interceptor para agregar el JWT a las solicitudes
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Interceptor de respuesta para manejar errores globales (como el Timeout y Auth)
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // en caso de que se tarde el backend en responder
    if (error.code === 'ECONNABORTED' && error.message.includes('timeout')) {
      error.message = "El servidor está tardando demasiado en responder. Revisa tu conexión.";
    }
    // si ya no esta loggeado lo redirecciona
    const currentToken = localStorage.getItem("token");
    const sentAuth = error.config?.headers?.get?.("Authorization");
    if (error.response?.status === 401 && currentToken && sentAuth === `Bearer ${currentToken}`) {
      // Limpiamos el token para que el frontend no intente usarlo más
      localStorage.removeItem("token");
      localStorage.removeItem("user"); 
      // redirigir al login
      if (!['/login', '/launcher/tickets'].includes(window.location.pathname)) {
        window.location.href = '/login';
      }
    } else if (error.response?.status === 403){
      // window.location.href = '/start';
    }
    return Promise.reject(error);
  }
);

export default api;
