import NewsListCard from "../../components/user/NewsListCard";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  Play,
  Download,
  Server,
  AlertTriangle,
  Info,
  CheckCircle2,
  Clock,
  Trophy,
  Coins,
  Swords,
  Users,
  CircleDashed,
  Newspaper,
  Zap,
  LogOut,
  Code
} from "lucide-react";
import * as Icons from "lucide-react";
import Button from "../../elements/Button";
import api from "../../api/axios";
import tdtNewsImage from "../../img/tdtnews.png";
import LoadingOverlay from "../../components/shared/LoadingOverlay";
import AlertModal from "../../elements/AlertModal";
import { useNavigate } from "react-router-dom";
import Runas from "../../img/runas.png";

// ==========================================
// MOCK DATA: Alertas Globales
// ==========================================
const mockAlerts = [
  // {
  //   id: 1,
  //   level: "danger", // 'danger' (Rojo), 'warning' (Amarillo), 'success' (Verde), 'info' (Azul)
  //   message: "Los servidores de autenticación están experimentando problemas. Podrías tardar en entrar.",
  // },
  // {
  //   id: 2,
  //   level: "warning",
  //   message: "Mantenimiento programado para hoy a las 10:00 PM EST. El servidor estará inactivo por 30 minutos.",
  // },
  // {
  //   id: 3,
  //   level: "success",
  //   message: "¡El evento de Doble XP y Drops ya está activo en todos los mundos!",
  // }
];

const downloadAnimationMs = 1100;

