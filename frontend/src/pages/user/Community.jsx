import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import api from "../../api/axios";
import Button from "../../elements/Button";
import AlertModal from "../../elements/AlertModal";
import CommunityManager from "../../components/user/community/CommunityManager";
import CommunityCard from "../../components/user/community/CommunityCard";
import { createCommunityMap, flagOpacity, isFlagVisible } from "../../components/user/community/communityMap.js";
import InfoRow from "../../elements/InfoRow";
import Table from "../../elements/Table";
import CommunityDefault from "../../img/community_default.png";
import Mapa from "../../img/mapa.png";
import { Link } from "react-router-dom";
import LoadingOverlay from "../../components/shared/LoadingOverlay";

import { Shield, Crown, User, Users, Video, File, X, RefreshCw, Search, Move } from "lucide-react";


function normalizeSearch(value = "") {
    return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}


function getCommunitySearchScore(community, search) {
    const query = normalizeSearch(search);
    if (!query) return 0;

    const name = normalizeSearch(community?.name);
    const description = normalizeSearch(community?.description);
    const leader = normalizeSearch(community?.leader?.username);

    if (name === query) return 1000;
    if (name.startsWith(query)) return 800 - Math.abs(name.length - query.length);
    if (name.includes(query)) return 600 - name.indexOf(query);
    if (leader === query) return 500;
    if (leader.startsWith(query)) return 400;
    if (leader.includes(query)) return 300;
    if (description.includes(query)) return 100;

    return 0;
}


