import { MENU_ITEMS } from '@/assets/data/menu-items';
import { esAdmin } from '@/helpers/roles';

/** Opciones que solo ve el administrador (el backend también las bloquea con 403 para el asesor). El asesor atiende chat, pedidos y clientes. */
const CLAVES_SOLO_ADMIN = new Set(['productos', 'inventario', 'bodegas', 'configuracion']);

/**
 * Menú principal. Sin `rol` devuelve todo (compatibilidad); con `rol`, oculta lo que el asesor no puede usar.
 */
export const getMenuItems = (rol) => {
  if (rol === undefined) return MENU_ITEMS;
  return esAdmin(rol) ? MENU_ITEMS : MENU_ITEMS.filter((item) => !CLAVES_SOLO_ADMIN.has(item.key));
};
export const findAllParent = (menuItems, menuItem) => {
  let parents = [];
  const parent = findMenuItem(menuItems, menuItem.parentKey);
  if (parent) {
    parents.push(parent.key);
    if (parent.parentKey) {
      parents = [...parents, ...findAllParent(menuItems, parent)];
    }
  }
  return parents;
};
export const getMenuItemFromURL = (items, url) => {
  if (Array.isArray(items)) {
    for (const item of items) {
      const foundItem = getMenuItemFromURL(item, url);
      if (foundItem) {
        return foundItem;
      }
    }
  } else {
    if (items.url === url) return items;
    if (items.url && url.startsWith(items.url) && items.url !== '/' && items.url !== '/dashboard') {
      return items;
    }
    if (items.children != null) {
      for (const item of items.children) {
        if (item.url === url) return item;
      }
    }
  }
};
export const findMenuItem = (menuItems, menuItemKey) => {
  if (menuItems && menuItemKey) {
    for (const item of menuItems) {
      if (item.key === menuItemKey) {
        return item;
      }
      const found = findMenuItem(item.children, menuItemKey);
      if (found) return found;
    }
  }
  return null;
};