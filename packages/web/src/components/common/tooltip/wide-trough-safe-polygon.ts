import { safePolygon, type HandleClose } from "@floating-ui/react";

// floating-ui 0.26+ limits the safePolygon trough to the narrower of the reference and
// floating elements. Keep the previous full-width trough so the pointer can reach a wider
// floating panel without leaving the safe area.
export function wideTroughSafePolygon(): HandleClose {
  const base = safePolygon({ buffer: -Infinity, requireIntent: false });
  return context => {
    const onMouseMove = base(context);
    return event => {
      const { domReference, floating } = context.elements;
      if (domReference && floating) {
        const ref = domReference.getBoundingClientRect();
        const rect = floating.getBoundingClientRect();
        const { clientX: cx, clientY: cy } = event;
        const side = context.placement.split("-")[0];
        const { x, y } = context;
        // Leaving from the opposite side must still close, even when the rects overlap.
        const leftFromOppositeSide =
          (side === "top" && y >= ref.bottom - 1) ||
          (side === "bottom" && y <= ref.top + 1) ||
          (side === "left" && x >= ref.right - 1) ||
          (side === "right" && x <= ref.left + 1);
        const inTrough =
          !leftFromOppositeSide &&
          (side === "top" || side === "bottom"
            ? cx >= rect.left &&
              cx <= rect.right &&
              cy >= Math.min(rect.top, ref.bottom - 1) &&
              cy <= Math.max(rect.bottom, ref.top + 1)
            : cy >= rect.top &&
              cy <= rect.bottom &&
              cx >= Math.min(rect.left, ref.right - 1) &&
              cx <= Math.max(rect.right, ref.left + 1));
        if (inTrough) return;
      }
      onMouseMove(event);
    };
  };
}
