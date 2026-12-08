/** Line icons matching the weight and shape language of the reference's icon set. */

type P = { className?: string; size?: number };

const base = (size = 20) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none" as const,
  stroke: "currentColor",
  strokeWidth: 1.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
});

export const SearchIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

export const HeartIcon = ({ className, size, filled }: P & { filled?: boolean }) => (
  <svg {...base(size)} className={className} fill={filled ? "currentColor" : "none"}>
    <path d="M12 20.3 4.3 12.8a4.6 4.6 0 0 1 0-6.6 4.8 4.8 0 0 1 6.7 0l1 1 1-1a4.8 4.8 0 0 1 6.7 0 4.6 4.6 0 0 1 0 6.6Z" />
  </svg>
);

export const UserIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
  </svg>
);

export const CartIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M6 8h12l-1 12H7Z" />
    <path d="M9 8V6.5a3 3 0 0 1 6 0V8" />
  </svg>
);

export const CloseIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="m6 6 12 12M18 6 6 18" />
  </svg>
);

export const ChevronDown = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);

export const ChevronRight = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="m9 6 6 6-6 6" />
  </svg>
);

export const ChevronLeft = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="m15 6-6 6 6 6" />
  </svg>
);

export const PlusIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const MinusIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M5 12h14" />
  </svg>
);

export const TrashIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13" />
  </svg>
);

export const ShieldIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M12 3 5 6v6c0 4.3 2.9 7.7 7 9 4.1-1.3 7-4.7 7-9V6Z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

export const TruckIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z" />
    <circle cx="7" cy="18" r="1.8" />
    <circle cx="17" cy="18" r="1.8" />
  </svg>
);

export const LockIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <rect x="5" y="10" width="14" height="10" rx="1.5" />
    <path d="M8 10V7.5a4 4 0 0 1 8 0V10" />
  </svg>
);

export const CreditCardIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <rect x="3" y="6" width="18" height="12" rx="2" />
    <path d="M3 10h18" />
  </svg>
);

export const GiftIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <rect x="4" y="9" width="16" height="11" rx="1" />
    <path d="M4 13h16M12 9v11M12 9c-2.5 0-4-1-4-2.4S9.5 4 12 9Zm0 0c2.5 0 4-1 4-2.4S14.5 4 12 9Z" />
  </svg>
);

export const PinIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z" />
    <circle cx="12" cy="10" r="2.6" />
  </svg>
);

export const PhoneIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M6 3h3l1.6 4-2 1.4a12 12 0 0 0 5 5L15 11.4 19 13v3a2 2 0 0 1-2.2 2A15.6 15.6 0 0 1 4 5.2 2 2 0 0 1 6 3Z" />
  </svg>
);

export const ClockIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7v5.2l3.2 2" />
  </svg>
);

export const GridIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <rect x="4" y="4" width="7" height="7" /><rect x="13" y="4" width="7" height="7" />
    <rect x="4" y="13" width="7" height="7" /><rect x="13" y="13" width="7" height="7" />
  </svg>
);

export const RoomIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <rect x="3" y="5" width="18" height="14" />
    <path d="M3 14h18M9 14v5" />
  </svg>
);

export const FilterIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M4 7h16M7 12h10M10 17h4" />
  </svg>
);

export const ArrowUpIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </svg>
);

export const InstagramIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <rect x="4" y="4" width="16" height="16" rx="4.5" />
    <circle cx="12" cy="12" r="3.6" />
    <circle cx="16.8" cy="7.2" r="0.9" fill="currentColor" stroke="none" />
  </svg>
);

export const FacebookIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <path d="M14.5 8.5H17V5.4h-2.6c-2 0-3.4 1.4-3.4 3.4v1.7H9v3.1h2v8h3.1v-8h2.4l.5-3.1h-2.9V9.3c0-.5.3-.8.9-.8Z" />
  </svg>
);

export const YoutubeIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <rect x="3" y="6" width="18" height="12" rx="4" />
    <path d="m10.5 9.5 4.5 2.5-4.5 2.5Z" />
  </svg>
);

export const PinterestIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M10.4 18.5 12 12m0 0c-.6-1.3 0-3.2 1.8-3.2 1.4 0 2.2 1 2.2 2.4 0 1.8-1.1 3.3-2.6 3.3-.8 0-1.4-.5-1.4-.5" />
  </svg>
);

export const LinkedinIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}>
    <rect x="4" y="4" width="16" height="16" rx="2" />
    <path d="M8 10.5V16M8 7.8v.1M12 16v-3.2c0-1 .8-1.8 1.8-1.8s1.7.8 1.7 1.8V16M12 10.5V16" />
  </svg>
);
