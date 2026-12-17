import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Download, Heart, Newspaper, Pencil, Plus, Save, Send, Trash2, UserRound, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

import api from "../../api/axios";
import Button from "../../elements/Button";
import Select from "../../elements/Select";
import AlertModal from "../../elements/AlertModal";
import LoadingOverlay from "../../components/shared/LoadingOverlay";
import tdtNewsImage from "../../img/tdtnews.png";
import bgPaperImage from "../../img/bg-paper.png";
import NewsEditorModal from "../../components/user/NewsEditorModal";

const imageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];

function articlePayload(fields, file) {
  if (!file) return fields;
  const payload = new FormData();
  for (const [key, value] of Object.entries(fields)) payload.append(key, value);
  payload.append("newsImage", file);
  return payload;
}

const createInitialNewsForm = () => ({
  title: "",
  type: "NOTICIA",
  fecha: new Date().toISOString().slice(0, 10),
  description: "",
  note: "",
});

function normalizeNews(item, index = 0) {
  const rawDate = item.fecha || item.date || item.createdAt;
  const safeDate = rawDate ? new Date(rawDate) : null;
  const humanDate = safeDate && !Number.isNaN(safeDate.getTime())
    ? safeDate.toLocaleDateString("es-MX", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })
    : "Sin fecha";

  return {
    id: item.id || `news-${index}`,
    type: String(item.type || "NOTICIA").toUpperCase(),
    title: item.title || "Sin título",
    fecha: item.fecha || (safeDate ? safeDate.toISOString().slice(0, 10) : ""),
    dateLabel: humanDate,
    description: item.description || item.excerpt || item.summary || "",
    image: item.image || item.cover || tdtNewsImage,
    note: item.note || "",
    Reporter: item.Reporter || item.reporter || "Sistema",
    isAuthor: item.isAuthor,
    featured: Boolean(item.featured),
    likesCount: Math.max(0, Number(item.likesCount || item.likes || 0)),
  };
}

