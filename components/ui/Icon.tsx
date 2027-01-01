/** One family of thin line icons, drawn on a 24 by 24 grid. */
const PATHS = {
  // Tools
  extract: 'M5 3h8l5 5v4M13 3v5h5M5 3v18h6M14 18l2.5 2.5L21 16',
  merge: 'M3 4h7v9H3zM14 11h7v9h-7zM14 5h3.5v3M10 19H6.5v-3M16 6.7l1.5 1.5L19 6.7M5 17.5L6.5 16 8 17.5',
  compress: 'M6 3h8l4 4v3M6 3v7M14 3v4h4M6 14v7h12v-7M12 9.5v8M9 14.5l3 3 3-3',
  scan: 'M3 7.5V3h4.5M16.5 3H21v4.5M21 16.5V21h-4.5M7.5 21H3v-4.5M7.5 7h9v10h-9zM10 10.5h4M10 13.5h4',
  pictures: 'M4 3h7l4 4v2M4 3v13h4M11 3v4h4M11 12h10v9H11zM11 19l3-3 2.5 2.5L18 17l3 3M18 14.6v.1',
  stamp: 'M5 3h14v18H5zM8.5 11.5l7-4M10.5 17.5h3',
  sheets: 'M3 3h18v18H3zM12 3v18M3 12h18M6 7h3M15 7h3M6 16h3M15 16h3',
  photo: 'M7 2v15h15M2 7h15v15M10.5 13.5l6-6',
  form: 'M4 3h16v18H4zM12 7a2.6 2.6 0 100 5.2A2.6 2.6 0 0012 7zM7.5 17.5c.6-2.3 2.3-3.3 4.5-3.3s3.9 1 4.5 3.3',
  read: 'M3 7.5V3h4.5M16.5 3H21v4.5M21 16.5V21h-4.5M7.5 21H3v-4.5M8 8.5V7h8v1.5M12 7v10M10.3 17h3.4',
  background: 'M12 6.5a3.2 3.2 0 100 6.4 3.2 3.2 0 000-6.4zM5.5 21c.6-3.7 3-5.5 6.5-5.5s5.9 1.8 6.5 5.5M3 7l4-4M3 12l3-3M21 7l-4-4M21 12l-3-3',
  shrink: 'M3 5h18v14H3zM3 16l5-5 4 4 2.5-2.5L21 18M16 9h.1',
  notebook: 'M5 3h14v18H5zM8.5 3v18M12.8 9.5l-1.8 2.3 1.8 2.3M15.2 9.5l1.8 2.3-1.8 2.3',
  sign: 'M3 20.5h18M3.5 16C7 11 9 4.5 7.3 4S4.5 12 7 15s4-4.5 5.5-4.5-.5 4.5 1.3 4.5 2-3.5 3.4-3.5-.2 3 1.2 3 1.6-.8 2.4-1.5',
  // Acts
  camera: 'M3 7.5h4.5L9 5h6l1.5 2.5H21V19H3zM12 9.5a3.4 3.4 0 100 6.8 3.4 3.4 0 000-6.8z',
  corners: 'M5.5 6.5l13-1-1.5 13-10 1zM5.5 6.5v.1M18.5 5.5v.1M17 18.5v.1M7 19.5v.1',
  add: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  back: 'M14.5 5l-7 7 7 7',
  next: 'M9.5 5l7 7-7 7',
  close: 'M5 5l14 14M19 5L5 19',
  check: 'M4.5 12.5l5 5 10-11',
  save: 'M12 3v12M7 10.5l5 5 5-5M4 20h16',
  undo: 'M8 4L4 8l4 4M4 8h10a5.5 5.5 0 010 11H8',
  left: 'M4 4v5h5M4.6 9A8 8 0 1112 20',
  right: 'M20 4v5h-5M19.4 9A8 8 0 1012 20',
  mirror: 'M12 3v18M9 7v10H3zM15 7v10h6z',
  reset: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  trash: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10.5 11v5M13.5 11v5',
  eye: 'M2.5 12c2.3-4.3 5.5-6.5 9.5-6.5s7.2 2.2 9.5 6.5c-2.3 4.3-5.5 6.5-9.5 6.5S4.8 16.3 2.5 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  copy: 'M8 8h12v12H8zM16 8V4H4v12h4',
  earlier: 'M20 12H5M10.5 6L4.5 12l6 6',
  later: 'M4 12h15M13.5 6l6 6-6 6',
  moveTo: 'M4 6h9M4 12h6M4 18h9M14 12h7M18 8.5l3.5 3.5-3.5 3.5',
  all: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  none: 'M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM6 6l12 12',
  size: 'M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v4',
  folder: 'M3 5h6.5l2 2.5H21V19H3z',
  dots: 'M9 6v.1M15 6v.1M9 12v.1M15 12v.1M9 18v.1M15 18v.1',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  edit: 'M4 20l1-4.5L16 4.5 19.5 8 8.5 19zM13.5 7l3.5 3.5',
  text: 'M5 7V4.5h14V7M12 4.5v15M9 19.5h6',
  date: 'M4 6h16v14H4zM4 10.5h16M8.5 3.5v5M15.5 3.5v5',
  ink: 'M12 3.5c3.6 4.5 5.6 7.4 5.6 10.2a5.6 5.6 0 01-11.2 0c0-2.8 2-5.7 5.6-10.2z',
  brush: 'M20 4L10.5 13.5M9 13c-2.5 0-3.5 1.7-3.5 3.5 0 1.5-.8 2.5-2 3 4 1.3 8 .2 8-3.5C11.5 14.3 10.5 13 9 13z',
  swap: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4',
  locked: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3',
  unlocked: 'M6 11h12v9H6zM8.5 11V7a3.5 3.5 0 016.8-1.2',
  zoomIn: 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6',
  zoomOut: 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM15.5 15.5L21 21M7.5 10.5h6',
  print: 'M7 8V3h10v5M4 8h16v8h-3M7 16H4V8M7 13h10v8H7z',
  options: 'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4',
  menu: 'M4 7h16M4 12h16M4 17h16',
  down: 'M5 9l7 7 7-7',
  globe: 'M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM3.5 12h17M12 3.5c2.5 2.4 3.6 5.2 3.6 8.5s-1.1 6.1-3.6 8.5c-2.5-2.4-3.6-5.2-3.6-8.5s1.1-6.1 3.6-8.5z',
  device: 'M3 5h18v11H3zM9 20h6M12 16v4',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}

/** The icon of a tool, in the circle that runs through the whole design. */
export function Round({ name, small }: { name: IconName; small?: boolean }) {
  return (
    <span className={small ? 'round small' : 'round'}>
      <Icon name={name} size={small ? 22 : 28} />
    </span>
  )
}

type ActProps = React.ComponentProps<'button'> & { icon: IconName; children: string; red?: boolean }

/** A toolbar button: picture and word together, because a picture alone has to be guessed. */
export function Act({ icon, children, red, className, ...rest }: ActProps) {
  return (
    <button type="button" className={`act${red ? ' red' : ''}${className ? ` ${className}` : ''}`} {...rest}>
      <Icon name={icon} size={22} />
      <span>{children}</span>
    </button>
  )
}