function Community() {
    const BATCH_SIZE = 6;
    const PREFETCH_ROWS = 2;
    const ESTIMATED_CARD_HEIGHT = 560;
    const PREFETCH_BAND_PX = PREFETCH_ROWS * ESTIMATED_CARD_HEIGHT;

    const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight, hotspots: [] }));

    const [showForm, setShowForm] = useState(false);
    const [canManageCommunity, setCanManageCommunity] = useState(false);
    const [hasCommunity, setHasCommunity] = useState(false);
    const [communityRequest, setCommunityRequest] = useState(null);
    const [selected, setSelected] = useState(null);
    const [showModal, setShowModal] = useState(false);
    const [showJoinConfirm, setShowJoinConfirm] = useState(false);
    const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
    const [showCancelRequestConfirm, setShowCancelRequestConfirm] = useState(false);
    const [hoveredMapCommunityId, setHoveredMapCommunityId] = useState(null);
    const [focusedMapCommunityId, setFocusedMapCommunityId] = useState(null);
    const [search, setSearch] = useState("");

    const [mapOffset, setMapOffset] = useState({ x: 0, y: 0 });
    const currentOffset = useRef(mapOffset);
    const mapFrame = useRef(0);
    const [isDraggingMap, setIsDraggingMap] = useState(false);

    const dragRef = useRef({
        startX: 0,
        startY: 0,
        originX: 0,
        originY: 0,
    });

    const mapViewportRef = useRef(null);
    const mapHeaderRef = useRef(null);
    const sentinelRef = useRef(null);

    const [joinFeedback, setJoinFeedback] = useState({
        isOpen: false,
        type: "info",
        title: "Aviso",
        message: "",
        reload: false,
    });

    const currentUser = {
        username: localStorage.getItem("username"),
        role: localStorage.getItem("role"),
    };

    const [communities, setCommunities] = useState([]);
    const [myCommunity, setMyCommunity] = useState(null);
    const [loadingCommunities, setLoadingCommunities] = useState(true);
    const [errorCommunities, setErrorCommunities] = useState("");
    const [communityAccessError, setCommunityAccessError] = useState(false);
    const [manageRequestsCount, setManageRequestsCount] = useState(0);
    const [visibleCount, setVisibleCount] = useState(BATCH_SIZE);


    const handleOpen = (community) => {
        setSelected(community);
        setShowModal(true);
    };


    const handleClose = () => {
        setShowModal(false);
        setSelected(null);
    };


    const handleJoinRequest = () => {
        setShowJoinConfirm(true);
    };


    const handleLeaveRequest = () => {
        setShowLeaveConfirm(true);
    };


    const handleCancelRequest = () => {
        setShowCancelRequestConfirm(true);
    };


    const loadCommunityData = async () => {
        setLoadingCommunities(true);
        setErrorCommunities("");

        const [myCommunityResult, communitiesResult, requestsResult, permissionResult] = await Promise.allSettled([
            api.get("/user/community"),
            api.get("/user/communities"),
            api.get("/user/community/requests"),
            api.get("/user/communities/can-manage"),
        ]);

        if (myCommunityResult.status === "fulfilled" && myCommunityResult.value?.data?.community) {
            setMyCommunity(myCommunityResult.value.data.community);
            setHasCommunity(true);
        } else {
            setMyCommunity(null);
            setHasCommunity(false);
        }

        if (requestsResult.status === "fulfilled" && requestsResult.value?.data?.hasPendingRequest) {
            setCommunityRequest(requestsResult.value?.data?.request || null);
        } else {
            setCommunityRequest(null);
        }

        const canManage = permissionResult.status === "fulfilled" && permissionResult.value.data?.canManage === true;
        const ownCommunity = myCommunityResult.status === "fulfilled" && myCommunityResult.value.data?.community?.isLeader;
        setCanManageCommunity(canManage);
        setCommunityAccessError(permissionResult.status === "rejected" || myCommunityResult.status === "rejected");
        setManageRequestsCount(0);

        if (communitiesResult.status === "fulfilled") {
            const payload = communitiesResult.value?.data || {};

            setCommunities(Array.isArray(payload.communities) ? payload.communities : []);

        } else {
            setCommunities([]);
            setErrorCommunities("No se pudieron cargar las comunidades");
        }

        if (canManage && ownCommunity) {
            try {
                const { data } = await api.get("/user/community/manage/requests");
                setManageRequestsCount(Array.isArray(data?.requests) ? data.requests.length : 0);
            } catch {
                setManageRequestsCount(0);
            }
        }
        setLoadingCommunities(false);
    };


    const handleJoinConfirm = async () => {
        if (!selected?.id) return;

        setShowJoinConfirm(false);

        try {
            await api.post(`/user/community/${selected.id}/join`);
            handleClose();
            await loadCommunityData();

            setJoinFeedback({
                isOpen: true,
                type: "success",
                title: "Solicitud enviada",
                message: "El líder de la comunidad revisará tu solicitud y decidirá si te acepta o no.",
                reload: false,
            });
        } catch (_err) {
            setJoinFeedback({
                isOpen: true,
                type: "error",
                title: "Error al solicitar unirse",
                message: "No se pudo enviar la solicitud de ingreso a la comunidad.",
                reload: false,
            });
        }
    };


    const handleLeaveConfirm = async () => {
        if (!selected?.id) return;

        setShowLeaveConfirm(false);

        try {
            await api.post(`/user/community/${selected.id}/leave`);
            handleClose();
            await loadCommunityData();

            setJoinFeedback({
                isOpen: true,
                type: "success",
                title: "Has abandonado la comunidad",
                message: "Has abandonado la comunidad exitosamente.",
                reload: false,
            });
        } catch (_err) {
            setJoinFeedback({
                isOpen: true,
                type: "error",
                title: "Error al abandonar la comunidad",
                message: "No se pudo abandonar la comunidad.",
                reload: false,
            });
        }
    };


    const handleCancelRequestConfirm = async () => {
        const requestId = communityRequest?.id;
        if (!requestId) return;

        setShowCancelRequestConfirm(false);

        try {
            await api.delete(`/user/community/requests/${requestId}`);
            await loadCommunityData();

            setJoinFeedback({
                isOpen: true,
                type: "success",
                title: "Solicitud cancelada",
                message: "Tu solicitud de ingreso fue cancelada correctamente.",
                reload: false,
            });
        } catch (_err) {
            setJoinFeedback({
                isOpen: true,
                type: "error",
                title: "Error al cancelar",
                message: "No se pudo cancelar tu solicitud de ingreso.",
                reload: false,
            });
        }
    };


    useEffect(() => {
        loadCommunityData();
    }, []);


    const closeJoinFeedback = async () => {
        const shouldReload = Boolean(joinFeedback.reload);

        setJoinFeedback({
            isOpen: false,
            type: "info",
            title: "Aviso",
            message: "",
            reload: false,
        });

        if (shouldReload) await loadCommunityData();
    };


    const orderedCommunities = useMemo(() => {
        return [...communities].sort((a, b) => {
            const dateA = a?.createdAt ? new Date(a.createdAt).getTime() : NaN;
            const dateB = b?.createdAt ? new Date(b.createdAt).getTime() : NaN;

            if (!Number.isNaN(dateA) && !Number.isNaN(dateB) && dateA !== dateB) return dateA - dateB;

            const idA = Number(a?.id);
            const idB = Number(b?.id);

            if (Number.isFinite(idA) && Number.isFinite(idB)) return idA - idB;

            return String(a?.id || "").localeCompare(String(b?.id || ""));
        });
    }, [communities]);


    const canOpenManager = canManageCommunity && !communityAccessError && (!myCommunity || myCommunity.isLeader);
    const retryCommunityAccess = communityAccessError && !loadingCommunities;
    const manageLabel = myCommunity?.isLeader ? "Gestionar comunidad" : "Crear comunidad";
    const emptyCommunities = !loadingCommunities && !errorCommunities && communities.length === 0 && !myCommunity;

    const requestedCommunityId = communityRequest?.communityId || null;

    const hasPendingRequest =
        !hasCommunity &&
        Boolean(communityRequest) &&
        String(communityRequest?.status || "PENDING").toUpperCase() === "PENDING";


    const requestedCommunity =
        orderedCommunities.find((community) => String(community?.id) === String(requestedCommunityId)) || null;


    const visibleCommunities = useMemo(
        () => orderedCommunities.filter((community) => String(community?.id) !== String(myCommunity?.id)),
        [orderedCommunities, myCommunity]
    );


    const mapCommunities = useMemo(() => {
        const result = [];

        if (myCommunity) result.push({ community: myCommunity, isMyCommunity: true });

        visibleCommunities.forEach((community) => {
            result.push({ community, isMyCommunity: false });
        });

        return result;
    }, [myCommunity, visibleCommunities]);


    const map = useMemo(() => createCommunityMap(viewport, mapCommunities.length),
        [viewport, mapCommunities.length]);

    const bestDesktopMatchId = useMemo(() => {
        if (!normalizeSearch(search)) return null;

        let bestCommunity = null;
        let bestScore = 0;

        mapCommunities.forEach(({ community }) => {
            const score = getCommunitySearchScore(community, search);

            if (score > bestScore) {
                bestScore = score;
                bestCommunity = community;
            }
        });

        return bestCommunity?.id || null;
    }, [mapCommunities, search]);


    const bestDesktopMatchIndex = useMemo(() => {
        if (!bestDesktopMatchId) return -1;

        return mapCommunities.findIndex(({ community }) => String(community.id) === String(bestDesktopMatchId));
    }, [mapCommunities, bestDesktopMatchId]);


    const mobileFilteredCommunities = useMemo(() => {
        const query = normalizeSearch(search);

        if (!query) return visibleCommunities;

        return visibleCommunities.filter((community) => getCommunitySearchScore(community, query) > 0);
    }, [visibleCommunities, search]);


    const myCommunityMatchesSearch = useMemo(() => {
        if (!myCommunity) return false;
        if (!normalizeSearch(search)) return true;

        return getCommunitySearchScore(myCommunity, search) > 0;
    }, [myCommunity, search]);


    const clampMapOffset = (x, y) => ({
        x: Math.max(-map.panX, Math.min(map.panX, x)),
        y: Math.max(-map.panY, Math.min(map.panY, y)),
    });

    const applyOffset = useCallback((offset) => {
        currentOffset.current = offset;
        setMapOffset(offset);
    }, []);

    const slideMap = useCallback((target) => {
        cancelAnimationFrame(mapFrame.current);
        const start = currentOffset.current;
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            applyOffset(target);
            return;
        }
        const startedAt = performance.now();
        const step = (time) => {
            const progress = Math.min(1, (time - startedAt) / 400);
            const eased = 1 - (1 - progress) ** 3;
            applyOffset({ x: start.x + (target.x - start.x) * eased, y: start.y + (target.y - start.y) * eased });
            if (progress < 1) mapFrame.current = requestAnimationFrame(step);
        };
        mapFrame.current = requestAnimationFrame(step);
    }, [applyOffset]);

    useEffect(() => () => cancelAnimationFrame(mapFrame.current), []);

    const handleMapPointerDown = (event) => {
        if (event.button !== 0) return;
        if (event.target.closest("[data-community-flag='true']")) return;
        if (event.target.closest("[data-map-ui='true']")) return;

        cancelAnimationFrame(mapFrame.current);
        event.currentTarget.setPointerCapture?.(event.pointerId);

        dragRef.current = {
            startX: event.clientX,
            startY: event.clientY,
            originX: mapOffset.x,
            originY: mapOffset.y,
        };

        setIsDraggingMap(true);
    };


    const handleMapPointerMove = (event) => {
        if (!isDraggingMap) return;

        const deltaX = event.clientX - dragRef.current.startX;
        const deltaY = event.clientY - dragRef.current.startY;

        const next = clampMapOffset(
            dragRef.current.originX + deltaX,
            dragRef.current.originY + deltaY
        );

        applyOffset(next);
    };


    const handleMapPointerUp = (event) => {
        if (!isDraggingMap) return;

        if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }
        setIsDraggingMap(false);
    };


    const resetMapPosition = () => {
        slideMap({ x: 0, y: 0 });
    };


    useLayoutEffect(() => {
        const viewportElement = mapViewportRef.current;
        const headerElement = mapHeaderRef.current;
        if (!viewportElement || !headerElement) return;
        const overlays = [
            document.querySelector("[data-dashboard-navbar]"),
            ...headerElement.querySelectorAll("[data-map-hotspot]"),
        ].filter(Boolean);
        const measure = () => {
            const { clientWidth: width, clientHeight: height } = viewportElement;
            if (!width || !height) return;
            const hotspots = overlays.map(element => {
                const { left, right, top, bottom } = element.getBoundingClientRect();
                return { left: Math.floor(left - 8), right: Math.ceil(right + 8),
                    top: Math.floor(top - 8), bottom: Math.ceil(bottom + 8) };
            });
            setViewport(current => width === current.width && height === current.height
                && hotspots.every((zone, index) => {
                    const previous = current.hotspots[index];
                    return previous && Object.keys(zone).every(key => zone[key] === previous[key]);
                })
                ? current : { width, height, hotspots });
        };
        const observer = new ResizeObserver(measure);
        observer.observe(viewportElement);
        observer.observe(headerElement);
        overlays.forEach(element => observer.observe(element));
        measure();
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        cancelAnimationFrame(mapFrame.current);
        applyOffset({
            x: Math.max(-map.panX, Math.min(map.panX, currentOffset.current.x)),
            y: Math.max(-map.panY, Math.min(map.panY, currentOffset.current.y)),
        });
    }, [map.panX, map.panY, applyOffset]);

    useEffect(() => {
        const position = map.positions[bestDesktopMatchIndex];
        if (!position) return;
        slideMap({
            x: Math.max(-map.panX, Math.min(map.panX, viewport.width / 2 - position.x)),
            y: Math.max(-map.panY, Math.min(map.panY, map.centerY - position.y)),
        });
    }, [bestDesktopMatchIndex, map, viewport.width, slideMap]);

    function focusMapFlag(communityId, position) {
        setFocusedMapCommunityId(communityId);
        const x = position.x + mapOffset.x;
        const y = position.y + mapOffset.y;
        if (!isFlagVisible(viewport, { x, y }, map.hitWidth, map.hitHeight)) {
            slideMap(clampMapOffset(viewport.width / 2 - position.x, map.centerY - position.y));
        }
    }

    useEffect(() => {
        setVisibleCount(BATCH_SIZE);
    }, [mobileFilteredCommunities.length, search]);


    useEffect(() => {
        if (loadingCommunities || hasPendingRequest || !sentinelRef.current) return;

        const observer = new IntersectionObserver(
            (entries) => {
                const [entry] = entries;

                if (!entry?.isIntersecting) return;

                setVisibleCount((prev) => {
                    if (prev >= mobileFilteredCommunities.length) return prev;
                    return Math.min(prev + BATCH_SIZE, mobileFilteredCommunities.length);
                });
            },
            { root: null, rootMargin: `0px 0px ${PREFETCH_BAND_PX}px 0px`, threshold: 0.01 }
        );

        observer.observe(sentinelRef.current);

        return () => observer.disconnect();
    }, [loadingCommunities, hasPendingRequest, mobileFilteredCommunities.length, PREFETCH_BAND_PX]);


    const progressiveCommunities = useMemo(
        () => mobileFilteredCommunities.slice(0, visibleCount),
        [mobileFilteredCommunities, visibleCount]
    );


    return (
        <div className="relative min-h-screen text-[var(--white-color)]">

            <LoadingOverlay isVisible={loadingCommunities} message="Cargando comunidades..." />


            {/* ====================================================== */}
            {/* FONDO FULLSCREEN                                      */}
            {/* ====================================================== */}

            <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none">

                <div
                    className="absolute -inset-8 bg-cover bg-center scale-110 blur-[15px]"
                    style={{ backgroundImage: `url(${Mapa})` }}
                />

                <div className="absolute inset-0 bg-black/18" />
                <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-black/5 to-black/35" />
                <div className="absolute inset-0 shadow-[inset_0_0_150px_rgba(0,0,0,.42)]" />

            </div>


            {/* ====================================================== */}
            {/* DESKTOP - MUNDO ARRASTRABLE                           */}
            {/* ====================================================== */}

            <div
                ref={mapViewportRef}
                className={`hidden lg:block fixed inset-0 z-10 overflow-hidden touch-none select-none ${isDraggingMap ? "cursor-grabbing" : "cursor-grab"}`}
                onPointerDown={handleMapPointerDown}
                onPointerMove={handleMapPointerMove}
                onPointerUp={handleMapPointerUp}
                onPointerCancel={handleMapPointerUp}
            >

                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1/2 top-1/2 overflow-hidden"
                    style={{
                        width: map.worldWidth,
                        height: map.worldHeight,
                        transform: `translate(calc(-50% + ${mapOffset.x}px), calc(-50% + ${mapOffset.y}px))`,

                    }}
                >
                    <div className="absolute -inset-5 scale-[1.03] bg-cover bg-center blur-[5.5px]" style={{ backgroundImage: `url(${Mapa})` }} />
                    <div className="absolute inset-0 bg-black/7" />
                </div>

                <div
                    className={`pointer-events-none absolute inset-0 ${hasPendingRequest ? "blur-sm" : ""}`}
                    inert={hasPendingRequest}
                >
                    <div
                        className="absolute inset-0"
                        style={{
                            transform: `translate(${mapOffset.x}px, ${mapOffset.y}px)`,

                        }}
                    >
                        {mapCommunities.map(({ community, isMyCommunity }, index) => {
                            const position = map.positions[index];
                            const isHovered = hoveredMapCommunityId === community.id;
                            const isFocused = focusedMapCommunityId === community.id;
                            const isSearchMatch = bestDesktopMatchId === community.id;
                            const highlighted = isHovered || isFocused || isSearchMatch;
                            const restingScale = Math.min(map.hitWidth / 382, map.hitHeight / 550);
                            const scale = highlighted ? map.zoom : restingScale * (isMyCommunity ? 0.95 : 0.82);
                            const screenX = position.x + mapOffset.x;
                            const screenY = position.y + mapOffset.y;
                            const edgeOpacity = flagOpacity(viewport, { x: screenX, y: screenY }, map.hitWidth, map.hitHeight);
                            const insetX = 180 * scale + 12;
                            const insetY = 270 * scale + 8;
                            const previewX = highlighted
                                ? Math.min(viewport.width - insetX, Math.max(insetX, screenX)) - screenX : 0;
                            const previewY = highlighted
                                ? Math.min(viewport.height - 34 - insetY, Math.max(map.previewTop + insetY, screenY)) - screenY : 0;
                            const name = community.name || "Comunidad";

                            return (
                                <div
                                    key={community.id}
                                    className="absolute -translate-x-1/2 -translate-y-1/2"
                                    style={{
                                        left: position.x, top: position.y, width: map.hitWidth, height: map.hitHeight,
                                        opacity: highlighted && edgeOpacity > 0 ? 1 : edgeOpacity,
                                        zIndex: isHovered || isFocused ? 30 : highlighted ? 20 : 10,
                                    }}
                                >
                                    <div
                                        aria-hidden="true"
                                        className="pointer-events-none absolute left-1/2 top-1/2 w-[360px] text-left drop-shadow-[0_10px_12px_rgba(0,0,0,.72)] transition-transform duration-300 ease-out motion-reduce:transition-none"
                                        style={{
                                            transform: `translate(calc(-50% + ${previewX}px), calc(-50% + ${previewY}px)) rotate(${highlighted ? 0 : position.rotation}deg) scale(${scale})`,
                                        }}
                                    >
                                        <CommunityCard community={community} />
                                    </div>
                                    <button
                                        type="button"
                                        data-community-flag="true"
                                        aria-label={`Abrir ${name}${isMyCommunity ? ", tu casa" : ""}`}
                                        className={`absolute inset-0 cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-amber-300 ${edgeOpacity > 0 ? "pointer-events-auto" : "pointer-events-none"}`}
                                        onPointerEnter={() => setHoveredMapCommunityId(community.id)}
                                        onPointerLeave={() => setHoveredMapCommunityId(null)}
                                        onFocus={event => {
                                            if (event.currentTarget.matches(":focus-visible")) focusMapFlag(community.id, position);
                                        }}
                                        onBlur={() => setFocusedMapCommunityId(null)}
                                        onClick={() => handleOpen(community)}
                                    >
                                        {(highlighted || isMyCommunity) && (
                                            <span aria-hidden="true" className="pointer-events-none absolute inset-x-2 bottom-1 truncate rounded-md bg-black/80 px-2 py-1 text-xs font-semibold text-white shadow-md">
                                                {highlighted ? name : "Tu casa"}
                                            </span>
                                        )}
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Indicador sutil de arrastre */}
                <div data-map-ui="true" className="absolute left-1/2 bottom-5 -translate-x-1/2 z-[170] flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/45 backdrop-blur-md border border-white/10 shadow-xl pointer-events-none">
                    <Move size={12} className="text-white/45" />
                    <span className="text-[9px] uppercase tracking-[0.18em] font-bold text-white/45">
                        Arrastra para explorar
                    </span>
                </div>


                {/* Reset */}
                {(Math.abs(mapOffset.x) > 10 || Math.abs(mapOffset.y) > 10) && (
                    <button data-map-ui="true" type="button" onClick={resetMapPosition} className="absolute right-5 bottom-5 z-[180] px-3 py-2 rounded-xl bg-black/55 backdrop-blur-xl border border-white/10 text-[10px] uppercase tracking-[0.14em] font-bold text-white/55 hover:text-white hover:bg-black/70 transition-colors shadow-xl cursor-pointer">
                        Centrar mapa
                    </button>
                )}

            </div>


            {/* ====================================================== */}
            {/* HEADER SEGURO DESKTOP                                  */}
            {/* ====================================================== */}

            <div data-map-ui="true" className="hidden lg:block fixed left-0 right-0 top-0 z-[150] pointer-events-none">

                {/* Degradado suave bajo los controles del mapa. */}
                <div className="absolute inset-x-0 top-0 h-[175px] bg-gradient-to-b from-black/48 via-black/24 to-transparent pointer-events-none" />

                <div className="relative px-3 pt-12 sm:px-6 lg:px-16">

                    <div ref={mapHeaderRef} className="mx-auto mt-10 flex max-w-[1500px] items-center justify-between gap-6">

                        <div data-map-hotspot className="pointer-events-auto">

                            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest mb-2 drop-shadow-[0_3px_5px_rgba(0,0,0,.9)]">
                                <span>{currentUser.role}</span>
                                <span>/</span>
                                <span className="text-[var(--secondary-color)]">Comunidades</span>
                            </div>

                            <h1 className="text-3xl xl:text-4xl font-extrabold tracking-tight drop-shadow-[0_4px_9px_rgba(0,0,0,.95)]">
                                Comunidades
                            </h1>

                            <p className="text-sm text-white/75 mt-2 max-w-lg drop-shadow-[0_3px_6px_rgba(0,0,0,.9)]">
                                Las casas que forman parte de Tierra de Todos
                            </p>

                        </div>


                        <div data-map-hotspot className="pointer-events-auto flex items-center gap-3">

                            <div className="relative w-[320px] xl:w-[380px]">

                                <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/45 pointer-events-none" />

                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Buscar una casa..."
                                    className="w-full h-[44px] pl-11 pr-10 rounded-2xl bg-black/58 backdrop-blur-xl border border-white/15 text-sm text-white placeholder:text-white/40 outline-none transition-all focus:border-amber-300/45 focus:bg-black/70 focus:shadow-[0_0_25px_rgba(0,0,0,.4)]"
                                />

                                {search && (
                                    <button type="button" onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-white/40 hover:text-white transition-colors" aria-label="Limpiar búsqueda">
                                        <X size={15} />
                                    </button>
                                )}

                            </div>


                            {retryCommunityAccess && <Button variant="outline" onClick={loadCommunityData}>Reintentar consulta de acceso</Button>}
                            {canOpenManager && <Button variant="primary" onClick={() => setShowForm(true)} type="button">

                                <span className="inline-flex items-center gap-2">

                                    {manageLabel}

                                    {manageRequestsCount > 0 && (
                                        <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-red-500 text-white text-[10px] font-bold">
                                            {manageRequestsCount}
                                        </span>
                                    )}

                                </span>

                            </Button>}

                        </div>

                    </div>

                </div>

            </div>


            {/* ====================================================== */}
            {/* MENSAJES FLOTANTES DESKTOP                            */}
            {/* ====================================================== */}

            <div data-map-ui="true" className="hidden lg:block fixed inset-0 z-[160] pointer-events-none">


                {hasPendingRequest && (
                    <div className="absolute top-[185px] left-1/2 -translate-x-1/2 w-full max-w-xl px-4 pointer-events-auto">

                        <div className="rounded-2xl border border-amber-400/20 bg-black/72 backdrop-blur-xl px-5 py-4 shadow-2xl">

                            <div className="flex items-center justify-between gap-4">

                                <div>
                                    <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-300">
                                        Solicitud pendiente
                                    </p>

                                    <p className="mt-2 text-sm text-white/80">
                                        Esperando aprobación para entrar a <span className="font-bold">{requestedCommunity?.name || "la comunidad seleccionada"}</span>.
                                    </p>
                                </div>

                                <Button variant="cancel" size="sm" onClick={handleCancelRequest} type="button">
                                    Cancelar
                                </Button>

                            </div>

                        </div>

                    </div>
                )}


                {search && !bestDesktopMatchId && (
                    <div className="absolute top-[190px] left-1/2 -translate-x-1/2 px-5 py-2.5 rounded-full bg-black/72 backdrop-blur-xl border border-white/10 shadow-xl">
                        <span className="text-xs text-white/70">
                            No encontré ninguna casa que coincida con “{search}”
                        </span>
                    </div>
                )}


                {!myCommunity && (
                    <div className="absolute left-1/2 top-[54%] -translate-x-1/2 -translate-y-1/2 pointer-events-auto">

                        <div className="w-[250px] rounded-3xl border border-dashed border-white/20 bg-black/58 backdrop-blur-xl px-6 py-8 text-center shadow-2xl">

                            <div className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center bg-white/5 border border-white/10">
                                <Shield size={26} className="text-white/50" />
                            </div>

                            <h3 className="mt-4 font-bold">
                                {emptyCommunities ? "Todavía no hay comunidades" : "Aún no tienes casa"}
                            </h3>

                            <p className="mt-2 text-xs text-white/55">
                                {emptyCommunities ? "Aquí aparecerán las casas de Tierra de Todos." : "Explora el territorio y elige una comunidad."}
                            </p>

                        </div>

                    </div>
                )}

            </div>


            {/* ====================================================== */}
            {/* MOBILE / TABLET                                       */}
            {/* ====================================================== */}

            <div className="lg:hidden relative z-10 min-h-screen px-3 pt-12 pb-24">


                {/* Header móvil */}
                <div className="mb-6">

                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest mb-2 drop-shadow-lg">
                        <span>{currentUser.role}</span>
                        <span>/</span>
                        <span className="text-[var(--secondary-color)]">Comunidades</span>
                    </div>

                    <h1 className="text-3xl font-extrabold tracking-tight drop-shadow-[0_3px_8px_rgba(0,0,0,.8)]">
                        Comunidades
                    </h1>

                    <div className="mt-5 relative">

                        <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/45 pointer-events-none" />

                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Buscar una casa..."
                            className="w-full h-[44px] pl-11 pr-10 rounded-2xl bg-black/58 backdrop-blur-xl border border-white/15 text-sm text-white placeholder:text-white/40 outline-none focus:border-amber-300/45 focus:bg-black/70 transition-all shadow-xl"
                        />

                        {search && (
                            <button type="button" onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-white/40 hover:text-white transition-colors" aria-label="Limpiar búsqueda">
                                <X size={15} />
                            </button>
                        )}

                    </div>


                    {retryCommunityAccess && <Button variant="outline" onClick={loadCommunityData} className="mt-3">Reintentar consulta de acceso</Button>}
                    {canOpenManager && (
                        <div className="mt-3">
                            <Button variant="primary" onClick={() => setShowForm(true)} type="button">

                                <span className="inline-flex items-center gap-2">

                                    Gestiona tu comunidad

                                    {manageRequestsCount > 0 && (
                                        <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-red-500 text-white text-[10px] font-bold">
                                            {manageRequestsCount}
                                        </span>
                                    )}

                                </span>

                            </Button>
                        </div>
                    )}

                </div>


                {emptyCommunities && <p className="rounded-3xl border border-white/10 bg-black/45 p-6 text-center text-white/75">Todavía no hay comunidades.</p>}

                {!loadingCommunities && errorCommunities ? (

                    <div className="flex flex-col items-center gap-3 py-16 text-center rounded-3xl bg-black/45 backdrop-blur-xl">

                        <p className="text-red-300 font-bold">
                            No se pudieron cargar las comunidades
                        </p>

                        <p className="text-white/60 text-sm">
                            Revisa tu conexión e intenta de nuevo.
                        </p>

                        <button type="button" onClick={loadCommunityData} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/8 text-sm font-bold text-white/60 hover:text-white hover:bg-white/12 transition-colors">
                            <RefreshCw size={14} />
                            Reintentar
                        </button>

                    </div>

                ) : (

                    <>

                        {hasPendingRequest && (
                            <div className="mb-8 mx-auto max-w-xl rounded-2xl border border-amber-400/20 bg-black/65 backdrop-blur-xl px-5 py-4 shadow-2xl">

                                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">

                                    <div>
                                        <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-300">
                                            Solicitud pendiente
                                        </p>

                                        <p className="mt-2 text-sm text-white/80">
                                            Esperando aprobación para entrar a <span className="font-bold">{requestedCommunity?.name || "la comunidad seleccionada"}</span>.
                                        </p>
                                    </div>

                                    <Button variant="cancel" size="sm" onClick={handleCancelRequest} type="button">
                                        Cancelar solicitud
                                    </Button>

                                </div>

                            </div>
                        )}


                        {search && !myCommunityMatchesSearch && mobileFilteredCommunities.length === 0 && (
                            <div className="my-16 mx-auto max-w-sm text-center rounded-3xl bg-black/55 backdrop-blur-xl border border-white/10 px-6 py-10 shadow-2xl">

                                <Search size={28} className="mx-auto text-white/35" />

                                <h3 className="mt-4 font-bold">
                                    No encontré esa casa
                                </h3>

                                <p className="mt-2 text-sm text-white/50">
                                    Prueba con otro nombre o con el usuario de su líder.
                                </p>

                            </div>
                        )}


                        <div className={`grid gap-x-3 gap-y-10 sm:gap-x-5 ${hasPendingRequest ? "blur-sm pointer-events-none select-none" : ""}`} style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 290px), 1fr))" }}>


                            {myCommunityMatchesSearch && (
                                <div className="relative min-w-0 flex flex-col items-center">

                                    <div className="h-9 mb-1 flex items-center justify-center">

                                        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-amber-300/30 shadow-xl">

                                            <Crown size={13} className="text-amber-300" />

                                            <span className="text-[10px] uppercase tracking-[0.22em] font-black text-amber-100">
                                                Tu casa
                                            </span>

                                        </div>

                                    </div>


                                    {myCommunity ? (
                                        <div
                                            className="w-full flex justify-center cursor-pointer drop-shadow-[0_14px_14px_rgba(0,0,0,.72)] transition-transform duration-300 hover:scale-[1.025]"
                                            onClick={() => handleOpen(myCommunity)}
                                            onKeyDown={(event) => {
                                                if (event.key === "Enter" || event.key === " ") {
                                                    event.preventDefault();
                                                    handleOpen(myCommunity);
                                                }
                                            }}
                                            role="button"
                                            tabIndex={0}
                                            title={`Abrir ${myCommunity.name || "comunidad"}`}
                                        >
                                            <CommunityCard community={myCommunity} />
                                        </div>
                                    ) : (
                                        <div className="w-full max-w-[360px] min-h-[500px] flex items-center justify-center px-8">

                                            <div className="w-full rounded-3xl border border-dashed border-white/20 bg-black/50 backdrop-blur-xl px-6 py-10 text-center shadow-2xl">

                                                <div className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center bg-white/5 border border-white/10">
                                                    <Shield size={28} className="text-white/50" />
                                                </div>

                                                <h3 className="mt-5 font-bold">
                                                    Aún no tienes casa
                                                </h3>

                                                <p className="mt-2 text-sm leading-relaxed text-white/55">
                                                    Elige uno de los estandartes y solicita unirte.
                                                </p>

                                            </div>

                                        </div>
                                    )}

                                </div>
                            )}


                            {progressiveCommunities.map((community) => (
                                <div key={community.id} className="relative min-w-0 flex flex-col items-center">

                                    <div className="h-9 mb-1" />

                                    <div
                                        className="w-full flex justify-center cursor-pointer drop-shadow-[0_14px_14px_rgba(0,0,0,.72)] transition-transform duration-300 hover:scale-[1.025]"
                                        onClick={() => handleOpen(community)}
                                        onKeyDown={(event) => {
                                            if (event.key === "Enter" || event.key === " ") {
                                                event.preventDefault();
                                                handleOpen(community);
                                            }
                                        }}
                                        role="button"
                                        tabIndex={0}
                                        title={`Abrir ${community.name || "comunidad"}`}
                                    >
                                        <CommunityCard community={community} />
                                    </div>

                                </div>
                            ))}

                        </div>


                        {!hasPendingRequest && (
                            <>
                                <div ref={sentinelRef} className="w-full h-8" />

                                {visibleCount < mobileFilteredCommunities.length && (
                                    <div className="text-center text-xs text-white/50 pb-2">
                                        Mostrando {progressiveCommunities.length} de {mobileFilteredCommunities.length} comunidades...
                                    </div>
                                )}
                            </>
                        )}

                    </>

                )}

            </div>


            <AlertModal
                isOpen={showJoinConfirm}
                type="warning"
                title="Un momento..."
                message="¿Estás seguro de que quieres solicitar unirte a esta comunidad? El líder de la comunidad revisará tu solicitud y decidirá si te acepta o no."
                confirmText="Sí, solicitar unirme"
                cancelText="No, cancelar"
                onClose={() => setShowJoinConfirm(false)}
                onConfirm={handleJoinConfirm}
                className="z-[320]"
            />


            <AlertModal
                isOpen={showLeaveConfirm}
                type="warning"
                title="Un momento..."
                message="¿Estás seguro de que quieres abandonar esta comunidad?"
                confirmText="Sí, abandonar comunidad"
                cancelText="No, cancelar"
                onClose={() => setShowLeaveConfirm(false)}
                onConfirm={handleLeaveConfirm}
                className="z-[320]"
            />


            <AlertModal
                isOpen={showCancelRequestConfirm}
                type="warning"
                title="Cancelar solicitud"
                message="¿Estás seguro de que quieres cancelar tu solicitud de ingreso a la comunidad?"
                confirmText="Sí, cancelar solicitud"
                cancelText="No, volver"
                onClose={() => setShowCancelRequestConfirm(false)}
                onConfirm={handleCancelRequestConfirm}
                className="z-[320]"
            />


            <AlertModal
                isOpen={joinFeedback.isOpen}
                type={joinFeedback.type}
                title={joinFeedback.title}
                message={joinFeedback.message}
                confirmText="Cerrar"
                cancelText="Cerrar"
                onClose={closeJoinFeedback}
                onConfirm={closeJoinFeedback}
                className="z-[320]"
            />


            {showForm && <CommunityManager isOpen onClose={() => setShowForm(false)} onSaved={loadCommunityData} />}


            <CommunityDetailModal
                isOpen={showModal}
                community={selected}
                onClose={handleClose}
                onJoin={handleJoinRequest}
                onLeave={handleLeaveRequest}
                hasCommunity={hasCommunity}
                myCommunity={myCommunity}
            />

        </div>
    );
}