function DownloadAnimation() {
  const [percent, setPercent] = useState(0);

  useEffect(() => {
    const startedAt = performance.now();
    let frame;
    function advance(now) {
      const next = Math.min(100, Math.floor((now - startedAt) / downloadAnimationMs * 100));
      setPercent(next);
      if (next < 100) frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="w-full rounded-3xl bg-white px-4 py-3 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2 text-xs font-bold">
        <span className="flex items-center gap-2 text-[var(--secondary-color)]" role="status">
          <Download size={16} className="motion-safe:animate-bounce" aria-hidden="true" />
          Preparando descarga…
        </span>
        <span className="tabular-nums text-gray-500" aria-hidden="true">{percent}%</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-gray-200" aria-hidden="true">
        <div className="h-full rounded-full bg-[var(--secondary-color)]" style={{ width: percent + "%" }} />
      </div>
    </div>
  );
}

function Start() {
  const navigate = useNavigate();
  const currentUsername = localStorage.getItem("username") || "Jugador";
  const iframeContainerRef = useRef(null);
  const [showAlert, setShowAlert] = useState(false);
  const [logoutMode, setLogoutMode] = useState("current");

  // Base local para evolucionar a progreso real desde API sin rehacer la UI.
  const [playerSummary] = useState({
    username: currentUsername,
    progress: {
      badges: null,
      playtime: null,
      coins: null,
      kd: null,
    },
  });

  const [news, setNews] = useState([]);
  const [newsTypeColors, setNewsTypeColors] = useState({});
  const [pendingNewsLike, setPendingNewsLike] = useState(null);
  const [newsLikeError, setNewsLikeError] = useState("");
  const [socialLinks, setSocialLinks] = useState({ discord: "" });
  const [loadingNews, setLoadingNews] = useState(true);
  const [progressSummary, setProgressSummary] = useState({
    achievedAchievements: 0,
    emblemsAchieved: 0,
    achievementCompletion: 0,
  });
  const [alerts] = useState(mockAlerts); // Estado para las alertas

  useEffect(() => {
    const loadStartData = async () => {
      try {
        setLoadingNews(true);
        const [newsResponse, progressResponse, publicData] = await Promise.allSettled([
          api.get("/user/news"),
          api.get("/user/progress/stats"),
          api.get("/system/public-information?keys=links.social"),
        ]);

        const newsData = newsResponse.status === "fulfilled" ? newsResponse.value?.data : null;
        const payload = Array.isArray(newsData) ? newsData : newsData?.news;
        setNews(Array.isArray(payload) ? payload : []);
        setNewsTypeColors(Object.fromEntries((newsData?.types || []).map(type => [String(type.key || type.name).toUpperCase(), type.color])));

        if (progressResponse.status === "fulfilled") {
          const summary = progressResponse.value?.data?.summary || {};
          setProgressSummary({
            achievedAchievements: Number(summary.achievedAchievements) || 0,
            emblemsAchieved: Number(summary.emblemsAchieved) || 0,
            achievementCompletion: Number(summary.achievementCompletion) || 0,
          });
        } else {
          setProgressSummary({ achievedAchievements: 0, emblemsAchieved: 0, achievementCompletion: 0 });
        }

        if (publicData.status === "fulfilled") {
          const rawPublicLinks = publicData.value?.data?.config?.["links.social"];
          let publicLinks = rawPublicLinks;
          if (typeof publicLinks === "string") {
            try { publicLinks = JSON.parse(publicLinks); } catch { publicLinks = null; }
          }
          if (publicLinks && typeof publicLinks === "object") setSocialLinks(publicLinks);
        }
      } catch (error) {
        console.error("Start news load error:", error);
        setNews([]);
        setProgressSummary({ achievedAchievements: 0, emblemsAchieved: 0, achievementCompletion: 0 });
      } finally {
        setLoadingNews(false);
      }
    };

    loadStartData();
  }, []);

  const normalizedNews = news
    .map((item, index) => {
      const rawDate = item?.fecha || item?.date || item?.createdAt;
      const safeDate = rawDate ? new Date(rawDate) : null;
      const dateLabel = safeDate && !Number.isNaN(safeDate.getTime())
        ? safeDate.toLocaleDateString("es-MX", { year: "numeric", month: "long", day: "numeric" })
        : "Sin fecha";

      return {
        id: item?.id || `news-${index}`,
        type: String(item?.type || "NOTICIA").toUpperCase(),
        title: item?.title || "Sin titulo",
        date: dateLabel,
        excerpt: item?.description || item?.excerpt || "",
        likesCount: Number(item?.likesCount || 0),
        likedByCurrentUser: Boolean(item?.likedByCurrentUser),
        image: item?.image || item?.cover || tdtNewsImage,
        fechaRaw: item?.fecha || item?.createdAt || null,
      };
    })
    .sort((a, b) => {
      const timeA = new Date(a.fechaRaw || 0).getTime();
      const timeB = new Date(b.fechaRaw || 0).getTime();
      if (timeA !== timeB) return timeB - timeA;
      return Number(b.id || 0) - Number(a.id || 0);
    });

  const featuredNews = normalizedNews[0] || null;
  const secondNews = normalizedNews[1] || null;

const initialChatMessages = [
  { id: 1, channel: "In Game", username: "Steve", usernameClass: "text-cyan-400", message: "alguien vio mi diamante?" },
  { id: 2, channel: "In Game", username: "Alex", usernameClass: "text-green-400", message: "nop pero encontré una mina enorme" },
  { id: 3, channel: "on Web", username: "LunaPvP", usernameClass: "text-pink-400", message: "cuidado hay creepers cerca del spawn" },
  { id: 4, channel: "on Web", username: "VillagerPro", usernameClass: "text-orange-400", message: "vendo netherite x64" },
  { id: 5, channel: "In Game", username: "NotchFan", usernameClass: "text-blue-400", message: "el server anda demasiado épico hoy" },
  { id: 6, channel: "on Web", username: "ShadowKill", usernameClass: "text-red-400", message: "entren al portal YA" },
  { id: 7, channel: "In Game", username: "EndQueen", usernameClass: "text-purple-400", message: "GG al dragón" },
];
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [isChatCollapsed, setIsChatCollapsed] = useState(false);
  const [chatMessages, setChatMessages] = useState(initialChatMessages);
  const [chatInput, setChatInput] = useState("");
  const chatListRef = useRef(null);

  const handlePlayClick = async () => {
    if (isDownloading) return;
    const startedAt = performance.now();
    setIsDownloading(true);
    setDownloadError("");
    try {
      const { data } = await api.get("/launcher/releases/latest");
      if (!data?.release?.url) {
        setDownloadError("El instalador de TDT todavía no está disponible.");
        return;
      }
      window.location.assign(data.release.url);
    } catch {
      setDownloadError("No se pudo iniciar la descarga. Intenta de nuevo.");
    } finally {
      const remaining = downloadAnimationMs + 150 - (performance.now() - startedAt);
      if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
      setIsDownloading(false);
    }
  };

  const getBadgeColor = (type) => {
    switch (type) {
      case "EVENTO": return "bg-purple-500";
      case "PARCHE": return "bg-blue-500";
      default: return "bg-amber-500";
    }
  };

  // Función para determinar el estilo y color de cada alerta
  const getAlertStyle = (level) => {
    switch (level) {
      case 'danger':
        return { wrapper: 'bg-red-500/15 text-red-800', icon: <AlertTriangle size={20} className="text-red-600" /> };
      case 'warning':
        return { wrapper: 'bg-amber-500/15 text-amber-800', icon: <AlertTriangle size={20} className="text-amber-600" /> };
      case 'success':
        return { wrapper: 'bg-emerald-500/15 text-emerald-800', icon: <CheckCircle2 size={20} className="text-emerald-600" /> };
      default:
        return { wrapper: 'bg-blue-500/15 text-blue-800', icon: <Info size={20} className="text-blue-600" /> };
    }
  };

  async function handleSecondNewsLike(_event, article) {
    if (pendingNewsLike !== null) return;
    setPendingNewsLike(article.id);
    setNewsLikeError("");
    try {
      const { data } = await api.post(`/user/news/${article.id}/likes`, {});
      setNews(previous => previous.map(item => item.id === article.id
        ? { ...item, likesCount: data.likesCount, likedByCurrentUser: Boolean(data.liked) }
        : item));
    } catch (error) {
      setNewsLikeError(error.response?.data?.message || "No se pudo actualizar el like.");
    } finally {
      setPendingNewsLike(null);
    }
  }

  const goToNewsDetail = (id) => {
    navigate(`/news?open=${encodeURIComponent(String(id))}`);
  };

  const handleSendChatMessage = (event) => {
    event.preventDefault();
    const message = chatInput.trim();
    if (!message) return;

    const newMessage = {
      id: Date.now(),
      channel: "on Web",
      username: currentUsername,
      usernameClass: "text-[var(--secondary-color)]",
      message,
    };

    setChatMessages((prev) => [...prev, newMessage]);
    setChatInput("");
  };

  const handleLogout = async () => {
    try {
      await api.post("/auth/logout", {
        allDevices: logoutMode === "all",
      });
    } catch (err) {
      console.error("Logout error:", err);
    } finally {
      localStorage.removeItem("token");
      window.location.href = "/login";
    }
  };

  const showAlertLogout = useCallback((mode = "current") => {
    setLogoutMode(mode);
    setShowAlert(true);
  }, []);

  useEffect(() => {
    if (!chatListRef.current) return;
    chatListRef.current.scrollTop = chatListRef.current.scrollHeight;
  }, [chatMessages]);

  return (
    <div className="min-h-screen h-screen py-15 flex items-start justify-center pb-2 text-[var(--white-color)] z-[1] px-3 lg:px-0">
      <link
        href="https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap"
        rel="stylesheet"
      />
      <LoadingOverlay isVisible={loadingNews} message="Cargando noticias" />
      <AlertModal
        isOpen={showAlert}
        type="warning"
        title="Un momento..."
        message={logoutMode === "all" ? "Estas a punto de cerrar sesión en todos los dispositivos." : "Estas a punto de cerrar sesión."}
        onClose={() => setShowAlert(false)}
        onConfirm={handleLogout}
      />
      <div className="flex-row w-full  px-0 mx-0 min-h-screen h-screen">

        {/* ENCABEZADO */}
        <div className="flex flex-col md:flex-row md:items-end justify-between my-3 gap-4 px-2">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--white-color)] uppercase tracking-widest mb-2">
              <span>Tierra de Todos</span>
              <span>/</span>
              <span className="text-[var(--secondary-color)]">Inicio</span>
            </div>
            <h1 className="text-2xl md:text-4xl font-extrabold text-[var(--ins-text-white)] tracking-tight">
              Bienvenidx {playerSummary.username}
            </h1>
          </div>
        </div>

        {/* ========================================================= */}
        {/* SISTEMA DE ALERTAS GLOBALES */}
        {/* ========================================================= */}
        {alerts.length > 0 && (
          <div className="flex flex-col gap-3 mb-6 w-full">
            {alerts.map((alert) => {
              const style = getAlertStyle(alert.level);
              return (
                <div key={alert.id} className={`flex items-center gap-4 p-4 rounded-3xl ${style.wrapper} transition-all`}>
                  <div className="flex-shrink-0">
                    {style.icon}
                  </div>
                  <p className="text-sm font-bold m-0 leading-tight">
                    {alert.message}
                  </p>
                </div>
              );
            })}
          </div>
        )}
        {/* ========================================================= */}
        {/* ESTADISTICAS DEL JUGADOR */}
        {/* ========================================================= */}
        <div
          className="cursor-pointer  p-0 flex flex-col relative overflow-hidden py-3 "
          onClick={() => navigate('/progress')}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              navigate('/progress');
            }
          }}
          role="button"
          tabIndex={0}
          title="Abrir pagina de progreso"
        >

          <div className="grid grid-cols-3 gap-1 relative z-10 ">
            <div className="bg-black/10 p-3 rounded-3xl flex flex-col items-start gap-2 relative overflow-hidden group border border-white/5 ">
              <div
                className="absolute inset-0 opacity-10 group-hover:opacity-5 hover:blur-[1px] transition-opacity duration-500 "
                style={{
                  backgroundImage: `url(${Runas})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  WebkitMaskImage: 'linear-gradient(to left, black, transparent)',
                  maskImage: 'linear-gradient(to left, black, transparent)',
                  zIndex: 0
                }}
              ></div>

              <div className="relative z-10 w-full">
                <p className="text-[10px] font-bold uppercase text-white/50 tracking-wider">Emblemas obtenidos</p>

                <div className="mt-2 flex items-center gap-3">
                  <div className="p-2 bg-purple-500/20 rounded-xl text-yellow-500 ">
                    <Trophy size={18} />
                  </div>
                  <span className="text-sm font-bold text-white">{progressSummary.emblemsAchieved}</span>
                </div>
              </div>
            </div>

            <div className="bg-black/10 p-3 rounded-3xl flex flex-col items-start gap-2 relative overflow-hidden group border border-white/5">
              <div
                className="absolute inset-0 opacity-10 group-hover:opacity-5 hover:blur-[1px] transition-opacity duration-500 "
                style={{
                  backgroundImage: `url(${Runas})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  WebkitMaskImage: 'linear-gradient(to left, black, transparent)',
                  maskImage: 'linear-gradient(to left, black, transparent)',
                  zIndex: 0
                }}
              ></div>
              <div className="relative z-10 w-full">
                <p className="text-[10px] font-bold uppercase text-white/50 tracking-wider">Logros obtenidos</p>

                <div className="mt-2 flex items-center gap-3">
                  <div className="p-2 bg-blue-500/10 rounded-xl text-blue-600">
                    <Clock size={18} />
                  </div>
                  <span className="text-sm font-bold text-white">{progressSummary.achievedAchievements}</span>
                </div>
              </div>
            </div>

            <div className="bg-black/10 p-3 rounded-3xl flex flex-col items-start gap-2 relative overflow-hidden group border border-white/5">
              <div
                className="absolute inset-0 opacity-10 group-hover:opacity-5 transition-opacity duration-500 "
                style={{
                  backgroundImage: `url(${Runas})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  WebkitMaskImage: 'linear-gradient(to left, black, transparent)',
                  maskImage: 'linear-gradient(to left, black, transparent)',
                  zIndex: 0
                }}
              ></div>

              <div className="relative z-10 w-full">
                <p className="text-[10px] font-bold uppercase text-white/50 tracking-wider">Progreso de logros</p>

                <div className="mt-2 flex items-center gap-3">
                  <div className="p-2 bg-emerald-500/10 rounded-xl text-emerald-600">
                    <Coins size={18} />
                  </div>
                  <span className="text-sm font-bold text-white">{progressSummary.achievementCompletion}%</span>
                </div>
              </div>
            </div>

          </div>

        </div>
        {/* CONTENIDO PRINCIPAL*/}
        <div className="grid grid-cols-1 md:grid-cols-3 pt-4">
          <div className="min-w-0 md:col-span-2 flex flex-col gap-3 p-4 sm:p-6 box-main">
            <h2 className="text-xl font-bold mb-1 flex items-center gap-2 text-[var(--ins-text-white)]">
              <Newspaper size={24} style={{ color: "var(--secondary-color)" }}/>
              Ultima noticia destacada
            </h2>
            <div className={`grid min-w-0 grid-cols-1 items-stretch gap-3 lg:flex-1 ${secondNews ? "lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]" : ""}`}>
              {featuredNews && (
                <div
                  className="relative h-52 lg:h-auto lg:min-h-60 w-full rounded-3xl overflow-hidden cursor-pointer box-main group focus:outline-none focus:ring-2 focus:ring-[var(--secondary-color)]/60"
                  onClick={() => goToNewsDetail(featuredNews.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      goToNewsDetail(featuredNews.id);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                >
                  <img
                    src={featuredNews.image}
                    alt={featuredNews.title}
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />

                  <div className="absolute bottom-0 left-0 p-5 w-full">
                    <span className={`inline-block px-3 py-1 text-[10px] font-black uppercase tracking-wider text-white rounded-3xl mb-3 ${getBadgeColor(featuredNews.type)}`}>
                      {featuredNews.type}
                    </span>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-white mb-1 drop-shadow-lg leading-tight line-clamp-2">
                      {featuredNews.title}
                    </h2>
                    <p className="text-gray-200 text-sm max-w-xl drop-shadow-md line-clamp-2">
                      {featuredNews.excerpt}
                    </p>
                  </div>
                </div>
              )}
              {secondNews && (
                <NewsListCard
                  article={{ ...secondNews, description: secondNews.excerpt, dateLabel: secondNews.date }}
                  badgeColor={newsTypeColors[secondNews.type] || "#f59e0b"}
                  liked={secondNews.likedByCurrentUser}
                  pending={pendingNewsLike === secondNews.id}
                  onOpen={article => goToNewsDetail(article.id)}
                  onLike={handleSecondNewsLike}
                />
              )}
              {!featuredNews && (
                <div className="h-52 lg:h-auto lg:min-h-60 w-full rounded-3xl border border-white/10 bg-black/15 flex items-center justify-center text-sm text-[var(--ins-text-gray)]">
                  No hay noticias destacadas por ahora.
                </div>
              )}
            </div>
            {newsLikeError && <p role="alert" className="text-sm text-[var(--cancel-color)]">{newsLikeError}</p>}
          </div>

          <div className="min-w-0 md:col-span-1 flex flex-col gap-6 mt-4 md:mt-0 md:ml-4">
            <div className="box-main cursor-pointer p-6 md:min-h-[30rem] flex flex-col items-center relative overflow-hidden gap-5">
              <div className="w-full relative z-10 hidden md:block">
                <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-[var(--ins-text-white)] justify-center">
                  <Play size={24} style={{ color: "var(--secondary-color)" }}/>
                  ¿Aun no lo instalas?
                </h2>
              </div>

              <div className="w-full relative z-10 hidden md:block">
                {isDownloading ? (
                  <DownloadAnimation />
                ) : (
                  <Button variant="primary" size="lg" fullWidth onClick={handlePlayClick}>
                    <Download size={22} aria-hidden="true" /> Descargar TDT
                  </Button>
                )}
                {downloadError && <p role="alert" className="mt-2 text-center text-sm text-[var(--ins-text-gray)]">{downloadError}</p>}
              </div>

              {socialLinks.discord && <Button
                variant="discord"
                size="lg"
                target={"_blank"}
                fullWidth
                className="flex"
                href={socialLinks.discord || undefined}
              >
                Únete a Discord
              </Button>}

              <div className="mt-0  flex items-center justify-center gap-2 text-xs font-bold text-[var(--white-color)] ">
                {/* <Server size={14} /> Servidor en línea • 124 Jugadores */}
              </div>
              <div className="">
                <div className="w-full relative z-10">
                  <h2 className="text-xl font-bold  flex items-center gap-2 text-[var(--ins-text-white)] justify-center">
                    <Zap size={24} style={{ color: "var(--secondary-color)" }}/>
                    Acceso rápido
                  </h2>
                </div>
                <div className="grid grid-cols-4 lg:grid-cols-4 gap-4 text-align-center mt-4 relative z-10">
                  <button
                    onClick={() => navigate('/commands')}
                    className="flex flex-col items-center justify-center gap-2 px-6 py-4 rounded-2xl bg-blue-500/20 hover:bg-blue-500/30 transition-colors shadow-md"
                    type="button"
                    >
                    <Code size={28} className="text-blue-500" />
                    {/* <span className="text-xs font-bold text-amber-500 uppercase">Tickets</span> */}
                  </button>
                  <button
                    onClick={() => navigate('/community')}
                    className="flex flex-col items-center justify-center gap-2 px-6 py-4 rounded-2xl bg-[var(--white-color)]/20 hover:bg-[var(--white-color)]/30 transition-colors shadow-md"
                    type="button"
                    >
                    <Users size={28} className="text-[var(--white-color)]" />
                    {/* <span className="text-xs font-bold text-[var(--secondary-color)] uppercase">Comunidades</span> */}
                  </button>
                  <button
                    onClick={() => navigate('/tickets')}
                    className="flex flex-col items-center justify-center gap-2 px-6 py-4 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 transition-colors shadow-md"
                    type="button"
                    >
                    <AlertTriangle size={28} className="text-amber-500" />
                    {/* <span className="text-xs font-bold text-amber-500 uppercase">Tickets</span> */}
                  </button>
                  <button
                    onClick={() => showAlertLogout("current")}
                    className="flex flex-col items-center justify-center gap-2 px-6 py-4 rounded-2xl bg-red-500/20 hover:bg-red-500/30 transition-colors shadow-md"
                    type="button"
                    >
                    <LogOut size={28} className="text-red-500" />
                    {/* <span className="text-xs font-bold text-red-500 uppercase">Cerrar sesión</span> */}
                  </button>
                </div>
              </div>
            </div>
          </div>

        </div>
        {/* ========================================================= */}
        {/* ACCESOS DIRECTOS RÁPIDOS */}
        {/* ========================================================= */}
        <div className="mt-8 mb-8 w-full box-main shadow-md relative overflow-visible md:overflow-hidden px-4 py-6 md:py-10">
          <div className="w-full ">
            <div className="w-full px-0 md:px-10">
              <div className="flex flex-col md:flex-row gap-5 md:h-160">
                <div className={`order-2 md:order-1 text-center md:h-full flex flex-col transition-all duration-300 ${isChatCollapsed ? "md:w-[64px] md:min-w-[64px]" : "md:w-[32%] md:min-w-[300px]"}`}>
                  <div className="w-full relative z-10">
                    <h2 className={`text-xl font-bold mb-4 flex items-center gap-2 text-[var(--ins-text-white)] justify-center transition-opacity duration-200 ${isChatCollapsed ? "md:opacity-0 md:pointer-events-none" : "opacity-100"}`}>
                      <Icons.MessageSquare size={24} style={{ color: "var(--secondary-color)" }} />
                      Chat del juego
                    </h2>
                  </div>
                  <div className="flex-1 min-h-0 flex items-center justify-center">
                    <div className="rounded-3xl bg-black/10 p-4 backdrop-blur-[2px] h-full w-full flex flex-col overflow-hidden relative">
                      <button
                        type="button"
                        aria-label={isChatCollapsed ? "Descolapsar chat" : "Colapsar chat"}
                        onClick={() => setIsChatCollapsed((prev) => !prev)}
                        className="hidden md:inline-flex self-end items-center justify-center p-1 rounded-lg text-[var(--white-color)]/70 hover:text-[var(--white-color)] hover:bg-white/10 transition-colors"
                      >
                        {isChatCollapsed ? <Icons.ChevronRight size={18} /> : <Icons.ChevronLeft size={18} />}
                      </button>

                      <div className={`${isChatCollapsed ? "hidden md:flex" : "hidden"} flex-1 items-center justify-center`}>
                        <div className="flex flex-col items-center gap-3 text-[var(--white-color)]/70">
                          <Icons.MessageSquare size={22} style={{ color: "var(--secondary-color)" }} />
                          <span className="[writing-mode:vertical-rl] rotate-180 text-[11px] font-bold tracking-[0.3em]">
                            CHAT
                          </span>
                        </div>
                      </div>

                      <div className={`flex h-full min-h-0 flex-col gap-3 ${isChatCollapsed ? "md:hidden" : ""}`}>
                        <div ref={chatListRef} className="space-y-3 text-[15px] leading-5 text-left w-full overflow-y-auto flex-1 min-h-0">
                          {chatMessages.map((entry) => (
                            <div key={entry.id}>
                              <span className="text-yellow-400 px-2">[{entry.channel}]</span>{" "}
                              <span className={`${entry.usernameClass} font-bold`}>{entry.username}</span>
                              <span className="text-white">: {entry.message}</span>
                            </div>
                          ))}
                        </div>

                        <form onSubmit={handleSendChatMessage} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={chatInput}
                            onChange={(event) => setChatInput(event.target.value)}
                            placeholder="Escribe un mensaje..."
                            className="flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-[var(--secondary-color)]/40"
                          />
                          <button
                            type="submit"
                            className="rounded-xl bg-[var(--secondary-color)] px-3 py-2 text-xs font-bold text-black hover:opacity-90 transition-opacity"
                          >
                            Enviar
                          </button>
                        </form>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="order-1 md:order-2 md:h-full flex-1 min-w-0 flex flex-col">
                  <div className="w-full relative z-10">
                    <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-[var(--ins-text-white)] justify-center">
                      <Icons.Map size={24} style={{ color: "var(--secondary-color)" }} />
                      Mapa del juego
                    </h2>
                  </div>
                  <iframe
                    src="https://www.dcraft.nl/map/"
                    frameborder="0"
                    className="w-full rounded-3xl border border-white/10 h-[28rem] md:h-full"
                    title="Mapa interactivo de Tierra de Todos"
                    allowFullScreen
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    sandbox="allow-scripts allow-same-origin allow-popups"
                    style={{ border: "none" }}
                  >
                    Tu navegador no soporta iframes.
                  </iframe>
                </div>
              </div>
              <span className="p-5 text-center text-xs text-[var(--white-color)]/50 mt-2 block md:hidden">
                Para una mejor experiencia, te recomendamos abrir esta seccion en pc. El mapa es interactivo y puede ser un poco pesado para dispositivos móviles.
              </span>
            </div>
          </div>
        </div>
        <div className="py-10">

        </div>
      </div>
    </div>
  );
}

export default Start;