function News() {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentUser = {
    role: localStorage.getItem("role") || "USER",
    username: localStorage.getItem("username") || "Sistema",
  };

  const [news, setNews] = useState([]);
  const [newsTypes, setNewsTypes] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [newsLoadError, setNewsLoadError] = useState(false);
  const [newsAttempt, setNewsAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [selectedNews, setSelectedNews] = useState(null);
  const [isEditingSelected, setIsEditingSelected] = useState(false);
  const [editFormData, setEditFormData] = useState(createInitialNewsForm());
  const [editImageFile, setEditImageFile] = useState(null);
  const [editImagePreview, setEditImagePreview] = useState("");
  const [expandedImage, setExpandedImage] = useState(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [formData, setFormData] = useState(createInitialNewsForm());
  const [selectedImageFile, setSelectedImageFile] = useState(null);
  const [selectedImagePreview, setSelectedImagePreview] = useState("");
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState("");
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState(false);
  const [commentsAttempt, setCommentsAttempt] = useState(0);
  const commentThread = useRef(null);
  const [commentsSubmitting, setCommentsSubmitting] = useState(false);
  const [commentLikesMap, setCommentLikesMap] = useState({});
  const pendingNewsLikes = useRef(new Set());
  const pendingCommentLikes = useRef(new Set());
  const [alertConfig, setAlertConfig] = useState({
    isOpen: false,
    type: "info",
    title: "Aviso",
    message: "",
    onConfirm: null,
    confirmText: "Aceptar",
    cancelText: "Cancelar",
  });
  const createImageInputRef = useRef(null);
  const editImageInputRef = useRef(null);

  const closeAlert = useCallback(() => {
    setAlertConfig((prev) => ({ ...prev, isOpen: false, onConfirm: null }));
  }, []);

  const openAlert = useCallback(({ type = "info", title = "Aviso", message = "", onConfirm = null, confirmText = "Aceptar", cancelText = "Cancelar" }) => {
    setAlertConfig({
      isOpen: true,
      type,
      title,
      message,
      onConfirm,
      confirmText,
      cancelText,
    });
  }, []);


  useEffect(() => {
    const controller = new AbortController();
    const loadData = async () => {
      try {
        setLoading(true);
        setNewsLoadError(false);

        const [newsResult, menuResult] = await Promise.allSettled([
          api.get("/user/news", { signal: controller.signal }),
          api.get("/system/menu", { signal: controller.signal }),
        ]);

        if (controller.signal.aborted) return;
        if (newsResult.status === "fulfilled") {
          const payload = newsResult.value?.data;
          const candidates = Array.isArray(payload) ? payload : payload?.news;
          const typeCandidates = Array.isArray(payload) ? [] : payload?.types;

          setNews(Array.isArray(candidates) ? candidates : []);

          const parsedTypes = Array.isArray(typeCandidates) ? typeCandidates : [];
          setNewsTypes(parsedTypes);
          if (parsedTypes.length > 0) {
            setFormData((prev) => ({
              ...prev,
              type: prev.type || parsedTypes[0]?.name || "NOTICIA",
            }));
          }
        } else {
          setNewsLoadError(true);
          setNews([]);
          setNewsTypes([]);
        }

        if (menuResult.status === "fulfilled") {
          setPermissions(Array.isArray(menuResult.value?.data?.permissions) ? menuResult.value.data.permissions : []);
        } else {
          setPermissions([]);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("News load error:", error);
        setNewsLoadError(true);
        setNews([]);
        setNewsTypes([]);
        setPermissions([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    loadData();
    return () => controller.abort();
  }, [newsAttempt]);

  const hasCreatePermission = permissions.includes("news.create");
  const hasEditPermission = permissions.includes("news.edit");
  const hasDeletePermission = permissions.includes("news.delete");

  const normalizedNews = useMemo(() => news.map(normalizeNews), [news]);

  const filteredNews = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return normalizedNews;

    return normalizedNews.filter((item) => {
      return (
        String(item.title || "").toLowerCase().includes(query) ||
        String(item.description || "").toLowerCase().includes(query) ||
        String(item.type || "").toLowerCase().includes(query) ||
        String(item.dateLabel || "").toLowerCase().includes(query) ||
        String(item.Reporter || "").toLowerCase().includes(query)
      );
    });
  }, [normalizedNews, search]);

  const sortedNews = useMemo(() => {
    return [...filteredNews].sort((a, b) => {
      const timeA = new Date(a.fecha || a.createdAt || 0).getTime();
      const timeB = new Date(b.fecha || b.createdAt || 0).getTime();
      if (timeA !== timeB) return timeB - timeA;
      return Number(b.id || 0) - Number(a.id || 0);
    });
  }, [filteredNews]);

  const featuredNews = sortedNews[0] || null;
  const regularNews = featuredNews ? sortedNews.filter((item) => item.id !== featuredNews.id) : sortedNews;

  const typeColorMap = useMemo(() => {
    const map = {};
    for (const type of newsTypes) {
      const key = String(type?.key || type?.name || "").toUpperCase();
      if (!key) continue;
      map[key] = type?.color || "#f59e0b";
    }
    return map;
  }, [newsTypes]);

  const typeOptions = useMemo(() => {
    return newsTypes.map((type) => ({
      value: String(type?.key || type?.name || "").toUpperCase(),
      label: String(type?.name || "").toUpperCase(),
    }));
  }, [newsTypes]);

  const getBadgeColor = (type) => {
    const color = typeColorMap[String(type || "").toUpperCase()];
    if (color) return color;
    return "#f59e0b";
  };


  const isNewsLiked = useCallback((newsId) => {
    const found = news.find((item) => String(item.id) === String(newsId));
    return Boolean(found?.likedByCurrentUser);
  }, [news]);

  const handleToggleLike = async (event, article) => {
    event.stopPropagation();

    const articleId = Number(article?.id);
    if (!articleId) return;
    if (pendingNewsLikes.current.has(articleId)) return;

    const currentArticle = news.find((item) => Number(item.id) === articleId) || article;
    const previousState = {
      likesCount: Math.max(0, Number(currentArticle?.likesCount || 0)),
      likedByCurrentUser: Boolean(currentArticle?.likedByCurrentUser),
    };
    const optimisticState = {
      likesCount: Math.max(0, previousState.likesCount + (previousState.likedByCurrentUser ? -1 : 1)),
      likedByCurrentUser: !previousState.likedByCurrentUser,
    };

    pendingNewsLikes.current.add(articleId);

    setNews((prev) => {
      return prev.map((item) => {
        if (Number(item.id) !== articleId) return item;
        return {
          ...item,
          likesCount: optimisticState.likesCount,
          likedByCurrentUser: optimisticState.likedByCurrentUser,
        };
      });
    });

    try {
      const { data } = await api.post(`/user/news/${articleId}/likes`, {});
      setNews((prev) => prev.map((item) => {
        if (Number(item.id) !== articleId) return item;
        return {
          ...item,
          likesCount: Number.isFinite(data?.likesCount) ? Math.max(0, data.likesCount) : item.likesCount,
          likedByCurrentUser: !!data?.liked,
        };
      }));
    } catch (error) {
      setNews((prev) => prev.map((item) => {
        if (Number(item.id) !== articleId) return item;
        return {
          ...item,
          likesCount: previousState.likesCount,
          likedByCurrentUser: previousState.likedByCurrentUser,
        };
      }));
      openAlert({
        type: "error",
        title: "No se pudo actualizar el like",
        message: error.response?.data?.message || "Intenta de nuevo en un momento.",
      });
    } finally {
      pendingNewsLikes.current.delete(articleId);
    }
  };

  const openNewsModal = useCallback((article) => {
    commentThread.current = {};
    setComments([]);
    setCommentsError(false);
    setCommentsLoading(true);
    setCommentsSubmitting(false);
    setSelectedNews(article);
    setIsEditingSelected(false);
    setEditFormData({
      title: article.title || "",
      type: article.type || "NOTICIA",
      fecha: article.fecha || new Date().toISOString().slice(0, 10),
      description: article.description || "",
      note: article.note || "",
    });
    setEditImageFile(null);
    setEditImagePreview("");
    setCommentText("");
  }, []);

  const closeNewsModal = useCallback(() => {
    commentThread.current = null;
    setSelectedNews(null);
    setIsEditingSelected(false);
    setComments([]);
    setCommentText("");
    setCommentLikesMap({});
  }, []);

  const closeExpandedImage = useCallback(() => {
    setExpandedImage(null);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Escape" || submitting) return;
      if (expandedImage) { closeExpandedImage(); return; }
      if (isCreateModalOpen) { setIsCreateModalOpen(false); return; }
      if (selectedNews) closeNewsModal();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [expandedImage, isCreateModalOpen, selectedNews, closeExpandedImage, closeNewsModal, submitting]);

  useEffect(() => {
    if (!selectedNews?.id) return;
    const controller = new AbortController();
    const thread = commentThread.current;
    const current = () => !controller.signal.aborted && commentThread.current === thread;
    setCommentsLoading(true);
    setCommentsError(false);

    api.get(`/user/news/${selectedNews.id}/comments`, { signal: controller.signal })
      .then(({ data }) => {
        if (!current()) return;
        const list = Array.isArray(data?.comments) ? data.comments : [];
        setComments(list);
        setCommentLikesMap(Object.fromEntries(list.map(comment => [comment.id, {
          likesCount: Number(comment.likesCount || 0),
          likedByCurrentUser: Boolean(comment.likedByCurrentUser),
        }])));
      })
      .catch(() => { if (current()) setCommentsError(true); })
      .finally(() => { if (current()) setCommentsLoading(false); });

    return () => controller.abort();
  }, [selectedNews?.id, commentsAttempt]);

  useEffect(() => {
    const id = searchParams.get("open");
    if (!id || loading || newsLoadError || selectedNews) return;

    const controller = new AbortController();
    function clearLink() {
      const next = new URLSearchParams(searchParams);
      next.delete("open");
      setSearchParams(next, { replace: true });
    }

    const target = normalizedNews.find(item => String(item.id) === id);
    if (target) {
      openNewsModal(target);
      clearLink();
      return;
    }
    if (!/^[1-9][0-9]{0,9}$/.test(id)) {
      clearLink();
      return;
    }

    api.get(`/user/news/${id}`, { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const article = normalizeNews(data.news);
        setNews(previous => previous.some(item => item.id === article.id) ? previous : [...previous, data.news]);
        openNewsModal(article);
        clearLink();
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        openAlert({
          type: "warning",
          title: "No se pudo abrir la noticia",
          message: error.response?.data?.message || "Intenta de nuevo en un momento.",
        });
        clearLink();
      });
    return () => controller.abort();
  }, [searchParams, setSearchParams, loading, newsLoadError, normalizedNews, selectedNews, openNewsModal, openAlert]);

  const openCreateModal = () => {
    setFormData({
      ...createInitialNewsForm(),
      type: typeOptions[0]?.value || "NOTICIA",
    });
    setSelectedImageFile(null);
    setSelectedImagePreview("");
    setIsCreateModalOpen(true);
  };

  const closeCreateModal = () => {
    if (submitting) return;
    setIsCreateModalOpen(false);
  };

  useEffect(() => () => {
    if (selectedImagePreview) URL.revokeObjectURL(selectedImagePreview);
  }, [selectedImagePreview]);

  useEffect(() => () => {
    if (editImagePreview) URL.revokeObjectURL(editImagePreview);
  }, [editImagePreview]);

  const handleImageChange = (event, mode = "create") => {
    const file = event.target.files?.[0] || null;

    if (!file) return;

    if (!imageTypes.includes(file.type)) {
      openAlert({
        type: "warning",
        title: "Archivo no valido",
        message: "Usa una imagen JPEG, PNG, WebP o GIF.",
      });
      event.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      openAlert({
        type: "warning",
        title: "Archivo demasiado grande",
        message: "La imagen no debe superar 5MB.",
      });
      event.target.value = "";
      return;
    }

    const preview = URL.createObjectURL(file);
    if (mode === "create") {
      setSelectedImageFile(file);
      setSelectedImagePreview(preview);
    } else {
      setEditImageFile(file);
      setEditImagePreview(preview);
    }
  };

  const canEditSelected = useMemo(() => {
    if (!selectedNews) return false;
    return hasEditPermission && (selectedNews.isAuthor ?? (selectedNews.Reporter === currentUser.username));
  }, [selectedNews, hasEditPermission, currentUser.username]);

  const sortedComments = useMemo(() => {
    return [...comments].sort((a, b) => {
      const timeA = new Date(a?.createdAt || 0).getTime();
      const timeB = new Date(b?.createdAt || 0).getTime();
      if (timeA !== timeB) return timeB - timeA;
      return Number(b?.id || 0) - Number(a?.id || 0);
    });
  }, [comments]);

  const startEditSelected = () => {
    if (!selectedNews || !canEditSelected) return;
    setEditFormData({
      title: selectedNews.title || "",
      type: selectedNews.type || typeOptions[0]?.value || "NOTICIA",
      fecha: selectedNews.fecha || new Date().toISOString().slice(0, 10),
      description: selectedNews.description || "",
      note: selectedNews.note || "",
    });
    setEditImageFile(null);
    setEditImagePreview("");
    setIsEditingSelected(true);
  };

  const cancelEditSelected = () => {
    setIsEditingSelected(false);
    setEditImageFile(null);
    setEditImagePreview("");
  };

  const handleCreateNews = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const payload = {
      title: String(formData.title || "").trim(),
      type: String(formData.type || "NOTICIA").trim().toUpperCase(),
      fecha: String(formData.fecha || "").trim(),
      description: String(formData.description || "").trim(),
      note: String(formData.note || "").trim(),
    };

    if (!payload.title || !payload.fecha || !payload.description) {
      openAlert({
        type: "warning",
        title: "Campos obligatorios",
        message: "Título, fecha y descripción son obligatorios.",
      });
      return;
    }

    try {
      setSubmitting(true);
      const { data } = await api.post("/user/news", articlePayload(payload, selectedImageFile), {
        headers: selectedImageFile ? { "Content-Type": undefined } : {},
      });
      setNews(previous => [data.news, ...previous]);
      setSelectedImageFile(null);
      setSelectedImagePreview("");
      setIsCreateModalOpen(false);
    } catch (error) {
      openAlert({
        type: "error",
        title: "No se pudo crear",
        message: error.response?.data?.message || "No se pudo crear la noticia.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEditedNews = async () => {
    if (!selectedNews || !canEditSelected || submitting) return;

    const payload = {
      title: String(editFormData.title || "").trim(),
      type: String(editFormData.type || "NOTICIA").trim().toUpperCase(),
      fecha: String(editFormData.fecha || "").trim(),
      description: String(editFormData.description || "").trim(),
      note: String(editFormData.note || "").trim(),
    };

    if (!payload.title || !payload.fecha || !payload.description) {
      openAlert({
        type: "warning",
        title: "Campos obligatorios",
        message: "Título, fecha y descripción son obligatorios.",
      });
      return;
    }

    try {
      setSubmitting(true);
      const { data } = await api.put(`/user/news/${selectedNews.id}`, articlePayload(payload, editImageFile), {
        headers: editImageFile ? { "Content-Type": undefined } : {},
      });
      const updated = data.news;
      setNews(previous => previous.map(item => item.id === updated.id ? { ...item, ...updated } : item));
      setSelectedNews(current => current?.id === updated.id
        ? { ...current, ...updated, image: updated.image || tdtNewsImage }
        : current);
      setIsEditingSelected(false);
      setEditImageFile(null);
      setEditImagePreview("");
    } catch (error) {
      openAlert({
        type: "error",
        title: "No se pudo editar",
        message: error.response?.data?.message || "No se pudo editar la noticia.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendComment = async () => {
    if (!selectedNews?.id || commentsLoading || commentsSubmitting) return;
    const thread = commentThread.current;

    const payload = {
      comment: String(commentText || "").trim(),
    };

    if (!payload.comment) {
      openAlert({
        type: "warning",
        title: "Comentario vacio",
        message: "Escribe un comentario antes de publicar.",
      });
      return;
    }

    try {
      setCommentsSubmitting(true);
      const { data } = await api.post(`/user/news/${selectedNews.id}/comments`, payload);
      if (commentThread.current !== thread) return;
      const createdComment = data?.comment;
      if (createdComment) {
        setComments((prev) => [...prev, createdComment]);
        setCommentLikesMap((prev) => ({
          ...prev,
          [createdComment.id]: { likesCount: 0, likedByCurrentUser: false },
        }));
      }
      setCommentText("");
    } catch (error) {
      if (commentThread.current !== thread) return;
      openAlert({
        type: "error",
        title: "No se pudo comentar",
        message: error.response?.data?.message || "No se pudo publicar el comentario.",
      });
    } finally {
      if (commentThread.current === thread) setCommentsSubmitting(false);
    }
  };

  const handleCommentKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (!commentsSubmitting) {
        handleSendComment();
      }
    }
  };

  const performDeleteSelected = async () => {
    if (!selectedNews?.id || !hasDeletePermission) return;

    closeAlert();

    try {
      setSubmitting(true);
      await api.delete(`/user/news/${selectedNews.id}`);
      setNews((prev) => (Array.isArray(prev) ? prev.filter((item) => item.id !== selectedNews.id) : []));
      closeNewsModal();
    } catch (error) {
      openAlert({
        type: "error",
        title: "No se pudo eliminar",
        message: error.response?.data?.message || "No se pudo eliminar la noticia.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleCommentLike = async (commentId) => {
    if (!selectedNews?.id || !commentId) return;
    if (pendingCommentLikes.current.has(commentId)) return;
    const thread = commentThread.current;

    const current = commentLikesMap[commentId] || { likesCount: 0, likedByCurrentUser: false };
    const willLike = !current.likedByCurrentUser;

    // Optimistic update
    pendingCommentLikes.current.add(commentId);
    setCommentLikesMap((prev) => ({
      ...prev,
      [commentId]: {
        likesCount: Math.max(0, current.likesCount + (willLike ? 1 : -1)),
        likedByCurrentUser: willLike,
      },
    }));

    try {
      const { data } = await api.post(
        `/user/news/${selectedNews.id}/comments/${commentId}/likes`,
        {}
      );
      if (commentThread.current !== thread) return;
      setCommentLikesMap((prev) => ({
        ...prev,
        [commentId]: {
          likesCount: Number.isFinite(data?.likesCount) ? Math.max(0, data.likesCount) : prev[commentId]?.likesCount ?? 0,
          likedByCurrentUser: !!data?.liked,
        },
      }));
    } catch {
      if (commentThread.current !== thread) return;
      setCommentLikesMap((prev) => ({
        ...prev,
        [commentId]: current,
      }));
    } finally {
      pendingCommentLikes.current.delete(commentId);
    }
  };

  const handleDeleteSelected = () => {
    if (!selectedNews?.id || !hasDeletePermission) return;

    openAlert({
      type: "warning",
      title: "Eliminar noticia",
      message: "Esta accion eliminara la noticia de forma permanente. Deseas continuar?",
      onConfirm: performDeleteSelected,
      confirmText: "Eliminar",
      cancelText: "Cancelar",
    });
  };

  return (
    <div className="min-h-screen h-screen py-15 flex items-start justify-center pb-2 text-[var(--white-color)] z-[1] p-3">
      <LoadingOverlay isVisible={loading || submitting} message={submitting ? "Publicando noticia..." : "Cargando noticias"} />
      <AlertModal
        isOpen={alertConfig.isOpen}
        type={alertConfig.type}
        title={alertConfig.title}
        message={alertConfig.message}
        onClose={closeAlert}
        onConfirm={alertConfig.onConfirm}
        confirmText={alertConfig.confirmText}
        cancelText={alertConfig.cancelText}
      />

      <div className="w-full mx-0">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4 ">
          <div className="px-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--white-color)] uppercase tracking-widest mb-2">
              <span>{currentUser.role}</span>
              <span>/</span>
              <span className="text-[var(--secondary-color)]">Noticias</span>
            </div>
            <h1 className="text-3xl md:text-4xl font-extrabold text-[var(--ins-text-white)] tracking-tight">
              Noticias!
            </h1>
            <p className="hidden lg:block text-sm text-[var(--ins-text-gray)] mt-2 max-w-3xl leading-relaxed">
              Mantente al tanto de las últimas novedades, eventos y anuncios relacionados con Tierra de Todos.
            </p>
          </div>

          <div className="flex flex-row sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
            <div className="relative w-full sm:w-[340px]">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar noticia por título, tipo, fecha o reportero..."
                className="w-full bg-[var(--black-color)]/30 border border-[var(--white-color)]/10 rounded-xl px-4 py-2.5 text-sm text-[var(--ins-text-white)] placeholder:text-[var(--ins-text-gray)] focus:outline-none focus:border-[var(--secondary-color)]/50 transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ins-text-gray)] hover:text-[var(--ins-text-white)] transition-colors"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {hasCreatePermission && (
              <Button
                variant="primary"
                className="bg-[var(--secondary-color)] hover:bg-[var(--hover-secondary)] text-white gap-2"
                onClick={openCreateModal}
              >
                <Plus size={16} className="" /><p className="hidden md:block">Nueva noticia</p>
              </Button>
            )}
          </div>
        </div>

        {newsLoadError ? (
          <p role="alert" className="box-main p-6 text-sm">No se pudieron cargar las noticias. <button type="button" className="underline" onClick={() => setNewsAttempt(attempt => attempt + 1)}>Reintentar</button></p>
        ) : !loading && sortedNews.length === 0 ? (
          <div className="box-main p-6 text-center text-[var(--ins-text-gray)] mb-6">
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-[var(--ins-text-white)]">
              <Newspaper size={24} style={{ color: "var(--secondary-color)" }}/>
              mmmm... no hay noticias por aquí
            </h2>
          </div>
        ) : (
          <div className="box-main p-6">
          <>
            {featuredNews && (
              <div>
                <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-[var(--ins-text-white)]">
                  <Newspaper size={24} style={{ color: "var(--secondary-color)" }}/>
                  Ultima noticia destacada
                </h2>
                <div
                  className="relative h-80 w-full overflow-hidden cursor-pointer mb-4 box-main group"
                  role="button"
                  tabIndex={0}
                  onClick={() => openNewsModal(featuredNews)}
                  onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openNewsModal(featuredNews); } }}
                >
                  <img
                    src={featuredNews.image}
                    alt={featuredNews.title}
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />

                  <div className="absolute bottom-0 left-0 p-8 w-full">
                    <span className="inline-block px-3 py-1 text-[10px] font-black uppercase tracking-wider text-white rounded-md mb-3" style={{ backgroundColor: getBadgeColor(featuredNews.type) }}>
                      {featuredNews.type}
                    </span>
                    <div className="flex items-center justify-between gap-4 mb-2">
                      <h2 className="text-3xl font-extrabold text-white drop-shadow-lg leading-tight">{featuredNews.title}</h2>
                      <button
                        type="button"
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 bg-black/30 hover:bg-black/45 border border-white/20 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                        onClick={(event) => handleToggleLike(event, featuredNews)}
                        disabled={pendingNewsLikes.current.has(Number(featuredNews.id))}
                        aria-label={isNewsLiked(featuredNews.id) ? "Quitar like" : "Dar like"}
                      >
                        <Heart size={16} className={isNewsLiked(featuredNews.id) ? "text-red-500 fill-red-500" : "text-white"} />
                        <span className="text-xs font-bold text-white">{Number(featuredNews.likesCount || 0)}</span>
                      </button>
                    </div>
                    <p className="text-gray-200 text-sm max-w-xl drop-shadow-md line-clamp-2">{featuredNews.description}</p>
                  </div>
                </div>
              </div>
            )}

            <div>
              <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-[var(--ins-text-white)] mt-20">
                <Newspaper size={24} style={{ color: "var(--secondary-color)" }}/>
                Noticias anteriores
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-4">
                {regularNews.map((article) => (
                  <div
                    key={article.id}
                    className="overflow-hidden cursor-pointer group flex flex-col modal-main focus:outline-none focus:ring-2 focus:ring-[var(--secondary-color)]/60"
                    role="button"
                    tabIndex={0}
                    onClick={() => openNewsModal(article)}
                    onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openNewsModal(article); } }}
                  >
                    <div className="h-40 overflow-hidden relative">
                      <img
                        src={article.image}
                        alt={article.title}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                      />
                    </div>
                    <div className="p-6 flex flex-col flex-1 relative pb-16">
                      <div className="flex items-center justify-between mb-3">
                        <span className="px-2 py-0.5 text-[10px] font-bold uppercase text-white rounded-md" style={{ backgroundColor: getBadgeColor(article.type) }}>
                          {article.type}
                        </span>
                        <span className="text-xs text-[var(--white-color)] font-medium">{article.dateLabel}</span>
                      </div>
                      <h3 className="text-lg font-bold text-[var(--ins-text-white)] mb-2 leading-tight group-hover:text-[var(--secondary-color)] transition-colors">
                        {article.title}
                      </h3>
                      <p className="text-sm text-[var(--gray-color)] flex-1 line-clamp-3">{article.description}</p>
                      <button
                        type="button"
                        className="mt-4 flex items-center text-[var(--secondary-color)] text-sm font-bold"
                        onClick={(e) => { e.stopPropagation(); openNewsModal(article); }}
                        tabIndex={-1}
                      >
                        Leer más <ChevronRight size={16} />
                      </button>
                      <button
                        type="button"
                        className="absolute bottom-5 right-5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 bg-black/25 hover:bg-black/40 border border-white/15 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                        onClick={(event) => handleToggleLike(event, article)}
                        disabled={pendingNewsLikes.current.has(Number(article.id))}
                        aria-label={isNewsLiked(article.id) ? "Quitar like" : "Dar like"}
                      >
                        <Heart size={15} className={isNewsLiked(article.id) ? "text-red-500 fill-red-500" : "text-[var(--ins-text-white)]"} />
                        <span className="text-xs font-semibold text-[var(--ins-text-white)]">{Number(article.likesCount || 0)}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
          </div>
        )}
      </div>

      {selectedNews && createPortal((
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-5">

          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={submitting ? undefined : closeNewsModal} />
          <div className="relative z-10 grid h-[min(720px,calc(100dvh-3rem))] max-h-[720px] w-full max-w-[1600px] overflow-y-auto rounded-3xl modal-main md:w-[88vw] md:overflow-hidden">
            {isEditingSelected ? (
              <>
                <NewsEditorModal
                  mode="edit"
                  formData={editFormData}
                  setFormData={setEditFormData}
                  image={selectedNews.image}
                  imagePreview={editImagePreview}
                  imageInputRef={editImageInputRef}
                  onImageChange={(event) => handleImageChange(event, "edit")}
                  onClose={cancelEditSelected}
                  onSave={handleSaveEditedNews}
                  submitting={submitting}
                  typeOptions={typeOptions.some(option => option.value === editFormData.type) ? typeOptions : [
                    { value: editFormData.type, label: editFormData.type }, ...typeOptions,
                  ]}
                />

              </>
            ) : (
              <div className="flex flex-col md:grid md:grid-cols-12 md:h-full md:min-h-0 md:overflow-hidden">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); closeNewsModal(); }}
                  className="hidden md:inline-flex absolute top-4 right-4 p-2 rounded-full bg-black/45 text-white hover:bg-black/65 transition-colors z-[500]"
                >
                  <X size={18} />
                </button>

                <div className="relative h-[28rem] md:h-full md:min-h-0 md:col-span-5 border-b md:border-b-0 md:border-r border-white/10 overflow-hidden">
                  <button
                    type="button"
                    className="group absolute inset-0 z-10 h-full w-full cursor-zoom-in"
                    onClick={() => setExpandedImage({ src: selectedNews.image, title: selectedNews.title })}
                    aria-label="Ver imagen ampliada"
                  >
                    <img src={selectedNews.image} alt={selectedNews.title} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 text-sm font-semibold text-white opacity-0 transition-all group-hover:bg-black/25 group-hover:opacity-100">
                      Ver imagen ampliada
                    </span>
                  </button>
                  <div className="absolute inset-0 bg-gradient-to-t md:bg-gradient-to-b from-black/80 via-black/35 to-transparent" />
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); closeNewsModal(); }}
                    className="absolute top-4 right-4 md:hidden p-2 rounded-full bg-black/45 text-white hover:bg-black/65 transition-colors z-[500]"
                  >
                    <X size={18} />
                  </button>
                  <div className="absolute bottom-0 md:bottom-auto md:top-0 left-0 p-5 md:p-6 w-full">
                    <span className="inline-block px-3 py-1 text-[10px] font-black uppercase tracking-wider text-white rounded-md mb-3" style={{ backgroundColor: getBadgeColor(selectedNews.type) }}>
                      {selectedNews.type}
                    </span>
                    <div className="flex flex-col gap-3">
                      <h2 className="text-2xl md:text-3xl font-extrabold text-white leading-tight">
                        {selectedNews.title}
                      </h2>

                      {(canEditSelected || hasDeletePermission) && (
                        <div className="flex flex-wrap items-center gap-2">
                          {canEditSelected && (
                            <Button
                              type="button"
                              variant="primary"
                              className="inline-flex items-center justify-center p-2 rounded-xl bg-[var(--secondary-color)] hover:bg-[var(--hover-secondary)] text-white"
                              onClick={startEditSelected}
                              aria-label="Editar noticia"
                            >
                              <Pencil size={16} />
                            </Button>
                          )}
                          {hasDeletePermission && (
                            <Button
                              type="button"
                              variant="cancel"
                              className="inline-flex items-center justify-center p-2 rounded-xl bg-[var(--cancel-color)] hover:bg-[var(--hover-cancel)] text-white"
                              onClick={handleDeleteSelected}
                              aria-label="Eliminar noticia"
                            >
                              <Trash2 size={16} />
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div
                  className="px-5 py-5 md:px-6 md:py-6 md:col-span-4 border-b md:border-b-0 md:border-r border-white/10 md:overflow-hidden bg-white h-full flex flex-col"
                  style={{
                    backgroundImage: `url(${bgPaperImage})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                    backgroundRepeat: "no-repeat",
                  }}
                >
                  <div className="flex flex-row gap-4 text-xs text-black uppercase tracking-wider font-semibold mb-8 justify-between">
                    <span>Fecha: {selectedNews.dateLabel}</span>
                    <span>Reportero: {selectedNews.Reporter}</span>
                  </div>
                  <p className="text-lg md:text-xl text-black text-justify whitespace-pre-wrap" style={{ fontFamily: '"Times New Roman", Times, serif' }}>
                    {selectedNews.description}
                  </p>

                  {selectedNews.note ? (
                    <p className="mt-auto pt-6 text-base text-black/75 whitespace-pre-wrap" style={{ fontFamily: '"Times New Roman", Times, serif' }}>
                      Nota: {selectedNews.note}
                    </p>
                  ) : null}
                </div>

                <div className="px-5 py-5 md:px-5 md:py-6 md:col-span-3 md:h-full md:min-h-0 md:overflow-hidden md:flex md:flex-col">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--ins-text-white)] mb-3">
                    Comentarios
                  </h3>

                  <div className="mb-4 flex flex-col gap-2">
                    <div className="relative">
                      <textarea
                        rows={3}
                        value={commentText}
                        onChange={(event) => setCommentText(event.target.value)}
                        onKeyDown={handleCommentKeyDown}
                        placeholder="Escribe tu comentario..."
                        className="w-full px-4 py-3 pr-14 rounded-xl bg-black/20 border border-white/10 text-[var(--ins-text-white)] outline-none focus:border-[var(--secondary-color)] resize-none placeholder:text-white/35"
                        maxLength={1000}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        className="absolute bottom-2 right-2 p-2 text-[var(--secondary-color)] hover:text-[var(--hover-secondary)] bg-black/30 hover:bg-black/45 rounded-lg"
                        onClick={handleSendComment}
                        disabled={commentsLoading || commentsSubmitting || !String(commentText || "").trim()}
                        aria-label="Enviar comentario"
                      >
                        <Send size={16} />
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-3 md:flex-1 md:min-h-0 md:overflow-y-auto md:pr-1 md:tdt-scrollbar">
                    {commentsLoading ? (
                      <p className="text-sm text-[var(--ins-text-gray)]">Cargando comentarios...</p>
                    ) : commentsError ? (
                      <p role="alert" className="text-sm">No se pudieron cargar los comentarios. <button type="button" className="underline" onClick={() => setCommentsAttempt(attempt => attempt + 1)}>Reintentar</button></p>
                    ) : sortedComments.length === 0 ? (
                      <p className="text-sm text-[var(--ins-text-gray)]">Aun no hay comentarios. Se la primera persona en comentar.</p>
                    ) : (
                      sortedComments.map((entry) => (
                        <div key={entry.id} className="rounded-2xl bg-black/15 p-3 border border-white/5">
                          <div className="flex items-start gap-3">
                            <Link
                              to={`/players?search=${encodeURIComponent(String(entry.username || ""))}`}
                              className="w-9 h-9 rounded-full bg-black/35 border border-white/10 overflow-hidden flex-shrink-0 flex items-center justify-center hover:border-[var(--secondary-color)] transition-colors"
                              title={`Ver jugador ${entry.username || "Usuario"}`}
                            >
                              {entry.avatarUrl ? (
                                <img src={entry.avatarUrl} alt={entry.username || "Usuario"} className="w-full h-full object-cover" />
                              ) : (
                                <UserRound size={16} className="text-[var(--ins-text-gray)]" />
                              )}
                            </Link>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <Link
                                  to={`/players?search=${encodeURIComponent(String(entry.username || ""))}`}
                                  className="text-sm font-semibold text-[var(--secondary-color)] hover:text-[var(--hover-secondary)] truncate transition-colors"
                                  title={`Ver jugador ${entry.username || "Usuario"}`}
                                >
                                  {entry.username || "Usuario"}
                                </Link>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                  <span className="text-[11px] text-[var(--ins-text-gray)] whitespace-nowrap">
                                    {entry.createdAt
                                      ? new Date(entry.createdAt).toLocaleString("es-MX", {
                                        day: "2-digit",
                                        month: "short",
                                        year: "numeric",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })
                                      : ""}
                                  </span>
                                  <button
                                    type="button"
                                    className="inline-flex items-center gap-1 rounded-full px-2 py-1 bg-black/20 hover:bg-black/35 border border-white/10 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                                    onClick={() => handleToggleCommentLike(entry.id)}
                                    disabled={pendingCommentLikes.current.has(entry.id)}
                                    aria-label={(commentLikesMap[entry.id]?.likedByCurrentUser) ? "Quitar like" : "Dar like"}
                                  >
                                    <Heart
                                      size={12}
                                      className={(commentLikesMap[entry.id]?.likedByCurrentUser) ? "text-red-500 fill-red-500" : "text-[var(--ins-text-gray)]"}
                                    />
                                    <span className="text-[11px] font-semibold text-[var(--ins-text-gray)]">
                                      {commentLikesMap[entry.id]?.likesCount ?? 0}
                                    </span>
                                  </button>
                                </div>
                              </div>
                              <p className="text-sm text-[var(--ins-text-white)] whitespace-pre-wrap break-words">
                                {entry.comment}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ), document.body)}

      {expandedImage && createPortal((
        <div className="fixed inset-0 z-[250] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm" onClick={closeExpandedImage}>
          <div className="relative flex h-full w-full items-center justify-center">
            <img
              src={expandedImage.src}
              alt={expandedImage.title}
              className="max-h-[calc(100dvh-7rem)] max-w-[min(92vw,1500px)] rounded-xl object-contain shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            />
            <div className="absolute right-0 top-0 flex items-center gap-2 sm:right-2 sm:top-2">
              <a
                href={expandedImage.src}
                download
                target="_blank"
                rel="noreferrer"
                onClick={(event) => event.stopPropagation()}
                className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/25"
              >
                <Download size={16} /> Descargar
              </a>
              <button
                type="button"
                onClick={closeExpandedImage}
                className="rounded-full bg-black/45 p-2 text-white transition-colors hover:bg-black/65"
                aria-label="Cerrar imagen ampliada"
              >
                <X size={18} />
              </button>
            </div>
          </div>
        </div>
      ), document.body)}

      {isCreateModalOpen && (
        <>
          <NewsEditorModal
            mode="create"
            formData={formData}
            setFormData={setFormData}
            image={tdtNewsImage}
            imagePreview={selectedImagePreview}
            imageInputRef={createImageInputRef}
            onImageChange={(event) => handleImageChange(event, "create")}
            onClose={closeCreateModal}
            onSubmit={handleCreateNews}
            submitting={submitting}
            typeOptions={typeOptions}
          />

        </>
      )}
    </div>
  );
}

export default News;
