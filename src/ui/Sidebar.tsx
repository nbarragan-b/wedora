import { Ionicons } from '@expo/vector-icons';
import { Link, usePathname, type Href } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';

import { formatLongDate } from '@/lib/dates';
import { useAuth } from '@/providers/AuthProvider';
import { useWedding } from '@/providers/WeddingProvider';

import { Button, Text } from './components';
import { radius, space, useColors } from './theme';

type Icon = ComponentProps<typeof Ionicons>['name'];

export const SIDEBAR_WIDTH = 248;

export const NAV_ITEMS: { label: string; href: Href; prefix: string; icon: Icon }[] = [
  { label: 'Inicio', href: '/', prefix: '/', icon: 'home-outline' },
  { label: 'Proveedores', href: '/proveedores', prefix: '/proveedores', icon: 'briefcase-outline' },
  { label: 'Invitados', href: '/invitados', prefix: '/invitados', icon: 'people-outline' },
  { label: 'Tareas', href: '/tareas', prefix: '/tareas', icon: 'checkbox-outline' },
];

/** Escritorio: arriba la boda, después las secciones y abajo de todo Ajustes y la cuenta. */
export function Sidebar() {
  const c = useColors();
  const w = useWedding();
  const { session, signOut } = useAuth();
  const pathname = usePathname();
  const active = (prefix: string) => (prefix === '/' ? pathname === '/' : pathname.startsWith(prefix));

  return (
    <View
      role="navigation"
      aria-label="Secciones"
      style={{ width: SIDEBAR_WIDTH, borderRightWidth: 1, borderRightColor: c.border, backgroundColor: c.surface, padding: space.md, gap: space.lg }}>
      <View style={{ gap: 2, paddingHorizontal: space.sm }}>
        <Text variant="heading" numberOfLines={2}>
          {w.partner_a_name}
          {w.partner_b_name ? ` & ${w.partner_b_name}` : ''}
        </Text>
        <Text variant="small" tone="muted">
          {w.wedding_date ? formatLongDate(w.wedding_date) : 'Fecha a definir'}
        </Text>
      </View>
      <View style={{ gap: 2, flex: 1 }}>
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.label} {...item} active={active(item.prefix)} />
        ))}
      </View>
      <View style={{ gap: space.sm }}>
        <NavLink label="Ajustes" href="/ajustes" icon="settings-outline" active={active('/ajustes')} />
        <View style={{ paddingHorizontal: space.sm, gap: 2 }}>
          <Text variant="small" tone="muted" numberOfLines={1}>
            {session?.user.email}
          </Text>
          <Button title="Cerrar sesión" variant="link" style={{ alignSelf: 'flex-start', paddingHorizontal: 0, minHeight: 32 }} onPress={signOut} />
        </View>
      </View>
    </View>
  );
}

function NavLink({ label, href, icon, active }: { label: string; href: Href; icon: Icon; active: boolean }) {
  const c = useColors();
  return (
    <Link href={href} asChild>
      <Pressable aria-current={active ? 'page' : undefined}>
        {({ hovered, pressed }) => (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.sm,
              paddingHorizontal: space.sm,
              minHeight: 44,
              borderRadius: radius.sm,
              backgroundColor: active ? c.border : hovered || pressed ? c.bg : 'transparent',
            }}>
            <Ionicons name={icon} size={22} color={active ? c.primary : c.muted} aria-hidden />
            <Text style={{ fontWeight: active ? '700' : '500' }}>{label}</Text>
          </View>
        )}
      </Pressable>
    </Link>
  );
}
