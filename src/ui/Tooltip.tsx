import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { radius, space, useColors } from './theme';

export type AnchorRef = ComponentRef<typeof View>;

type Tip = { text: string; x: number; y: number; width: number; height: number; sticky: boolean };
type TooltipApi = {
  /** sticky: abierta con un toque (se cierra sola a los 3 segundos o al tocar afuera). Si no, con el mouse. */
  show: (anchor: AnchorRef | null, text: string, sticky: boolean) => void;
  hide: () => void;
};

const TooltipContext = createContext<TooltipApi | null>(null);
const WIDTH = 280;
const GAP = 6;

/**
 * Burbuja chica arriba de todo (para el equivalente de un monto en la otra moneda). Se dibuja acá, en la raíz,
 * y no al lado del monto: así ninguna tarjeta la tapa ni la corta.
 */
export function TooltipProvider({ children }: { children: ReactNode }) {
  const c = useColors();
  const win = useWindowDimensions();
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setTip(null);
  }, []);
  const show = useCallback((anchor: AnchorRef | null, text: string, sticky: boolean) => {
    anchor?.measureInWindow((x, y, width, height) => {
      clearTimeout(timer.current);
      setTip({ text, x, y, width, height, sticky });
      if (sticky) timer.current = setTimeout(() => setTip(null), 3000);
    });
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const width = Math.min(WIDTH, win.width - 2 * space.sm);
  const left = tip ? Math.min(Math.max(tip.x + tip.width / 2 - width / 2, space.sm), win.width - width - space.sm) : 0;
  // Arriba del monto; si no entra, abajo.
  const above = !!tip && tip.y > 72;

  return (
    <TooltipContext.Provider value={{ show, hide }}>
      <View style={{ flex: 1 }}>
        {children}
        {tip ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
            {tip.sticky ? <Pressable style={StyleSheet.absoluteFill} onPress={hide} accessibilityLabel="Cerrar" /> : null}
            <View
              role="tooltip"
              pointerEvents="none"
              style={[
                styles.bubble,
                { left, width, backgroundColor: c.text },
                above ? { bottom: win.height - tip.y + GAP } : { top: tip.y + tip.height + GAP },
              ]}>
              <Text style={{ color: c.bg, fontSize: 14, lineHeight: 19, textAlign: 'center' }}>{tip.text}</Text>
            </View>
          </View>
        ) : null}
      </View>
    </TooltipContext.Provider>
  );
}

export const useTooltip = () => useContext(TooltipContext);

const styles = StyleSheet.create({
  bubble: { position: 'absolute', borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 6 },
});