export default Community;



function CommunityDetailModal({ community, isOpen, onClose, onJoin, onLeave, hasCommunity, myCommunity }) {

    useEffect(() => {
        if (!isOpen) return;

        const onEsc = (event) => {
            if (event.key === "Escape") onClose();
        };

        window.addEventListener("keydown", onEsc);

        return () => window.removeEventListener("keydown", onEsc);
    }, [isOpen, onClose]);


    if (!isOpen || !community) return null;


    const membersColumns = [
        {
            key: "index",
            header: "#",
            cellClassName: "text-[var(--ins-text-white)] whitespace-nowrap",
            render: (_entry, index) => index + 1,
        },
        {
            key: "avatar",
            header: "",
            render: (entry) => (
                <img
                    key={entry.id}
                    src={entry.profileImage || community.logo_url || CommunityDefault}
                    alt={entry.username || "Usuario"}
                    className="w-8 h-8 rounded-full border object-cover mt-1"
                    loading="lazy"
                    decoding="async"
                    style={{ borderColor: community.color || "#222222" }}
                />
            ),
        },
        {
            key: "username",
            header: "Usuario",
            cellClassName: "text-[var(--ins-text-white)] whitespace-nowrap",
            render: (entry) => (
                <Link
                    to={`/players?search=${encodeURIComponent(String(entry.username || ""))}`}
                    className="text-sm font-semibold hover:text-[var(--hover-secondary)] transition-colors"
                    title={`Ver jugador ${entry.username || "Usuario"}`}
                >
                    {entry.username || "Usuario"}
                </Link>
            ),
        },
        {
            key: "role",
            header: "Acciones",
            cellClassName: "text-[var(--ins-text-white)] whitespace-nowrap",
            render: (entry) => (
                entry.isLeader ? (
                    <span className="px-2 py-1 text-xs font-mono rounded-full bg-green-500/20 text-green-400">
                        Líder
                    </span>
                ) : (
                    <span className="px-2 py-1 text-xs font-mono rounded-full bg-blue-500/20 text-blue-400">
                        Miembro
                    </span>
                )
            ),
        },
    ];


    return (
        createPortal((
        <div className="fixed inset-0 z-[220] flex items-end md:items-center justify-center transition-opacity duration-200">

            <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />

            <div className="relative w-[calc(100%-1rem)] sm:w-[calc(100%-2rem)] max-w-6xl max-h-[92dvh] p-4 sm:p-6 lg:p-8 modal-main rounded-t-3xl md:rounded-3xl overflow-y-auto">

                <button
                    type="button"
                    onClick={(event) => {
                        event.stopPropagation();
                        onClose();
                    }}
                    className="absolute top-4 right-4 p-2 rounded-xl text-[var(--ins-text-gray)] hover:text-[var(--ins-text-white)] hover:bg-white/10 transition-colors"
                    aria-label="Cerrar detalle"
                >
                    <X size={18} />
                </button>


                <div className="grid grid-cols-1 lg:grid-cols-3">

                    <div>

                        <div className="hidden lg:block">
                            <CommunityCard community={community} />
                        </div>

                        {hasCommunity && myCommunity?.id === community?.id ? (
                            !myCommunity.isLeader ? (
                                <Button className="mt-6 w-full" variant="cancel" onClick={onLeave}>
                                    Abandonar comunidad
                                </Button>
                            ) : null
                        ) : hasCommunity ? (
                            <div className="mt-6 flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white/5 border border-white/10 w-fit">
                                <div className="w-2 h-2 rounded-full bg-[var(--ins-text-gray)]" />
                                <span className="text-sm text-[var(--ins-text-gray)]">Ya perteneces a otra comunidad</span>
                            </div>
                        ) : (
                            <Button className="mt-6 w-full" variant="primary" onClick={onJoin}>
                                Solicitar unirse
                            </Button>
                        )}

                    </div>


                    <div className="lg:col-span-2 lg:pl-8 mt-6 lg:mt-0 gap-4">

                        <h3 className="text-lg font-bold mb-2 text-[var(--secondary-color)]">
                            Información del canal
                        </h3>

                        <div className="xl:col-span-3 space-y-4">

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                                <InfoRow icon={<User size={18} />} label="Lider de la comunidad" value={community.leader?.username || "N/A"} />

                                <InfoRow icon={<Users size={18} />} label="Miembros" value={community.members ? community.members.length : "Sin miembros :c"} />

                            </div>

                            <InfoRow
                                icon={<Video size={18} />}
                                label="Canal"
                                className="col-span-2"
                                href={getLinkFromValue(community.leader?.streamer?.link)}
                                target="_blank"
                                value={community.leader?.streamer?.link ? community.leader?.streamer?.link : "N/A"}
                            />

                        </div>

                        <div className="mt-4">
                            <InfoRow icon={<File size={18} />} label="Descripcion" className="mt-4" value={community.description || "N/A"} />
                        </div>

                        <div className="rounded-3xl bg-[var(--black-color)]/20 overflow-hidden mt-4 border border-white/10">
                            <div className="px-5 py-4 flex items-center justify-between gap-3">
                                <p className="text-xs font-bold uppercase tracking-[0.24em] text-[var(--ins-text-white)]">
                                    Miembros
                                </p>
                                <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-white/5 text-[var(--ins-text-white)]">
                                    {community.members ? community.members.length : 0} registros
                                </span>
                            </div>

                            {community.members && community.members.length === 0 ? (
                                <div className="px-5 py-8 text-sm text-center text-[var(--ins-text-white)]">
                                    No hay miembros registrados para esta comunidad.
                                </div>
                            ) : (
                                <Table columns={membersColumns} data={community.members || []} rowKey="id" minWidth="min-w-[680px]" layout="embedded" />
                            )}
                        </div>

                    </div>

                </div>


            </div>

        </div>
        ), document.body)
    );
}



function getLinkFromValue(value) {
    if (!value) return null;

    if (typeof value === "string") {
        if (value.startsWith("http://") || value.startsWith("https://")) return value;
        return null;
    }

    if (value.props && value.props.href) return value.props.href;

    return null;
}