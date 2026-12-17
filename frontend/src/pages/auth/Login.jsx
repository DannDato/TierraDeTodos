import MinecraftBackground from "../../components/home/MinecraftBackground";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import api from "../../api/axios";
import { useEffect, useState } from "react";

import Input from "../../elements/Input";
import Button from "../../elements/Button";
import Banner from "../../elements/Banner";
import Footer from "../../components/home/Footer";
import LoadingOverlay from "../../components/shared/LoadingOverlay";
import SocialsAuth from "../../components/auth/SocialsAuth";
import { setPendingVerifyAccessUser, setVerifyAccessResendAvailableAt } from "../../utils/verifyAccessStorage";

import { ArrowLeft, Pencil } from "lucide-react";

function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnToTickets = params.get("continue") === "tickets";
  const newsId = params.get("news");
  const returnToNews = /^[1-9][0-9]{0,9}$/.test(newsId ?? "") ? newsId : null;
  useEffect(() => {
    if (localStorage.getItem("token")) return;
    if (returnToTickets) sessionStorage.setItem("tdtReturnToTickets", "1");
    if (returnToNews) sessionStorage.setItem("tdtReturnToNews", returnToNews);
  }, [returnToTickets, returnToNews]);
  const token = localStorage.getItem("token");

  const [loading, setLoading] = useState(false);
  const [usuario, setUsuario] = useState("");
  const [password, setPassword] = useState("");
  const [usuarioError, setUsuarioError] = useState(false);
  const [passwordError, setPasswordError] = useState(false);

  if (token) {return <Navigate to={returnToNews ? `/news?open=${returnToNews}` : returnToTickets ? "/tickets" : "/start"} replace />;}


  // Login tradicional
  const handleLogin = async (event) => {
    event.preventDefault();
    
    if (!usuario) {return setUsuarioError("El usuario es obligatorio");}
    if (!password) {return setPasswordError("La contraseña es obligatoria");}

    setUsuarioError(false);
    setPasswordError(false);
    setLoading(true);

    try {
      const { data } = await api.post("/auth/login", {usuario,password});

      if (data.type === "new_device") {
        setPendingVerifyAccessUser(usuario);
        setVerifyAccessResendAvailableAt(Date.now() + 60_000);
        return navigate("/verifyAccess");
      }

      if (data.token) {
        localStorage.setItem("token", data.token);
        localStorage.setItem("username",data.user.username);
        localStorage.setItem("role",data.user.role);
        navigate("/start");
      }

    } catch (error) {
      const message =
        error.response?.data?.message ||
        "Error al conectar con el servidor";
      setUsuarioError(message);
      setPasswordError(message);

    } finally {
      setLoading(false);
    }
  };


  return (
    <>
      <MinecraftBackground />
      <Banner className="h-[800px]">
        <LoadingOverlay isVisible={loading} />
        <div className="grid grid-cols-2 max-w-4xl mx-auto shadow-2xl overflow-hidden rounded-3xl"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}
        >
          {/* LADO IZQUIERDO: FORMULARIO */}
          <div className="col p-10 bg-[var(--white-color)]" data-aos="fade-left">
            <div className="mb-8">
              <h1 className="text-3xl font-bold text-[var(--black-color)]">Iniciar sesión</h1>
              <div className="h-1 w-12 bg-[var(--secondary-color)] rounded-full mt-2" />
            </div>

            <form className="flex flex-col gap-4" onSubmit={handleLogin}>
              <Input
                label="Usuario o correo electrónico"
                context="light"
                name="usuario"
                id="usuario"
                value={usuario}
                onChange={(e) => setUsuario(e.target.value)}
                placeholder="ej: detonador700xD"
                type="text"
                error={usuarioError}
              />

              <Input
                label="Contraseña"
                context="light"
                name="password"
                id="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder=""
                type="password"
                error={passwordError}
              />

              <div className="flex justify-end">
                <a href="/password-recovery"
                   className="text-xs font-semibold text-[var(--ins-text-dark)] hover:text-[var(--secondary-color)] transition-colors">
                  ¿Olvidaste tu contraseña?
                </a>
              </div>

              <Button variant="primary" className="w-full py-4" type="submit">
                Iniciar sesión
              </Button>

              <div className="relative my-4">
                <div className="absolute inset-0 flex items-center"><span className="w-full h-px bg-black/10"></span></div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-[var(--white-color)] px-2 text-[var(--ins-text-dark)] font-bold">O continúa con</span>
                </div>
              </div>

              <SocialsAuth
                onAuthError={(message) => setUsuarioError(typeof message === "string" ? message : "Error al autenticar")}
                onDiscord={() => console.log("Discord login")}
                onMicrosoft={() => console.log("Microsoft login")}
              />
            </form>
          </div>

          {/* LADO DERECHO: BIENVENIDA */}
          <div className="col bg-[var(--black-color)] flex-col items-center justify-center p-10 text-[var(--white-color)]  hidden md:flex" data-aos="fade-right">
            <a href="/" className="hover:scale-105 transition-transform duration-300">
              <img src="/img/tdtLine.png" alt="Tierra de Todos Logo" className="mb-6 w-48" />
            </a>

            <p className="text-sm font-light mb-10 text-center leading-relaxed opacity-90">
              Si no tienes una cuenta, puedes crear una fácilmente. Únete a nuestra comunidad y comienza tu aventura en <span className="text-[var(--secondary-color)] font-bold">Tierra de Todos 3</span> hoy mismo.
            </p>

            <div className="grid w-full gap-3 grid-cols-1 md:grid-cols-2">
              <Button variant="ghost" href="/" className="flex items-center justify-center gap-2 border-none hover:bg-white/10">
                <ArrowLeft size={16} /> Volver al inicio
              </Button>
              <Button variant="ghost" href="/register">
                <Pencil size={16} /> Crear cuenta
              </Button>
            </div>
          </div>
        </div>
      </Banner>
      <Footer />
    </>
  );
}

export default Login;