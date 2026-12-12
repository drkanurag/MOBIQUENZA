import type { ReactNode } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";

export function AnimatedTabs<T extends string>({
  items,
  active,
  onChange,
  groupId = "active-tab",
}: {
  items: Array<{ id: T; label: string }>;
  active: T;
  onChange: (id: T) => void;
  groupId?: string;
}) {
  return (
    <div className="animated-tabs" role="tablist">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={active === item.id}
          className="animated-tab"
          onClick={() => onChange(item.id)}
        >
          {active === item.id && (
            <motion.span
              layoutId={`tab-indicator-${groupId}`}
              className="tab-indicator"
              transition={{ type: "spring", stiffness: 420, damping: 35 }}
            />
          )}
          <span className="tab-label">{item.label}</span>
        </button>
      ))}
    </div>
  );
}

export function FeaturedTiltCard({ children }: { children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const springX = useSpring(x, { stiffness: 180, damping: 22 });
  const springY = useSpring(y, { stiffness: 180, damping: 22 });
  const rotateX = useTransform(springY, [-0.5, 0.5], [4, -4]);
  const rotateY = useTransform(springX, [-0.5, 0.5], [-4, 4]);

  return (
    <motion.div
      style={reduceMotion ? {} : { rotateX, rotateY, transformPerspective: 1000 }}
      onPointerMove={(event) => {
        if (reduceMotion || event.pointerType !== "mouse") return;
        const rect = event.currentTarget.getBoundingClientRect();
        x.set((event.clientX - rect.left) / rect.width - 0.5);
        y.set((event.clientY - rect.top) / rect.height - 0.5);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.div>
  );
}

export function ProductImage({
  slug,
  imageUrl,
  name,
  className = "phone-image",
  onError,
}: {
  slug: string;
  imageUrl: string;
  name: string;
  className?: string;
  onError?: () => void;
}) {
  return (
    <motion.img
      layoutId={`product-image-${slug}`}
      src={imageUrl}
      alt={name}
      className={className}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={onError}
      transition={{ type: "spring", stiffness: 290, damping: 32 }}
    />
  );
}

export function PageSkeleton() {
  return (
    <div className="container page-section" aria-busy="true" aria-label="Loading page">
      <div className="skeleton" style={{ height: 42, width: "45%", marginBottom: 18 }} />
      <div className="skeleton" style={{ height: 220, marginBottom: 20 }} />
      <div className="phone-grid">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ height: 320 }} />
        ))}
      </div>
    </div>
  );
}
