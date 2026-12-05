export interface ShopRole {
  id: string;
  name: string;
  price: number;
  description: string;
  icon?: string;
  badge_start?: string;
  badge_mid?: string;
  badge_end?: string;
  rarity?: string;
}

export function createRoleBadge(role: ShopRole) {
  const badge = document.createElement('span');
  badge.className = 'discord-role discord-role-prestige';
  const colors = [role.badge_start, role.badge_mid, role.badge_end]
    .filter(color => color && /^#[0-9a-f]{6}$/i.test(color));
  badge.style.setProperty('--role-fill', colors.length > 1 ? `linear-gradient(130deg, ${colors.join(', ')})` : '#283455');
  badge.style.setProperty('--role-ink', '#fff');
  badge.style.setProperty('--role-border', '#ffffff55');
  badge.dataset.rarity = role.rarity || 'rare';
  if (['role-legend-100k', 'role-overlord-250k', 'role-immortal-500k', 'role-god-1m'].includes(role.id)) {
    badge.dataset.premium = role.id;
  }
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('width', '16');
  icon.setAttribute('height', '16');
  icon.setAttribute('fill', 'none');
  icon.setAttribute('stroke', 'currentColor');
  icon.setAttribute('stroke-width', '1.7');
  icon.setAttribute('stroke-linejoin', 'round');
  icon.setAttribute('aria-hidden', 'true');
  const jewel = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  jewel.setAttribute('d', role.rarity === 'divine'
    ? 'M12 2 15 9l7 3-7 3-3 7-3-7-7-3 7-3 3-7Z'
    : 'M6 5h12l4 6-10 11L2 11l4-6Zm-4 6h20M9 5l3 17 3-17');
  icon.append(jewel);
  badge.append(icon, role.name);
  return badge;
}
