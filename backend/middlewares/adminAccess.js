const managementPermissions = {
  gameVersions: ['system_information.gest'],
  gameMods: ['system_information.gest'],
  launcher: ['system_information.gest'],
  editions: ['editions.view'],
  achievements: ['editions.view', 'emblems.view', 'goals.view'],
  ticketCatalogs: ['ticket_catalogs.view'],
  newsTypes: ['catalog.news_type.view'],
  commands: ['commands.view'],
  communities: ['communities.view'],
  roles: ['roles.view'],
  permissions: ['permissions.view'],
  status: ['statuses.view'],
  sessions: ['sessions.view'],
  devices: ['devices.view'],
  system: ['system_information.view'],
  menu: ['system.view'],
};

export function getAdminAccess(user) {
  const permissions = new Set(Array.isArray(user?.permissions) ? user.permissions : []);
  const active = user?.account === 'ACTIVE';
  const has = key => permissions.has(key) ||
    (key === 'catalog.news_type.view' && permissions.has('news_types.view'));
  const gestion = active && has('menu.gestion');
  const managementSections = gestion
    ? Object.entries(managementPermissions).filter(([, required]) => required.every(has)).map(([section]) => section)
    : [];

  return {
    routes: {
      users: active && has('menu.userscontrol') && has('users.view'),
      reports: active && has('menu.reports') && ['tickets.view', 'tickets.manage', 'tickets.police'].some(has),
      gestion: gestion && managementSections.length > 0,
      emblems: active && has('emblems.give'),
    },
    managementSections,
    managementGranted: gestion,
    canResetStorage: gestion && user.role === "SUPER-ADMIN" && has("system_information.gest"),
  };
}

export function requireAdminAccess(...areas) {
  return (req, res, next) => {
    const access = getAdminAccess(req.user);
    if (!areas.some(area => area === 'gestion' ? access.managementGranted : access.routes[area] === true)) {
      return res.status(403).json({ message: 'No autorizado para este apartado administrativo.' });
    }
    return next();
  };
}

export function requireStorageResetAccess(req, res, next) {
  if (!getAdminAccess(req.user).canResetStorage) {
    return res.status(403).json({ message: 'Solo un superadministrador autorizado puede vaciar el almacenamiento de TDT.' });
  }
  return next();
}