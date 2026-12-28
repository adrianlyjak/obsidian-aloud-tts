import * as React from "react";
import { LucideIcon } from "lucide-react";
import * as Icons from "lucide-react";
import { useTooltip, TooltipOptions } from "../util/TooltipContext";

// Map common icon names to Lucide components
const iconMap: Record<string, LucideIcon> = {
  check: Icons.Check,
  "alert-circle": Icons.AlertCircle,
  loader: Icons.Loader2,
  play: Icons.Play,
  pause: Icons.Pause,
  stop: Icons.Square,
  "skip-forward": Icons.SkipForward,
  "skip-back": Icons.SkipBack,
  settings: Icons.Settings,
  "help-circle": Icons.HelpCircle,
  eye: Icons.Eye,
  "eye-off": Icons.EyeOff,
  "refresh-ccw": Icons.RefreshCcw,
  "rotate-cw": Icons.RotateCw,
  trash: Icons.Trash2,
  download: Icons.Download,
  "more-horizontal": Icons.MoreHorizontal,
  "more-vertical": Icons.MoreVertical,
  "external-link": Icons.ExternalLink,
  x: Icons.X,
  "step-forward": Icons.StepForward,
  "volume-2": Icons.Volume2,
};

/**
 * IconButton using lucide-react icons with obsidian-compatible tooltips
 */
export function IconButton({
  icon,
  onClick,
  tooltip,
  className,
  disabled,
  highlight,
}: {
  icon: string;
  onClick: () => void;
  tooltip?: string;
  className?: string;
  disabled?: boolean;
  highlight?: boolean;
}) {
  const ref = React.useRef<HTMLButtonElement | null>(null);
  const IconComponent = iconMap[icon] || Icons.Circle;
  const tooltipService = useTooltip();
  const ariaLabel = tooltip ?? icon;

  React.useEffect(() => {
    if (ref.current && tooltip) {
      tooltipService.setTooltip(ref.current, tooltip);
    }
  }, [tooltip, tooltipService]);

  return (
    <button
      type="button"
      className={(className ? [className] : [])
        .concat(["clickable-icon tts-toolbar-button"])
        .concat(highlight ? ["tts-toolbar-button-active"] : [])
        .join(" ")}
      ref={ref}
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      {...(disabled ? { "aria-disabled": "true" } : {})}
    >
      <IconComponent size={16} className={disabled ? "opacity-50" : ""} />
    </button>
  );
}

export function TooltipSpan({
  children,
  className,
  style,
  tooltip,
  tooltipOptions,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  tooltip?: string;
  tooltipOptions?: TooltipOptions;
}) {
  const ref = React.useRef<HTMLSpanElement | null>(null);
  const tooltipService = useTooltip();

  React.useEffect(() => {
    if (ref.current && tooltip) {
      tooltipService.setTooltip(ref.current, tooltip, tooltipOptions);
    }
  }, [tooltip, tooltipOptions, tooltipService]);

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
      ref={ref}
      className={className}
    >
      {children}
    </span>
  );
}

export function Spinner({
  className,
  style,
  delay = 0,
}: {
  className?: string;
  style?: React.CSSProperties;
  delay?: number;
}) {
  const [visible, setVisible] = React.useState(delay === 0);

  React.useEffect(() => {
    if (delay > 0) {
      const timer = setTimeout(() => setVisible(true), delay);
      return () => clearTimeout(timer);
    } else {
      setVisible(true);
    }
  }, [delay]);

  return (
    <span
      className={`${className || ""} fade-in ${visible ? "visible" : ""}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
    >
      <Icons.Loader2 size={16} className="tts-spin" />
    </span>
  );
}
