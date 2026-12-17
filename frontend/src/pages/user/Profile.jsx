import { useState, useEffect, useRef, useCallback } from "react";
import { LogOut, PencilIcon, Monitor, ShieldAlert, User, Info, X, Link2, ClipboardList } from "lucide-react";

import Button from "../../elements/Button";
import Input from "../../elements/Input";
import FilePickerButton from "../../elements/FilePickerButton";
import AlertModal from "../../elements/AlertModal";
import api from "../../api/axios";
import Credencial from "../../components/user/Credencial";
import InfoRow from "../../elements/InfoRow";

import LoadingOverlay from "../../components/shared/LoadingOverlay";
import Socials from "../../components/auth/Socials";
import ProfileInformation from "../../components/user/ProfileInformation";

function Profile() {
    // User state must be declared first
    const [user, setUser] = useState(null);

    // Inline edit state for profile info
    const [editProfileMode, setEditProfileMode] = useState(false);
    const [editUsername, setEditUsername] = useState("");
    const [editEmail, setEditEmail] = useState("");
    const [isSavingProfile, setIsSavingProfile] = useState(false);
    const [profileError, setProfileError] = useState("");
    const [profileSuccess, setProfileSuccess] = useState("");
    const [showEmailVerification, setShowEmailVerification] = useState(false);
    const [emailVerificationCode, setEmailVerificationCode] = useState("");
    const [isVerifyingEmail, setIsVerifyingEmail] = useState(false);
    const [connectedAccounts, setConnectedAccounts] = useState([]);
    const [hasPassword, setHasPassword] = useState(false);
    const [googleClientId, setGoogleClientId] = useState(null);
    const [isLoadingSocials, setIsLoadingSocials] = useState(false);
    const [socialDisconnectProvider, setSocialDisconnectProvider] = useState(null);

    // Keep edit fields in sync with user data
    useEffect(() => {
      if (user && !editProfileMode) {
        setEditUsername(user.username || "");
        setEditEmail(user.email || "");
      }
    }, [user, editProfileMode]);

    const handleCancelEdit = () => {
      setEditProfileMode(false);
      setEditUsername(user?.username || "");
      setEditEmail(user?.email || "");
      setProfileError("");
      setProfileSuccess("");
    };

    const handleSaveProfile = async () => {
      setProfileError("");
      setProfileSuccess("");
      setIsSavingProfile(true);
      let changed = false;
      try {
        // Save username if changed
        if (editUsername !== user.username) {
          await api.patch("/user/profile/username", { newUsername: editUsername });
          setUser((prev) => ({ ...prev, username: editUsername }));
          changed = true;
        }
        // Save email if changed
        if (editEmail !== user.email) {
          await api.patch("/user/profile/email", { newEmail: editEmail });
          setEmailVerificationCode("");
          setShowEmailVerification(true);
          setEditProfileMode(false);
          setIsSavingProfile(false);
          setProfileSuccess("Se envió un código de verificación al nuevo correo. Ingresa el código para confirmar el cambio.");
          return;
        }
        if (changed) {
          setProfileSuccess("Datos actualizados correctamente.");
        }
        setEditProfileMode(false);
      } catch (err) {
        setProfileError(err.response?.data?.message || err.message || "No se pudo actualizar el perfil");
      } finally {
        setIsSavingProfile(false);
      }
    };

    const handleVerifyEmailCode = async () => {
      setIsVerifyingEmail(true);
      setProfileError("");
      setProfileSuccess("");
      try {
        const { data } = await api.post("/user/profile/verify-change", {
          type: "email",
          code: emailVerificationCode,
          email: editEmail,
        });
        setUser((prev) => ({ ...prev, email: data.email }));
        setShowEmailVerification(false);
        setProfileSuccess("Correo verificado y actualizado correctamente.");
      } catch (err) {
        setProfileError(err.response?.data?.message || err.message || "No se pudo verificar el código");
      } finally {
        setIsVerifyingEmail(false);
      }
    };
  const currentUser = { username:localStorage.getItem("username"), role: localStorage.getItem("role") };

  // Cambiar contraseña (deben estar dentro del componente)
  const [showPasswordAlert, setShowPasswordAlert] = useState(false);
  const [showPasswordSuccess, setShowPasswordSuccess] = useState(false);
  const [showPasswordError, setShowPasswordError] = useState(false);
  const [isLoadingPassword, setIsLoadingPassword] = useState(false);


  const handleChangePassword = async () => {
    setShowPasswordAlert(false);
    setIsLoadingPassword(true);
    try {
      await api.post("/auth/request-password-recovery", { email: user.email });
      setShowPasswordSuccess(true);
    } catch (err) {
      setShowPasswordError(true);
    } finally {
      setIsLoadingPassword(false);
    }
  };

  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isAvatarMenuOpen, setIsAvatarMenuOpen] = useState(false);
  const [isAvatarEditorOpen, setIsAvatarEditorOpen] = useState(false);
  const [isSavingAvatarPosition, setIsSavingAvatarPosition] = useState(false);
  const [showDeleteAvatarAlert, setShowDeleteAvatarAlert] = useState(false);
  const [showAlert, setShowAlert] = useState(false);
  const [logoutMode, setLogoutMode] = useState("current");
  const [revokingDeviceId, setRevokingDeviceId] = useState(null);
  const [avatarDraft, setAvatarDraft] = useState({ posX: 50, posY: 50, zoom: 1 });
  const [streamerForm, setStreamerForm] = useState({
    link: "",
    communityName: "",
    image: "",
  });
  const [streamerImageFile, setStreamerImageFile] = useState(null);
  const [isLoadingStreamer, setIsLoadingStreamer] = useState(false);
  const [isSavingStreamer, setIsSavingStreamer] = useState(false);
  const [streamerNotice, setStreamerNotice] = useState("");
  const [infoModal, setInfoModal] = useState({ isOpen: false, type: "info", title: "Aviso", message: "" });
  const avatarInputRef = useRef(null);

  const openInfoModal = ({ type = "info", title = "Aviso", message = "" }) => {
    setInfoModal({ isOpen: true, type, title, message });
  };

  const loadConnectedAccounts = async () => {
    const { data } = await api.get("/auth/google/accounts");
    setConnectedAccounts(data?.accounts || []);
    setHasPassword(Boolean(data?.hasPassword));
  };

  const handleGoogleCredential = async (response) => {
    if (!response?.credential) {
      openInfoModal({ type: "error", title: "Google", message: "Google no devolvió una credencial válida." });
      return;
    }

    try {
      setIsLoadingSocials(true);
      await api.post("/auth/google/accounts", { credential: response.credential });
      await loadConnectedAccounts();
      openInfoModal({ type: "success", title: "Google conectado", message: "Tu cuenta de Google quedó vinculada correctamente." });
    } catch (err) {
      openInfoModal({ type: "error", title: "No se pudo conectar Google", message: err.response?.data?.message || "Inténtalo de nuevo." });
    } finally {
      setIsLoadingSocials(false);
    }
  };

  const handleSocialProviderClick = (provider) => {
    if (provider === "TWITCH") {
      setIsLoadingSocials(true);
      api.get("/auth/twitch/connect")
        .then(({ data }) => window.location.assign(data.authorizationUrl))
        .catch((err) => {
          setIsLoadingSocials(false);
          openInfoModal({ type: "error", title: "No se pudo conectar Twitch", message: err.response?.data?.message || "Inténtalo de nuevo." });
        });
      return;
    }
    if (provider === "DISCORD") {
      setIsLoadingSocials(true);
      api.get("/auth/discord/connect")
        .then(({ data }) => window.location.assign(data.authorizationUrl))
        .catch((err) => {
          setIsLoadingSocials(false);
          openInfoModal({ type: "error", title: "No se pudo conectar Discord", message: err.response?.data?.message || "Inténtalo de nuevo." });
        });
      return;
    }
    if (provider !== "GOOGLE") {
      openInfoModal({ type: "info", title: provider, message: "Este proveedor estará disponible próximamente." });
    }
  };

  const confirmSocialDisconnect = async () => {
    const provider = socialDisconnectProvider;
    const account = connectedAccounts.find((item) => item.provider === provider);
    if (!account) return;
    try {
      setSocialDisconnectProvider(null);
      setIsLoadingSocials(true);
      await api.delete(`/auth/google/accounts/${account.id}`);
      await loadConnectedAccounts();
    } catch (err) {
      openInfoModal({ type: "error", title: "No se pudo desconectar", message: err.response?.data?.message || "Inténtalo de nuevo." });
    } finally {
      setIsLoadingSocials(false);
    }
  };

  const handleSocialDisconnect = (provider) => {
    if (!hasPassword && connectedAccounts.length <= 1) {
      openInfoModal({
        type: "warning",
        title: "Contraseña requerida",
        message: "No puedes desconectar tu última plataforma porque tu cuenta no tiene contraseña. Configura una contraseña antes de continuar.",
      });
      return;
    }
    setSocialDisconnectProvider(provider);
  };

  const closeInfoModal = () => {
    setInfoModal((prev) => ({ ...prev, isOpen: false }));
  };

  useEffect(() => {
    const fetchUserProfile = async () => {
      try {
        const [profileResponse, credentialResponse, googleConfigResponse] = await Promise.all([
          api.get("/user/profile"),
          api.get("/user/credential"),
          api.get("/auth/google/config")
        ]);

        const profileData = profileResponse?.data?.user || profileResponse?.data || {};
        const credentialData = credentialResponse?.data?.user || credentialResponse?.data || {};

        setUser({
          ...profileData,
          ...credentialData,
          devices: profileData.devices || []
        });
        setGoogleClientId(googleConfigResponse?.data?.clientId || null);
        await loadConnectedAccounts();
      } catch (err) {
        const message =
          err.response?.data?.message ||
          err.message ||
          "No se pudo cargar la información del perfil";

        openInfoModal({ type: "error", title: "Error al cargar perfil", message });

        if (err.response?.status === 401) {
          localStorage.removeItem("token");
          window.location.href = "/login";
        }
      }
    };

    fetchUserProfile();
  }, []);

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

  const handleRevokeDevice = async (device) => {
    if (revokingDeviceId) return;
    setRevokingDeviceId(device.id);
    try {
      const { data } = await api.delete(`/user/profile/devices/${device.id}`);
      if (data?.redirectToLogin) {
        localStorage.removeItem("token");
        window.location.href = "/login";
        return;
      }
      setUser((prev) => ({
        ...prev,
        devices: (prev.devices || []).filter((d) => d.id !== device.id),
      }));
    } catch (err) {
      openInfoModal({
        type: "error",
        title: "Error al cerrar sesión",
        message: err.response?.data?.message || "No se pudo cerrar la sesión en ese dispositivo.",
      });
    } finally {
      setRevokingDeviceId(null);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (isAvatarEditorOpen) { setIsAvatarEditorOpen(false); return; }
      if (isAvatarMenuOpen) { setIsAvatarMenuOpen(false); }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isAvatarEditorOpen, isAvatarMenuOpen]);

  const triggerAvatarPicker = () => {
    if (isUploadingAvatar) return;
    setIsAvatarMenuOpen(false);
    avatarInputRef.current?.click();
  };

  const getAvatarPositionFromUser = (userValue) => {
    const posX = Number(userValue?.avatarPosX);
    const posY = Number(userValue?.avatarPosY);
    const zoom = Number(userValue?.avatarZoom);

    return {
      posX: Number.isFinite(posX) ? posX : 50,
      posY: Number.isFinite(posY) ? posY : 50,
      zoom: Number.isFinite(zoom) ? zoom : 1,
    };
  };

  const openAvatarEditor = () => {
    if (!user?.avatarUrl) return;
    setAvatarDraft(getAvatarPositionFromUser(user));
    setIsAvatarMenuOpen(false);
    setIsAvatarEditorOpen(true);
  };

  const handleAvatarClick = () => {
    if (isUploadingAvatar || isSavingAvatarPosition) return;
    if (!avatarPreview) {
      triggerAvatarPicker();
      return;
    }
    setIsAvatarMenuOpen((prev) => !prev);
  };

  const handleDeleteAvatar = async () => {
    try {
      setShowDeleteAvatarAlert(false);
      setIsAvatarMenuOpen(false);
      await api.delete("/user/avatar");
      setUser((prev) => ({
        ...prev,
        avatarUrl: null,
        avatarPosX: 50,
        avatarPosY: 50,
        avatarZoom: 1,
      }));
      setIsAvatarEditorOpen(false);
    } catch (err) {
      const message = err.response?.data?.message || err.message || "No se pudo eliminar el avatar";
      openInfoModal({ type: "error", title: "Error al eliminar avatar", message });
    }
  };

  const requestDeleteAvatar = () => {
    setIsAvatarMenuOpen(false);
    setShowDeleteAvatarAlert(true);
  };

  const saveAvatarPosition = async () => {
    try {
      setIsSavingAvatarPosition(true);
      const { data } = await api.patch("/user/avatar/position", avatarDraft);
      const avatar = data?.avatar;

      setUser((prev) => ({
        ...prev,
        avatarPosX: avatar?.pos_x ?? avatarDraft.posX,
        avatarPosY: avatar?.pos_y ?? avatarDraft.posY,
        avatarZoom: avatar?.zoom ?? avatarDraft.zoom,
      }));

      setIsAvatarEditorOpen(false);
    } catch (err) {
      const message = err.response?.data?.message || err.message || "No se pudo guardar el encuadre";
      openInfoModal({ type: "error", title: "Error al guardar encuadre", message });
    } finally {
      setIsSavingAvatarPosition(false);
    }
  };

  const handleAvatarInputChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;

    if (!file.type?.startsWith("image/")) {
      openInfoModal({ type: "warning", title: "Archivo no válido", message: "Solo se permiten imágenes" });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      openInfoModal({ type: "warning", title: "Archivo demasiado grande", message: "La imagen no debe superar 5MB" });
      return;
    }

    try {
      setIsUploadingAvatar(true);
      const formData = new FormData();
      formData.append("avatar", file);

      const { data } = await api.post("/user/avatar", formData, {
        headers: { "Content-Type": "multipart/form-data" }
      });

      const uploadedUrl = data?.avatar?.img;
      if (uploadedUrl) {
        setUser((prev) => ({
          ...prev,
          avatarUrl: uploadedUrl,
          avatarPosX: data?.avatar?.pos_x ?? 50,
          avatarPosY: data?.avatar?.pos_y ?? 50,
          avatarZoom: data?.avatar?.zoom ?? 1,
        }));
        setAvatarDraft({
          posX: data?.avatar?.pos_x ?? 50,
          posY: data?.avatar?.pos_y ?? 50,
          zoom: data?.avatar?.zoom ?? 1,
        });
        setIsAvatarEditorOpen(true);
      }
    } catch (err) {
      const message = err.response?.data?.message || err.message || "No se pudo subir el avatar";
      openInfoModal({ type: "error", title: "Error al subir avatar", message });
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const statusConfig = {
    ACTIVE: { label: "Activo" },
    PENDING: { label: "Pendiente" },
    INACTIVE: { label: "Inactivo" },
    BANNED: { label: "Suspendido" },
  };

  const currentStatus = {
    label: (statusConfig[user?.status]?.label) || "Desconocido",
    color: user?.statusColor || "#8a8a8a",
  };
  const normalizedStatus = String(user?.status || "").toUpperCase();
  const normalizedRole = String(user?.role || currentUser.role || "").toUpperCase();
  const isStreamerRole = normalizedRole === "STREAMER";
  const isInactiveStatus = normalizedStatus === "INACTIVE";
  const isCancelledStatus = normalizedStatus === "BANNED";
  const statusReason = isCancelledStatus
    ? (user?.status_reason || "No se registro un motivo de baneo.")
    : (isInactiveStatus
      ? "Su cuenta esta en revision esperando a ser autorizada por algun administrador."
      : (user?.status_reason || "Sin observaciones"));

  const avatarPreview = user?.avatarUrl || user?.mc_skin_head || null;
  const avatarPosX = Number.isFinite(Number(user?.avatarPosX)) ? Number(user?.avatarPosX) : 50;
  const avatarPosY = Number.isFinite(Number(user?.avatarPosY)) ? Number(user?.avatarPosY) : 50;
  const avatarZoom = Number.isFinite(Number(user?.avatarZoom)) ? Number(user?.avatarZoom) : 1;
  const avatarImageStyle = {
    objectPosition: `${avatarPosX}% ${avatarPosY}%`,
    transform: `scale(${avatarZoom})`,
  };

  useEffect(() => {
    if (!user || !isStreamerRole) return;

    const loadStreamerProfile = async () => {
      try {
        setIsLoadingStreamer(true);
        const { data } = await api.get("/user/streamer");
        const streamer = data?.streamer || null;

        if (!streamer) {
          setStreamerForm({ link: "", communityName: "", image: "" });
          return;
        }

        setStreamerForm({
          link: streamer.link || "",
          communityName: streamer.communityName || "",
          image: streamer.image || "",
        });
      } catch (_err) {
        setStreamerNotice("No se pudo cargar tu perfil de streamer.");
      } finally {
        setIsLoadingStreamer(false);
      }
    };

    loadStreamerProfile();
  }, [user, isStreamerRole]);

  const handleStreamerChange = (field, value) => {
    setStreamerNotice("");
    setStreamerForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleStreamerImageSelect = (file) => {
    if (!file) {
      setStreamerImageFile(null);
      return;
    }

    if (!file.type?.startsWith("image/")) {
      openInfoModal({ type: "warning", title: "Archivo no válido", message: "Solo se permiten imágenes" });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      openInfoModal({ type: "warning", title: "Archivo demasiado grande", message: "La imagen no debe superar 5MB" });
      return;
    }

    setStreamerImageFile(file);
  };

  const handleStreamerSubmit = async (event) => {
    event.preventDefault();

    const link = streamerForm.link.trim();
    const communityName = streamerForm.communityName.trim();

    if (!link || !communityName) {
      setStreamerNotice("Link y nombre de comunidad son obligatorios.");
      return;
    }

    try {
      setIsSavingStreamer(true);
      setStreamerNotice("");

      const formData = new FormData();
      formData.append("link", link);
      formData.append("communityName", communityName);

      if (streamerImageFile) {
        formData.append("image", streamerImageFile);
      } else if (streamerForm.image) {
        formData.append("image", streamerForm.image);
      }

      const { data } = await api.put("/user/streamer", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      });

      const saved = data?.streamer;
      if (saved) {
        setStreamerForm({
          link: saved.link || "",
          communityName: saved.communityName || "",
          image: saved.image || "",
        });
      }

      setStreamerImageFile(null);
      setStreamerNotice(data?.message || "Perfil de streamer guardado correctamente.");
    } catch (err) {
      setStreamerNotice(err.response?.data?.message || "No se pudo guardar el perfil de streamer.");
    } finally {
      setIsSavingStreamer(false);
    }
  };

  return (
    <section className="min-h-screen py-15 flex items-start justify-center pb-24 min-h-screen h-screen p-3">

      <LoadingOverlay
        isVisible={!user || isUploadingAvatar || isSavingAvatarPosition || isLoadingStreamer || isSavingStreamer || isLoadingPassword || isSavingProfile || isLoadingSocials}
        message={isLoadingPassword ? "Enviando correo de recuperación..." : isSavingProfile ? "Guardando perfil..." : (!user ? "Cargando cuenta..." : "Guardando cambios...")}
      />


      <AlertModal
        isOpen={showAlert}
        type="warning"
        title="Un momento..."
        message={logoutMode === "all" ? "Estas a punto de cerrar sesión en todos los dispositivos." : "Estas a punto de cerrar sesión."}
        onClose={() => setShowAlert(false)}
        onConfirm={handleLogout}
      />

      {/* Cambiar contraseña: alerta de confirmación */}
      <AlertModal
        isOpen={showPasswordAlert}
        type="warning"
        title="Cambiar contraseña"
        message="Se enviará un correo a tu cuenta para que puedas restablecer tu contraseña. ¿Deseas continuar?"
        onClose={() => setShowPasswordAlert(false)}
        onConfirm={handleChangePassword}
        cancelText="Cancelar"
        confirmText="Aceptar"
      />

      {/* Cambiar contraseña: éxito */}
      <AlertModal
        isOpen={showPasswordSuccess}
        type="success"
        title="Correo enviado"
        message="Revisa tu correo y sigue los pasos para cambiar tu contraseña."
        onClose={() => setShowPasswordSuccess(false)}
        confirmText="Cerrar"
        cancelText=""
      />

      {/* Cambiar contraseña: error */}
      <AlertModal
        isOpen={showPasswordError}
        type="error"
        title="Error al enviar correo"
        message="No se pudo enviar el correo de recuperación. Intenta más tarde."
        onClose={() => setShowPasswordError(false)}
        confirmText="Cerrar"
        cancelText=""
      />

      <AlertModal
        isOpen={showDeleteAvatarAlert}
        type="warning"
        title="Eliminar avatar"
        message="Estas a punto de borrar tu avatar y esta accion no se puede deshacer."
        onClose={() => setShowDeleteAvatarAlert(false)}
        onConfirm={handleDeleteAvatar}
      />

      <AlertModal
        isOpen={infoModal.isOpen}
        type={infoModal.type}
        title={infoModal.title}
        message={infoModal.message}
        onClose={closeInfoModal}
        onConfirm={closeInfoModal}
        cancelText=""
      />

      <AlertModal
        isOpen={Boolean(socialDisconnectProvider)}
        type="warning"
        title="Desconectar proveedor"
        message={`¿Seguro que deseas desconectar ${socialDisconnectProvider || "este proveedor"}? Podrás volver a vincularlo después, pero seguirá siendo necesario conservar otro método de acceso.`}
        onClose={() => setSocialDisconnectProvider(null)}
        onConfirm={confirmSocialDisconnect}
        cancelText="Cancelar"
        confirmText="Desconectar"
      />

      {user && (
      <div className="w-full  px-0 mx-0 text-[var(--ins-text-white)]">

        {/* HEADER */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">

          <div className="px-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest mb-2">
              <span>{currentUser.role}</span>
              <span>/</span>
              <span className="text-[var(--secondary-color)]">Perfil</span>
            </div>

            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight">
              Tu Identificación
            </h1>

            <p className="hidden lg:block text-sm text-[var(--ins-text-gray)] mt-2 max-w-lg">
              Tu credencial oficial en TierraDeTodos. Haz doble clic para ver ambos lados.
            </p>
          </div>

        </div>

        {/* MAIN CONTENT - CREDENTIAL + INFO */}
        <div className="flex flex-col lg:flex-row gap-8 items-start ">

          {/* LEFT: CREDENTIAL */}
          <div className="w-full lg:w-auto flex flex-col items-center gap-3">
            <Credencial
              user={user}
              currentStatus={currentStatus}
              isInactiveStatus={isInactiveStatus}
              isCancelledStatus={isCancelledStatus}
              avatarInputRef={avatarInputRef}
              onAvatarInputChange={handleAvatarInputChange}
              onAvatarClick={handleAvatarClick}
              isUploadingAvatar={isUploadingAvatar}
              isSavingAvatarPosition={isSavingAvatarPosition}
              avatarPreview={avatarPreview}
              avatarImageStyle={avatarImageStyle}
              isAvatarMenuOpen={isAvatarMenuOpen}
              onOpenAvatarEditor={openAvatarEditor}
              onTriggerAvatarPicker={triggerAvatarPicker}
              onRequestDeleteAvatar={requestDeleteAvatar}
            />
          </div>

          {/* RIGHT: ADDITIONAL INFO - SIN CAMBIOS */}
          <div className="w-full lg:flex-1 min-w-0 space-y-6">
            {/* INFORMACION */}
            <div className="box-main p-6">
              <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
                <User size={24} className="text-[var(--secondary-color)]" />
                Tu información
              </h2>

              {/* Inline Edit State */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                <div>
                  <InfoRow
                    icon={<Monitor size={16} />}
                    label="Nombre de usuario"
                    value={editProfileMode ? (
                      <Input
                        value={editUsername}
                        onChange={e => setEditUsername(e.target.value)}
                        disabled={isSavingProfile}
                        className="text-lg font-bold mt-1"
                      />
                    ) : (
                      user.username
                    )}
                  />
                </div>
                <div>
                  <InfoRow
                    icon={<ShieldAlert size={16} />}
                    label="Correo electrónico"
                    value={editProfileMode ? (
                      <Input
                        value={editEmail}
                        onChange={e => setEditEmail(e.target.value)}
                        disabled={isSavingProfile}
                        className="text-lg font-bold mt-1"
                      />
                    ) : (
                      user.email
                    )}
                  />
                </div>
                <div className="flex md:justify-end mt-2 md:mt-0 gap-2">
                  {editProfileMode ? (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={handleSaveProfile}
                        disabled={isSavingProfile || (!editUsername || !editEmail) || (editUsername === user.username && editEmail === user.email)}
                      >
                        Guardar
                      </Button>
                      <Button
                        variant="cancel"
                        size="sm"
                        onClick={handleCancelEdit}
                        disabled={isSavingProfile}
                      >
                        Cancelar
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      className="flex items-center gap-2 shadow-sm"
                      onClick={() => {
                        setEditProfileMode(true);
                        setEditUsername(user.username);
                        setEditEmail(user.email);
                        setProfileError("");
                      }}
                    >
                      <PencilIcon size={16} /> Editar Perfil
                    </Button>
                  )}
                </div>
              </div>

              {/* Verification code input for email change */}
              {showEmailVerification && (
                <div className="mt-4">
                  <p className="text-xs text-[var(--ins-text-gray)] mb-2">Código de verificación enviado al nuevo correo</p>
                  <div className="flex items-center gap-2">
                    <Input
                      value={emailVerificationCode}
                      onChange={e => setEmailVerificationCode(e.target.value)}
                      disabled={isVerifyingEmail}
                      placeholder="Ingresa el código"
                      className="max-w-[180px]"
                    />
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleVerifyEmailCode}
                      disabled={isVerifyingEmail || !emailVerificationCode}
                    >
                      Verificar
                    </Button>
                    <Button
                      variant="cancel"
                      size="sm"
                      onClick={() => setShowEmailVerification(false)}
                      disabled={isVerifyingEmail}
                    >
                      Cancelar
                    </Button>
                  </div>
                </div>
              )}


              {profileError && (
                <div className="mt-2 text-[var(--danger-color)] text-sm font-semibold">{profileError}</div>
              )}
              {profileSuccess && (
                <div className="mt-2 text-emerald-400 text-sm font-semibold">{profileSuccess}</div>
              )}
            </div>


            {/* STATUS */}
            <div className="box-main p-6">
              <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
                <div
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: currentStatus.color }}
                />
                Estatus Actual
              </h2>

              <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-3">
                <div className="min-w-0">
                  <InfoRow
                    icon={<Monitor size={16} />}
                    label="Estatus"
                    value={<span className="text-lg font-bold" style={{ color: currentStatus.color }}>{currentStatus.label}</span>}
                  />
                </div>
                <div className="min-w-0">
                  <InfoRow
                    icon={<Info size={16} />}
                    label="Motivo"
                    value={<p className="break-words text-sm font-semibold leading-relaxed">{statusReason}</p>}
                  />
                </div>
                <div className="min-w-0">
                  <InfoRow
                    icon={<Info size={16} />}
                    label="Actualizado por"
                    value={
                      <>
                        <p className="break-words text-sm font-semibold">{user.status_changed_by || "Sistema"}</p>
                        <p className="mt-1 text-xs text-[var(--ins-text-gray)]">
                          {user.status_changed_at ? new Date(user.status_changed_at).toLocaleDateString() : "N/A"}
                        </p>
                      </>
                    }
                  />
                </div>
              </div>

              {isCancelledStatus && (
                <div className="mt-4">
                  <Button
                    variant="primary"
                    size="sm"
                    className="w-full md:w-auto"
                    href="/tickets?type=APELACION&subject=Apelacion%20de%20baneo"
                  >
                    Iniciar apelacion
                  </Button>
                </div>
              )}
            </div>

            {isStreamerRole && (
              <form className="box-main p-6 space-y-4" onSubmit={handleStreamerSubmit}>
                <h2 className="text-xl font-bold">Perfil de Streamer</h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Input
                    label="Link"
                    value={streamerForm.link}
                    onChange={(event) => handleStreamerChange("link", event.target.value)}
                    placeholder="Pega aqui el link donde haces streams"
                  />

                  <Input
                    label="Nombre de comunidad"
                    value={streamerForm.communityName}
                    onChange={(event) => handleStreamerChange("communityName", event.target.value)}
                    placeholder="Ej. tonotos "
                  />
                </div>

                <div className="flex flex-col md:flex-row md:items-end gap-3 md:gap-4">
                  <FilePickerButton
                    label="Imagen de perfil de plataforma"
                    buttonText="Subir imagen"
                    accept="image/*"
                    onFileSelect={handleStreamerImageSelect}
                    fileName={streamerImageFile?.name || ""}
                    disabled={isSavingStreamer}
                    className="md:max-w-sm"
                  />

                  <div className="md:ml-auto">
                    <Button type="submit" variant="primary" size="sm" disabled={isSavingStreamer}>
                      {isSavingStreamer ? "Guardando..." : "Guardar"}
                    </Button>
                  </div>
                </div>

                {streamerForm.image && (
                  <div className="rounded-xl bg-white/5 p-3">
                    <p className="text-xs text-[var(--ins-text-gray)] mb-2">Imagen actual</p>
                    <img
                      src={streamerForm.image}
                      alt="Imagen de streamer"
                      className="h-28 w-28 object-cover rounded-lg"
                    />
                  </div>
                )}

                {streamerNotice && (
                  <p className="text-sm text-[var(--ins-text-gray)]">{streamerNotice}</p>
                )}

              </form>
            )}

            <div className="box-main p-6">
              <h2 className="mb-2 flex items-center gap-2 text-xl font-bold">
                <Link2 size={21} className="text-[var(--secondary-color)]" />
                Cuentas conectadas
              </h2>
              <p className="mb-5 text-sm text-[var(--ins-text-gray)]">Conecta proveedores externos para acceder más fácilmente a tu cuenta.</p>
              <Socials
                googleClientId={googleClientId}
                connectedAccounts={connectedAccounts}
                onGoogleCredential={handleGoogleCredential}
                onProviderClick={handleSocialProviderClick}
                onDisconnect={handleSocialDisconnect}
              />
            </div>

            <div className="box-main p-6">
              <h2 className="mb-2 flex items-center gap-2 text-xl font-bold">
                <ClipboardList size={21} className="text-[var(--secondary-color)]" />
                Información adicional
              </h2>
              <p className="mb-5 text-sm text-[var(--ins-text-gray)]">Completa los datos opcionales que quieras mostrar en tu perfil.</p>
              <ProfileInformation />
            </div>

            {/* SECURITY */}
            <div className="box-main p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
                  <ShieldAlert size={20} className="text-[var(--secondary-color)]" />
                  Seguridad
                </h2>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full md:w-auto "
                    onClick={() => setShowPasswordAlert(true)}
                  >
                    Cambiar contraseña
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="flex items-center "
                    onClick={() => showAlertLogout("current")}
                  >
                    <LogOut size={16} /> Cerrar Sesión
                  </Button>
                </div>
              </div>
              <div className="space-y-3 max-h-64 overflow-y-auto pr-2 tdt-scrollbar">
                {user.devices?.map((device) => (
                  <div
                    key={device.id}
                    className={`p-4 rounded-lg transition-all ${
                      device.isCurrent
                        ? "bg-[var(--secondary-color)]/10"
                        : "bg-white/5"
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-start gap-3 flex-1">
                        <div className="p-2 rounded bg-white/10 text-gray-400 mt-0.5">
                          <Monitor size={16} />
                        </div>
                        <div className="flex-1">
                          <h3 className="font-bold text-sm flex items-center gap-2">
                            {device.device}
                            {device.isCurrent && (
                              <span className="bg-emerald-500/20 text-emerald-400 text-[10px] uppercase px-2 py-0.5 rounded-full">
                                Actual
                              </span>
                            )}
                          </h3>
                          <p className="text-xs text-[var(--ins-text-gray)] mt-1">
                            Última actividad: {device.lastActive ? new Date(device.lastActive).toLocaleString() : "N/A"}
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-xs flex items-center gap-1 shrink-0 ml-2"
                        onClick={() => handleRevokeDevice(device)}
                        disabled={revokingDeviceId === device.id}
                        title={device.isCurrent ? "Cerrar sesión actual" : "Cerrar sesión en este dispositivo"}
                      >
                        <LogOut size={13} />
                        {revokingDeviceId === device.id ? "..." : "Cerrar"}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 p-4 bg-[var(--danger-color)]/5 rounded-lg flex items-start gap-3">
                <ShieldAlert
                  className="text-[var(--danger-color)] shrink-0 mt-0.5"
                  size={18}
                />
                <div className="flex-1">
                  <h3 className="text-[var(--danger-color)] font-bold text-sm">
                    ¿Ves actividad sospechosa?
                  </h3>
                  <p className="text-[var(--danger-color)]/80 text-xs mt-1 mb-2">
                    Cierra sesión en todos los dispositivos para proteger tu cuenta.
                  </p>
                  <Button
                    variant="cancel"
                    size="sm"
                    className="text-xs"
                    onClick={() => showAlertLogout("all")}
                  >
                    Cerrar sesión en todos los dispositivos
                  </Button>
                </div>
              </div>
            </div>

          </div>

        </div>

      </div>
      )}

      {user && isAvatarEditorOpen && avatarPreview && (
        <div className="fixed inset-0 z-[200] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#151515] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Ajustar avatar</h3>
              <button
                type="button"
                onClick={() => setIsAvatarEditorOpen(false)}
                className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
                aria-label="Cerrar"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mx-auto w-40 h-48 minecraft-mugshot rounded overflow-hidden p-1.5">
              <img
                src={avatarPreview}
                alt="Vista previa avatar"
                className="w-full h-full object-cover"
                style={{
                  imageRendering: "pixelated",
                  objectPosition: `${avatarDraft.posX}% ${avatarDraft.posY}%`,
                  transform: `scale(${avatarDraft.zoom})`,
                }}
              />
            </div>

            <div className="space-y-3 text-sm text-white">
              <label className="block">
                <span className="text-xs text-white/70">Horizontal ({Math.round(avatarDraft.posX)}%)</span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={avatarDraft.posX}
                  onChange={(e) => setAvatarDraft((prev) => ({ ...prev, posX: Number(e.target.value) }))}
                  className="w-full"
                />
              </label>

              <label className="block">
                <span className="text-xs text-white/70">Vertical ({Math.round(avatarDraft.posY)}%)</span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={avatarDraft.posY}
                  onChange={(e) => setAvatarDraft((prev) => ({ ...prev, posY: Number(e.target.value) }))}
                  className="w-full"
                />
              </label>

              <label className="block">
                <span className="text-xs text-white/70">Zoom ({avatarDraft.zoom.toFixed(2)}x)</span>
                <input
                  type="range"
                  min="1"
                  max="3"
                  step="0.01"
                  value={avatarDraft.zoom}
                  onChange={(e) => setAvatarDraft((prev) => ({ ...prev, zoom: Number(e.target.value) }))}
                  className="w-full"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="cancel"
                size="sm"
                onClick={() => setIsAvatarEditorOpen(false)}
                disabled={isSavingAvatarPosition}
              >
                Cancelar
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={saveAvatarPosition}
                disabled={isSavingAvatarPosition}
              >
                {isSavingAvatarPosition ? "Guardando..." : "Listo"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default Profile;