// theme.ts — Dark theme matching the Firefox extension

export const COLORS = {
  bg:        '#0d1117',
  surface:   '#161b22',
  border:    '#30363d',
  text:      '#e6edf3',
  textMuted: '#8b949e',
  accent:    '#58a6ff',
  profit:    '#3fb950',
  loss:      '#f85149',
  warning:   '#d29922',
  golden:    '#FFD700',
  silver:    '#C0C0C0',
};

export const FONTS = {
  regular: { fontFamily: 'System', fontWeight: '400' as const },
  medium:  { fontFamily: 'System', fontWeight: '500' as const },
  bold:    { fontFamily: 'System', fontWeight: '700' as const },
};
